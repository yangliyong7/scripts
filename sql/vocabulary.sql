-- vocabulary 词库 DDL（导出自主库：SHOW CREATE TABLE vocabulary.vocab_word）
-- 数据来源：src/main/resources/static/js/data.js 的 window.VOCAB（8000 条）
-- 同步工具：python3 tools/sync_mysql.py   （增量 upsert，--check 校验）

CREATE DATABASE IF NOT EXISTS `vocabulary`
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_0900_ai_ci;

USE `vocabulary`;

CREATE TABLE IF NOT EXISTS `vocab_word` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT COMMENT '自增主键',
  `word` varchar(21) NOT NULL COMMENT '单词（唯一）',
  `freq` int NOT NULL DEFAULT '0' COMMENT 'OpenSubtitles 2018 词频；0=语料未出现',
  `phonetic` varchar(46) NOT NULL DEFAULT '' COMMENT '音标，空串=无',
  `meaning` varchar(512) NOT NULL DEFAULT '' COMMENT '中文释义',
  `sentence` varchar(512) NOT NULL DEFAULT '' COMMENT '例句',
  `memo` varchar(256) NOT NULL DEFAULT '' COMMENT '英文释义/备注',
  `cat` varchar(9) NOT NULL DEFAULT '' COMMENT '一级分类 code',
  `cat_label` varchar(5) NOT NULL DEFAULT '' COMMENT '一级分类名',
  `sub` varchar(16) NOT NULL DEFAULT '' COMMENT '二级分类 code',
  `sub_label` varchar(10) NOT NULL DEFAULT '' COMMENT '二级分类名',
  `c` varchar(7) NOT NULL DEFAULT '' COMMENT '强调色 #RRGGBB，空串=无',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_word` (`word`),
  KEY `idx_cat` (`cat`),
  KEY `idx_sub` (`sub`),
  KEY `idx_freq` (`freq`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='词汇表（data.js / window.VOCAB 导入）';
