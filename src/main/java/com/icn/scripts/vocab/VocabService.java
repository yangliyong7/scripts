package com.icn.scripts.vocab;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.icn.scripts.web.response.VocabCategoryStat;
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

    /** 二级分类词条数：按 vocab_word 的 (cat, sub) 组合聚合，key = 'cat|sub'。 */
    private Map<String, Long> subCategoryCounts() {
        List<VocabWord> all = mapper.selectList(new LambdaQueryWrapper<VocabWord>()
                .select(VocabWord::getCat, VocabWord::getSub));
        Map<String, Long> counts = new LinkedHashMap<>();
        for (VocabWord w : all) {
            if (w.getCat() == null || w.getSub() == null || w.getSub().isEmpty()) {
                continue;
            }
            counts.merge(w.getCat() + "|" + w.getSub(), 1L, Long::sum);
        }
        return counts;
    }

    /** 总数。 */
    public long count() {
        return mapper.selectCount(null);
    }

    /** 全量词表（供 dashboard / 各页面一次性加载，替代旧的 data.js 整包）。
     *  必须按 id 升序：id 即首次入库时按词表顺序落下的行序，与 vectors.js 的下标对齐一致，
     *  换成按词/word 排序会导致语义向量错位。 */
    public List<VocabWord> listAll() {
        LambdaQueryWrapper<VocabWord> q = new LambdaQueryWrapper<>();
        q.orderByAsc(VocabWord::getId);
        return mapper.selectList(q);
    }

    /** 分页列表（offset/limit 风格，按 freq 降序 + word 升序保证稳定）。 */
    public List<VocabWord> page(int offset, int limit) {
        LambdaQueryWrapper<VocabWord> q = new LambdaQueryWrapper<>();
        q.orderByDesc(VocabWord::getFreq).orderByAsc(VocabWord::getWord)
                .last("LIMIT " + Math.max(0, offset) + "," + Math.max(0, Math.min(limit, 2000)));
        return mapper.selectList(q);
    }

    /** 按一级分类（cat code 或中文 label 都认）查询。 */
    public List<VocabWord> byCategory(String cat, int offset, int limit) {
        LambdaQueryWrapper<VocabWord> q = new LambdaQueryWrapper<>();
        q.and(w -> w.eq(VocabWord::getCat, cat).or().eq(VocabWord::getCatLabel, cat))
                .orderByDesc(VocabWord::getFreq).orderByAsc(VocabWord::getWord)
                .last("LIMIT " + Math.max(0, offset) + "," + Math.max(0, Math.min(limit, 2000)));
        return mapper.selectList(q);
    }

    /** 按二级分类（sub code 或 subLabel）查询。 */
    public List<VocabWord> bySubCategory(String sub, int offset, int limit) {
        LambdaQueryWrapper<VocabWord> q = new LambdaQueryWrapper<>();
        q.and(w -> w.eq(VocabWord::getSub, sub).or().eq(VocabWord::getSubLabel, sub))
                .orderByDesc(VocabWord::getFreq).orderByAsc(VocabWord::getWord)
                .last("LIMIT " + Math.max(0, offset) + "," + Math.max(0, Math.min(limit, 2000)));
        return mapper.selectList(q);
    }

    /** 按单词精确查询，找不到返回 null。 */
    public VocabWord byWord(String word) {
        LambdaQueryWrapper<VocabWord> q = new LambdaQueryWrapper<>();
        q.eq(VocabWord::getWord, word).last("LIMIT 1");
        return mapper.selectOne(q);
    }

    /** 前缀/模糊搜索（limit 上限 200）。 */
    public List<VocabWord> search(String prefix, int limit) {
        LambdaQueryWrapper<VocabWord> q = new LambdaQueryWrapper<>();
        q.likeRight(VocabWord::getWord, prefix)
                .orderByAsc(VocabWord::getWord)
                .last("LIMIT " + Math.max(0, Math.min(limit, 200)));
        return mapper.selectList(q);
    }

    /** 分类统计（按 cat code 聚合）：返回 code / label / count。 */
    public List<VocabCategoryStat> categoryStats() {
        List<VocabWord> all = mapper.selectList(new LambdaQueryWrapper<VocabWord>()
                .select(VocabWord::getCat, VocabWord::getCatLabel));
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
}
