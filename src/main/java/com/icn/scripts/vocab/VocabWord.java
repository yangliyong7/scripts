package com.icn.scripts.vocab;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import com.fasterxml.jackson.annotation.JsonIgnore;
import lombok.Data;

/**
 * 词汇表实体，对应 MySQL {@code vocabulary.vocab_word}。
 * 字段顺序/命名沿用旧 data.js 的 window.VOCAB（Java 驼峰，MySQL 下划线），保持前端兼容。
 *
 * @author yangliyong
 */
@Data
@TableName("vocab_word")
public class VocabWord {

    /** 自增主键，不对外暴露。 */
    @JsonIgnore
    @TableId(type = IdType.AUTO)
    private Long id;

    private String word;
    private Integer freq;
    private String phonetic;
    private String meaning;
    private String sentence;
    /** 英文释义/记忆技巧，空串=无。 */
    private String memo;
    private String cat;

    @TableField("cat_label")
    private String catLabel;

    private String sub;

    @TableField("sub_label")
    private String subLabel;

    /** 强调色 #RRGGBB，空串=无。 */
    private String c;

    /** 软删除/停用标记：0=启用，1=停用。行始终保留在 vocab_word 中，
     *  停用词在各展示页过滤掉，但 /api/vocab/all 仍原样返回（dashboard 的语义检索按 word
     *  查向量表，行序无关；保留行只是让 id 稳定、便于回滚）。 */
    private Integer disabled;
}
