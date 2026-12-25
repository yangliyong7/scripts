package com.icn.scripts.web;

import com.icn.scripts.vocab.VocabCategory;
import com.icn.scripts.vocab.VocabService;
import com.icn.scripts.vocab.VocabWord;
import com.icn.scripts.web.response.ErrorResponse;
import com.icn.scripts.web.response.VocabPageResponse;
import com.icn.scripts.web.response.VocabSearchResponse;
import com.icn.scripts.web.response.VocabStatsResponse;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * 词库 REST 接口（MySQL / MyBatis-Plus 数据源）。
 *
 * <pre>
 * GET /api/vocab/stats                 总数 + 分类统计
 * GET /api/vocab/all                   全量词表（裸数组，供 dashboard 一次性加载）
 * GET /api/vocab/cats                  分类元数据（裸数组，code/label/color/icon/order/count，每项含 subs 二级数组）
 * GET /api/vocab?offset=0&limit=50     分页（按 freq 降序）
 * GET /api/vocab/cat/{cat}             按一级分类（code 或中文名）
 * GET /api/vocab/sub/{sub}             按二级分类
 * GET /api/vocab/{word}                单词精确查询
 * GET /api/vocab/search?prefix=ab&limit=20  前缀搜索
 * </pre>
 */
@RestController
@RequestMapping("/api/vocab")
public class VocabController {

    private final VocabService service;

    public VocabController(VocabService service) {
        this.service = service;
    }

    @GetMapping("/stats")
    public VocabStatsResponse stats() {
        return VocabStatsResponse.builder()
                .total(service.count())
                .categories(service.categoryStats())
                .build();
    }

    @GetMapping("/all")
    public List<VocabWord> all() {
        return service.listAll();
    }

    @GetMapping("/cats")
    public List<VocabCategory> cats() {
        return service.listCategories();
    }

    @GetMapping
    public VocabPageResponse page(@RequestParam(defaultValue = "0") int offset,
                                  @RequestParam(defaultValue = "50") int limit) {
        return envelope(service.page(offset, limit), offset, limit);
    }

    @GetMapping("/cat/{cat}")
    public VocabPageResponse byCat(@PathVariable String cat,
                                   @RequestParam(defaultValue = "0") int offset,
                                   @RequestParam(defaultValue = "100") int limit) {
        return envelope(service.byCategory(cat, offset, limit), offset, limit);
    }

    @GetMapping("/sub/{sub}")
    public VocabPageResponse bySub(@PathVariable String sub,
                                   @RequestParam(defaultValue = "0") int offset,
                                   @RequestParam(defaultValue = "100") int limit) {
        return envelope(service.bySubCategory(sub, offset, limit), offset, limit);
    }

    @GetMapping("/search")
    public VocabSearchResponse search(@RequestParam String prefix,
                                      @RequestParam(defaultValue = "20") int limit) {
        List<VocabWord> rows = service.search(prefix, limit);
        return VocabSearchResponse.builder().count(rows.size()).items(rows).build();
    }

    @GetMapping("/{word}")
    public ResponseEntity<?> byWord(@PathVariable String word) {
        VocabWord w = service.byWord(word);
        if (w == null) {
            return ResponseEntity.status(404)
                    .body(ErrorResponse.builder().error("word not found: " + word).build());
        }
        return ResponseEntity.ok(w);
    }

    private static VocabPageResponse envelope(List<VocabWord> rows, int offset, int limit) {
        return VocabPageResponse.builder()
                .total(rows.size())
                .offset(offset)
                .limit(limit)
                .items(rows)
                .build();
    }
}
