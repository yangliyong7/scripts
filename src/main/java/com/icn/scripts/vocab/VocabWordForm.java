package com.icn.scripts.vocab;

import com.icn.scripts.vocab.VocabValidationGroups.Create;
import com.icn.scripts.vocab.VocabValidationGroups.Update;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

/**
 * 后台增删改的提交体。开放「核心字段」编辑：单词、音标、中文释义、例句，以及分类——
 * 用一级/二级分类的主键 id（catId/subId）与后端交互，后端据此回填冗余的
 * cat/cat_label/sub/sub_label，保证分类名与分类表同步。freq/memo/c 等仍只读。
 *
 * <p>校验约束显式挂在 {@link Create} 与 {@link Update} 两个分组上（而非默认分组），
 * 因为 controller 用 {@code @Validated(分组)} 触发校验，默认分组的约束不会被执行。
 * word 非空、catId/subId 必须为正整数（挡 null/0/负数，杜绝用 0 或空串变相清空分类）。
 *
 * @author yangliyong
 */
public class VocabWordForm {

    @NotBlank(message = "单词不能为空", groups = {Create.class, Update.class})
    private String word;
    private String phonetic;
    private String meaning;
    private String sentence;

    @NotNull(message = "一级分类不能为空", groups = {Create.class, Update.class})
    @Positive(message = "一级分类不能为空", groups = {Create.class, Update.class})
    private Long catId;

    @NotNull(message = "二级分类不能为空", groups = {Create.class, Update.class})
    @Positive(message = "二级分类不能为空", groups = {Create.class, Update.class})
    private Long subId;

    public String getWord() { return word; }
    public void setWord(String word) { this.word = word; }

    public String getPhonetic() { return phonetic; }
    public void setPhonetic(String phonetic) { this.phonetic = phonetic; }

    public String getMeaning() { return meaning; }
    public void setMeaning(String meaning) { this.meaning = meaning; }

    public String getSentence() { return sentence; }
    public void setSentence(String sentence) { this.sentence = sentence; }

    public Long getCatId() { return catId; }
    public void setCatId(Long catId) { this.catId = catId; }

    public Long getSubId() { return subId; }
    public void setSubId(Long subId) { this.subId = subId; }
}
