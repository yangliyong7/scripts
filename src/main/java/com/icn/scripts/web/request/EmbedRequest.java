package com.icn.scripts.web.request;

import lombok.Data;

/**
 * Request body for {@code POST /embed}. The browser sends a free-text query and the backend
 * returns its MiniLM sentence embedding; only the query needs embedding (word vectors live in
 * the frontend's precomputed word vectors from /api/vocab/vectors).
 *
 * @author yangliyong
 */
@Data
public class EmbedRequest {
    /** Sentence / phrase to embed. */
    private String text;
}
