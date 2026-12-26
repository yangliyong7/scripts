package com.icn.scripts.vocab;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.icn.scripts.web.response.VocabCategoryStat;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 词库查询服务（MySQL / MyBatis-Plus）。
 *
 * <p>替代原先「把 8000 词条打进 data.js 再整包下发」的做法：MySQL 词库为唯一数据源，
 * 现在浏览器按需从这里取数据（分页、按分类、按词查），不再依赖打包的 data.js。
 */
@Service
public class VocabService {

    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(VocabService.class);
    /** 向量重算进行中：同一时刻只允许一个（避免连续新增把机器打满/互相覆盖 vectors.js）。 */
    private static final java.util.concurrent.atomic.AtomicBoolean VEC_REBUILDING =
            new java.util.concurrent.atomic.AtomicBoolean(false);

    private final VocabWordMapper mapper;
    private final VocabCategoryMapper categoryMapper;
    private final VocabSubcategoryMapper subcategoryMapper;

    public VocabService(VocabWordMapper mapper, VocabCategoryMapper categoryMapper,
                        VocabSubcategoryMapper subcategoryMapper) {
        this.mapper = mapper;
        this.categoryMapper = categoryMapper;
        this.subcategoryMapper = subcategoryMapper;
    }

    /**
     * 分类元数据（code/label/color/icon/order + 实时 count），按 sort_order 升序。
     * 每个一级带上其 subs（二级分类，来自 vocab_subcategory，按 sort_order 升序）。
     * count 由 vocab_word 按 cat / (cat+sub) 实时聚合填充，不取表里的静态值，避免漂移。
     */
    public List<VocabCategory> listCategories() {
        LambdaQueryWrapper<VocabCategory> q = new LambdaQueryWrapper<>();
        q.orderByAsc(VocabCategory::getSortOrder);
        List<VocabCategory> cats = categoryMapper.selectList(q);

        Map<String, Long> catCounts = new LinkedHashMap<>();
        for (VocabCategoryStat s : categoryStats()) {
            catCounts.put(s.getCode(), s.getCount());
        }

        LambdaQueryWrapper<VocabSubcategory> sq = new LambdaQueryWrapper<>();
        sq.orderByAsc(VocabSubcategory::getCatCode).orderByAsc(VocabSubcategory::getSortOrder);
        List<VocabSubcategory> allSubs = subcategoryMapper.selectList(sq);
        Map<String, Long> subCounts = subCategoryCounts();
        Map<String, List<VocabSubcategory>> subsByCat = new LinkedHashMap<>();
        for (VocabSubcategory sub : allSubs) {
            Long n = subCounts.get(sub.getCatCode() + "|" + sub.getCode());
            sub.setCount(n == null ? 0L : n);
            subsByCat.computeIfAbsent(sub.getCatCode(), k -> new ArrayList<>()).add(sub);
        }

        for (VocabCategory c : cats) {
            Long n = catCounts.get(c.getCode());
            c.setCount(n == null ? 0L : n);
            c.setSubs(subsByCat.getOrDefault(c.getCode(), new ArrayList<>()));
        }
        return cats;
    }

    /** 二级分类词条数：按 vocab_word 的 (cat, sub) 组合聚合，key = 'cat|sub'。仅统计启用词。 */
    private Map<String, Long> subCategoryCounts() {
        List<VocabWord> all = mapper.selectList(new LambdaQueryWrapper<VocabWord>()
                .select(VocabWord::getCat, VocabWord::getSub)
                .eq(VocabWord::getDisabled, 0));
        Map<String, Long> counts = new LinkedHashMap<>();
        for (VocabWord w : all) {
            if (w.getCat() == null || w.getSub() == null || w.getSub().isEmpty()) {
                continue;
            }
            counts.merge(w.getCat() + "|" + w.getSub(), 1L, Long::sum);
        }
        return counts;
    }

    /** 总数（仅启用词，停用词不计入对外展示口径）。 */
    public long count() {
        return mapper.selectCount(new LambdaQueryWrapper<VocabWord>().eq(VocabWord::getDisabled, 0));
    }

