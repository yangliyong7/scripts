package com.icn.scripts.vocab;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.Data;

/**
 * 词汇二级分类元数据实体，对应 MySQL {@code vocabulary.vocab_subcategory}。
 * 通过 {@code cat_code} 外键关联一级分类 {@code vocab_category.code}。
 * JSON 输出 key 为 catCode / code / label / color / order / count。
 *
 * <p>{@code count} 不落库（{@code exist=false}），由 {@code /api/vocab/cats} 端点
 * 按 vocab_word（cat+sub）实时聚合填充。
 *
 * @author yangliyong
 */
@Data
@TableName("vocab_subcategory")
public class VocabSubcategory {

    /** 自增主键，不对外暴露。 */
    @JsonIgnore
    @TableId(type = IdType.AUTO)
    private Long id;

    /** 所属一级分类 code（外键 -> vocab_category.code）。 */
    @TableField("cat_code")
    private String catCode;

    private String code;
    private String label;
    /** 主题色 #RRGGBB，空串=继承一级。 */
    private String color;

    /** 该一级内的显示顺序（DB 列名 sort_order；字段名避开 SQL 保留字 order，JSON key 仍为 order）。 */
    @TableField("sort_order")
    @JsonProperty("order")
    private Integer sortOrder;

    /** 该二级分类词条数，由聚合计算，非数据库列。 */
    @TableField(exist = false)
    private long count;
}
