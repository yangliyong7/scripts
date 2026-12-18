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
 * <p>替代原先「把 8000 词条打进 data.js 再整包下发」的做法：现在浏览器按需从
 * 这里取数据（分页、按分类、按词查），data.js 仅保留给静态兜底。
 */
@Service
public class VocabService {

    private final VocabWordMapper mapper;

    public VocabService(VocabWordMapper mapper) {
        this.mapper = mapper;
    }

    /** 总数。 */
    public long count() {
        return mapper.selectCount(null);
    }

    /** 全量词表（供 dashboard 一次性加载，替代 data.js 整包）。
     *  必须按 id 升序：id 即当初按 data.js 顺序插入的行序，与 vectors.js 的下标对齐一致，
     *  换成分词/word 排序会导致语义向量错位。 */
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
