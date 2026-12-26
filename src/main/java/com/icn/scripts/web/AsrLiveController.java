package com.icn.scripts.web;

import com.icn.scripts.asr.LiveStreamService;
import com.icn.scripts.web.request.LiveAsrStartRequest;
import com.icn.scripts.web.response.ErrorResponse;
import com.icn.scripts.web.response.LiveAsrStartResponse;
import java.io.IOException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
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
 */
@RestController
public class AsrLiveController {

    private static final Logger log = LoggerFactory.getLogger(AsrLiveController.class);
    private static final long SSE_TIMEOUT_MS = 0L;   // no timeout; the client closes the connection

    private final LiveStreamService live;
    private final ExecutorService pumps = Executors.newCachedThreadPool(r -> {
        Thread t = new Thread(r, "sse-pump");
        t.setDaemon(true);
        return t;
    });

    public AsrLiveController(LiveStreamService live) {
        this.live = live;
    }

    @PostMapping("/asr/live")
    public ResponseEntity<?> start(@RequestBody(required = false) LiveAsrStartRequest req) {
        String url = req == null ? null : req.url();
        if (url == null || url.isBlank()) {
            return ResponseEntity.badRequest().body(ErrorResponse.builder().error("missing 'url'").build());
        }
        if (!url.startsWith("http://") && !url.startsWith("https://")) {
            return ResponseEntity.badRequest().body(ErrorResponse.builder().error("only http(s) urls").build());
        }
        try {
            LiveStreamService.LiveStream st = live.start(url);
            return ResponseEntity.ok(LiveAsrStartResponse.builder()
                    .streamId(st.getId()).url(st.getUrl()).build());
        } catch (Exception e) {
            log.warn("live start failed: {}", e.getMessage());
            return ResponseEntity.status(503)
                    .body(ErrorResponse.builder().error("subtitle service unavailable").build());
        }
    }

    @GetMapping(value = "/asr/live/{id}", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter stream(@PathVariable String id) {
        SseEmitter emitter = new SseEmitter(SSE_TIMEOUT_MS);
        LiveStreamService.Subscriber sub = live.subscribe(id);
        if (sub == null) {
            // Unknown / already-closed stream id: answer 404 quietly. Completing with an error
            // used to bubble up as an IllegalArgumentException → HTTP 500 + a full stack trace
            // per stale EventSource reconnect.
            emitter.completeWithError(new ResponseStatusException(
                    HttpStatus.NOT_FOUND, "unknown stream: " + id));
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
                    LiveStreamService.PollResult r = sub.poll(1000);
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
                    if (st == null || st.isClosed()) break;
                }
                emitter.complete();
            } catch (IOException | IllegalStateException e) {
                log.debug("sse {} closed: {}", id, e.getMessage());
                emitter.complete();
            } finally {
                cleanup.run();
            }
        });
        return emitter;
    }
}
