package com.icn.scripts.vocab;

/**
 * 后台增删改的提交体。仅开放「核心字段」给编辑：单词、音标、中文释义、例句。
 * 其余字段（freq/cat/sub/memo/c）为只读，创建时留默认值，后续由脚本维护。
 */
public class VocabWordForm {

    private String word;
    private String phonetic;
    private String meaning;
    private String sentence;

    public String getWord() { return word; }
    public void setWord(String word) { this.word = word; }

    public String getPhonetic() { return phonetic; }
    public void setPhonetic(String phonetic) { this.phonetic = phonetic; }

    public String getMeaning() { return meaning; }
    public void setMeaning(String meaning) { this.meaning = meaning; }

    public String getSentence() { return sentence; }
    public void setSentence(String sentence) { this.sentence = sentence; }
}
