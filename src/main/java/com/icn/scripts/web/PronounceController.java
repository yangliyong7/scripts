package com.icn.scripts.web;

import java.time.Duration;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 发音接口（薄 web 层：只做参数校验/归一化 + HTTP 组装）。
 *
 * <pre>
 * GET /api/pronounce/{word}?type=2   单词发音：代理有道 dictvoice（词典真人音）；返回 audio/mpeg
 * GET /api/tts?text=...              整句朗读：本地 Kokoro-82M 神经 TTS，一次合成整句
 * </pre>
 *
 * 为什么整句不走有道：有道 dictvoice 对完整句子基本都返 500，只能按词拼，听感生硬（用户已否决）。
 * Kokoro 是本地离线模型，一句一次合成、语感自然；常驻服务见 tools/kokoro_tts_server.py
 * （127.0.0.1:8099），合成结果 mp3 会落到 /var/www/vocab/audio/ 供 nginx 静态直出。
 *
 * 取音频与缓存都在 {@link PronounceService}（其方法用 {@code @AudioCached} 声明式套 Caffeine，
 * 见 {@code com.icn.scripts.cache}）；本类只负责校验参数、把 byte[]/null 映射成 HTTP 响应。
 *
 * @author yangliyong
 */
@RestController
public class PronounceController {

    /** 单词请求允许的最大长度（防止把整句当 word 传进来）。 */
    private static final int MAX_LEN = 60;

    /** 整句合成允许的最大文本长度。 */
    private static final int MAX_TTS_LEN = 400;

    /** 单词里不允许出现的字符（路径分隔符、换行）。 */
    private static final String SLASH = "/";
    private static final char NEWLINE = '\n';
    /** 英音 accent 的几种写法（前端可能传 uk / en-gb / en_gb / gb）。 */
    private static final String ACCENT_UK = "uk";
    private static final String ACCENT_GB = "gb";
    private static final String ACCENT_EN_GB = "en-gb";
    private static final String ACCENT_EN_GB_UNDERSCORE = "en_gb";

    private final PronounceService pronounceService;

    public PronounceController(PronounceService pronounceService) {
        this.pronounceService = pronounceService;
    }

    /** 单词发音：代理有道 dictvoice（真人词典音）。 */
    @GetMapping("/api/pronounce/{word}")
    public ResponseEntity<?> pronounce(@PathVariable String word,
                                       @RequestParam(value = "type", defaultValue = "2") int type) {
        String w = word == null ? "" : word.trim();
        if (w.isEmpty() || w.length() > MAX_LEN || w.contains(SLASH) || w.indexOf(NEWLINE) >= 0) {
            return ResponseEntity.badRequest()
                    .contentType(MediaType.APPLICATION_JSON)
                    .body("{\"error\":\"bad word\"}");
        }
        int t = (type == 1) ? 1 : 2;

        byte[] audio = pronounceService.pronounce(w, t);
        if (audio == null) {
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body("{\"error\":\"pronounce upstream failed\"}");
        }
        return audioOk(audio);
    }

    /** 整句朗读：转发到本地 Kokoro TTS（一次合成整句，非逐词拼接）。 */
    @GetMapping("/api/tts")
    public ResponseEntity<?> tts(@RequestParam("text") String text,
                                 @RequestParam(value = "accent", defaultValue = "us") String accent,
                                 @RequestParam(value = "voice", defaultValue = "") String voice,
                                 @RequestParam(value = "speed", defaultValue = "1.0") String speed) {
        String t = text == null ? "" : text.trim();
        if (t.isEmpty() || t.indexOf(NEWLINE) >= 0) {
            return ResponseEntity.badRequest()
                    .contentType(MediaType.APPLICATION_JSON)
                    .body("{\"error\":\"bad text\"}");
        }
        if (t.length() > MAX_TTS_LEN) {
            t = t.substring(0, MAX_TTS_LEN);
        }
        // accent=us(默认)/uk；显式 voice 可覆盖（bf_*/bm_* 自动英音音素化）
        String acc = accent == null ? "us" : accent.trim().toLowerCase();
        boolean uk = ACCENT_UK.equals(acc) || ACCENT_EN_GB.equals(acc)
                || ACCENT_EN_GB_UNDERSCORE.equals(acc) || ACCENT_GB.equals(acc);
        String v = voice == null || voice.isBlank()
                ? (uk ? "bf_emma" : "af_heart")
                : voice.replaceAll("[^A-Za-z0-9_]", "");
        String sp = speed == null || speed.isBlank() ? "1.0" : speed.replaceAll("[^0-9.]", "");

        byte[] hit = pronounceService.tts(t, v, sp, uk);
        if (hit == null) {
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body("{\"error\":\"tts upstream failed\"}");
        }
        return audioOk(hit);
    }

    private ResponseEntity<byte[]> audioOk(byte[] body) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType("audio/mpeg"));
        headers.setCacheControl(CacheControl.maxAge(Duration.ofDays(30)).cachePublic());
        headers.set(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "*");
        return new ResponseEntity<>(body, headers, HttpStatus.OK);
    }
}
