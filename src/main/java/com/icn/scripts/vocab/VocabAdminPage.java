package com.icn.scripts.vocab;

import java.util.List;

/** 后台管理分页结果：命中总数 + 当前页行。
 *
 * @author yangliyong
 */
public record VocabAdminPage(long total, List<VocabAdminRow> items) {
}
