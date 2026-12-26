package com.icn.scripts.web.response;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/** Response body for {@code GET /health}: {@code {"ok":true}}.
 *
 * @author yangliyong
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class HealthResponse {
    private boolean ok;
}
