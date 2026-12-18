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
import org.springframework.web.bind.annotation.RestController;

/**
 * 单词发音：代理有道词典真人发音，替代浏览器 {@code speechSynthesis}（不同机器音色不一致）。
 *
 * <pre>
 * GET /api/pronounce/{word}?type=2   返回 audio/mpeg（type=2 美音 / type=1 英音）
 * </pre>
 *
 * 有道的 dictvoice 端点不校验签名，直接按单词返回 mp3。后端顺手做一层内存缓存
 * （最近 3000 个词）避免同一单词反复回源，并对浏览器返回缓存头。
 */
@RestController
public class PronounceController {

    private static final Logger log = LoggerFactory.getLogger(PronounceController.class);

    /** 有道的固定发音地址（不带签名，实测可用）。 */
    private static final String DICT_VOICE = "https://dict.youdao.com/dictvoice?audio=";

    /** 内存缓存上限：单词数（按 LRU 近似，到达上限整体清空，简单够用）。 */
    private static final int CACHE_MAX = 3000;

    private final HttpClient client;
    private final Map<String, byte[]> cache = new ConcurrentHashMap<>();

    public PronounceController(AppProperties props) {
        this.client = HttpClient.newBuilder()
                .followRedirects(HttpClient.Redirect.NORMAL)
                .connectTimeout(Duration.ofMillis(props.getProxy().getConnectTimeoutMs()))
                .build();
    }

    @GetMapping("/api/pronounce/{word}")
    public ResponseEntity<?> pronounce(@PathVariable String word,
                                       @org.springframework.web.bind.annotation.RequestParam(
                                               value = "type", defaultValue = "2") int type) {
        String w = word == null ? "" : word.trim();
        if (w.isEmpty() || w.length() > 60 || w.contains("/") || w.indexOf('\n') >= 0) {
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
            if (cache.size() >= CACHE_MAX) cache.clear();
            cache.put(key, audio);
        }

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType("audio/mpeg"));
        headers.setCacheControl(CacheControl.maxAge(Duration.ofDays(30)).cachePublic());
        headers.set(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "*");
        return new ResponseEntity<>(audio, headers, HttpStatus.OK);
    }

    private byte[] fetchFromYoudao(String word, int type) {
        try {
            String url = DICT_VOICE + URLEncoder.encode(word, StandardCharsets.UTF_8) + "&type=" + type;
            HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                    .GET()
                    .timeout(Duration.ofSeconds(15))
                    .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                            + "(KHTML, like Gecko) Chrome/125.0 Safari/537.36")
                    .header("Accept", "*/*")
                    .build();
            HttpResponse<byte[]> resp = client.send(req, HttpResponse.BodyHandlers.ofByteArray());
            if (resp.statusCode() != 200 || resp.body() == null || resp.body().length < 256) {
                log.warn("pronounce upstream {} for '{}' ({} bytes)", resp.statusCode(), word,
                        resp.body() == null ? 0 : resp.body().length);
                return null;
            }
            return resp.body();
        } catch (IOException | InterruptedException e) {
            if (e instanceof InterruptedException) Thread.currentThread().interrupt();
            log.warn("pronounce fetch failed for '{}': {}", word, e.toString());
            return null;
        }
    }
}
