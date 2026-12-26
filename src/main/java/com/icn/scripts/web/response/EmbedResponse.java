package com.icn.scripts.web.response;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Response body for {@code POST /embed}: the L2-normalized sentence vector and its dimension.
 *
 * @author yangliyong
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class EmbedResponse {
    /** 384-dim L2-normalized float vector. */
    private float[] vector;
    /** Vector dimension (redundant with vector.length, kept for the frontend's convenience). */
    private int dim;
}
