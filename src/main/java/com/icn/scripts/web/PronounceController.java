package com.icn.scripts.web;

import com.icn.scripts.config.AppProperties;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 单词/例句发音：代理有道词典真人发音，替代浏览器 {@code speechSynthesis}（不同机器音色不一致）。
 *
 * <pre>
 * GET /api/pronounce/{word}?type=2   返回 audio/mpeg（type=2 美音 / type=1 英音）
 * </pre>
 *
 * 有道的 dictvoice 端点不校验签名，直接按文本返回 mp3。后端顺手做一层内存缓存
 * （最近 3000 条）避免同一文本反复回源，并对浏览器返回缓存头。
 *
 * 例句兜底：有道对完整句子经常返回 500（"returned null audio"），此时把句子切成
 * 能单独取回 mp3 的小段（标点/连词/贪心最长前缀，逐级回落到单词）。
 * 1) /api/pronounce/{word} 会把多段字节拼成一个文件返回（给需要单文件的场景）；
 * 2) /api/pronounce/parts?text=... 返回分段 URL 数组，前端用 Audio 依次播放 ——
 *    有道各段采样率/声道不固定（44.1k 立体声 vs 48k 单声道），拼在一起的文件
 *    Chromium 解码到段边界会 err3，逐段播放则完全正常。
 */
@RestController
public class PronounceController {

    private static final Logger log = LoggerFactory.getLogger(PronounceController.class);

    /** 有道的固定发音地址（不带签名，实测可用）。 */
    private static final String DICT_VOICE = "https://dict.youdao.com/dictvoice?audio=";

    /** 内存缓存上限：文本条数（按近似 LRU，到达上限整体清空，简单够用）。 */
    private static final int CACHE_MAX = 3000;

    /** 单个请求允许的最大文本长度。 */
    private static final int MAX_LEN = 200;

    /** 例句拼接时最多回源次数（防爆）。 */
    private static final int MAX_FRAGMENTS = 40;

    private final HttpClient client;
    private final Map<String, byte[]> cache = new ConcurrentHashMap<>();

    public PronounceController(AppProperties props) {
        this.client = HttpClient.newBuilder()
                .followRedirects(HttpClient.Redirect.NORMAL)
                .connectTimeout(Duration.ofMillis(props.getProxy().getConnectTimeoutMs()))
                .build();
    }

