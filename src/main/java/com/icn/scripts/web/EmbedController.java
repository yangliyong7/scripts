package com.icn.scripts.web;

import com.icn.scripts.embedding.EmbeddingService;
import com.icn.scripts.web.request.EmbedRequest;
import com.icn.scripts.web.response.EmbedResponse;
import com.icn.scripts.web.response.ErrorResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/**
 * Sentence-embedding endpoint that replaces the in-browser MiniLM model.
 * Accepts an {@link EmbedRequest} ({"text":"..."}) and returns an {@link EmbedResponse}
 * ({"vector":[...384 floats...],"dim":384}). The browser does the cosine ranking itself against
 * its precomputed word vectors (GET /api/vocab/vectors), so only the query needs to be embedded here
 * (one vector per request).
 * Errors return an {@link ErrorResponse} with the appropriate HTTP status.
 *
 * @author yangliyong
 */
@RestController
public class EmbedController {

    private static final Logger LOG = LoggerFactory.getLogger(EmbedController.class);

    private final EmbeddingService embedding;

    public EmbedController(EmbeddingService embedding) {
        this.embedding = embedding;
    }

    @PostMapping("/embed")
    public ResponseEntity<?> embed(@RequestBody(required = false) EmbedRequest request) {
        String text = request == null ? null : request.getText();
        if (text == null || text.isBlank()) {
            return ResponseEntity.badRequest().body(ErrorResponse.builder().error("missing 'text'").build());
        }
        if (!embedding.ensureReady()) {
            String err = embedding.getInitError() != null ? embedding.getInitError() : "embedding unavailable";
            return ResponseEntity.status(503).body(ErrorResponse.builder().error(err).build());
        }
        long t0 = System.currentTimeMillis();
        float[] vector = embedding.embed(text);
        if (vector == null) {
            return ResponseEntity.status(500).body(ErrorResponse.builder().error("embed failed").build());
        }
        LOG.info("embed '{}' -> dim {} ({} ms)",
                text.length() > 40 ? text.substring(0, 40) + "…" : text,
                vector.length, System.currentTimeMillis() - t0);
        return ResponseEntity.ok(EmbedResponse.builder().vector(vector).dim(vector.length).build());
    }
}
