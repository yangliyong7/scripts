package com.icn.scripts.web;

import com.icn.scripts.cache.AudioCached;
import com.icn.scripts.cache.AudioCached.Eviction;
import com.icn.scripts.config.AppProperties;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * 发音取数：单词走有道 dictvoice，整句走本地 Kokoro TTS。返回 mp3 的 {@code byte[]}，失败返回 {@code null}。
 *
 * <p>HTTP 用 Spring 官方推荐的 {@link RestClient}（Boot 3.2+ 取代 RestTemplate）。底层仍复用你原来那个带
 * connect 超时/跟随重定向的 JDK {@link HttpClient}——通过 {@link JdkClientHttpRequestFactory} 挂进去，
 * 只是把 per-request 的读超时改成按上游各自的 factory 设置（有道 15s、Kokoro 90s）。
 *
 * <p>缓存由方法上的 {@link AudioCached} + {@code AudioCacheAspect} 负责（声明式），本类只写"怎么取音频"。
 *
 * @author yangliyong
 */
@Service
public class PronounceService {

    private static final Logger LOG = LoggerFactory.getLogger(PronounceService.class);
    /** 小于这个字节数的响应视为"空音频/错误体"（有道/ Kokoro 失败时给的很短）。 */
    private static final int MIN_AUDIO_BYTES = 256;

    /** 有道的固定发音地址（不带签名，实测可用）。{audio}/{type} 由 RestClient 模板展开并自动编码。 */
    private static final String DICT_VOICE = "https://dict.youdao.com/dictvoice?audio={audio}&type={type}";

    /** 本地 Kokoro TTS 服务（tools/kokoro_tts_server.py）。 */
    private static final String KOKORO = "http://127.0.0.1:8099/tts?text={text}&voice={voice}&accent={accent}&speed={speed}";

    /** 有道需要像浏览器一样的 UA 才稳定返回真人音。 */
    private static final String BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
            + "(KHTML, like Gecko) Chrome/125.0 Safari/537.36";

    private final RestClient youdaoClient;
    private final RestClient kokoroClient;

    public PronounceService(AppProperties props) {
        HttpClient http = HttpClient.newBuilder()
                .followRedirects(HttpClient.Redirect.NORMAL)
                .connectTimeout(Duration.ofMillis(props.getProxy().getConnectTimeoutMs()))
                .build();
        this.youdaoClient = RestClient.builder()
                .requestFactory(factory(http, Duration.ofSeconds(15)))
                .defaultHeader(HttpHeaders.USER_AGENT, BROWSER_UA)
                .defaultHeader(HttpHeaders.ACCEPT, "*/*")
                .build();
        this.kokoroClient = RestClient.builder()
                .requestFactory(factory(http, Duration.ofSeconds(90)))
                .defaultHeader(HttpHeaders.ACCEPT, "audio/*")
                .build();
    }

    private static JdkClientHttpRequestFactory factory(HttpClient http, Duration readTimeout) {
        JdkClientHttpRequestFactory f = new JdkClientHttpRequestFactory(http);
        f.setReadTimeout(readTimeout);
        return f;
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
            // 非 2xx 会抛 RestClientResponseException
            byte[] body = youdaoClient.get()
                    .uri(DICT_VOICE, text, type)
                    .retrieve()
                    .body(byte[].class);
            if (body == null || body.length < MIN_AUDIO_BYTES) {
                LOG.debug("pronounce empty/short for '{}' ({} bytes)", text, body == null ? 0 : body.length);
                return null;
            }
            return body;
        } catch (RestClientException e) {
            // 含超时/IO/4xx-5xx，均视为失败（不缓存）
            LOG.debug("pronounce fetch failed for '{}': {}", text, e.toString());
            return null;
        }
    }

    /** 转发整句到本地 Kokoro TTS，成功返回 mp3 字节，失败/异常返回 null。 */
    private byte[] synthesizeTts(String t, String v, String sp, boolean uk) {
        try {
            byte[] body = kokoroClient.get()
                    .uri(KOKORO, t, v, uk ? "uk" : "us", sp)
                    .retrieve()
                    .body(byte[].class);
            if (body == null || body.length < MIN_AUDIO_BYTES) {
                LOG.warn("tts upstream short/empty for '{}'", t.length() > 40 ? t.substring(0, 40) : t);
                return null;
            }
            return body;
        } catch (RestClientException e) {
            LOG.warn("tts fetch failed: {}", e.toString());
            return null;
        }
    }
}