    /** 全量词表（供 dashboard / 各页面一次性加载，替代旧的 data.js 整包）。
     *  必须按 id 升序：id 即首次入库时按词表顺序落下的行序，与 vectors.js 的下标对齐一致，
     *  换成按词/word 排序会导致语义向量错位。
     *  注意：这里【包含】停用词（disabled=1）——向量下标对齐依赖完整行序，前端各展示页自行按
     *  disabled 过滤，绝不能在此处 WHERE disabled=0，否则停用一行、其后所有词向量集体错位。 */
    public List<VocabWord> listAll() {
        LambdaQueryWrapper<VocabWord> q = new LambdaQueryWrapper<>();
        q.orderByAsc(VocabWord::getId);
        return mapper.selectList(q);
    }

    /** 显示专用「仅启用词」全量列表：百科 / 拼写练习页用，不参与 vectors.js 下标对齐。
     *  与 listAll 的区别是 WHERE disabled=0 且按 word 字母序（不区分大小写）排序——
     *  展示页本来就是按字母浏览的，这里排序不影响任何向量下标（向量只认 listAll 的 id 序）。
     *  dashboard 的语义检索必须继续用 listAll（全量、id 序）以保证向量下标不错位。 */
    public List<VocabWord> listActive() {
        LambdaQueryWrapper<VocabWord> q = new LambdaQueryWrapper<>();
        q.eq(VocabWord::getDisabled, 0).orderByAsc(VocabWord::getWord);
        return mapper.selectList(q);
    }

    /** 分页列表（offset/limit 风格，按 freq 降序 + word 升序保证稳定；仅启用词）。 */
    public List<VocabWord> page(int offset, int limit) {
        LambdaQueryWrapper<VocabWord> q = new LambdaQueryWrapper<>();
        q.eq(VocabWord::getDisabled, 0)
                .orderByDesc(VocabWord::getFreq).orderByAsc(VocabWord::getWord)
                .last("LIMIT " + Math.max(0, offset) + "," + Math.max(0, Math.min(limit, 2000)));
        return mapper.selectList(q);
    }

    /** 按一级分类（cat code 或中文 label 都认）查询。 */
    public List<VocabWord> byCategory(String cat, int offset, int limit) {
        LambdaQueryWrapper<VocabWord> q = new LambdaQueryWrapper<>();
        q.eq(VocabWord::getDisabled, 0)
                .and(w -> w.eq(VocabWord::getCat, cat).or().eq(VocabWord::getCatLabel, cat))
                .orderByDesc(VocabWord::getFreq).orderByAsc(VocabWord::getWord)
                .last("LIMIT " + Math.max(0, offset) + "," + Math.max(0, Math.min(limit, 2000)));
        return mapper.selectList(q);
    }

    /** 按二级分类（sub code 或 subLabel）查询。 */
    public List<VocabWord> bySubCategory(String sub, int offset, int limit) {
        LambdaQueryWrapper<VocabWord> q = new LambdaQueryWrapper<>();
        q.eq(VocabWord::getDisabled, 0)
                .and(w -> w.eq(VocabWord::getSub, sub).or().eq(VocabWord::getSubLabel, sub))
                .orderByDesc(VocabWord::getFreq).orderByAsc(VocabWord::getWord)
                .last("LIMIT " + Math.max(0, offset) + "," + Math.max(0, Math.min(limit, 2000)));
        return mapper.selectList(q);
    }

    /** 按单词精确查询（仅启用词），找不到返回 null。 */
    public VocabWord byWord(String word) {
        LambdaQueryWrapper<VocabWord> q = new LambdaQueryWrapper<>();
        q.eq(VocabWord::getWord, word).eq(VocabWord::getDisabled, 0).last("LIMIT 1");
        return mapper.selectOne(q);
    }

