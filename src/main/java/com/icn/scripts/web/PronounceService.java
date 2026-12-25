package com.icn.scripts.web;

import com.icn.scripts.cache.AudioCached;
import com.icn.scripts.cache.AudioCached.Eviction;
import com.icn.scripts.config.AppProperties;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * 发音取数：单词走有道 dictvoice，整句走本地 Kokoro TTS。返回 mp3 的 {@code byte[]}，失败返回 {@code null}。
 *
 * <p>缓存由方法上的 {@link AudioCached} + {@code AudioCacheAspect} 负责（声明式），本类只写"怎么取音频"，
 * 不碰缓存。两个方法都靠 key 把口音/语速/文本区分开，null 结果不会被缓存。
 */
@Service
public class PronounceService {

    private static final Logger log = LoggerFactory.getLogger(PronounceService.class);

    /** 有道的固定发音地址（不带签名，实测可用）。 */
    private static final String DICT_VOICE = "https://dict.youdao.com/dictvoice?audio=";

    /** 本地 Kokoro TTS 服务（tools/kokoro_tts_server.py）。 */
    private static final String KOKORO_URL = "http://127.0.0.1:8099/tts?text=";

    private final HttpClient client;

    public PronounceService(AppProperties props) {
        this.client = HttpClient.newBuilder()
                .followRedirects(HttpClient.Redirect.NORMAL)
                .connectTimeout(Duration.ofMillis(props.getProxy().getConnectTimeoutMs()))
                .build();
    }

    /** 单词发音（有道真人词典音）。key 按 type=1 英音 / 其余美音 + 小写词。缓存 64MB、30 天未访问过期（对齐浏览器 Cache-Control）。 */
    @AudioCached(key = "(#type == 1 ? 'uk:' : 'us:') + #word.toLowerCase()",
                 eviction = Eviction.LRU_EXPIRE, expire = 30, timeUnit = TimeUnit.DAYS)
    public byte[] pronounce(String word, int type) {
        return fetchFromYoudao(word, type);
    }

    /** 整句朗读（本地 Kokoro）。key 按 voice:speed:小写文本，uk 音通过 voice 名区分。缓存 64MB、30 天未访问过期。 */
    @AudioCached(key = "'tts:' + #voice + ':' + #speed + ':' + #text.toLowerCase()",
                 eviction = Eviction.LRU_EXPIRE, expire = 30, timeUnit = TimeUnit.DAYS)
    public byte[] tts(String text, String voice, String speed, boolean uk) {
        return synthesizeTts(text, voice, speed, uk);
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

    /** 转发整句到本地 Kokoro TTS，成功返回 mp3 字节，失败/异常返回 null。 */
    private byte[] synthesizeTts(String t, String v, String sp, boolean uk) {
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
                return null;
            }
            return body;
        } catch (IOException | InterruptedException e) {
            if (e instanceof InterruptedException) Thread.currentThread().interrupt();
            log.warn("tts fetch failed: {}", e.toString());
            return null;
        }
    }
}
