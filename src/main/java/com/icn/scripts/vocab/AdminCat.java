package com.icn.scripts.vocab;

import java.util.List;

/** 后台编辑表单用的分类选项：暴露主键 id（供前端以 id 交互），及其下属二级分类。
 *
 * @author yangliyong
 */
public record AdminCat(Long id, String code, String label, List<AdminSub> subs) {

    /** 二级分类选项：id + code + label。 */
    public record AdminSub(Long id, String code, String label) {
    }
}
