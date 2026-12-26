package com.icn.scripts.web.response;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Generic error envelope returned in place of a successful payload when a request cannot be
 * served (bad input, model unavailable, inference failure). Serialized as {@code {"error":"..."}}
 * so existing frontend code that inspects a top-level {@code error} field keeps working.
 *
 * @author yangliyong
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ErrorResponse {
    /** Human-readable error message. */
    private String error;
}
