package com.icn.scripts.vocab;

/**
 * Bean Validation 分组标记接口。用于区分「新增」与「编辑」两个接口各自的必填约束：
 * word / catId / subId 在两个接口都必须提供，因此多数约束同时挂在 Create 与 Update 上；
 * 保留分组是为了将来若某字段只在其中一个接口强制时无需再改 DTO。
 *
 * @author yangliyong
 */
public final class VocabValidationGroups {

    private VocabValidationGroups() {
    }

    /** 新增接口（POST /api/vocab/admin）。 */
    public interface Create {
    }

    /** 编辑接口（PUT /api/vocab/admin/{id}）。 */
    public interface Update {
    }
}
