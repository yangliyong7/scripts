package com.icn.scripts.web;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Duration;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClient;

/**
 * 单词联想查询：后台新增单词时，输入单词自动补齐 音标 / 中文释义 / 例句 / 英文释义。
 *
 * <p>数据源是有道公开词典 JSON 接口（无需 key）：{@code https://dict.youdao.com/jsonapi?q=WORD}。
 * 只读、可缓存，不写任何数据。返回结构：
 * <pre>
 * { word, phonetic, meaning, meaningEn, sentence }
 * </pre>
 * 查不到时返回 200 + 空字段（不报错）。
 *
 * @author yangliyong
 */
@RestController
public class LookupController {

    private static final Logger LOG = LoggerFactory.getLogger(LookupController.class);

    /** 有道词典 JSON 接口（q=查询词）。 */
    private static final String YOUDAO_JSONAPI = "https://dict.youdao.com/jsonapi?q={q}";
    /** 查询词长度上限（防止把整句当单词查）。 */
    private static final int MAX_WORD_LEN = 40;
    /** 例句优先取"英英/双语句库"里的句子，最多取这句长度。 */
    private static final int MAX_SENTENCE_LEN = 500;
    /** 释义长度上限（和 vocab_word.meaning 的 512 对齐）。 */
    private static final int MAX_MEANING_LEN = 512;

    /** 从有道响应里挑最早出现的几个句子字段（双语句库优先）。 */
    private static final String[] SENTENCE_FIELDS = {"sentence", "sentence-eng"};

    private final ObjectMapper mapper = new ObjectMapper();
    private final RestClient youdao;

    public LookupController() {
        this.youdao = RestClient.builder()
                .requestFactory(new org.springframework.http.client.JdkClientHttpRequestFactory(
                        java.net.http.HttpClient.newBuilder()
                                .connectTimeout(Duration.ofSeconds(5))
                                .build()))
                .defaultHeader("User-Agent", "Mozilla/5.0 (compatible; vocab-lookup/1.0)")
                .build();
    }

    /**
     * 查单词信息（音标 / 中文释义 / 英文释义 / 例句）。
     *
     * @param word 英文单词
     * @return 查询结果（查不到时各字段为空串）
     */
    @GetMapping("/api/lookup")
    public LookupResult lookup(@RequestParam(value = "word", required = false) String word) {
        String w = word == null ? "" : word.trim();
        if (w.isEmpty() || w.length() > MAX_WORD_LEN) {
            return new LookupResult(w, "", "", "", "");
        }
        try {
            byte[] body = youdao.get()
                    .uri(YOUDAO_JSONAPI, w)
                    .retrieve()
                    .body(byte[].class);
            if (body == null || body.length == 0) {
                return new LookupResult(w, "", "", "", "");
            }
            JsonNode root = mapper.readTree(body);
            return parse(w, root);
        } catch (Exception e) {
            LOG.debug("lookup failed for '{}': {}", w, e.toString());
            return new LookupResult(w, "", "", "", "");
        }
    }

    /** 把有道 JSON 拆成我们要的四个字段（缺的给空串）。 */
    private LookupResult parse(String word, JsonNode root) {
        String phonetic = "";
        String meaning = "";
        String meaningEn = "";
        String sentence = "";

        JsonNode ecWord = root.path("ec").path("word").path(0);
        if (!ecWord.isMissingNode()) {
            phonetic = firstText(ecWord, "usphone", "ukphone");
            // 有道会返回「ˈkɒŋkjubaɪn; ˈkɒŋkjʊbaɪn; …」——只留第一个
            int semi = phonetic.indexOf(';');
            if (semi > 0) {
                phonetic = phonetic.substring(0, semi).trim();
            }
            meaning = joinMeaning(ecWord.path("trs"));
        }
        if (meaning.isEmpty()) {
            // 中文释义依次退：simple.explain → web_trans（网络释义）
            meaning = root.path("simple").path("word").path(0).path("explain").asText("").trim();
        }
        if (meaning.isEmpty()) {
            meaning = joinMeaning(root.path("web_trans").path("web-translation").path(0).path("trans"));
        }
        JsonNode ee = root.path("ee").path("word");
        if (!ee.isMissingNode()) {
            meaningEn = joinMeaning(ee.path("trs"));
        }
        sentence = pickSentence(root);
        return new LookupResult(word,
                clip(phonetic, MAX_WORD_LEN),
                clip(meaning, MAX_MEANING_LEN),
                clip(meaningEn, MAX_MEANING_LEN),
                clip(sentence, MAX_SENTENCE_LEN));
    }

    /** 依次取第一个非空字段（有道的音标字段名在不同词条里会缺一个）。 */
    private String firstText(JsonNode node, String... fields) {
        for (String f : fields) {
            String v = node.path(f).asText("").trim();
            if (!v.isEmpty()) {
                return v;
            }
        }
        return "";
    }

    /** 把 ec.trs[].tr[].l.i（或 web-translation.trans[].value）拼成「n. xxx；v. yyy」形式。 */
    private String joinMeaning(JsonNode trs) {
        if (!trs.isArray()) {
            return "";
        }
        StringBuilder sb = new StringBuilder();
        for (JsonNode t : trs) {
            JsonNode trArr = t.path("tr");
            if (trArr.isArray() && trArr.size() > 0) {
                for (JsonNode one : trArr) {
                    String s = one.path("l").path("i").asText("").trim();
                    if (!s.isEmpty()) {
                        append(sb, s);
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
        if (sb.length() > 0) {
            sb.append("；");
        }
        sb.append(s);
    }

    /** 从双语例句库里挑一句（优先 sentence，其次 sentence-eng），再退到权威例句。 */
    private String pickSentence(JsonNode root) {
        for (JsonNode pair : root.path("blng_sents_part").path("sentence-pair")) {
            for (String f : SENTENCE_FIELDS) {
                String s = pair.path(f).asText("").trim();
                if (!s.isEmpty()) {
                    return s;
                }
            }
        }
        for (JsonNode pair : root.path("auth_sents_part").path("sent")) {
            String s = pair.path("s").asText("").trim();
            if (!s.isEmpty()) {
                return s;
            }
        }
        return "";
    }

    private String clip(String s, int max) {
        String v = s == null ? "" : s.trim();
        return v.length() <= max ? v : v.substring(0, max);
    }

    /** 查询结果：音标 / 中文释义 / 英文释义 / 例句（查不到就是空串）。 */
    public record LookupResult(String word, String phonetic, String meaning, String meaningEn, String sentence) {
    }
}
