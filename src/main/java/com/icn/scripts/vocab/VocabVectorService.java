package com.icn.scripts.vocab;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.icn.scripts.config.AsyncConfig;
import com.icn.scripts.embedding.EmbeddingService;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

/**
 * 词义向量（{@code vocabulary.vocab_vector}）读写 + 内存缓存。
 *
 * <p>设计要点：
 * <ul>
 *   <li>键是 <b>word</b>（小写），不是 id —— 与页面 semantic lookup 的键一致，行序/重排无关。</li>
 *   <li>向量存 int8 x127 量化（385 维 → 384 字节），与旧 vectors.js 的格式一致，
 *       浏览器端余弦排序算法完全不用改（只是数据来源从静态 js 换成接口）。</li>
 *   <li>整表常驻内存（8025 行 × 384B ≈ 3MB）用于 O(1) 查找；写入时同步更新内存 + 落库。</li>
 *   <li>增量重算：只有 meaning 变了才对新释义 embed 一行（Java 侧 EmbeddingService，毫秒级），
 *       不再需要 node 脚本重跑 190 秒整库。</li>
 * </ul>
 *
 * @author yangliyong
 */
@Service
public class VocabVectorService {

    private static final Logger LOG = LoggerFactory.getLogger(VocabVectorService.class);

    /** 量化倍数：int8 x127（与原 vectors.js 一致）。 */
    private static final int SCALE = 127;
    private static final String MODEL = "Xenova/paraphrase-multilingual-MiniLM-L12-v2";

    private final VocabVectorMapper mapper;
    private final VocabWordMapper wordMapper;
    private final EmbeddingService embedding;

    /** word(lower) -> int8 vector。整表常驻；null 表示还没加载过。 */
    private volatile Map<String, byte[]> cache;

    /** 同一时刻只允许一个全量重算。 */
    private final AtomicBoolean rebuilding = new AtomicBoolean(false);

    public VocabVectorService(VocabVectorMapper mapper, VocabWordMapper wordMapper,
                              EmbeddingService embedding) {
        this.mapper = mapper;
        this.wordMapper = wordMapper;
        this.embedding = embedding;
    }

    // ------------------------------------------------------------------ 读

    /** 整表加载到内存（首次访问或缓存失效后调用）。返回 word(lower) -> vec。 */
    private Map<String, byte[]> loadAll() {
        Map<String, byte[]> m = cache;
        if (m != null) {
            return m;
        }
        synchronized (this) {
            if (cache != null) {
                return cache;
            }
            long t0 = System.currentTimeMillis();
            List<VocabVector> rows = mapper.selectList(new LambdaQueryWrapper<>());
            Map<String, byte[]> loaded = new ConcurrentHashMap<>(Math.max(16, rows.size() * 2));
            for (VocabVector r : rows) {
                if (r.getWord() == null || r.getVec() == null || r.getVec().length == 0) {
                    continue;
                }
                loaded.put(r.getWord().toLowerCase(), r.getVec());
            }
            cache = loaded;
            LOG.info("vocab_vector loaded: {} rows in {} ms", loaded.size(), System.currentTimeMillis() - t0);
            return loaded;
        }
    }

    /** 按 word 取向量（int8，长度 dim）；没有则返回 null。 */
    public byte[] vectorOf(String word) {
        if (word == null) {
            return null;
        }
        return loadAll().get(word.trim().toLowerCase());
    }

    /** 所有词 -> 向量（供 /api/vocab/vectors 一次性下发）。 */
    public Map<String, byte[]> all() {
        return loadAll();
    }

    /** 下发用的 payload：{dim, scale, model, n, index:{word:slot}, data:<base64 int8 拼接>}。 */
    public VectorPayload payload() {
        Map<String, byte[]> all = loadAll();
        List<String> words = new ArrayList<>(all.size());
        ByteArrayOutputStream out = new ByteArrayOutputStream(all.size() * 384);
        int[] dim = {384};
        for (Map.Entry<String, byte[]> e : all.entrySet()) {
            words.add(e.getKey());
            out.write(e.getValue(), 0, e.getValue().length);
            dim[0] = e.getValue().length;
        }
        Map<String, Integer> index = new LinkedHashMap<>();
        for (int i = 0; i < words.size(); i++) {
            index.put(words.get(i), i);
        }
        return new VectorPayload(MODEL, dim[0], words.size(), SCALE,
                Base64.getEncoder().encodeToString(out.toByteArray()), index);
    }

    // ------------------------------------------------------------------ 写

    /**
     * 重算/补齐单条：meaning 有变化才 embed 一行并落库。失败只记日志，不抛。
     * @return true 表示写入了新向量
     */
    public boolean ensure(String word, String meaning) {
        if (word == null || word.isBlank()) {
            return false;
        }
        String w = word.trim().toLowerCase();
        String text = (meaning == null ? "" : meaning).trim();
        if (text.isEmpty()) {
            return false;
        }
        String hash = md5(text);
        // 已有且 hash 相同 → 跳过
        Map<String, byte[]> local = loadAll();
        if (local.containsKey(w)) {
            VocabVector cur = mapper.selectById(w);
            if (cur != null && hash.equals(cur.getMeaningHash())) {
                return false;
            }
        }
        float[] f = embedding.embed(text);
        if (f == null || f.length == 0) {
            LOG.warn("vocab_vector embed failed for '{}'", w);
            return false;
        }
        byte[] q = quantize(f);
        VocabVector row = new VocabVector();
        row.setWord(w);
        row.setDim(q.length);
        row.setModel(MODEL);
        row.setVec(q);
        row.setMeaningHash(hash);
        try {
            VocabVector exists = mapper.selectById(w);
            if (exists == null) {
                mapper.insert(row);
            } else {
                mapper.updateById(row);
            }
            local.put(w, q);
            return true;
        } catch (Exception e) {
            LOG.warn("vocab_vector save failed for '{}': {}", w, e.toString());
            return false;
        }
    }

