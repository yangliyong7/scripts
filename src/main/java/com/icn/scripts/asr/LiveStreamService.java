package com.icn.scripts.asr;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.icn.scripts.config.AppProperties;
import com.icn.scripts.web.response.AsrSegment;
import java.io.BufferedInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.SynchronousQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.vosk.Recognizer;

/**
 * Server-side live transcription: ffmpeg pulls an HLS/icecast stream, decodes it to 16 kHz mono
 * PCM, and a per-stream Vosk recognizer turns it into subtitles. This exists because iOS Safari
 * cannot pipe an {@code <audio>} element into Web Audio (createMediaElementSource yields silence),
 * so the browser-side capture cannot work on iPad/iPhone.
 *
 * <p>Each stream owns an ffmpeg process, a Vosk recognizer and a list of subscribers (the SSE
 * response is one). Readers pull the latest subtitle message from a bounded queue; slow clients
 * just skip intermediate partials (only the latest one matters) while final segments are kept.
 *
 * @author yangliyong
 */
@Service
public class LiveStreamService {

    private static final Logger LOG = LoggerFactory.getLogger(LiveStreamService.class);

    /** 16 kHz mono signed 16-bit little-endian PCM from ffmpeg. */
    private static final int SAMPLE_RATE = 16000;
    private static final int BYTES_PER_SAMPLE = 2;
    /** Flush threshold: feed Vosk in ~0.2s chunks (recognizer works on whole buffers). */
    private static final int CHUNK_BYTES = SAMPLE_RATE / 5 * BYTES_PER_SAMPLE;
    /** 秒 → 毫秒换算（Vosk 返回的 start/end 是秒，字幕用毫秒）。 */
    private static final double MILLIS_PER_SECOND = 1000.0;
    /** 关闭流时等 ffmpeg 退出的秒数。 */
    private static final long CLOSE_WAIT_SECONDS = 2L;
    /** 每个订阅者最多积压多少个已完成句子（超出丢最旧的）。 */
    private static final int MAX_QUEUED_FINALS = 200;

    private final VoskService vosk;
    private final AppProperties props;
    private final ObjectMapper mapper = new ObjectMapper();
    private final Map<String, LiveStream> streams = new ConcurrentHashMap<>();
    /** 每路字幕一个读流线程（阻塞在 ffmpeg 管道的 read 上，可能几十条并发，故用无界 cached 池）。 */
    private final ExecutorService streamExecutors;

    public LiveStreamService(VoskService vosk, AppProperties props) {
        this.vosk = vosk;
        this.props = props;
        this.streamExecutors = new ThreadPoolExecutor(0, Integer.MAX_VALUE, 60L, TimeUnit.SECONDS,
                new SynchronousQueue<>(), r -> {
                    Thread t = new Thread(r, "live-asr");
                    t.setDaemon(true);
                    return t;
                });
    }

    /** A running transcript stream: ffmpeg + recognizer + subscriber queues.
 *
 * @author yangliyong
 */
public static final class LiveStream {
        private final String id;
        private final String url;
        private final Process proc;
        private final Recognizer rec;
        private final AtomicBoolean closed = new AtomicBoolean(false);
        private final List<Subscriber> subscribers = new ArrayList<>();
        private long fedSamples = 0;
        private long utterStartMs = -1;
        private String lastPartial = "";

        LiveStream(String id, String url, Process proc, Recognizer rec) {
            this.id = id;
            this.url = url;
            this.proc = proc;
            this.rec = rec;
        }

        public String getId() { return id; }
        public String getUrl() { return url; }
        public boolean isClosed() { return closed.get(); }
        long nowMs() { return fedSamples * 1000L / SAMPLE_RATE; }
    }

    /** One SSE consumer. Queue keeps only the newest partial plus a bounded list of finals. */
    public static final class Subscriber {
        private final java.util.ArrayDeque<AsrSegment> finals = new java.util.ArrayDeque<>();
        private volatile String partial = "";
        private volatile LiveStreamErrorDto error;
        private final Object lock = new Object();

        void offerFinal(AsrSegment seg) {
            synchronized (lock) {
                finals.addLast(seg);
                while (finals.size() > MAX_QUEUED_FINALS) {
                    finals.removeFirst();
                }
                lock.notifyAll();
            }
        }