    /** 前缀/模糊搜索（limit 上限 200；仅启用词）。 */
    public List<VocabWord> search(String prefix, int limit) {
        LambdaQueryWrapper<VocabWord> q = new LambdaQueryWrapper<>();
        q.eq(VocabWord::getDisabled, 0)
                .likeRight(VocabWord::getWord, prefix)
                .orderByAsc(VocabWord::getWord)
                .last("LIMIT " + Math.max(0, Math.min(limit, 200)));
        return mapper.selectList(q);
    }

    /** 分类统计（按 cat code 聚合）：返回 code / label / count。仅统计启用词。 */
    public List<VocabCategoryStat> categoryStats() {
        List<VocabWord> all = mapper.selectList(new LambdaQueryWrapper<VocabWord>()
                .select(VocabWord::getCat, VocabWord::getCatLabel)
                .eq(VocabWord::getDisabled, 0));
        Map<String, VocabCategoryStat> byCat = new LinkedHashMap<>();
        for (VocabWord w : all) {
            VocabCategoryStat e = byCat.get(w.getCat());
            if (e == null) {
                e = VocabCategoryStat.builder()
                        .code(w.getCat())
                        .label(w.getCatLabel())
                        .count(0)
                        .build();
                byCat.put(w.getCat(), e);
            }
            e.setCount(e.getCount() + 1);
        }
        return new ArrayList<>(byCat.values());
    }

    // ================= 后台管理 CRUD（写库） =================
    // 删除 = 软删除（置 disabled），绝不物理删行：vocab_word 的 id 升序行序是 vectors.js
    // 语义向量下标对齐的依据，删一行会让其后所有词的向量整体错位，且无法靠「恢复」还原。

    /** 后台分页列表：可按词/释义模糊搜索；state=all|active|disabled；按 id 升序（含停用词）。 */
    public VocabAdminPage listAdmin(String q, String state, int offset, int limit) {
        int off = Math.max(0, offset);
        int lim = Math.max(1, Math.min(limit, 500));
        long total = mapper.selectCount(baseAdminQuery(q, state));
        List<VocabWord> rows = mapper.selectList(
                baseAdminQuery(q, state).orderByAsc(VocabWord::getId)
                        .last("LIMIT " + off + "," + lim));
        List<VocabAdminRow> items = new ArrayList<>(rows.size());
        for (VocabWord w : rows) {
            items.add(VocabAdminRow.of(w));
        }
        return new VocabAdminPage(total, items);
    }

    private LambdaQueryWrapper<VocabWord> baseAdminQuery(String q, String state) {
        LambdaQueryWrapper<VocabWord> w = new LambdaQueryWrapper<>();
        if ("active".equals(state)) {
            w.eq(VocabWord::getDisabled, 0);
        } else if ("disabled".equals(state)) {
            w.eq(VocabWord::getDisabled, 1);
        }
        if (q != null && !q.isBlank()) {
            String s = q.trim();
            w.and(x -> x.like(VocabWord::getWord, s).or().like(VocabWord::getMeaning, s));
        }
        return w;
    }

    /** 精确取一行（含停用），供后台编辑回填；找不到返回 null。 */
    public VocabAdminRow adminGet(long id) {
        VocabWord w = mapper.selectById(id);
        return w == null ? null : VocabAdminRow.of(w);
    }

