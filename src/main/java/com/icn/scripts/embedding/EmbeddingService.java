package com.icn.scripts.embedding;

import ai.djl.huggingface.tokenizers.Encoding;
import ai.djl.huggingface.tokenizers.HuggingFaceTokenizer;
import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtSession;
import com.icn.scripts.config.AppProperties;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * Server-side sentence embeddings using the MiniLM ONNX model (Xenova/paraphrase-multilingual-
 * MiniLM-L12-v2, quantized) + the HuggingFace WordPiece tokenizer. This replaces the in-browser
 * transformers.js + 118MB model: the browser now asks POST /embed for a query vector and does the
 * cosine ranking itself against its precomputed vectors.js.
 *
 * Output matches transformers.js feature-extraction({pooling:'mean', normalize:true}):
 * mean-pool last_hidden_state over the attention mask, then L2-normalize to 384 dims.
 *
 * OrtSession + Tokenizer are thread-safe for run/encode; only lazy loading is guarded.
 */
@Service
public class EmbeddingService {

    private static final Logger log = LoggerFactory.getLogger(EmbeddingService.class);

    private final AppProperties props;
    private final Object loadLock = new Object();

    private OrtEnvironment env;
    private OrtSession session;
    private HuggingFaceTokenizer tokenizer;
    private Set<String> inputNames;
    private String outputName;
    private int dim = 384;
    private volatile boolean ready;
    private volatile String initError;

    public EmbeddingService(AppProperties props) {
        this.props = props;
    }

    private Path resolve(String p) {
        Path path = Paths.get(p);
        if (path.isAbsolute()) return path;
        return Paths.get(props.getContentRoot()).toAbsolutePath().normalize().resolve(p);
    }

    public boolean ensureReady() {
        if (ready) return true;
        if (!props.getEmbed().isEnabled()) return false;
        synchronized (loadLock) {
            if (ready) return true;
            if (initError != null) return false;
            try {
                Path model = resolve(props.getEmbed().getModelPath());
                Path tok = resolve(props.getEmbed().getTokenizerPath());
                if (!Files.isRegularFile(model)) { initError = "minilm model not found: " + model; log.error(initError); return false; }
                if (!Files.isRegularFile(tok)) { initError = "minilm tokenizer not found: " + tok; log.error(initError); return false; }

                long t0 = System.currentTimeMillis();
                env = OrtEnvironment.getEnvironment();

                Map<String, String> opts = new HashMap<>();
                if (props.getEmbed().getMaxLength() > 0) opts.put("maxLength", String.valueOf(props.getEmbed().getMaxLength()));
                tokenizer = HuggingFaceTokenizer.newInstance(tok, opts);

                session = env.createSession(model.toString());
                inputNames = session.getInputNames();
                outputName = pickOutput();
                ready = true;
                log.info("minilm embedding ready in {} ms (inputs={} output={})",
                        System.currentTimeMillis() - t0, inputNames, outputName);
                return true;
            } catch (Throwable e) {
                initError = "minilm init failed: " + e.getMessage();
                log.error(initError, e);
                return false;
            }
        }
    }

    private String pickOutput() {
        Set<String> outs = session.getOutputNames();
        for (String cand : new String[]{"last_hidden_state", "token_embeddings"}) {
            if (outs.contains(cand)) return cand;
        }
        return outs.iterator().next();
    }

    /** @return L2-normalized embedding (length 384) for the given text, or null on failure. */
    public float[] embed(String text) {
        if (text == null || text.isBlank()) return null;
        if (!ensureReady()) return null;
        try {
            Encoding enc = tokenizer.encode(text);
            long[] ids = enc.getIds();
            long[] mask = enc.getAttentionMask();
            int seq = ids.length;

            Map<String, OnnxTensor> inputs = new HashMap<>();
            inputs.put("input_ids", OnnxTensor.createTensor(env, new long[][]{ids}));
            if (inputNames.contains("attention_mask"))
                inputs.put("attention_mask", OnnxTensor.createTensor(env, new long[][]{mask}));
            if (inputNames.contains("token_type_ids"))
                inputs.put("token_type_ids", OnnxTensor.createTensor(env, new long[][]{enc.getTypeIds()}));

            float[] pooled = new float[dim];
            long kept = 0;
            try (OrtSession.Result result = session.run(inputs)) {
                float[][][] lhs = (float[][][]) result.get(outputName).get().getValue();
                float[][] tokens = lhs[0];
                for (int t = 0; t < seq && t < tokens.length; t++) {
                    if (mask[t] == 0) continue;
                    float[] vec = tokens[t];
                    if (vec.length < dim) continue;
                    for (int d = 0; d < dim; d++) pooled[d] += vec[d];
                    kept++;
                }
            }
            for (OnnxTensor ten : inputs.values()) ten.close();
            if (kept == 0) return null;
            for (int d = 0; d < dim; d++) pooled[d] /= kept;

            // L2 normalize to match feature-extraction(normalize:true)
            double norm = 0;
            for (int d = 0; d < dim; d++) norm += (double) pooled[d] * pooled[d];
            norm = Math.sqrt(norm);
            if (norm > 0) for (int d = 0; d < dim; d++) pooled[d] /= norm;
            return pooled;
        } catch (Throwable e) {
            log.error("embed failed for '{}': {}", text, e.getMessage());
            return null;
        }
    }

    public int getDim() { return dim; }
    public boolean isReady() { return ready; }
    public String getInitError() { return initError; }
}
