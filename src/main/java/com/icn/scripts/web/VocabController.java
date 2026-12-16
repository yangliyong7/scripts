package com.icn.scripts.web;

import com.icn.scripts.vocab.VocabService;
import com.icn.scripts.vocab.VocabWord;
import com.icn.scripts.web.response.ErrorResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 词库 REST 接口（MySQL / MyBatis-Plus 数据源）。
 *
 * <pre>
 * GET /api/vocab/stats                 总数 + 分类统计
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
    public Map<String, Object> stats() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("total", service.count());
        out.put("categories", service.categoryStats());
        return out;
    }

    @GetMapping
    public Map<String, Object> page(@RequestParam(defaultValue = "0") int offset,
                                    @RequestParam(defaultValue = "50") int limit) {
        return envelope(service.page(offset, limit), offset, limit);
    }

    @GetMapping("/cat/{cat}")
    public Map<String, Object> byCat(@PathVariable String cat,
                                     @RequestParam(defaultValue = "0") int offset,
                                     @RequestParam(defaultValue = "100") int limit) {
        return envelope(service.byCategory(cat, offset, limit), offset, limit);
    }

    @GetMapping("/sub/{sub}")
    public Map<String, Object> bySub(@PathVariable String sub,
                                     @RequestParam(defaultValue = "0") int offset,
                                     @RequestParam(defaultValue = "100") int limit) {
        return envelope(service.bySubCategory(sub, offset, limit), offset, limit);
    }

    @GetMapping("/search")
    public Map<String, Object> search(@RequestParam String prefix,
                                      @RequestParam(defaultValue = "20") int limit) {
        List<VocabWord> rows = service.search(prefix, limit);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("items", rows);
        out.put("count", rows.size());
        return out;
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

    private static Map<String, Object> envelope(List<VocabWord> rows, int offset, int limit) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("total", rows.size());
        out.put("offset", offset);
        out.put("limit", limit);
        out.put("items", rows);
        return out;
    }
}