        void offerPartial(String p) {
            partial = p;
        }

        void fail(LiveStreamErrorDto e) {
            error = e;
            synchronized (lock) { lock.notifyAll(); }
        }

        void done() {
            synchronized (lock) { lock.notifyAll(); }
        }

        void signal() {
            synchronized (lock) { lock.notifyAll(); }
        }

        /** Blocks up to {@code waitMs} for something to emit. Returns null when idle. */
        public PollResultDto poll(long waitMs) {
            synchronized (lock) {
                if (finals.isEmpty() && partial == null && error == null) {
                    try { lock.wait(waitMs); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
                }
                List<AsrSegment> done = new ArrayList<>(finals);
                finals.clear();
                PollResultDto r = new PollResultDto(done, partial == null ? "" : partial, error);
                partial = null;
                return r;
            }
        }
    }

    /** Snapshot returned by {{@link Subscriber#poll(long)}}.
 *
 * @author yangliyong
 */
public record PollResultDto(List<AsrSegment> done, String partial, LiveStreamErrorDto error) {}

    /** Error envelope pushed to a subscriber when the stream fails to start or breaks. */
    public record LiveStreamErrorDto(String error) {}

    /** Start (or reuse nothing — each call creates a fresh stream) a backend decode. */
    public LiveStream start(String url) throws IOException {
        if (!vosk.ensureReady()) {
            throw new IllegalStateException(vosk.getInitError() != null ? vosk.getInitError() : "ASR unavailable");
        }
        String id = UUID.randomUUID().toString();
        Process proc = new ProcessBuilder(
                props.getAsr().getFfmpegPath(), "-hide_banner", "-loglevel", "error",
                "-i", url,
                "-vn", "-ac", "1", "-ar", String.valueOf(SAMPLE_RATE),
                "-f", "s16le", "-")
                .redirectErrorStream(false)
                .start();
        Recognizer rec = vosk.newRecognizer();
        rec.setWords(true);
        LiveStream st = new LiveStream(id, url, proc, rec);
        streams.put(id, st);
        LOG.info("live ASR start: {} url={}", id, url);
        streamExecutors.execute(() -> run(st));
        return st;
    }

    /** Read the ffmpeg PCM pipe and feed the recognizer until EOF / close. */
    private void run(LiveStream st) {
        try (InputStream in = new BufferedInputStream(st.proc.getInputStream(), 64 * 1024)) {
            byte[] buf = new byte[CHUNK_BYTES];
            int filled = 0;
            int n;
            while (!st.isClosed() && (n = in.read(buf, filled, buf.length - filled)) > 0) {
                filled += n;
                if (filled < buf.length) {
                    continue;
                }
                feed(st, buf, filled);
                filled = 0;
            }
            if (filled >= BYTES_PER_SAMPLE) {
                feed(st, buf, filled);
            }
            // EOF: flush the last utterance
            synchronized (vosk.decodeLock()) {
                if (!st.isClosed()) {
                    List<AsrSegment> done = parseResult(st, st.rec.getFinalResult(), st.nowMs());
                    if (!done.isEmpty()) {
                        for (Subscriber s : st.subscribers) {
                            s.offerFinal(done.get(0));
                        }
                    }
                }
            }
            for (Subscriber s : st.subscribers) { s.offerPartial(""); s.done(); }
        } catch (Exception e) {
            if (!st.isClosed()) {
                LOG.warn("live ASR {} failed: {}", st.id, e.getMessage());
                LiveStreamErrorDto err = new LiveStreamErrorDto("stream error: " + e.getMessage());
                for (Subscriber s : st.subscribers) {
                    s.fail(err);
                }
            }
        } finally {
            close(st);
        }
    }

