package com.icn.scripts.vocab;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

/**
 * 词义向量表实体，对应 MySQL {@code vocabulary.vocab_vector}。
 *
 * <p>自然键是 word（不是 id）：id 会随重建/插入变化，word 稳定。前端语义检索仍按
 * word 查槽位，所以整张表天然「按词对齐」，行序无意义。
 *
 * <p>vec 是 384 维 int8 量化向量（原 vectors.js 的 x127 量化格式），长度 = dim 字节。
 *
 * @author yangliyong
 */
@Data
@TableName("vocab_vector")
public class VocabVector {

    /** 单词（小写，自然键 / 主键；INPUT = 由程序给值，不用自增）。 */
    @TableId(type = IdType.INPUT)
    private String word;

    /** 向量维度（MiniLM 为 384）。 */
    private Integer dim;

    /** embedding 模型标识（换模型时用于判断哪些行过期）。 */
    private String model;

    /** int8 x127 量化向量，长度 = dim。 */
    private byte[] vec;

    /** 释义 md5（释义变了才需要重算该行）。 */
    private String meaningHash;

    /** 更新时间（数据库维护，仅审计用）。 */
    private java.util.Date updatedAt;
}
