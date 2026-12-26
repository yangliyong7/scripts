package com.icn.scripts.vocab;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.Data;

import java.util.List;

/**
 * 词汇分类元数据实体，对应 MySQL {@code vocabulary.vocab_category}。
 * 字段沿用旧 data.js 的 window.VOCAB_CATS 结构以保持前端兼容；JSON 输出 key 为
 * code / label / color / icon / order / count。
 *
 * <p>注意：{@code count} 不落库（{@code exist=false}），由 {@code /api/vocab/cats}
 * 端点按 vocab_word 实时聚合填充，保证与实际词条数一致。
 *
 * @author yangliyong
 */
@Data
@TableName("vocab_category")
public class VocabCategory {

    /** 自增主键，不对外暴露。 */
    @JsonIgnore
    @TableId(type = IdType.AUTO)
    private Long id;

    private String code;
    private String label;
    /** 主题色 #RRGGBB，空串=无。 */
    private String color;
    /** emoji 图标。 */
    private String icon;

    /** 显示顺序（DB 列名 sort_order；字段名避开 SQL 保留字 order，JSON key 仍为 order）。 */
    @TableField("sort_order")
    @JsonProperty("order")
    private Integer sortOrder;

    /** 该分类词条数，由聚合计算，非数据库列。 */
    @TableField(exist = false)
    private long count;

    /** 该一级下的二级分类清单（来自 vocab_subcategory，按 sort_order 升序，count 实时聚合），非数据库列。 */
    @TableField(exist = false)
    private List<VocabSubcategory> subs;
}
