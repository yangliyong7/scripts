package com.icn.scripts.web.response;

import com.icn.scripts.vocab.VocabWord;
import java.util.List;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/** Response body for {@code GET /api/vocab/search?id=}: {@code {count, items}}.
 *
 * @author yangliyong
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class VocabSearchResponse {
    private int count;
    private List<VocabWord> items;
}