    /**
     * 新增单词后重算 js/vectors.js（后台异步，不阻塞请求）。
     *
     * 为什么必须：vectors.js 的下标与 GET /api/vocab/all（ORDER BY id）一一对应。
     * 库里多一行而不重算 → 新增词之后的每个词向量都错位，语义搜索整片跑偏。
     *
     * 实现：起一个 detached 线程跑 tools/vocab/gen_vectors.js（读 localhost:8081 的 /all），
     * 用 VEC_REBUILDING 去重；失败只写日志（/tmp/scripts-app.log），不影响新增成功返回。
     * 需要本机有 node + tools/vocab/node_modules + 本地模型（/var/www/vocab/model）；缺了就跳过并警告。
     */
    private void scheduleVectorRebuild() {
        if (!VEC_REBUILDING.compareAndSet(false, true)) {
            log.warn("vectors rebuild already running; skip (a later add will rebuild again)");
            return;
        }
        Thread t = new Thread(() -> {
            try {
                java.nio.file.Path root = java.nio.file.Paths.get("").toAbsolutePath();
                java.nio.file.Path script = root.resolve("tools/vocab/gen_vectors.js");
                java.nio.file.Path nm = root.resolve("tools/vocab/node_modules");
                if (!java.nio.file.Files.isRegularFile(script) || !java.nio.file.Files.isDirectory(nm)) {
                    log.warn("vectors rebuild skipped: {} / node_modules not found", script);
                    return;
                }
                // sharp 的 libvips 需要显式 LD_LIBRARY_PATH（transformers 会顺带 require sharp）
                String lib = root.resolve("tools/vocab/node_modules/@img/sharp-libvips-linux-x64/lib").toString();
                // systemd 服务没有 nvm 的 PATH，node 必须用绝对路径（找不到就退回 "node"）
                String nodeBin = "node";
                for (String c : new String[]{"/root/.nvm/versions/node/v22.22.3/bin/node", "/usr/bin/node", "/usr/local/bin/node"}) {
                    if (java.nio.file.Files.isExecutable(java.nio.file.Paths.get(c))) { nodeBin = c; break; }
                }
                ProcessBuilder pb = new ProcessBuilder(nodeBin, "gen_vectors.js");
                pb.directory(root.resolve("tools/vocab").toFile());
                pb.environment().put("LD_LIBRARY_PATH", lib + (System.getenv("LD_LIBRARY_PATH") == null ? "" : ":" + System.getenv("LD_LIBRARY_PATH")));
                pb.environment().put("LOCAL_MODEL_PATH", "/var/www/vocab/model/");
                pb.redirectErrorStream(true);
                Process p = pb.start();
                StringBuilder out = new StringBuilder();
                try (java.io.BufferedReader r = new java.io.BufferedReader(new java.io.InputStreamReader(p.getInputStream()))) {
                    String line;
                    while ((line = r.readLine()) != null) {
                        if (out.length() < 4000) out.append(line).append('\n');
                    }
                }
                int code = p.waitFor();
                if (code == 0) {
                    log.info("vectors rebuild OK: {}", out.toString().trim().replace('\n', ' '));
                } else {
                    log.warn("vectors rebuild failed (exit {}): {}", code, out.toString().trim().replace('\n', ' '));
                }
            } catch (Exception ex) {
                log.warn("vectors rebuild error: {}", ex.toString());
            } finally {
                VEC_REBUILDING.set(false);
            }
        }, "vec-rebuild");
        t.setDaemon(true);
        t.start();
    }

    /** 新增：写核心字段 + 分类（按 id），其余留默认。word 去首尾空格、唯一（对齐 uk_word），重复抛 IllegalArgumentException。 */
    public VocabAdminRow create(VocabWordForm form) {
        String word = form.getWord() == null ? "" : form.getWord().trim();
        if (word.isEmpty()) {
            throw new IllegalArgumentException("单词不能为空");
        }
        VocabWord e = new VocabWord();
        e.setWord(word);
        e.setPhonetic(trim(form.getPhonetic()));
        e.setMeaning(trim(form.getMeaning()));
        e.setSentence(trim(form.getSentence()));
        e.setFreq(0);
        e.setMemo("");
        e.setC("");
        e.setDisabled(0);
        applyCategory(e, form.getCatId(), form.getSubId());
        try {
            mapper.insert(e);
        } catch (DuplicateKeyException dup) {
            throw new IllegalArgumentException("单词已存在：" + word);
        }
        // 新增行会让 /api/vocab/all 从 N 变 N+1，而 vectors.js 条数固定 —— 不重算就整体错位。
        // 这里异步触发一次向量重算（后台线程 + 文件锁，失败只记日志，不影响新增结果）。
        scheduleVectorRebuild();
        return VocabAdminRow.of(mapper.selectById(e.getId()));
    }