    /** Feed one whole PCM chunk (int16 LE) into Vosk and fan results out to subscribers. */
    private void feed(LiveStream st, byte[] pcm, int len) {
        int n = len / BYTES_PER_SAMPLE;
        if (n <= 0) {
            return;
        }
        short[] samples = new short[n];
        ByteBuffer.wrap(pcm, 0, n * BYTES_PER_SAMPLE).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().get(samples);
        synchronized (vosk.decodeLock()) {
            // close() frees the native recognizer under this same lock
            if (st.isClosed()) {
                return;
            }
            boolean endpoint = st.rec.acceptWaveForm(samples, n);
            st.fedSamples += n;
            long nowMs = st.nowMs();
            List<Subscriber> subs;
            synchronized (st.subscribers) {
                subs = new ArrayList<>(st.subscribers);
            }
            if (endpoint) {
                List<AsrSegment> done = parseResult(st, st.rec.getResult(), nowMs);
                st.rec.reset();
                st.utterStartMs = -1;
                st.lastPartial = "";
                if (!done.isEmpty()) {
                    for (Subscriber s : subs) {
                        s.offerFinal(done.get(0));
                    }
                }
                // clear the live tail
                for (Subscriber s : subs) {
                    s.offerPartial("");
                }
            } else {
                String partial = readPartial(st.rec);
                if (!partial.isEmpty() && st.utterStartMs < 0) {
                    st.utterStartMs = nowMs;
                }
                if (!partial.equals(st.lastPartial)) {
                    st.lastPartial = partial;
                    for (Subscriber s : subs) {
                        s.offerPartial(partial);
                    }
                }
            }
        }
    }

    private List<AsrSegment> parseResult(LiveStream st, String json, long nowMs) {
        List<AsrSegment> done = new ArrayList<>();
        try {
            JsonNode root = mapper.readTree(json);
            String text = root.path("text").asText("").trim();
            if (text.isEmpty()) {
                return done;
            }
            long startMs = st.utterStartMs >= 0 ? st.utterStartMs : nowMs;
            long endMs = nowMs;
            JsonNode words = root.path("result");
            if (words.isArray() && words.size() > 0) {
                double w0 = words.get(0).path("start").asDouble(-1);
                double wN = words.get(words.size() - 1).path("end").asDouble(-1);
                if (w0 >= 0) {
                    startMs = Math.round(w0 * MILLIS_PER_SECOND);
                }
                if (wN >= 0) {
                    endMs = Math.round(wN * MILLIS_PER_SECOND);
                }
            }
            if (endMs <= startMs) {
                endMs = startMs + 1;
            }
            done.add(AsrSegment.builder().startMs((int) startMs).endMs((int) endMs).text(text).build());
        } catch (Exception e) {
            LOG.warn("live vosk result parse failed: {}", e.getMessage());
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

    /** Attach SSE subscriber to a running stream; null if unknown id. */
    public Subscriber subscribe(String id) {
        LiveStream st = streams.get(id);
        if (st == null) {
            return null;
        }
        Subscriber sub = new Subscriber();
        synchronized (st.subscribers) {
            st.subscribers.add(sub);
        }
        return sub;
    }

    /** Remove a subscriber (client disconnected). */
    public void unsubscribe(String id, Subscriber sub) {
        LiveStream st = streams.get(id);
        if (st == null) {
            return;
        }
        synchronized (st.subscribers) {
            st.subscribers.remove(sub);
        }
        // nobody listening → stop the ffmpeg process
        if (st.subscribers.isEmpty()) {
            stop(id);
        }
    }

    /** Look up a stream by id. */
    public LiveStream get(String id) {
        return streams.get(id);
    }

    /** Stop one stream (kill ffmpeg, close recognizer). */
    public void stop(String id) {
        LiveStream st = streams.remove(id);
        if (st != null) {
            close(st);
        }
    }

    private void close(LiveStream st) {
        if (!st.closed.compareAndSet(false, true)) {
            return;
        }
        synchronized (vosk.decodeLock()) {
            try {
                st.rec.close();
            } catch (Exception ignore) {
                // 关闭失败忽略：native recognizer 已不可用
            }
        }
        try {
            st.proc.destroy();
        } catch (Exception ignore) {
            // ffmpeg 已退出
        }
        try {
            st.proc.waitFor(CLOSE_WAIT_SECONDS, java.util.concurrent.TimeUnit.SECONDS);
        } catch (Exception ignore) {
            // 等不到进程退出也不影响后续
        }
        LOG.info("live ASR closed: {}", st.id);
    }
}
