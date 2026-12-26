package com.icn.scripts.vocab;

/**
 * 后台管理列表的返回行。与 {@link VocabWord} 相比额外暴露 {@code id}（前台 /api/vocab/all 出于
 * 兼容不暴露 id，但后台改删必须凭 id 定位行）与 {@code disabled} 停用标记。
 *
 * @author yangliyong
 */
public class VocabAdminRow {

    private Long id;
    private String word;
    private Integer freq;
    private String phonetic;
    private String meaning;
    private String sentence;
    private String memo;
    private String cat;
    private String catLabel;
    private String sub;
    private String subLabel;
    private String c;
    private Integer disabled;

    public static VocabAdminRow of(VocabWord w) {
        VocabAdminRow r = new VocabAdminRow();
        r.id = w.getId();
        r.word = w.getWord();
        r.freq = w.getFreq();
        r.phonetic = w.getPhonetic();
        r.meaning = w.getMeaning();
        r.sentence = w.getSentence();
        r.memo = w.getMemo();
        r.cat = w.getCat();
        r.catLabel = w.getCatLabel();
        r.sub = w.getSub();
        r.subLabel = w.getSubLabel();
        r.c = w.getC();
        r.disabled = w.getDisabled();
        return r;
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getWord() { return word; }
    public void setWord(String word) { this.word = word; }

    public Integer getFreq() { return freq; }
    public void setFreq(Integer freq) { this.freq = freq; }

    public String getPhonetic() { return phonetic; }
    public void setPhonetic(String phonetic) { this.phonetic = phonetic; }

    public String getMeaning() { return meaning; }
    public void setMeaning(String meaning) { this.meaning = meaning; }

    public String getSentence() { return sentence; }
    public void setSentence(String sentence) { this.sentence = sentence; }

    public String getMemo() { return memo; }
    public void setMemo(String memo) { this.memo = memo; }

    public String getCat() { return cat; }
    public void setCat(String cat) { this.cat = cat; }

    public String getCatLabel() { return catLabel; }
    public void setCatLabel(String catLabel) { this.catLabel = catLabel; }

    public String getSub() { return sub; }
    public void setSub(String sub) { this.sub = sub; }

    public String getSubLabel() { return subLabel; }
    public void setSubLabel(String subLabel) { this.subLabel = subLabel; }

    public String getC() { return c; }
    public void setC(String c) { this.c = c; }

    public Integer getDisabled() { return disabled; }
    public void setDisabled(Integer disabled) { this.disabled = disabled; }
}
