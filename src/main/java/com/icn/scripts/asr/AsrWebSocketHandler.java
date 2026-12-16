package com.icn.scripts.asr;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.icn.scripts.web.response.AsrSegment;
import com.icn.scripts.web.response.AsrStreamMessage;
import com.icn.scripts.web.response.ErrorResponse;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.BinaryWebSocketHandler;
import org.vosk.Recognizer;

/**
 * Real-time streaming subtitles backed by Vosk. The browser pipes continuous PCM chunks (16 kHz mono
 * float32, little-endian binary frames); each connection owns a {@link Recognizer} into which the
 * samples are fed. Vosk returns incremental partials for the in-progress utterance and a final result
 * when it detects an endpoint (a natural pause), so the reply is an {@link AsrStreamMessage}:
 *   { "done": [ {"startMs":..,"endMs":..,"text":".."}, ... ], "partial": "..." }
 * "done" holds finished utterances to commit as stable caption lines; "partial" is the live tail.
 *
 * This replaces the earlier whisper rolling-window approach: whisper is not a streaming model and its
 * per-window decode (several seconds even for tiny.en on CPU) could not keep up with speech. Vosk is
 * purpose-built for online recognition and tracks speech rate easily. Unlike the single shared whisper
 * context, each connection has its own recognizer, so multiple streams run in parallel.
 */
@Component
public class AsrWebSocketHandler extends BinaryWebSocketHandler {

    private static final Logger log = LoggerFactory.getLogger(AsrWebSocketHandler.class);

    private static final int SR = 16000;

    private final VoskService vosk;
    private final ObjectMapper mapper = new ObjectMapper();
    private final Map<String, Stream> streams = new ConcurrentHashMap<>();

    public AsrWebSocketHandler(VoskService vosk) {
        this.vosk = vosk;
    }

    /** Per-connection recognizer + stream-time bookkeeping. */
    private static final class Stream {
        final Recognizer rec;
        byte[] carry = new byte[0];      // <4 bytes left over between fragments
        long fedSamples = 0;             // total samples handed to the recognizer
        long utterStartMs = -1;          // stream time the current utterance began (-1 = none)
        String lastPartial = "";         // last partial we forwarded (to avoid redundant sends)
        int binaryFrames = 0;            // frames received (debug: is the client actually streaming?)

        Stream(Recognizer rec) { this.rec = rec; }

        long nowMs() { return fedSamples * 1000L / SR; }
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        log.info("ASR socket open: {}", session.getId());
        // Deliver each PCM chunk whole: the default ~8KB limit fragments float32 frames and
        // corrupts the sample stream.
        session.setBinaryMessageSizeLimit(1024 * 1024);
        if (!vosk.ensureReady()) {
            String err = vosk.getInitError() != null ? vosk.getInitError() : "ASR unavailable";
            sendJson(session, ErrorResponse.builder().error(err).build());
            return;
        }
        try {
            Recognizer rec;
            synchronized (vosk.decodeLock()) { rec = vosk.newRecognizer(); rec.setWords(true); }          // word-level timings for accurate subtitle timestamps
            streams.put(session.getId(), new Stream(rec));
            // Tell the client it may start streaming. Without this a fast sender (e.g. a whole podcast
            // file) can push PCM before the recognizer exists, and those frames are silently dropped.
            sendJson(session, java.util.Collections.singletonMap("ready", true));
        } catch (Throwable e) {
            log.error("failed to create vosk recognizer", e);
            sendJson(session, ErrorResponse.builder().error("asr init failed: " + e.getMessage()).build());
        }
    }

