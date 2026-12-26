package com.icn.scripts.web;

import com.icn.scripts.asr.LiveStreamService;
import com.icn.scripts.web.request.LiveAsrStartRequest;
import com.icn.scripts.web.response.ErrorResponse;
import com.icn.scripts.web.response.LiveAsrStartResponse;
import java.io.IOException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * Backend-decoded live subtitles.
 *
 * <pre>
 * POST /asr/live          {"url":"https://sk.cri.cn/am846.m3u8"} → {"streamId":..,"url":..}
 * GET  /asr/live/{id}     Server-Sent Events, one JSON per event:
 *                         {"done":[{"startMs":..,"endMs":..,"text":".."}],"partial":".."}
 * </pre>
 *
 * The browser only sends the stream URL; ffmpeg + Vosk do the work server-side, so this also
 * works on iOS Safari where the in-browser Web Audio capture cannot read an &lt;audio&gt; stream.
 *
 * @author yangliyong
 */
@RestController
public class AsrLiveController {

    private static final Logger LOG = LoggerFactory.getLogger(AsrLiveController.class);
    /** 不做超时：SSE 由客户端关闭连接结束。 */
    private static final long SSE_TIMEOUT_MS = 0L;
    /** SSE 推送线程池参数：每路字幕一个常驻轮询线程，按需伸缩。 */
    private static final int PUMP_CORE = 2;
    private static final int PUMP_MAX = 32;
    private static final long PUMP_KEEP_ALIVE_SECONDS = 60L;
    /** 轮询等待毫秒数（没有新字幕时阻塞这么久再看一次）。 */
    private static final long POLL_WAIT_MS = 1000L;
    /** 只允许 http(s) 的音频流 URL。 */
    private static final String SCHEME_HTTP = "http://";
    private static final String SCHEME_HTTPS = "https://";

    private final LiveStreamService live;
    private final ExecutorService pumps;

    private static ThreadFactory daemonFactory(String name) {
        return r -> {
            Thread t = new Thread(r, name);
            t.setDaemon(true);
            return t;
        };
    }

    public AsrLiveController(LiveStreamService live) {
        this.live = live;
        this.pumps = new ThreadPoolExecutor(PUMP_CORE, PUMP_MAX, PUMP_KEEP_ALIVE_SECONDS,
                TimeUnit.SECONDS, new LinkedBlockingQueue<>(), daemonFactory("sse-pump"));
    }

    @PostMapping("/asr/live")
    public ResponseEntity<?> start(@RequestBody(required = false) LiveAsrStartRequest req) {
        String url = req == null ? null : req.url();
        if (url == null || url.isBlank()) {
            return ResponseEntity.badRequest().body(ErrorResponse.builder().error("missing 'url'").build());
        }
        if (!url.startsWith(SCHEME_HTTP) && !url.startsWith(SCHEME_HTTPS)) {
            return ResponseEntity.badRequest().body(ErrorResponse.builder().error("only http(s) urls").build());
        }
        try {
            LiveStreamService.LiveStream st = live.start(url);
            return ResponseEntity.ok(LiveAsrStartResponse.builder()
                    .streamId(st.getId()).url(st.getUrl()).build());
        } catch (Exception e) {
            LOG.warn("live start failed: {}", e.getMessage());
            return ResponseEntity.status(503)
                    .body(ErrorResponse.builder().error("subtitle service unavailable").build());
        }
    }

    @GetMapping(value = "/asr/live/{id}", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter stream(@PathVariable String id) {
        SseEmitter emitter = new SseEmitter(SSE_TIMEOUT_MS);
        LiveStreamService.Subscriber sub = live.subscribe(id);
        if (sub == null) {
            emitter.completeWithError(new IllegalArgumentException("unknown stream: " + id));
            return emitter;
        }
        AtomicBoolean stopped = new AtomicBoolean(false);
        Runnable cleanup = () -> {
            if (stopped.compareAndSet(false, true)) {
                live.unsubscribe(id, sub);
            }
        };
        emitter.onCompletion(cleanup);
        emitter.onTimeout(cleanup);
        emitter.onError(e -> cleanup.run());

        pumps.submit(() -> {
            try {
                while (!stopped.get()) {
                    LiveStreamService.PollResultDto r = sub.poll(POLL_WAIT_MS);
                    if (r.error() != null) {
                        emitter.send(SseEmitter.event().data(
                                ErrorResponse.builder().error(r.error().error()).build(),
                                MediaType.APPLICATION_JSON));
                        break;
                    }
                    if (!r.done().isEmpty() || !r.partial().isEmpty()) {
                        emitter.send(SseEmitter.event().data(
                                com.icn.scripts.web.response.AsrStreamMessage.builder()
                                        .done(r.done()).partial(r.partial()).build(),
                                MediaType.APPLICATION_JSON));
                    } else {
                        emitter.send(SseEmitter.event().comment("keep-alive"));
                    }
                    LiveStreamService.LiveStream st = live.get(id);
                    if (st == null || st.isClosed()) {
                        break;
                    }
                }
                emitter.complete();
            } catch (IOException | IllegalStateException e) {
                LOG.debug("sse {} closed: {}", id, e.getMessage());
                emitter.complete();
            } finally {
                cleanup.run();
            }
        });
        return emitter;
    }
}
