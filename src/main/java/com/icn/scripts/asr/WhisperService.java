package com.icn.scripts.asr;

import com.icn.scripts.config.AppProperties;
import io.github.givimad.whisperjni.WhisperContext;
import io.github.givimad.whisperjni.WhisperFullParams;
import io.github.givimad.whisperjni.WhisperJNI;
import io.github.givimad.whisperjni.WhisperSamplingStrategy;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * Server-side Whisper (whisper.cpp via whisper-jni). Loads the native library and a ggml model
 * once, then transcribes 16 kHz mono float PCM. Inference runs here, never in the browser.
 *
 * The WhisperContext is NOT thread-safe, so all transcription is serialized under a lock.
 */
@Service
public class WhisperService {

    private static final Logger log = LoggerFactory.getLogger(WhisperService.class);

    private final AppProperties props;
    private final Object lock = new Object();

    private WhisperJNI whisper;
    private WhisperContext ctx;
    private boolean ready;
    private String initError;

    public WhisperService(AppProperties props) {
        this.props = props;
    }

    private Path resolveModel() {
        Path p = Paths.get(props.getAsr().getModelPath());
        if (p.isAbsolute()) return p;
        return Paths.get(props.getContentRoot()).toAbsolutePath().normalize().resolve(p);
    }

    /** Lazily load native lib + model. Safe to call repeatedly. */
    public boolean ensureReady() {
        if (ready) return true;
        if (!props.getAsr().isEnabled()) return false;
        synchronized (lock) {
            if (ready) return true;
            if (initError != null) return false;
            try {
                Path model = resolveModel();
                if (!Files.isRegularFile(model)) {
                    initError = "whisper model not found: " + model;
                    log.error(initError);
                    return false;
                }
                WhisperJNI.loadLibrary();
                whisper = new WhisperJNI();
                log.info("loading whisper model {}", model);
                long t0 = System.currentTimeMillis();
                ctx = whisper.init(model);
                ready = true;
                log.info("whisper model ready in {} ms", System.currentTimeMillis() - t0);
                return true;
            } catch (Throwable e) {
                initError = "whisper init failed: " + e.getMessage();
                log.error(initError, e);
                return false;
            }
        }
    }

    /**
     * Transcribe a chunk of 16 kHz mono float samples (values in [-1, 1]).
     * @return recognized text, or empty string on failure/silence.
     */
    public String transcribe(float[] samples) {
        if (samples == null || samples.length == 0) return "";
        if (!ensureReady()) return "";
        synchronized (lock) {
            if (!ready) return "";
            try {
                WhisperFullParams params = new WhisperFullParams(WhisperSamplingStrategy.GREEDY);
                params.nThreads = Math.max(1, props.getAsr().getThreads());
                if (props.getAsr().getLanguage() != null) params.language = props.getAsr().getLanguage();
                params.translate = props.getAsr().isTranslate();
                params.printRealtime = false;
                params.printProgress = false;
                params.printTimestamps = false;
                params.printSpecial = false;
                params.noContext = true;

                long t0 = System.currentTimeMillis();
                int rc = whisper.full(ctx, params, samples, samples.length);
                int n = whisper.fullNSegments(ctx);
                StringBuilder sb = new StringBuilder();
                for (int i = 0; i < n; i++) {
                    String seg = whisper.fullGetSegmentText(ctx, i);
                    if (seg != null) sb.append(seg);
                }
                String text = sb.toString().trim();
                log.debug("transcribed {} samples -> '{}' ({} ms, rc={})",
                        samples.length, text, System.currentTimeMillis() - t0, rc);
                return text;
            } catch (Throwable e) {
                log.error("transcribe failed", e);
                return "";
            }
        }
    }

    public String getInitError() { return initError; }
    public boolean isReady() { return ready; }

    /** A decoded segment with absolute (stream-relative) timestamps in milliseconds. */
    public static final class Seg {
        public final int startMs;
        public final int endMs;
        public final String text;
        public Seg(int startMs, int endMs, String text) {
            this.startMs = startMs; this.endMs = endMs; this.text = text;
        }
    }

    /**
     * Decode one rolling window of 16 kHz mono float PCM. Segment timestamps are relative to
     * {@code samples}; we add {@code windowStartMs} so the caller gets absolute stream time. Runs
     * under the global lock (the context is not thread-safe). Uses whisper.full(ctx) — the same
     * proven path as transcribe(); per-connection states returned [BLANK_AUDIO] inside the app.
     */
    public List<Seg> decodeWindow(float[] samples, int windowStartMs) {
        List<Seg> out = new ArrayList<>();
        if (samples == null || samples.length == 0) return out;
        if (!ensureReady()) return out;
        synchronized (lock) {
            if (!ready) return out;
            try {
                WhisperFullParams params = new WhisperFullParams(WhisperSamplingStrategy.GREEDY);
                params.nThreads = Math.max(1, props.getAsr().getThreads());
                if (props.getAsr().getLanguage() != null) params.language = props.getAsr().getLanguage();
                params.translate = props.getAsr().isTranslate();
                params.printRealtime = false;
                params.printProgress = false;
                params.printTimestamps = false;
                params.printSpecial = false;
                params.noContext = true;

                long t0 = System.currentTimeMillis();
                int rc = whisper.full(ctx, params, samples, samples.length);
                int n = whisper.fullNSegments(ctx);
                for (int i = 0; i < n; i++) {
                    long s = whisper.fullGetSegmentTimestamp0(ctx, i);
                    long e = whisper.fullGetSegmentTimestamp1(ctx, i);
                    String seg = whisper.fullGetSegmentText(ctx, i);
                    if (seg == null) continue;
                    seg = seg.trim();
                    if (seg.isEmpty()) continue;
                    out.add(new Seg(windowStartMs + (int) s, windowStartMs + (int) e, seg));
                }
                log.debug("decodeWindow {} samples @{}ms -> {} segs ({} ms, rc={})",
                        samples.length, windowStartMs, out.size(), System.currentTimeMillis() - t0, rc);
                return out;
            } catch (Throwable e) {
                log.error("decodeWindow failed", e);
                return out;
            }
        }
    }
}
