package com.icn.scripts.web;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.Duration;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClient;

/**
 * 单词联想查询：后台新增单词时自动补齐四个字段。
 *
 * <ul>
 *   <li>{@code phonetic} + {@code meaning}：查有道词典 JSON 接口（{@code dict.youdao.com/jsonapi}），
 *       这是中文释义/音标的权威来源。</li>
 *   <li>{@code sentence} + {@code memo}：由大模型生成（DeepSeek），因为词典里的例句往往很长、
 *       带中文翻译或不适合当词条例句，memo 也需要"用简单英文解释"的风格。</li>
 * </ul>
 *
 * 返回结构：{@code { word, phonetic, meaning, sentence, memo, source }}。
 * 查不到/生成失败时相应字段为空串（HTTP 仍是 200），前端只填空框、不覆盖已填内容。
 *
 * @author yangliyong
 */
@RestController
public class LookupController {

    private static final Logger LOG = LoggerFactory.getLogger(LookupController.class);

    /** 有道词典 JSON 接口（q=查询词）。 */
    private static final String YOUDAO_JSONAPI = "https://dict.youdao.com/jsonapi?q={q}";
    /** DeepSeek chat completions（memo/例句用）。 */
    private static final String LLM_URL = "https://api.deepseek.com/v1/chat/completions";
    /** 大模型 apiKey（环境变量 DEEPSEEK_API_KEY 优先，缺省用项目里 fill_memo.py 同一个 key）。 */
    private static final String LLM_KEY_ENV = "DEEPSEEK_API_KEY";
    private static final String LLM_KEY_DEFAULT = "sk-171695e4bf254a6493cebf6c583cb175";
    private static final String LLM_MODEL = "deepseek-chat";
    /** 查询词长度上限（防止把整句当单词查）。 */
    private static final int MAX_WORD_LEN = 40;
    /** 释义长度上限（和 vocab_word.meaning 的 512 对齐）。 */
    private static final int MAX_MEANING_LEN = 512;
    /** 例句长度上限（和 vocab_word.sentence 的 512 对齐）。 */
    private static final int MAX_SENTENCE_LEN = 512;
    /** memo 长度上限（和 vocab_word.memo 的 256 对齐）。 */
    private static final int MAX_MEMO_LEN = 256;

    private final ObjectMapper mapper = new ObjectMapper();
    private final RestClient youdao;
    private final RestClient llm;

    public LookupController() {
        Duration connect = Duration.ofSeconds(5);
        Duration read = Duration.ofSeconds(15);
        this.youdao = RestClient.builder()
                .requestFactory(new org.springframework.http.client.JdkClientHttpRequestFactory(
                        java.net.http.HttpClient.newBuilder().connectTimeout(connect).build()))
                .defaultHeader("User-Agent", "Mozilla/5.0 (compatible; vocab-lookup/1.0)")
                .build();
        this.llm = RestClient.builder()
                .requestFactory(new org.springframework.http.client.JdkClientHttpRequestFactory(
                        java.net.http.HttpClient.newBuilder().connectTimeout(connect).build()))
                .build();
        LOG.info("lookup controller ready (youdao + deepseek {}, key env {})",
                LLM_MODEL, System.getenv(LLM_KEY_ENV) != null ? "set" : "default");
    }

    /**
     * 查单词信息：有道给音标/中文释义，模型给例句/memo。
     *
     * @param word 英文单词
     * @return 查询结果（失败的字段为空串）
     */
    @GetMapping("/api/lookup")
    public LookupResult lookup(@RequestParam(value = "word", required = false) String word) {
        String w = word == null ? "" : word.trim();
        if (w.isEmpty() || w.length() > MAX_WORD_LEN) {
            return new LookupResult(w, "", "", "", "", "none");
        }
        String phonetic = "";
        String meaning = "";
        try {
            JsonNode root = fetchYoudao(w);
            if (root != null) {
                JsonNode ecWord = root.path("ec").path("word").path(0);
                if (!ecWord.isMissingNode()) {
                    phonetic = firstPhonetic(ecWord.path("usphone").asText(""), ecWord.path("ukphone").asText(""));
                    meaning = joinMeaning(ecWord.path("trs"));
                }
                if (meaning.isEmpty()) {
                    // 没有词典释义时退：simple.explain（带词性）→ 网络释义 → 双语例句里的中文
                    meaning = root.path("simple").path("word").path(0).path("explain").asText("").trim();
                }
                if (meaning.isEmpty()) {
                    meaning = joinMeaning(root.path("web_trans").path("web-translation").path(0).path("trans"));
                }
                if (meaning.isEmpty()) {
                    meaning = firstChinese(root.path("blng_sents_part").path("sentence-pair"));
                }
            }
        } catch (Exception e) {
            LOG.debug("youdao lookup failed for '{}': {}", w, e.toString());
        }

        String sentence = "";
        String memo = "";
        try {
            String[] gen = generate(w, meaning);
            sentence = gen[0];
            memo = gen[1];
        } catch (Exception e) {
            LOG.warn("llm generate failed for '{}': {}", w, e.toString());
        }

        String source = (meaning.isEmpty() ? "" : "youdao") + (sentence.isEmpty() && memo.isEmpty() ? "" : "+llm");
        return new LookupResult(w,
                clip(phonetic, MAX_WORD_LEN),
                clip(meaning, MAX_MEANING_LEN),
                clip(sentence, MAX_SENTENCE_LEN),
                clip(memo, MAX_MEMO_LEN),
                source.isEmpty() ? "none" : source);
    }

