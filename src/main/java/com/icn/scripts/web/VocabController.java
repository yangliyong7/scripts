package com.icn.scripts.web;

import com.icn.scripts.config.AppProperties;
import com.icn.scripts.vocab.AdminCat;
import com.icn.scripts.vocab.VocabAdminPage;
import com.icn.scripts.vocab.VocabAdminRow;
import com.icn.scripts.vocab.VocabCategory;
import com.icn.scripts.vocab.VocabService;
import com.icn.scripts.vocab.VocabWord;
import com.icn.scripts.vocab.VocabWordForm;
import com.icn.scripts.vocab.VocabVectorService;
import com.icn.scripts.vocab.VocabValidationGroups.Update;
import com.icn.scripts.web.response.ErrorResponse;
import com.icn.scripts.web.response.VocabPageResponse;
import com.icn.scripts.web.response.VocabSearchResponse;
import com.icn.scripts.web.response.VocabStatsResponse;
import java.util.List;
import java.util.stream.Collectors;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.FieldError;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.*;

/**
 * 词库 REST 接口（MySQL / MyBatis-Plus 数据源）。
 *
 * <pre>
 * GET /api/vocab/stats                 总数 + 分类统计
 * GET /api/vocab/all                   全量词表（裸数组，供 dashboard 一次性加载；【含停用行】以保 vectors.js 下标对齐）
 * GET /api/vocab/all-active            全量词表·仅启用（百科 / 拼写练习等纯展示页用，后端已过滤 disabled=1）
 * GET /api/vocab/cats                  分类元数据（裸数组，code/label/color/icon/order/count，每项含 subs 二级数组）
 * GET /api/vocab?offset=0&limit=50     分页（按 freq 降序）
 * GET /api/vocab/cat/{cat}             按一级分类（code 或中文名）
 * GET /api/vocab/sub/{sub}             按二级分类
 * GET /api/vocab/{word}                单词精确查询
 * GET /api/vocab/search?prefix=ab&limit=20  前缀搜索
 * GET /api/vocab/vectors              词义向量（替代 js/vectors.js；{model,dim,n,scale,data,index}）
 *
 * 词库后台（dashboard「词库管理」，增删改查）——需请求头 X-Admin-Token，见 app.vocab.admin-token：
 * GET    /api/vocab/admin/list         分页 + 搜索（含停用词）  ?q=&state=all|active|disabled&offset=&limit=
 * POST   /api/vocab/admin              新增（核心字段）
 * PUT    /api/vocab/admin/{id}         修改核心字段
 * POST   /api/vocab/admin/{id}/disabled 软删除/恢复（?disabled=true|false），不物理删行以保向量下标对齐
 * </pre>
 *
 * @author yangliyong
 */
@RestController
@RequestMapping("/api/vocab")
public class VocabController {

    private final VocabService service;
    private final VocabVectorService vectorService;
    private final AppProperties props;

    public VocabController(VocabService service, VocabVectorService vectorService, AppProperties props) {
        this.service = service;
        this.vectorService = vectorService;
        this.props = props;
    }

    /**
     * 词义向量（word -> int8 向量）。替代静态 js/vectors.js：
     * 结构与原 VOCAB_VEC 同构（{model,dim,n,scale,data(base64 int8),index(word->slot)}），
     * dashboard 的语义检索只是把数据来源从 <script src=vectors.js> 换成这个接口。
     */
    @GetMapping("/vectors")
    public VocabVectorService.VectorPayload vectors() {
        return vectorService.payload();
    }