    @Override
    protected void handleBinaryMessage(WebSocketSession session, org.springframework.web.socket.BinaryMessage message) {
        Stream st = streams.get(session.getId());
        if (st == null) return;

        ByteBuffer payload = message.getPayload().duplicate().order(ByteOrder.LITTLE_ENDIAN);
        int rem = payload.remaining();

        synchronized (st) {
            st.binaryFrames++;
            if (st.binaryFrames == 1 || st.binaryFrames % 500 == 0) {
                log.info("ASR {} frame #{} bytes={} fedSamples={}", session.getId(), st.binaryFrames, rem, st.fedSamples);
            }
            // RMS probe: is the client's PCM actually non-silent? (Safari HLS+WebAudio caveat)
            if (st.binaryFrames % 200 == 0) {
                double sum = 0; int cnt = 0;
                ByteBuffer probe = payload.duplicate().order(ByteOrder.LITTLE_ENDIAN);
                int lim = Math.min(probe.remaining(), 4000) / 4 * 4;
                for (int q = 0; q < lim; q += 4) {
                    float fv = probe.getFloat(q);
                    if (Float.isFinite(fv)) { sum += fv * fv; cnt++; }
                }
                log.info("ASR {} rms={} samples={}", session.getId(), cnt > 0 ? Math.sqrt(sum / cnt) : -1, cnt);
            }
            // Accumulate exact bytes across fragments; parse whole float32 groups only.
            byte[] combined = new byte[st.carry.length + rem];
            System.arraycopy(st.carry, 0, combined, 0, st.carry.length);
            payload.get(combined, st.carry.length, rem);
            int leftover = combined.length % 4;
            st.carry = (leftover > 0)
                    ? java.util.Arrays.copyOfRange(combined, combined.length - leftover, combined.length)
                    : new byte[0];
            int n = (combined.length - leftover) / 4;
            if (n <= 0) return;
            // The browser sends 16 kHz mono float32 PCM in [-1, 1]. Vosk's float API on 0.3.45
            // expects raw int16-magnitude amplitudes, so [-1, 1] floats are read as silence; convert
            // to shorts and use the proven int16 acceptWaveForm path.
            float[] fbuf = new float[n];
            ByteBuffer cb = ByteBuffer.wrap(combined, 0, n * 4).order(ByteOrder.LITTLE_ENDIAN);
            for (int i = 0; i < n; i++) fbuf[i] = cb.getFloat();
            short[] samples = new short[n];
            for (int i = 0; i < n; i++) {
                float v = fbuf[i] * 32768.0f;
                samples[i] = (short) Math.max(-32768, Math.min(32767, Math.round(v)));
            }

            synchronized (vosk.decodeLock()) {
            boolean endpoint = st.rec.acceptWaveForm(samples, n);
            st.fedSamples += n;
            long nowMs = st.nowMs();

            if (endpoint) {
                List<AsrSegment> done = finishUtterance(st, nowMs);
                st.rec.reset();
                st.utterStartMs = -1;
                st.lastPartial = "";
                sendJson(session, AsrStreamMessage.builder().done(done).partial("").build());
            } else {
                String partial = readPartial(st.rec);
                if (!partial.isEmpty() && st.utterStartMs < 0) st.utterStartMs = nowMs;
                // Forward only when the live tail actually changed (keeps the socket light).
                if (!partial.equals(st.lastPartial)) {
                    st.lastPartial = partial;
                    sendJson(session, AsrStreamMessage.builder().done(new ArrayList<>()).partial(partial).build());
                }
            }
            }
        }
    }

    /**
     * Control channel. A podcast file is streamed as fast as the socket allows, so the client cannot
     * just close after the last byte — the server may still be draining queued frames. The client sends
     * a text "eof"; because WebSocket preserves per-connection order, by the time we get here every PCM
     * frame has already been fed. We flush the last utterance (getFinalResult), emit it as a final
     * "done", and close the socket — the close is the client's completion signal.
     */
    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        Stream st = streams.get(session.getId());
        if (st == null) return;
        String p = message.getPayload() == null ? "" : message.getPayload().trim();
        if (!"eof".equalsIgnoreCase(p)) return;
        List<AsrSegment> done;
        synchronized (vosk.decodeLock()) {
            done = flushFinal(st, st.nowMs());
            try { st.rec.reset(); } catch (Exception ignore) {}
            st.lastPartial = "";
        }
        sendJson(session, AsrStreamMessage.builder().done(done).partial("").build());
        try { session.close(CloseStatus.NORMAL); } catch (Exception ignore) {}
    }

    /** Parse the recognizer's endpoint result (getResult) into one committed segment, if non-empty. */
    private List<AsrSegment> finishUtterance(Stream st, long nowMs) {
        return parseResult(st.rec.getResult(), st, nowMs);
    }

    /** Parse the recognizer's end-of-stream result (getFinalResult) into one committed segment. */
    private List<AsrSegment> flushFinal(Stream st, long nowMs) {
        return parseResult(st.rec.getFinalResult(), st, nowMs);
    }

    /** Turn a Vosk result JSON into a single absolute-timed segment (Vosk reports word times in seconds). */
    private List<AsrSegment> parseResult(String json, Stream st, long nowMs) {
        List<AsrSegment> done = new ArrayList<>();
        try {
            JsonNode root = mapper.readTree(json);
            String text = root.path("text").asText("").trim();
            if (text.isEmpty()) return done;

            long startMs = st.utterStartMs >= 0 ? st.utterStartMs : nowMs;
            long endMs = nowMs;
            // Prefer word timings (Vosk reports seconds) for a tighter span.
            JsonNode words = root.path("result");
            if (words.isArray() && words.size() > 0) {
                double w0 = words.get(0).path("start").asDouble(-1);
                double wN = words.get(words.size() - 1).path("end").asDouble(-1);
                if (w0 >= 0) startMs = Math.round(w0 * 1000.0);
                if (wN >= 0) endMs = Math.round(wN * 1000.0);
            }
            if (endMs <= startMs) endMs = startMs + 1;
            done.add(AsrSegment.builder().startMs((int) startMs).endMs((int) endMs).text(text).build());
        } catch (Exception e) {
            log.warn("vosk result parse failed: {}", e.getMessage());
        }
        return done;
    }

    private String readPartial(Recognizer rec) {
        try {
            JsonNode root = mapper.readTree(rec.getPartialResult());
            return root.path("partial").asText("").trim();
        } catch (Exception e) {
            return "";
        }
    }

    private void sendJson(WebSocketSession session, Object payload) {
        try {
            synchronized (session) {
                if (session.isOpen()) session.sendMessage(new TextMessage(mapper.writeValueAsString(payload)));
            }
        } catch (IOException e) {
            log.warn("failed to send ASR result: {}", e.getMessage());
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        Stream st = streams.remove(session.getId());
        if (st != null) {
            synchronized (vosk.decodeLock()) { try { st.rec.close(); } catch (Exception ignore) {} }
        }
        log.info("ASR socket closed: {} ({})", session.getId(), status);
    }
}