    /** GET 有道 jsonapi；返回 null 表示没拿到有效内容。 */
    private JsonNode fetchYoudao(String word) throws Exception {
        byte[] body = youdao.get().uri(YOUDAO_JSONAPI, word).retrieve().body(byte[].class);
        if (body == null || body.length == 0) {
            return null;
        }
        return mapper.readTree(body);
    }

    /** 音标：有道会返回「A; B; C」多个候选，只留第一个（美音优先）。 */
    private String firstPhonetic(String us, String uk) {
        String v = us == null ? "" : us.trim();
        if (v.isEmpty()) {
            v = uk == null ? "" : uk.trim();
        }
        int semi = v.indexOf(';');
        if (semi > 0) {
            v = v.substring(0, semi).trim();
        }
        return v;
    }

    /** 把 ec.trs[].tr[].l.i（或 web-translation.trans[].value）拼成「n. xxx；v. yyy」。 */
    private String joinMeaning(JsonNode trs) {
        if (!trs.isArray()) {
            return "";
        }
        StringBuilder sb = new StringBuilder();
        for (JsonNode t : trs) {
            JsonNode trArr = t.path("tr");
            if (trArr.isArray() && trArr.size() > 0) {
                for (JsonNode one : trArr) {
                    // 有道的 l.i 可能是字符串，也可能是字符串数组（如 ["n. 妾；情妇"]）
                    JsonNode iNode = one.path("l").path("i");
                    if (iNode.isArray()) {
                        for (JsonNode part : iNode) {
                            String s = part.asText("").trim();
                            if (!s.isEmpty()) {
                                append(sb, s);
                            }
                        }
                    } else {
                        String s = iNode.asText("").trim();
                        if (!s.isEmpty()) {
                            append(sb, s);
                        }
                    }
                }
            } else {
                String v = t.path("value").asText("").trim();
                if (!v.isEmpty()) {
                    append(sb, v);
                }
            }
        }
        return sb.toString();
    }

    private void append(StringBuilder sb, String s) {
        // 库里既有风格：多条释义（不同词性）用空格分隔，如 "adj. … n. …"
        if (sb.length() > 0) {
            sb.append(' ');
        }
        sb.append(s);
    }

    /** 兜底：从双语例句对里取第一个中文译文（都没有就空串）。 */
    private String firstChinese(JsonNode pairs) {
        if (!pairs.isArray()) {
            return "";
        }
        for (JsonNode p : pairs) {
            String s = p.path("sentence-translation").asText("").trim();
            if (!s.isEmpty()) {
                return s;
            }
        }
        return "";
    }

    /**
     * 让 DeepSeek 生成「例句 + memo」。
     *
     * @param word    单词
     * @param meaning 有道的中文释义（给模型当语境，避免例句跑偏）
     * @return {@code [sentence, memo]}（失败时各有可能是空串）
     */
    private String[] generate(String word, String meaning) throws Exception {
        String key = System.getenv(LLM_KEY_ENV);
        if (key == null || key.isBlank()) {
            key = LLM_KEY_DEFAULT;
        }
        ObjectNode body = mapper.createObjectNode();
        body.put("model", LLM_MODEL);
        body.put("temperature", 0.7);
        body.put("max_tokens", 400);
        ArrayNode msgs = body.putArray("messages");
        msgs.addObject().put("role", "system")
                .put("content", "You are a concise English lexicographer for a vocabulary study site. "
                        + "Reply with ONLY a JSON object, no markdown, no commentary.");
        msgs.addObject().put("role", "user").put("content",
                "Word: " + word + (meaning.isEmpty() ? "" : "\nChinese meaning: " + meaning) + "\n\n"
                        + "Return exactly this JSON shape:\n"
                        + "{\"sentence\": \"<one natural English example sentence, 8-20 words, "
                        + "the word must appear in it, no Chinese>\", "
                        + "\"memo\": \"<a 5-15 word plain-English definition / memory hook, "
                        + "same style as: 'the act of taking a child into your family'>\"}");

        String auth = "Bearer " + key;
        String resp = llm.post().uri(LLM_URL)
                .header("Authorization", auth)
                .header("Content-Type", "application/json")
                .body(mapper.writeValueAsString(body))
                .retrieve()
                .body(String.class);
        if (resp == null || resp.isBlank()) {
            return new String[]{"", ""};
        }
        JsonNode root = mapper.readTree(resp);
        String content = root.path("choices").path(0).path("message").path("content").asText("");
        // 模型有时会把 JSON 包在 ```json ... ``` 里
        content = content.trim();
        int open = content.indexOf('{');
        int close = content.lastIndexOf('}');
        if (open >= 0 && close > open) {
            content = content.substring(open, close + 1);
        }
        try {
            JsonNode out = mapper.readTree(content);
            return new String[]{
                    out.path("sentence").asText("").trim(),
                    out.path("memo").asText("").trim()};
        } catch (Exception e) {
            LOG.warn("llm json parse failed for '{}': {} / raw={}", word, e.toString(),
                    content.length() > 200 ? content.substring(0, 200) : content);
            return new String[]{"", ""};
        }
    }

    private String clip(String s, int max) {
        String v = s == null ? "" : s.trim();
        return v.length() <= max ? v : v.substring(0, max);
    }

    /** 查询结果：音标/中文释义（有道）＋ 例句/memo（模型）。 */
    public record LookupResult(String word, String phonetic, String meaning,
                               String sentence, String memo, String source) {
    }
}
