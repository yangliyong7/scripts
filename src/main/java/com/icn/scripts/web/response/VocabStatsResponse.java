package com.icn.scripts.web.response;

import java.util.List;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/** Response body for {@code GET /api/vocab/stats}.
 *
 * @author yangliyong
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class VocabStatsResponse {
    private long total;
    private List<VocabCategoryStat> categories;
}