    /**
     * 广播"某个词的向量已更新"：把新向量写进内存缓存（下次 /api/vocab/vectors 立刻可见），
     * 不等待任何 embed。用于 admin 改词后即时生效（配合 {@link #ensureAsync}）。
     */
    public void putLocal(String word, byte[] vec) {
        if (word == null || vec == null) {
            return;
        }
        loadAll().put(word.trim().toLowerCase(), vec);
    }

    /** 异步补齐单条向量（admin 改词/新增后调用；不阻塞请求线程）。 */
    @Async(AsyncConfig.DEFAULT_EXECUTOR)
    public void ensureAsync(String word, String meaning) {
        try {
            ensure(word, meaning);
        } catch (Exception e) {
            LOG.warn("vocab_vector ensureAsync failed for '{}': {}", word, e.toString());
        }
    }

    /**
     * 全量重算（后台，异步）：给所有词补齐/更新向量。
     * 只有 meaning 的 md5 变了才重新 embed → 日常几乎不动，首次 bootstrap 会跑全量。
     */
    @Async(AsyncConfig.HEAVY_EXECUTOR)
    public void rebuildAsync() {
        if (!rebuilding.compareAndSet(false, true)) {
            LOG.info("vocab_vector rebuild already running; coalesced");
            return;
        }
        long t0 = System.currentTimeMillis();
        try {
            if (!embedding.ensureReady()) {
                LOG.warn("vocab_vector rebuild skipped: embedding unavailable ({})", embedding.getInitError());
                return;
            }
            List<VocabWord> words = wordMapper.selectList(new LambdaQueryWrapper<>());
            Map<String, VocabVector> existing = new ConcurrentHashMap<>();
            for (VocabVector v : mapper.selectList(new LambdaQueryWrapper<>())) {
                existing.put(v.getWord().toLowerCase(), v);
            }
            int ok = 0, skip = 0, fail = 0;
            for (VocabWord w : words) {
                if (w.getWord() == null || w.getWord().isBlank()) {
                    continue;
                }
                String key = w.getWord().trim().toLowerCase();
                String text = w.getMeaning() == null ? "" : w.getMeaning().trim();
                if (text.isEmpty()) {
                    skip++;
                    continue;
                }
                String hash = md5(text);
                VocabVector cur = existing.get(key);
                if (cur != null && hash.equals(cur.getMeaningHash())
                        && cur.getVec() != null && cur.getVec().length == cur.getDim()) {
                    skip++;
                    continue;
                }
                float[] f = embedding.embed(text);
                if (f == null || f.length == 0) {
                    fail++;
                    continue;
                }
                byte[] q = quantize(f);
                VocabVector row = new VocabVector();
                row.setWord(key);
                row.setDim(q.length);
                row.setModel(MODEL);
                row.setVec(q);
                row.setMeaningHash(hash);
                try {
                    if (cur == null) {
                        mapper.insert(row);
                    } else {
                        mapper.updateById(row);
                    }
                    existing.put(key, row);
                    ok++;
                } catch (Exception e) {
                    fail++;
                    LOG.warn("vocab_vector save failed for '{}': {}", key, e.toString());
                }
            }
            // 内存缓存整体重建（避免逐条 put 时的并发读）
            Map<String, byte[]> fresh = new ConcurrentHashMap<>();
            for (Map.Entry<String, VocabVector> e : existing.entrySet()) {
                VocabVector v = e.getValue();
                if (v.getVec() != null && v.getVec().length > 0) {
                    fresh.put(e.getKey(), v.getVec());
                }
            }
            cache = fresh;
            LOG.info("vocab_vector rebuild done: {} written, {} skipped, {} failed, {} total vectors, {} ms",
                    ok, skip, fail, fresh.size(), System.currentTimeMillis() - t0);
        } catch (Exception e) {
            LOG.warn("vocab_vector rebuild error: {}", e.toString(), e);
        } finally {
            rebuilding.set(false);
        }
    }

    // ------------------------------------------------------------------ 工具

    /** float[384] → int8 x127（-127..127）。 */
    private static byte[] quantize(float[] f) {
        byte[] out = new byte[f.length];
        for (int i = 0; i < f.length; i++) {
            int q = Math.round(f[i] * SCALE);
            if (q > 127) {
                q = 127;
            }
            if (q < -127) {
                q = -127;
            }
            out[i] = (byte) q;
        }
        return out;
    }

    private static String md5(String s) {
        try {
            MessageDigest md = MessageDigest.getInstance("MD5");
            byte[] d = md.digest(s.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(d.length * 2);
            for (byte b : d) {
                sb.append(Character.forDigit((b >> 4) & 0xF, 16)).append(Character.forDigit(b & 0xF, 16));
            }
            return sb.toString();
        } catch (Exception e) {
            return Integer.toHexString(s.hashCode());
        }
    }

    /** 下发 payload（与原 vectors.js 的 VOCAB_VEC 结构保持同构：index 是 word->slot）。 */
    public static class VectorPayload {
        public String model;
        public int dim;
        public int n;
        public int scale;
        public String data;
        public Map<String, Integer> index;

        public VectorPayload(String model, int dim, int n, int scale, String data, Map<String, Integer> index) {
            this.model = model;
            this.dim = dim;
            this.n = n;
            this.scale = scale;
            this.data = data;
            this.index = index;
        }
    }
}
