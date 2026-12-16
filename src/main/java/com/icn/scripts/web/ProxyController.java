package com.icn.scripts.web;

import com.icn.scripts.config.AppProperties;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Optional;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Java port of static/proxy.js "/proxy?url=".
 * Some podcast RSS hosts (TED via acast, VOA via voanews) send no Access-Control-Allow-Origin,
 * so the browser cannot fetch the episode list directly. This endpoint fetches upstream,
 * follows redirects manually (capped), and re-serves the body with CORS: *.
 */
@RestController
public class ProxyController {

    private final AppProperties props;
    private final HttpClient client;

    public ProxyController(AppProperties props) {
        this.props = props;
        this.client = HttpClient.newBuilder()
                .followRedirects(HttpClient.Redirect.NEVER)
                .connectTimeout(Duration.ofMillis(props.getProxy().getConnectTimeoutMs()))
                .build();
    }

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
                if (scheme == null || !(scheme.equals("http") || scheme.equals("https"))) {
                    return new ResponseEntity<>("only http(s) allowed".getBytes(), cors, HttpStatus.BAD_REQUEST);
                }

                HttpRequest req = HttpRequest.newBuilder(uri)
                        .GET()
                        .timeout(Duration.ofMillis(cfg.getReadTimeoutMs()))
                        .header("User-Agent", cfg.getUserAgent())
                        .header("Accept", "*/*")
                        .build();

                HttpResponse<byte[]> resp = client.send(req, HttpResponse.BodyHandlers.ofByteArray());
                int code = resp.statusCode();

                if (code >= 301 && code <= 308) {
                    Optional<String> loc = resp.headers().firstValue("location");
                    if (loc.isEmpty()) {
                        return new ResponseEntity(("upstream " + code).getBytes(), cors, HttpStatus.BAD_GATEWAY);
                    }
                    current = uri.resolve(loc.get()).toString();
                    continue;
                }

                if (code >= 400) {
                    return new ResponseEntity(("upstream " + code).getBytes(), cors, HttpStatus.valueOf(code));
                }

                String contentType = resp.headers().firstValue("content-type").orElse("application/octet-stream");
                cors.setContentType(org.springframework.http.MediaType.parseMediaType(contentType));
                return new ResponseEntity<>(resp.body(), cors, HttpStatus.OK);
            }
            return new ResponseEntity<>("too many redirects".getBytes(), cors, HttpStatus.BAD_GATEWAY);
        } catch (Exception e) {
            return new ResponseEntity(("fetch error " + e.getMessage()).getBytes(), cors, HttpStatus.BAD_GATEWAY);
        }
    }
}
