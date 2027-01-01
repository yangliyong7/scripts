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
 * cosine ranking itself against the precomputed vectors served by /api/vocab/vectors.
 *
 * Output matches transformers.js feature-extraction({pooling:'mean', normalize:true}):
 * mean-pool last_hidden_state over the attention mask, then L2-normalize to 384 dims.
 *
 * OrtSession + Tokenizer are thread-safe for run/encode; only lazy loading is guarded.
 *
 * @author yangliyong
 */
@Service
public class EmbeddingService {

    private static final Logger LOG = LoggerFactory.getLogger(EmbeddingService.class);

    /** ONNX 输入名（MiniLM 标准三件套）。 */
    private static final String INPUT_IDS = "input_ids";
    private static final String INPUT_ATTENTION_MASK = "attention_mask";
    private static final String INPUT_TOKEN_TYPE_IDS = "token_type_ids";
    /** tokenizer 选项 key。 */
    private static final String OPT_MAX_LENGTH = "maxLength";
    /** MiniLM-L12 的词向量维度。 */
    private static final int DEFAULT_DIM = 384;

    private final AppProperties props;
    private final Object loadLock = new Object();

    private OrtEnvironment env;
    private OrtSession session;
    private HuggingFaceTokenizer tokenizer;
    private Set<String> inputNames;
    private String outputName;
    private int dim = DEFAULT_DIM;
    private volatile boolean ready;
    private volatile String initError;

    public EmbeddingService(AppProperties props) {
        this.props = props;
    }

    private Path resolve(String p) {
        Path path = Paths.get(p);
        if (path.isAbsolute()) {
            return path;
        }
        return Paths.get(props.getContentRoot()).toAbsolutePath().normalize().resolve(p);
    }

    public boolean ensureReady() {
        if (ready) {
            return true;
        }
        if (!props.getEmbed().isEnabled()) {
            return false;
        }
        synchronized (loadLock) {
            if (ready) {
                return true;
            }
            if (initError != null) {
                return false;
            }
            try {
                Path model = resolve(props.getEmbed().getModelPath());
                Path tok = resolve(props.getEmbed().getTokenizerPath());
                if (!Files.isRegularFile(model)) {
                    initError = "minilm model not found: " + model;
                    LOG.error(initError);
                    return false;
                }
                if (!Files.isRegularFile(tok)) {
                    initError = "minilm tokenizer not found: " + tok;
                    LOG.error(initError);
                    return false;
                }

                long t0 = System.currentTimeMillis();
                env = OrtEnvironment.getEnvironment();

                Map<String, String> opts = new HashMap<>(4);
                if (props.getEmbed().getMaxLength() > 0) {
                    opts.put(OPT_MAX_LENGTH, String.valueOf(props.getEmbed().getMaxLength()));
                }
                tokenizer = HuggingFaceTokenizer.newInstance(tok, opts);

                session = env.createSession(model.toString());
                inputNames = session.getInputNames();
                outputName = pickOutput();
                ready = true;
                LOG.info("minilm embedding ready in {} ms (inputs={} output={})",
                        System.currentTimeMillis() - t0, inputNames, outputName);
                return true;
            } catch (Throwable e) {
                initError = "minilm init failed: " + e.getMessage();
                LOG.error(initError, e);
                return false;
            }
        }
    }

    private String pickOutput() {
        Set<String> outs = session.getOutputNames();
        for (String cand : new String[]{"last_hidden_state", "token_embeddings"}) {
            if (outs.contains(cand)) {
                return cand;
            }
        }
        return outs.iterator().next();
    }

    /** @return L2-normalized embedding (length 384) for the given text, or null on failure. */
    public float[] embed(String text) {
        if (text == null || text.isBlank()) {
            return null;
        }
        if (!ensureReady()) {
            return null;
        }
        try {
            Encoding enc = tokenizer.encode(text);
            long[] ids = enc.getIds();
            long[] mask = enc.getAttentionMask();
            int seq = ids.length;

            Map<String, OnnxTensor> inputs = new HashMap<>(4);
            inputs.put(INPUT_IDS, OnnxTensor.createTensor(env, new long[][]{ids}));
            if (inputNames.contains(INPUT_ATTENTION_MASK)) {
                inputs.put(INPUT_ATTENTION_MASK, OnnxTensor.createTensor(env, new long[][]{mask}));
            }
            if (inputNames.contains(INPUT_TOKEN_TYPE_IDS)) {
                inputs.put(INPUT_TOKEN_TYPE_IDS, OnnxTensor.createTensor(env, new long[][]{enc.getTypeIds()}));
            }

            float[] pooled = new float[dim];
            long kept = 0;
            try (OrtSession.Result result = session.run(inputs)) {
                float[][][] lhs = (float[][][]) result.get(outputName).get().getValue();
                float[][] tokens = lhs[0];
                for (int t = 0; t < seq && t < tokens.length; t++) {
                    if (mask[t] == 0) {
                        continue;
                    }
                    float[] vec = tokens[t];
                    if (vec.length < dim) {
                        continue;
                    }
                    for (int d = 0; d < dim; d++) {
                        pooled[d] += vec[d];
                    }
                    kept++;
                }
            }
            for (OnnxTensor ten : inputs.values()) {
                ten.close();
            }
            if (kept == 0) {
                return null;
            }
            for (int d = 0; d < dim; d++) {
                pooled[d] /= kept;
            }

            // L2 normalize to match feature-extraction(normalize:true)
            double norm = 0;
            for (int d = 0; d < dim; d++) {
                norm += (double) pooled[d] * pooled[d];
            }
            norm = Math.sqrt(norm);
            if (norm > 0) {
                for (int d = 0; d < dim; d++) {
                    pooled[d] /= norm;
                }
            }
            return pooled;
        } catch (Throwable e) {
            LOG.error("embed failed for '{}': {}", text, e.getMessage());
            return null;
        }
    }

    public int getDim() { return dim; }
    public boolean isReady() { return ready; }
    public String getInitError() { return initError; }
}
