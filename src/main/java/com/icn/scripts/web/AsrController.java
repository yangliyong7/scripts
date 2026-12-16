package com.icn.scripts.web;

import com.icn.scripts.asr.WhisperService;
import com.icn.scripts.web.response.AsrTranscribeResponse;
import com.icn.scripts.web.response.ErrorResponse;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * One-shot server-side transcription for non-streaming use (e.g. podcast episodes).
 * Accepts a raw little-endian Float32 mono PCM body at 16 kHz and returns an
 * {@link AsrTranscribeResponse} ({@code {"text":"..."}}); failures return an
 * {@link ErrorResponse}. Kept separate from the live WebSocket path so a long file does not
 * block subtitles.
 */
@RestController
public class AsrController {

    private static final Logger log = LoggerFactory.getLogger(AsrController.class);
    // Safety cap: ~15 minutes at 16 kHz float mono (16000 * 60 * 15 * 4 bytes).
    private static final int MAX_BYTES = 16000 * 60 * 15 * 4;

    private final WhisperService whisper;

    public AsrController(WhisperService whisper) {
        this.whisper = whisper;
    }

    @PostMapping("/asr/transcribe")
    public ResponseEntity<?> transcribe(InputStream body) throws Exception {
        if (!whisper.ensureReady()) {
            String err = whisper.getInitError() != null ? whisper.getInitError() : "ASR unavailable";
            return ResponseEntity.status(503).body(ErrorResponse.builder().error(err).build());
        }
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int read;
        long total = 0;
        while ((read = body.read(buf)) != -1) {
            total += read;
            if (total > MAX_BYTES) {
                return ResponseEntity.status(413).body(ErrorResponse.builder().error("audio too long (limit ~15 min)").build());
            }
            baos.write(buf, 0, read);
        }
        byte[] bytes = baos.toByteArray();
        if ((bytes.length % 4) != 0) {
            return ResponseEntity.badRequest().body(ErrorResponse.builder().error("body must be float32 PCM (length % 4 != 0)").build());
        }
        float[] samples = new float[bytes.length / 4];
        ByteBuffer bb = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN);
        for (int i = 0; i < samples.length; i++) samples[i] = bb.getFloat();

        long t0 = System.currentTimeMillis();
        String text = whisper.transcribe(samples);
        log.info("pod transcribe {} samples -> {} chars ({} ms)",
                samples.length, text == null ? 0 : text.length(), System.currentTimeMillis() - t0);
        return ResponseEntity.ok(AsrTranscribeResponse.builder().text(text == null ? "" : text).build());
    }
}