    /** 更新核心字段 + 分类（按 id；分类变了同步刷新一二级名称）。word 变更须重新过唯一约束。id 不存在抛 IllegalArgumentException。 */
    public VocabAdminRow update(long id, VocabWordForm form) {
        VocabWord cur = mapper.selectById(id);
        if (cur == null) {
            throw new IllegalArgumentException("记录不存在: " + id);
        }
        String word = form.getWord() == null ? "" : form.getWord().trim();
        if (word.isEmpty()) {
            throw new IllegalArgumentException("单词不能为空");
        }
        cur.setWord(word);
        cur.setPhonetic(trim(form.getPhonetic()));
        cur.setMeaning(trim(form.getMeaning()));
        cur.setSentence(trim(form.getSentence()));
        applyCategory(cur, form.getCatId(), form.getSubId());
        try {
            mapper.updateById(cur);
        } catch (DuplicateKeyException dup) {
            throw new IllegalArgumentException("单词已存在：" + word);
        }
        return VocabAdminRow.of(mapper.selectById(id));
    }

    /**
     * 用一级/二级分类主键 id 解析并回填 vocab_word 的冗余分类字段。
     * catId/subId 均为必填（null 或 0 直接拒绝，不再视为“清空该级”）；二级必须属于所选一级。
     * 分类一旦变化，cat_label/sub_label 随之同步刷新。
     */
    private void applyCategory(VocabWord word, Long catId, Long subId) {
        if (catId == null || catId <= 0) {
            throw new IllegalArgumentException("一级分类不能为空");
        }
        VocabCategory c = categoryMapper.selectById(catId);
        if (c == null) {
            throw new IllegalArgumentException("一级分类不存在: " + catId);
        }
        word.setCat(c.getCode());
        word.setCatLabel(c.getLabel());
        if (subId == null || subId <= 0) {
            throw new IllegalArgumentException("二级分类不能为空");
        }
        VocabSubcategory s = subcategoryMapper.selectById(subId);
        if (s == null) {
            throw new IllegalArgumentException("二级分类不存在: " + subId);
        }
        if (!c.getCode().equals(s.getCatCode())) {
            throw new IllegalArgumentException("二级分类不属于所选一级分类");
        }
        word.setSub(s.getCode());
        word.setSubLabel(s.getLabel());
    }

    /** 后台编辑表单用：一级 + 各自二级的下拉数据（含主键 id，供以 id 交互）。按 sort_order 升序。 */
    public List<AdminCat> adminCats() {
        LambdaQueryWrapper<VocabSubcategory> sq = new LambdaQueryWrapper<>();
        sq.orderByAsc(VocabSubcategory::getCatCode).orderByAsc(VocabSubcategory::getSortOrder);
        List<VocabSubcategory> allSubs = subcategoryMapper.selectList(sq);
        Map<String, List<AdminCat.AdminSub>> subsByCat = new LinkedHashMap<>();
        for (VocabSubcategory s : allSubs) {
            subsByCat.computeIfAbsent(s.getCatCode(), k -> new ArrayList<>())
                    .add(new AdminCat.AdminSub(s.getId(), s.getCode(), s.getLabel()));
        }
        LambdaQueryWrapper<VocabCategory> cq = new LambdaQueryWrapper<>();
        cq.orderByAsc(VocabCategory::getSortOrder);
        List<VocabCategory> cats = categoryMapper.selectList(cq);
        List<AdminCat> out = new ArrayList<>(cats.size());
        for (VocabCategory c : cats) {
            out.add(new AdminCat(c.getId(), c.getCode(), c.getLabel(),
                    subsByCat.getOrDefault(c.getCode(), new ArrayList<>())));
        }
        return out;
    }

    /** 软删除/恢复：置 disabled 标记，保留行，vectors.js 下标不受影响。 */
    public void setDisabled(long id, boolean disabled) {
        if (mapper.selectById(id) == null) {
            throw new IllegalArgumentException("记录不存在: " + id);
        }
        VocabWord upd = new VocabWord();
        upd.setId(id);
        upd.setDisabled(disabled ? 1 : 0);
        mapper.updateById(upd);
    }

    private static String trim(String s) {
        return s == null ? "" : s.trim();
    }
}
