package com.icn.scripts.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Binds the {@code app.*} block in application.yml.
 * content-root: filesystem location used for the backend ASR/embedding model files (models/...).
 * All static web pages and assets are served from the classpath (src/main/resources/static).
 * index-redirect: target URL for "/".
 *
 * @author yangliyong
 */
@ConfigurationProperties(prefix = "app")
public class AppProperties {

    private String contentRoot = ".";
    private String indexRedirect = "/index.html";
    private Proxy proxy = new Proxy();
    private Asr asr = new Asr();
    private Embed embed = new Embed();
    private Vocab vocab = new Vocab();

    public String getContentRoot() { return contentRoot; }
    public void setContentRoot(String contentRoot) { this.contentRoot = contentRoot; }

    public String getIndexRedirect() { return indexRedirect; }
    public void setIndexRedirect(String indexRedirect) { this.indexRedirect = indexRedirect; }

    public Proxy getProxy() { return proxy; }
    public void setProxy(Proxy proxy) { this.proxy = proxy; }

    public Asr getAsr() { return asr; }
    public void setAsr(Asr asr) { this.asr = asr; }

    public Embed getEmbed() { return embed; }
    public void setEmbed(Embed embed) { this.embed = embed; }

    public Vocab getVocab() { return vocab; }
    public void setVocab(Vocab vocab) { this.vocab = vocab; }

    public static class Proxy {
        private String userAgent = "scripts-proxy";
        private int connectTimeoutMs = 20000;
        private int readTimeoutMs = 20000;
        private int maxRedirects = 6;

        public String getUserAgent() { return userAgent; }
        public void setUserAgent(String userAgent) { this.userAgent = userAgent; }

        public int getConnectTimeoutMs() { return connectTimeoutMs; }
        public void setConnectTimeoutMs(int connectTimeoutMs) { this.connectTimeoutMs = connectTimeoutMs; }

        public int getReadTimeoutMs() { return readTimeoutMs; }
        public void setReadTimeoutMs(int readTimeoutMs) { this.readTimeoutMs = readTimeoutMs; }

        public int getMaxRedirects() { return maxRedirects; }
        public void setMaxRedirects(int maxRedirects) { this.maxRedirects = maxRedirects; }
    }

    public static class Asr {
        // Vosk streaming ASR is the only recognizer now (live subtitles + podcast full transcript).
        // The old Whisper model-path/threads/language/translate fields were removed with WhisperService.
        private boolean enabled = true;
        private String voskModelPath = "models/vosk-model-small-en-us-0.15";
        // ffmpeg executable used to decode the live stream to PCM. Defaults to "ffmpeg" (found on
        // PATH). On locked-down machines where PATH-resolved ffmpeg cannot be executed, set an
        // absolute path to an allowed copy via app.asr.ffmpeg-path.
        private String ffmpegPath = "ffmpeg";

        public boolean isEnabled() { return enabled; }
        public void setEnabled(boolean enabled) { this.enabled = enabled; }

        public String getVoskModelPath() { return voskModelPath; }
        public void setVoskModelPath(String voskModelPath) { this.voskModelPath = voskModelPath; }

        public String getFfmpegPath() { return ffmpegPath; }
        public void setFfmpegPath(String ffmpegPath) { this.ffmpegPath = ffmpegPath; }
    }

    public static class Embed {
        private boolean enabled = true;
        private String modelPath = "models/minilm/model_quantized.onnx";
        private String tokenizerPath = "models/minilm/tokenizer.json";
        private int maxLength = 128;

        public boolean isEnabled() { return enabled; }
        public void setEnabled(boolean enabled) { this.enabled = enabled; }

        public String getModelPath() { return modelPath; }
        public void setModelPath(String modelPath) { this.modelPath = modelPath; }

        public String getTokenizerPath() { return tokenizerPath; }
        public void setTokenizerPath(String tokenizerPath) { this.tokenizerPath = tokenizerPath; }

        public int getMaxLength() { return maxLength; }
        public void setMaxLength(int maxLength) { this.maxLength = maxLength; }
    }

    public static class Vocab {
        // 后台词库增删改的访问口令。写接口（POST/PUT/DELETE /api/vocab/admin/**）要求请求头
        // X-Admin-Token 与此值一致。留空则视为未启用后台（写接口一律 403），避免误开放写权限。
        private String adminToken = "";

        public String getAdminToken() { return adminToken; }
        public void setAdminToken(String adminToken) { this.adminToken = adminToken; }
    }
}