    @GetMapping("/api/pronounce/{word}")
    public ResponseEntity<?> pronounce(@PathVariable String word,
                                       @RequestParam(value = "type", defaultValue = "2") int type) {
        String w = word == null ? "" : word.trim();
        if (w.isEmpty() || w.length() > MAX_LEN || w.contains("/") || w.indexOf('\n') >= 0) {
            return ResponseEntity.badRequest()
                    .contentType(MediaType.APPLICATION_JSON)
                    .body("{\"error\":\"bad word\"}");
        }
        int t = (type == 1) ? 1 : 2;

        byte[] audio = resolve(w, t);
        if (audio == null) {
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body("{\"error\":\"pronounce upstream failed\"}");
        }

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType("audio/mpeg"));
        headers.setCacheControl(CacheControl.maxAge(Duration.ofDays(30)).cachePublic());
        headers.set(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "*");
        return new ResponseEntity<>(audio, headers, HttpStatus.OK);
    }

    /**
     * 例句朗读分段：有道对整句常返回 500，这里把句子拆成若干「能拿到 mp3 的小段」，
     * 返回 JSON 数组（每项是一个 /api/pronounce/... 路径），前端用 Audio 依次播放。
     * 之所以不把 mp3 字节拼在一起：有道各段采样率/声道模式不固定（44.1k 立体声 vs
     * 48k 单声道），拼吉后 Chromium 解码到段边界会 err3 中断，ffmpeg 能忍但浏览器不能。
     */
    @GetMapping("/api/pronounce/parts")
    public ResponseEntity<?> parts(@RequestParam("text") String text,
                                   @RequestParam(value = "type", defaultValue = "2") int type) {
        String t0 = text == null ? "" : text.trim();
        if (t0.isEmpty() || t0.length() > MAX_LEN || t0.indexOf('\n') >= 0) {
            return ResponseEntity.badRequest()
                    .contentType(MediaType.APPLICATION_JSON)
                    .body("{\"error\":\"bad text\"}");
        }
        int t = (type == 1) ? 1 : 2;

        List<String> out = new ArrayList<>();
        // 逐片收集：每个片段必须是「服务端能直连拿到单段 mp3」的最小单元，
        // 前端依次播放（不跨段合并字节，避免采样率/声道不一致导致 err3）。
        for (String frag : splitSentence(t0)) {
            List<String> sub = collectFragments(frag.trim(), t);
            for (String u : sub) {
                if (out.size() >= MAX_FRAGMENTS) break;
                out.add(u);
            }
            if (out.size() >= MAX_FRAGMENTS) break;
        }
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_JSON)
                .header(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "*")
                .body(out);
    }

    private String buildUrl(String text, int type) {
        return "/api/pronounce/" + URLEncoder.encode(text, StandardCharsets.UTF_8) + "?type=" + type;
    }

    /** 收集一个片段能拆出的最短可播放集合（逐级回落到 2 词 / 单词）。 */
    private List<String> collectFragments(String frag, int type) {
        List<String> out = new ArrayList<>();
        if (frag.isEmpty()) return out;
        if (fetchFromYoudao(frag, type) != null) {
            out.add(buildUrl(frag, type));
            return out;
        }
        String[] ws = frag.split("\\s+");
        if (ws.length <= 1) return out;
        int i = 0;
        int guard = 0;
        while (i < ws.length && out.size() < MAX_FRAGMENTS && guard++ < MAX_FRAGMENTS * 4) {
            int take = ws.length - i;
            String hit = null;
            for (; take >= 1; take--) {
                String cand = String.join(" ", java.util.Arrays.copyOfRange(ws, i, i + take));
                if (fetchFromYoudao(cand, type) != null) {
                    hit = cand;
                    break;
                }
            }
            if (hit != null) {
                out.add(buildUrl(hit, type));
                i += take;
            } else {
                i++;
            }
        }
        return out;
    }

    /**
     * 解析要朗读的文本：先查缓存 → 整句直连 → 失败则切块拼接 → 仍失败则逐词兜底。
     * 结果整体进缓存（key 带 type，避免英/美音串味）。
     */
    private byte[] resolve(String text, int type) {
        String key = (type == 1 ? "uk:" : "us:") + text.toLowerCase();
        byte[] hit = cache.get(key);
        if (hit != null) {
            return hit;
        }

        byte[] raw = fetchFromYoudao(text, type);
        if (raw != null) {
            byte[] audio = stripId3(raw);
            putCache(key, audio);
            return audio;
        }

        byte[] fb = fetchByFragments(text, type);
        byte[] frag = stripId3(fb);
        if (frag != null) {
            putCache(key, frag);
        }
        return frag;
    }

    private void putCache(String key, byte[] audio) {
        if (cache.size() >= CACHE_MAX) cache.clear();
        cache.put(key, audio);
    }

    /**
     * 把拿不到的整句拆成片段：按标点、连词切开，片段再逐级回落到更短的片段，
     * 最后落到单词。只拼接成功的片段。
     */
    private byte[] fetchByFragments(String text, int type) {
        List<String> fragments = splitSentence(text);
        if (fragments.size() <= 1) {
            // 没有标点可切（或本来就一个片段）：直接交给片段级贪心拆分
            return fetchFragment(text, type);
        }
        List<byte[]> parts = new ArrayList<>();
        for (String frag : fragments) {
            if (parts.size() >= MAX_FRAGMENTS) break;
            byte[] a = fetchFragment(frag, type);
            if (a != null) parts.add(a);
        }
        if (parts.isEmpty()) return null;

        return concat(parts);
    }

    /** 片段 → 直连；失败则进一步拆短；再失败就逐词。 */
    private byte[] fetchFragment(String frag, int type) {
        String f = frag.trim();
        if (f.isEmpty()) return null;

        byte[] a = fetchFromYoudao(f, type);
        if (a != null) return a;

        String[] ws = f.split("\\s+");
        if (ws.length <= 1) return null; // 单词也拿不到，放弃

        // 贪心最长匹配：从当前位置尽量取最长的、能拿到的前缀片段，
        // 拿不到就缩短；最后退到单词。这样既减少碎片又尽量连贯。
        List<byte[]> parts = new ArrayList<>();
        int i = 0;
        int guard = 0;
        while (i < ws.length && parts.size() < MAX_FRAGMENTS && guard++ < MAX_FRAGMENTS * 4) {
            byte[] got = null;
            int take = ws.length - i;
            for (; take >= 1; take--) {
                String cand = String.join(" ", java.util.Arrays.copyOfRange(ws, i, i + take));
                byte[] p = fetchFromYoudao(cand, type);
                if (p != null) {
                    got = p;
                    break;
                }
            }
            if (got != null) {
                parts.add(got);
                i += take;
            } else {
                i++; // 连单词都拿不到，跳过
            }
        }
        return parts.isEmpty() ? null : concat(parts);
    }

    /** 按标点与常见连词把句子切成较短的片段（保持原文顺序）。 */
    private static List<String> splitSentence(String text) {
        List<String> out = new ArrayList<>();
        // 先按标点切
        for (String seg : splitByPunctuation(text)) {
            // 对没有标点的长段，再按连词前后切
            String[] parts = seg.split("(?i)\\s+(?=(?:and|but|or|so|because|when|while|if|that|which|who|where)\\b)");
            for (String p : parts) {
                String t = p.trim();
                if (!t.isEmpty()) out.add(t);
            }
        }
        return out;
    }

    private static List<String> splitByPunctuation(String text) {
        List<String> out = new ArrayList<>();
        String[] parts = text.split("[,;:.!?\\u2014\\u2013]");
        for (String p : parts) {
            String t = p.trim();
            if (!t.isEmpty()) out.add(t);
        }
        return out;
    }

    private static byte[] concat(List<byte[]> parts) {
        // 有道 dictvoice 的 mp3 带 ID3v2.3/2.4 头（版本、是否有 footer 每次不同），
        // 各段直接拼会夹着 ID3 头导致解码器 err3；先逐段剥头再拼接。
        // 注意不能动尾部 0（那是最后一帧的合法内容），否则帧失步。
        int total = 0;
        List<byte[]> cleaned = new ArrayList<>();
        for (byte[] p : parts) {
            byte[] c = stripAllId3(p);
            if (c.length == 0) continue;
            cleaned.add(c);
            total += c.length;
        }
        byte[] out = new byte[total];
        int off = 0;
        for (byte[] p : cleaned) {
            System.arraycopy(p, 0, out, off, p.length);
            off += p.length;
        }
        return out;
    }

    /** 反复剥掉文件开头的所有 ID3v2 头（兼容 2.3 / 2.4，含 footer）。 */
    private static byte[] stripAllId3(byte[] a) {
        byte[] cur = a;
        for (int i = 0; i < 4; i++) {
            byte[] next = stripId3(cur);
            if (next.length == cur.length) break;
            cur = next;
        }
        return cur;
    }

    /**
     * 去掉 mp3 的 ID3v2 头（"ID3" + 版本 + 标志 + 4 字节 synchsafe 长度），
     * 否则每段各带一个头，拼接后解码器会报 "Header missing" / err3。
     */
    private static byte[] stripId3(byte[] a) {
        if (a == null || a.length < 10) return a == null ? new byte[0] : a;
        int start = 0;
        if (a[0] == 'I' && a[1] == 'D' && a[2] == '3') {
            int size = ((a[6] & 0x7f) << 21) | ((a[7] & 0x7f) << 14)
                    | ((a[8] & 0x7f) << 7) | (a[9] & 0x7f);
            start = 10 + size;
            if (a.length > 10 && (a[5] & 0x10) != 0) {
                start += 10; // footer 存在
            }
        }
        if (start <= 0 || start >= a.length) return a;

        // 注意：不能去掉尾部 0 —— 那是最后一帧的合法数据（padding/ID3v1 区），
        // 去掉后帧数不完整，拼接后会失步。
        byte[] out = new byte[a.length - start];
        System.arraycopy(a, start, out, 0, out.length);
        return out;
    }

    private byte[] fetchFromYoudao(String text, int type) {
        try {
            String url = DICT_VOICE + URLEncoder.encode(text, StandardCharsets.UTF_8) + "&type=" + type;
            HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                    .GET()
                    .timeout(Duration.ofSeconds(15))
                    .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                            + "(KHTML, like Gecko) Chrome/125.0 Safari/537.36")
                    .header("Accept", "*/*")
                    .build();
            HttpResponse<byte[]> resp = client.send(req, HttpResponse.BodyHandlers.ofByteArray());
            if (resp.statusCode() != 200 || resp.body() == null || resp.body().length < 256) {
                log.debug("pronounce upstream {} for '{}' ({} bytes)", resp.statusCode(), text,
                        resp.body() == null ? 0 : resp.body().length);
                return null;
            }
            return resp.body();
        } catch (IOException | InterruptedException e) {
            if (e instanceof InterruptedException) Thread.currentThread().interrupt();
            log.debug("pronounce fetch failed for '{}': {}", text, e.toString());
            return null;
        }
    }
}
