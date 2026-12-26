package com.icn.scripts.web.response;

import com.icn.scripts.vocab.VocabWord;
import java.util.List;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/** Response body for the paged/queries vocab endpoints: {@code {total, offset, limit, items}}.
 *
 * @author yangliyong
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class VocabPageResponse {
    private int total;
    private int offset;
    private int limit;
    private List<VocabWord> items;
}