    /**
     * 后台：全量补齐/重算向量（异步，立即返回）。日常不需要 —— admin 改释义时已按词增量重算；
     * 用于灾备恢复（vocab_vector 表被清空/换模型后重新灌一遍）。
     */
    @PostMapping("/admin/vectors/rebuild")
    public ResponseEntity<?> rebuildVectors(@RequestHeader(value = "X-Admin-Token", required = false) String token) {
        ResponseEntity<?> denied = guard(token);
        if (denied != null) {
            return denied;
        }
        vectorService.rebuildAsync();
        return ResponseEntity.accepted().body(java.util.Map.of("status", "rebuild started"));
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

    /** 显示专用「仅启用词」全量：百科 / 拼写练习页用，后端已过滤 disabled=1。
     *  dashboard 语义检索必须继续用 /all（全量、含停用行）以保 vectors.js 下标对齐，勿切到此接口。 */
    @GetMapping("/all-active")
    public List<VocabWord> allActive() {
        return service.listActive();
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

    // ================= 词库后台 CRUD（需 X-Admin-Token） =================

    @GetMapping("/admin/list")
    public ResponseEntity<?> adminList(@RequestHeader(value = "X-Admin-Token", required = false) String token,
                                       @RequestParam(required = false, defaultValue = "") String q,
                                       @RequestParam(required = false, defaultValue = "all") String state,
                                       @RequestParam(defaultValue = "0") int offset,
                                       @RequestParam(defaultValue = "50") int limit) {
        ResponseEntity<?> denied = guard(token);
        if (denied != null) {
            return denied;
        }
        VocabAdminPage page = service.listAdmin(q, state, offset, limit);
        return ResponseEntity.ok(page);
    }

    @GetMapping("/admin/cats")
    public ResponseEntity<?> adminCats(@RequestHeader(value = "X-Admin-Token", required = false) String token) {
        ResponseEntity<?> denied = guard(token);
        if (denied != null) {
            return denied;
        }
        List<AdminCat> cats = service.adminCats();
        return ResponseEntity.ok(cats);
    }

    @PutMapping("/admin/{id}")
    public ResponseEntity<?> adminUpdate(@RequestHeader(value = "X-Admin-Token", required = false) String token,
                                         @PathVariable long id,
                                         @Validated(Update.class) @RequestBody VocabWordForm form) {
        ResponseEntity<?> denied = guard(token);
        if (denied != null) {
            return denied;
        }
        try {
            return ResponseEntity.ok(service.update(id, form));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(ErrorResponse.builder().error(e.getMessage()).build());
        }
    }

    @PostMapping("/admin/{id}/disabled")
    public ResponseEntity<?> adminSetDisabled(@RequestHeader(value = "X-Admin-Token", required = false) String token,
                                              @PathVariable long id,
                                              @RequestParam(defaultValue = "true") boolean disabled) {
        ResponseEntity<?> denied = guard(token);
        if (denied != null) {
            return denied;
        }
        try {
            service.setDisabled(id, disabled);
            VocabAdminRow row = service.adminGet(id);
            return ResponseEntity.ok(row == null ? ErrorResponse.builder().error("not found").build() : row);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(ErrorResponse.builder().error(e.getMessage()).build());
        }
    }

    /** 参数校验失败（word/分类 为空等）→ 400，把各字段错误信息聚合成一句返回。 */
    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ErrorResponse> onInvalid(MethodArgumentNotValidException ex) {
        String msg = ex.getBindingResult().getFieldErrors().stream()
                .map(FieldError::getDefaultMessage)
                .distinct()
                .collect(Collectors.joining("；"));
        if (msg.isBlank()) {
            msg = "参数校验失败";
        }
        return ResponseEntity.badRequest().body(ErrorResponse.builder().error(msg).build());
    }

    /** 口令校验：未配置口令 → 403（后台关闭）；口令不符 → 401。通过返回 null。 */
    private ResponseEntity<?> guard(String token) {
        String expected = props.getVocab().getAdminToken();
        if (expected == null || expected.isBlank()) {
            return ResponseEntity.status(403)
                    .body(ErrorResponse.builder().error("后台未启用：请在 application.yml 配置 app.vocab.admin-token").build());
        }
        if (token == null || !expected.equals(token)) {
            return ResponseEntity.status(401)
                    .body(ErrorResponse.builder().error("口令无效").build());
        }
        return null;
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
