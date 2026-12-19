package com.icn.scripts.web;

import com.icn.scripts.config.AppProperties;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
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
 * 发音接口。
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
 * 单词发音仍走有道（词典真人发音更标准），保留内存缓存（3000 条）。
 */
@RestController
public class PronounceController {

    private static final Logger log = LoggerFactory.getLogger(PronounceController.class);

    /** 有道的固定发音地址（不带签名，实测可用）。 */
    private static final String DICT_VOICE = "https://dict.youdao.com/dictvoice?audio=";

    /** 本地 Kokoro TTS 服务（tools/kokoro_tts_server.py）。 */
    private static final String KOKORO_URL = "http://127.0.0.1:8099/tts?text=";

    /** 内存缓存上限：条数（按近似 LRU，到达上限整体清空，简单够用）。 */
    private static final int CACHE_MAX = 3000;

    /** 单词请求允许的最大长度（防止把整句当 word 传进来）。 */
    private static final int MAX_LEN = 60;

    /** 整句合成允许的最大文本长度。 */
    private static final int MAX_TTS_LEN = 400;

    private final HttpClient client;
    private final Map<String, byte[]> cache = new ConcurrentHashMap<>();

    public PronounceController(AppProperties props) {
        this.client = HttpClient.newBuilder()
                .followRedirects(HttpClient.Redirect.NORMAL)
                .connectTimeout(Duration.ofMillis(props.getProxy().getConnectTimeoutMs()))
                .build();
    }

    /** 单词发音：代理有道 dictvoice（真人词典音）。 */
    @GetMapping("/api/pronounce/{word}")
    public ResponseEntity<?> pronounce(@PathVariable String word,
                                       @RequestParam(value = "type", defaultValue = "2") int type) {
        String w = word == null ? "" : word.trim();
        if (w.isEmpty() || w.length() > MAX_LEN || w.contains("/") || w.indexOf('\n') >= 0) {
            return ResponseEntity.badRequest()
                    .contentType(MediaType.APPLICATION_JSON)
                    .body("{\"error\":\"bad word\"}");
        }
        int t = (type == 1) ? 1 : 2;

        String key = (t == 1 ? "uk:" : "us:") + w.toLowerCase();
        byte[] audio = cache.get(key);
        if (audio == null) {
            audio = fetchFromYoudao(w, t);
            if (audio == null) {
                return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                        .contentType(MediaType.APPLICATION_JSON)
                        .body("{\"error\":\"pronounce upstream failed\"}");
            }
            putCache(key, audio);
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
        if (t.isEmpty() || t.indexOf('\n') >= 0) {
            return ResponseEntity.badRequest()
                    .contentType(MediaType.APPLICATION_JSON)
                    .body("{\"error\":\"bad text\"}");
        }
        if (t.length() > MAX_TTS_LEN) t = t.substring(0, MAX_TTS_LEN);
        // accent=us(默认)/uk；显式 voice 可覆盖（bf_*/bm_* 自动英音音素化）
        String acc = accent == null ? "us" : accent.trim().toLowerCase();
        boolean uk = acc.equals("uk") || acc.equals("en-gb") || acc.equals("en_gb") || acc.equals("gb");
        String v = voice == null || voice.isBlank()
                ? (uk ? "bf_emma" : "af_heart")
                : voice.replaceAll("[^A-Za-z0-9_]", "");
        String sp = speed == null || speed.isBlank() ? "1.0" : speed.replaceAll("[^0-9.]", "");

        String key = "tts:" + v + ":" + sp + ":" + t.toLowerCase();
        byte[] hit = cache.get(key);
        if (hit != null) {
            return audioOk(hit);
        }

        try {
            String url = KOKORO_URL + URLEncoder.encode(t, StandardCharsets.UTF_8)
                    + "&voice=" + v + (uk ? "&accent=uk" : "&accent=us") + "&speed=" + sp;
            HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                    .GET()
                    .timeout(Duration.ofSeconds(90))
                    .header("Accept", "audio/*")
                    .build();
            HttpResponse<byte[]> resp = client.send(req, HttpResponse.BodyHandlers.ofByteArray());
            byte[] body = resp.body();
            if (resp.statusCode() != 200 || body == null || body.length < 256) {
                log.warn("tts upstream {} for '{}'", resp.statusCode(),
                        t.length() > 40 ? t.substring(0, 40) : t);
                return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                        .contentType(MediaType.APPLICATION_JSON)
                        .body("{\"error\":\"tts upstream failed\"}");
            }
            putCache(key, body);
            return audioOk(body);
        } catch (IOException | InterruptedException e) {
            if (e instanceof InterruptedException) Thread.currentThread().interrupt();
            log.warn("tts fetch failed: {}", e.toString());
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body("{\"error\":\"tts unavailable\"}");
        }
    }

    private ResponseEntity<byte[]> audioOk(byte[] body) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType("audio/mpeg"));
        headers.setCacheControl(CacheControl.maxAge(Duration.ofDays(30)).cachePublic());
        headers.set(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "*");
        return new ResponseEntity<>(body, headers, HttpStatus.OK);
    }

    private void putCache(String key, byte[] audio) {
        if (cache.size() >= CACHE_MAX) cache.clear();
        cache.put(key, audio);
    }

    private byte[] fetchFromYoudao(String text, int type) {
        try {
            String url = DICT_VOICE + URLEncoder.encode(text, StandardCharsets.UTF_8) + "&type=" + type;
            HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                    .GET()
                    .timeout(Duration.ofSeconds(15))
                    .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                            + "(KHTML, like Gecko) Chrome/125.0 Safari/537.36")
                    .header("Accept", "*/*")
                    .build();
            HttpResponse<byte[]> resp = client.send(req, HttpResponse.BodyHandlers.ofByteArray());
            if (resp.statusCode() != 200 || resp.body() == null || resp.body().length < 256) {
                log.debug("pronounce upstream {} for '{}' ({} bytes)", resp.statusCode(), text,
                        resp.body() == null ? 0 : resp.body().length);
                return null;
            }
            return resp.body();
        } catch (IOException | InterruptedException e) {
            if (e instanceof InterruptedException) Thread.currentThread().interrupt();
            log.debug("pronounce fetch failed for '{}': {}", text, e.toString());
            return null;
        }
    }
}
