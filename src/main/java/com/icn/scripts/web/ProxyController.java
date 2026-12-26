package com.icn.scripts.web;

import com.icn.scripts.config.AppProperties;
import java.net.URI;
import java.net.http.HttpClient;
import java.time.Duration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClient;

/**
 * Java port of static/proxy.js "/proxy?url=".
 * Some podcast RSS hosts (TED via acast, VOA via voanews) send no Access-Control-Allow-Origin,
 * so the browser cannot fetch the episode list directly. This endpoint fetches upstream,
 * follows redirects manually (capped), and re-serves the body with CORS: *.
 *
 * <p>HTTP 走 Spring 推荐的 {@link RestClient}，但因为是"任意 URL 透传代理"，需要三件非常规能力，
 * 所以用 {@code .exchange()} 逐跳处理而非 {@code .retrieve()}：
 * (1) 不自动跟随重定向——底层 JDK client 设 {@code Redirect.NEVER}，把 3xx 交回我们自己数跳数、解析
 * {@code Location}；(2) 原样把上游 4xx/5xx 状态透传给前端；(3) 读上游 {@code Content-Type} 再回写。
 * 传入的是 {@link URI} 对象而非模板串，避免把被代理 URL 当模板二次编码（URL 里可能有 {}、%、已编码字符）。
 *
 * @author yangliyong
 */
@RestController
public class ProxyController {

    /** 只代理 http(s)，其它 scheme（file:、jar: 等）一律拒绝。 */
    private static final String SCHEME_HTTP = "http";
    private static final String SCHEME_HTTPS = "https";

    private final AppProperties props;
    private final RestClient restClient;

    public ProxyController(AppProperties props) {
        this.props = props;
        // 自己手动跟随、限跳数（3xx 交回本类按 maxRedirects 计数）
        HttpClient http = HttpClient.newBuilder()
                .followRedirects(HttpClient.Redirect.NEVER)
                .connectTimeout(Duration.ofMillis(props.getProxy().getConnectTimeoutMs()))
                .build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(http);
        factory.setReadTimeout(Duration.ofMillis(props.getProxy().getReadTimeoutMs()));
        this.restClient = RestClient.builder()
                .requestFactory(factory)
                .defaultHeader(HttpHeaders.USER_AGENT, props.getProxy().getUserAgent())
                .defaultHeader(HttpHeaders.ACCEPT, "*/*")
                .build();
    }

    /** 单跳上游响应里我们要用到的部分（exchange 回调内读完即关流）。 */
    private record UpstreamResponse(int status, String location, String contentType, byte[] body) {}

    @GetMapping("/proxy")
    public ResponseEntity<byte[]> proxy(@RequestParam(value = "url", required = false) String url) {
        HttpHeaders cors = new HttpHeaders();
        cors.set(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "*");
        cors.setCacheControl("no-store");

        if (url == null || url.isBlank()) {
            return new ResponseEntity<>("need ?url=".getBytes(), new HttpHeaders(), HttpStatus.BAD_REQUEST);
        }

        AppProperties.Proxy cfg = props.getProxy();
        String current = url;
        try {
            for (int hop = 0; hop <= cfg.getMaxRedirects(); hop++) {
                URI uri;
                try {
                    uri = URI.create(current);
                } catch (IllegalArgumentException e) {
                    return new ResponseEntity<>("bad url".getBytes(), cors, HttpStatus.BAD_REQUEST);
                }
                String scheme = uri.getScheme();
                if (!SCHEME_HTTP.equals(scheme) && !SCHEME_HTTPS.equals(scheme)) {
                    return new ResponseEntity<>("only http(s) allowed".getBytes(), cors, HttpStatus.BAD_REQUEST);
                }

                UpstreamResponse up = restClient.get()
                        .uri(uri)
                        .exchange((request, response) -> {
                            HttpHeaders h = response.getHeaders();
                            return new UpstreamResponse(
                                    response.getStatusCode().value(),
                                    h.getFirst(HttpHeaders.LOCATION),
                                    h.getFirst(HttpHeaders.CONTENT_TYPE),
                                    response.getBody().readAllBytes());
                        });
                if (up == null) {
                    return new ResponseEntity("upstream empty".getBytes(), cors, HttpStatus.BAD_GATEWAY);
                }

                int code = up.status();
                if (code >= 301 && code <= 308) {
                    if (up.location() == null || up.location().isBlank()) {
                        return new ResponseEntity(("upstream " + code).getBytes(), cors, HttpStatus.BAD_GATEWAY);
                    }
                    current = uri.resolve(up.location()).toString();
                    continue;
                }

                if (code >= 400) {
                    return new ResponseEntity(("upstream " + code).getBytes(), cors, HttpStatus.valueOf(code));
                }

                MediaType mt;
                try {
                    mt = MediaType.parseMediaType(up.contentType() == null ? "application/octet-stream" : up.contentType());
                } catch (RuntimeException e) {
                    mt = MediaType.APPLICATION_OCTET_STREAM;
                }
                cors.setContentType(mt);
                return new ResponseEntity<>(up.body(), cors, HttpStatus.OK);
            }
            return new ResponseEntity<>("too many redirects".getBytes(), cors, HttpStatus.BAD_GATEWAY);
        } catch (Exception e) {
            return new ResponseEntity(("fetch error " + e.getMessage()).getBytes(), cors, HttpStatus.BAD_GATEWAY);
        }
    }
}
