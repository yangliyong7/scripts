package com.icn.scripts.vocab;

/**
 * Bean Validation 分组标记接口。目前只有「编辑」接口（PUT /api/vocab/admin/{id}）使用 Update 分组；
 * 保留分组是为了将来若某字段需要单独的校验规则时无需再改 DTO。
 *
 * @author yangliyong
 */
public final class VocabValidationGroups {

    private VocabValidationGroups() {
    }

    /** 编辑接口（PUT /api/vocab/admin/{id}）。 */
    public interface Update {
    }
}
