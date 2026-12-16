package com.icn.scripts.asr;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.icn.scripts.asr.WhisperService.Seg;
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

/**
 * Rolling-window streaming subtitles. The browser pipes small continuous PCM chunks (16 kHz mono
 * float32, little-endian binary frames); this handler keeps a per-connection audio buffer, decodes
 * a short trailing window every STEP_MS, and replies with an {@link AsrStreamMessage} JSON message:
 *   { "done": [ {"startMs":..,"endMs":..,"text":".."}, ... ], "partial": "..." }
 * "done" holds newly-stable segments (their speech ended at least MARGIN_MS ago) to be committed as
 * final caption lines; "partial" is the still-in-progress tail to render as a tentative line.
 *
 * Decoding runs on the shared WhisperContext under WhisperService's global lock (the context is not
 * thread-safe); per-connection state is not used. This is a whisper.cpp-style approximation of
 * streaming (whisper is not a true streaming model).
 */
@Component
public class AsrWebSocketHandler extends BinaryWebSocketHandler {

    private static final Logger log = LoggerFactory.getLogger(AsrWebSocketHandler.class);

    private static final int SR = 16000;
    private static final int WINDOW_MS = 5000;   // audio context decoded each run
    private static final int STEP_MS = 900;      // decode cadence (new audio since last run)
    private static final int MARGIN_MS = 1500;   // only commit speech that ended this long ago
    private static final int MAXBUF_MS = 15000;  // keep at most this much recent audio
    private static final int MIN_MS = 1200;      // whisper needs >= ~1s of audio per decode

    private final WhisperService whisper;
    private final ObjectMapper mapper = new ObjectMapper();
    private final Map<String, Stream> streams = new ConcurrentHashMap<>();

    public AsrWebSocketHandler(WhisperService whisper) {
        this.whisper = whisper;
    }

    /** Per-connection rolling PCM buffer + streaming bookkeeping. */
    private static final class Stream {
        float[] buf = new float[SR * 8];        // ~8s, grows as needed
        int size = 0;
        long baseSample = 0;                     // absolute sample index of buf[0]
        long lastRunMs = -STEP_MS;               // stream time of last decode
        long committedMs = 0;                    // high-water mark of committed segment end times
        byte[] carry = new byte[0];              // <4 bytes left over between fragments
        boolean decoding = false;

        long totalSamples() { return baseSample + size; }

        void append(float[] x) {
            if (size + x.length > buf.length) {
                int cap = Math.max(buf.length * 2, size + x.length);
                float[] nb = new float[cap];
                System.arraycopy(buf, 0, nb, 0, size);
                buf = nb;
            }
            System.arraycopy(x, 0, buf, size, x.length);
            size += x.length;
            // trim old audio beyond the window we ever look at
            int maxSamples = MAXBUF_MS * SR / 1000;
            if (size > maxSamples) {
                int drop = size - maxSamples;
                System.arraycopy(buf, drop, buf, 0, size - drop);
                size -= drop;
                baseSample += drop;
            }
        }

        float[] window(int startSampleAbs, int endSampleAbs) {
            int s = Math.max(startSampleAbs, (int) baseSample);
            int e = Math.min(endSampleAbs, (int) totalSamples());
            if (e <= s) return new float[0];
            float[] out = new float[e - s];
            System.arraycopy(buf, s - (int) baseSample, out, 0, e - s);
            return out;
        }
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        log.info("ASR socket open: {}", session.getId());
        // Deliver each PCM chunk whole: the default ~8KB limit fragments float32 frames and
        // corrupts the sample buffer (whisper then hears noise -> [BLANK_AUDIO]).
        session.setBinaryMessageSizeLimit(1024 * 1024);
        if (!whisper.ensureReady()) {
            String err = whisper.getInitError() != null ? whisper.getInitError() : "ASR unavailable";
            sendJson(session, ErrorResponse.builder().error(err).build());
            return;
        }
        Stream st = new Stream();
        streams.put(session.getId(), st);
    }

    @Override
    protected void handleBinaryMessage(WebSocketSession session, org.springframework.web.socket.BinaryMessage message) {
        Stream st = streams.get(session.getId());
        if (st == null) return;

        ByteBuffer payload = message.getPayload().duplicate().order(ByteOrder.LITTLE_ENDIAN);
        int rem = payload.remaining();
        log.debug("ASR binary frame: bytes={} last={}", rem, message.isLast());

        synchronized (st) {
            // Accumulate exact bytes across fragments; parse whole float32 groups only.
            byte[] combined = new byte[st.carry.length + rem];
            System.arraycopy(st.carry, 0, combined, 0, st.carry.length);
            payload.get(combined, st.carry.length, rem);
            int leftover = combined.length % 4;
            st.carry = (leftover > 0)
                    ? java.util.Arrays.copyOfRange(combined, combined.length - leftover, combined.length)
                    : java.util.Arrays.copyOf(new byte[0], 0);
            int n = (combined.length - leftover) / 4;
            if (n <= 0) return;
            float[] samples = new float[n];
            ByteBuffer cb = ByteBuffer.wrap(combined, 0, n * 4).order(ByteOrder.LITTLE_ENDIAN);
            for (int i = 0; i < n; i++) samples[i] = cb.getFloat();

            st.append(samples);
            if (st.decoding) return;                       // coalesce: next chunk re-triggers
            long nowMs = st.totalSamples() * 1000L / SR;
            if (nowMs - st.lastRunMs < STEP_MS) return;    // not enough new audio yet

            int windowStartMs = (int) Math.max(0, nowMs - WINDOW_MS);
            int startSampleAbs = windowStartMs * SR / 1000;
            int endSampleAbs = (int) st.totalSamples();
            float[] win = st.window(startSampleAbs, endSampleAbs);

            // Whisper needs at least ~1s of audio; wait until the window is long enough.
            if (win.length * 1000L / SR < MIN_MS) return;

            st.decoding = true;
            st.lastRunMs = nowMs;
            int actualWindowStartMs = (int) ((long) Math.max(startSampleAbs, (int) st.baseSample) * 1000 / SR);

            List<Seg> segs = whisper.decodeWindow(win, actualWindowStartMs);

            List<AsrSegment> done = new ArrayList<>();
            StringBuilder partial = new StringBuilder();
            long commitThreshold = nowMs - MARGIN_MS;
            for (Seg s : segs) {
                if (s.endMs <= commitThreshold && s.endMs > st.committedMs) {
                    done.add(AsrSegment.builder().startMs(s.startMs).endMs(s.endMs).text(s.text).build());
                    st.committedMs = s.endMs;
                } else if (s.endMs > commitThreshold) {
                    if (partial.length() > 0) partial.append(' ');
                    partial.append(s.text);
                }
            }

            st.decoding = false;
            sendJson(session, AsrStreamMessage.builder().done(done).partial(partial.toString()).build());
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
        streams.remove(session.getId());
        log.info("ASR socket closed: {} ({})", session.getId(), status);
    }
}
