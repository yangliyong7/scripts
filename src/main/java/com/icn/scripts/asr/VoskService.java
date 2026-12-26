package com.icn.scripts.asr;

import com.icn.scripts.config.AppProperties;
import com.icn.scripts.config.AsyncConfig;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.task.TaskExecutor;
import org.springframework.stereotype.Service;
import org.vosk.Model;
import org.vosk.Recognizer;

/**
 * Vosk real-time speech recognition. Loads the (small) English model once; the {@link Model} is
 * thread-safe and shared, while each live WebSocket connection gets its own {@link Recognizer}
 * (so multiple streams decode in parallel — unlike the single shared whisper context).
 *
 * Vosk is an online/streaming recognizer: you feed PCM continuously and it emits cheap incremental
 * partials plus a final result on detected endpoints. That is exactly what live subtitles need and
 * what whisper's per-window autoregressive decode cannot do fast enough on CPU.
 *
 * @author yangliyong
 */
@Service
public class VoskService {

    private static final Logger LOG = LoggerFactory.getLogger(VoskService.class);

    private final AppProperties props;
    /** 预热用默认异步池（AsyncConfig.applicationTaskExecutor），不再裸 new Thread。 */
    private final TaskExecutor warmExecutor;
    private volatile Model model;
    private volatile boolean ready;
    private volatile String initError;

    public VoskService(AppProperties props,
                       @Qualifier(AsyncConfig.DEFAULT_EXECUTOR) TaskExecutor warmExecutor) {
        this.props = props;
        this.warmExecutor = warmExecutor;
    }

    /**
     * Warm the model at startup on a background thread. Loading is lazy by default, which makes the
     * very first WebSocket connection block inside afterConnectionEstablished for several seconds while
     * the model reads from disk — meanwhile every incoming PCM chunk hits a null recognizer and is
     * dropped, so the first words of a live stream / podcast are silently lost. Pre-warming (without
     * delaying app boot) means by the time a user connects the model is already resident.
     */
    @jakarta.annotation.PostConstruct
    public void warm() {
        if (!props.getAsr().isEnabled()) {
            return;
        }
        warmExecutor.execute(this::ensureReady);
        LOG.info("vosk warm-up scheduled (model={})", props.getAsr().getVoskModelPath());
    }

    private Path resolveModel() {
        Path p = Paths.get(props.getAsr().getVoskModelPath());
        if (p.isAbsolute()) {
            return p;
        }
        return Paths.get(props.getContentRoot()).toAbsolutePath().normalize().resolve(p);
    }

    /** Lazily load the Vosk model directory. Safe to call repeatedly. */
    public synchronized boolean ensureReady() {
        if (ready) {
            return true;
        }
        if (initError != null) {
            return false;
        }
        if (!props.getAsr().isEnabled()) {
            return false;
        }
        try {
            Path dir = resolveModel();
            if (!Files.isDirectory(dir)) {
                initError = "vosk model not found: " + dir;
                LOG.error(initError);
                return false;
            }
            long t0 = System.currentTimeMillis();
            model = new Model(dir.toString());
            ready = true;
            LOG.info("vosk model ready in {} ms ({})", System.currentTimeMillis() - t0, dir);
            return true;
        } catch (Throwable e) {
            initError = "vosk init failed: " + e.getMessage();
            LOG.error(initError, e);
            return false;
        }
    }

    /** A fresh per-connection recognizer at 16 kHz mono. */
    public Recognizer newRecognizer() throws IOException {
        return new Recognizer(model, 16000.0f);
    }

    /**
     * Global decode lock: Vosk's native Model/decoder state is NOT safe to drive from two threads
     * at once — concurrent {@code acceptWaveForm}/{@code reset} calls on separate Recognizers
     * sharing one Model crash the JVM (ASSERTION_FAILED in lattice-incremental-decoder.cc
     * ClearActiveTokens). Every recognizer call (WebSocket live + server-side ffmpeg streams +
     * podcast transcript) runs through this lock. Decoding a 200 ms chunk takes a few ms, so
     * serialising costs nothing perceptible and keeps the process alive.
     */
    private final Object decodeLock = new Object();

    public Object decodeLock() {
        return decodeLock;
    }

    public String getInitError() { return initError; }
    public boolean isReady() { return ready; }
}
