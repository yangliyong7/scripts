#!/usr/bin/env python3
"""把 static/js/data.js（window.VOCAB）导入/回填 MySQL 表 vocabulary.vocab_word。

数据源现状：MySQL 表 vocabulary.vocab_word 才是唯一数据源，页面通过后端接口从库里取数；
data.js 已退役为历史快照。本脚本是「data.js -> 表」的单向导入器，用于 bootstrap 或灾难恢复
（把某份 data.js 快照灌回库），不是日常步骤。日常增改请直接写库（fill_*/move_words/sync_sentences）。

增量策略（避免每次全量重建）：
- 以 word 为主键（表上 uk_word 唯一索引），逐条比对 9 个业务字段。
- 仅当某条记录在库里不存在、或任一字段不同时，才写该行（INSERT / UPDATE）。
- 库里存在但 data.js 已删除的 word：默认只报告；加 --prune 才删除。
- 内容完全一致时不写任何东西（避免无谓 diff/锁）。
- 全程包在一个事务里，任何一步失败整体回滚。

数据源字段 -> 表列：
    word        -> word
    freq        -> freq
    phonetic    -> phonetic
    meaning     -> meaning
    sentence    -> sentence
    cat         -> cat
    catLabel    -> cat_label
    sub         -> sub
    subLabel    -> sub_label
    c           -> c

用法：
    python3 tools/sync_mysql.py                # 增量同步（只写有变化的行）
    python3 tools/sync_mysql.py --dry-run      # 只统计不写库
    python3 tools/sync_mysql.py --prune        # 同时删除 data.js 里已不存在的词
    python3 tools/sync_mysql.py --check        # 只检查差异，有差异 exit 1
    python3 tools/sync_mysql.py --full         # 忽略比对，全部重新写一遍（幂等）

连接参数（优先级从高到低）：
    环境变量 MYSQL_HOST/PORT/USER/PASSWORD/DATABASE，命令行选项 --host/--port/--user/--password/--database，
    缺省使用本机 socket 的 root（auth_socket），即命令行选项留空即可。

依赖：mysql 客户端（未装 PyMySQL 时用 `mysql` CLI 走 stdin 执行 SQL）。
"""
import argparse
import json
import os
import shutil
import subprocess
import sys

TABLE = "vocab_word"
SCHEMA = "vocabulary"

# data.js 字段 -> MySQL 列（顺序即 INSERT 列顺序）
FIELDS = [
    ("word", "word"),
    ("freq", "freq"),
    ("phonetic", "phonetic"),
    ("meaning", "meaning"),
    ("sentence", "sentence"),
    ("memo", "memo"),
    ("cat", "cat"),
    ("catLabel", "cat_label"),
    ("sub", "sub"),
    ("subLabel", "sub_label"),
    ("c", "c"),
]

DDL = """CREATE TABLE IF NOT EXISTS {schema}.{table} (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '自增主键',
  word        VARCHAR(21)  NOT NULL COMMENT '单词（唯一）',
  freq        INT          NOT NULL DEFAULT 0 COMMENT 'OpenSubtitles 2018 词频；0=语料未出现',
  phonetic    VARCHAR(46)  NOT NULL DEFAULT '' COMMENT '音标，空串=无',
  meaning     VARCHAR(512) NOT NULL DEFAULT '' COMMENT '中文释义',
  sentence    VARCHAR(512) NOT NULL DEFAULT '' COMMENT '例句',
  memo        VARCHAR(256) NOT NULL DEFAULT '' COMMENT '英文释义/备注',
  cat         VARCHAR(9)   NOT NULL DEFAULT '' COMMENT '一级分类 code',
  cat_label   VARCHAR(5)   NOT NULL DEFAULT '' COMMENT '一级分类名',
  sub         VARCHAR(16)  NOT NULL DEFAULT '' COMMENT '二级分类 code',
  sub_label   VARCHAR(10)  NOT NULL DEFAULT '' COMMENT '二级分类名',
  c           VARCHAR(7)   NOT NULL DEFAULT '' COMMENT '强调色 #RRGGBB，空串=无',
  PRIMARY KEY (id),
  UNIQUE KEY uk_word (word),
  KEY idx_cat (cat),
  KEY idx_sub (sub),
  KEY idx_freq (freq)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='词汇表（data.js / window.VOCAB 导入）';
"""

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_JS = os.path.join(ROOT, "src", "main", "resources", "static", "js", "data.js")


def read_data_js(path=DATA_JS):
    """解析 data.js 里的 window.VOCAB 数组，返回 list[dict]。"""
    s = open(path, encoding="utf-8").read()
    i = s.index("window.VOCAB=")
    body = s[i + len("window.VOCAB="):]
    end = body.index("];") + 1
    return json.loads(body[:end])


def norm(v):
    """把值规范成表里的字符串形式（freq 是 int，其余是 str）。"""
    if isinstance(v, bool):
        return "1" if v else "0"
    return str(v)


def row_of(item):
    """data.js 条目 -> 表的 10 列（按 FIELDS 顺序）。"""
    return [norm(item.get(k, "")) if k != "freq" else str(int(item.get("freq", 0))) for k, _ in FIELDS]


# ---------- MySQL 访问（优选用 mysql CLI，避免额外依赖） ----------

class Mysql:
    def __init__(self, host=None, port=None, user=None, password=None, database=None):
        self.host = host or os.environ.get("MYSQL_HOST")
        self.port = port or os.environ.get("MYSQL_PORT")
        self.user = user or os.environ.get("MYSQL_USER")
        self.password = password or os.environ.get("MYSQL_PASSWORD")
        self.database = database or os.environ.get("MYSQL_DATABASE") or SCHEMA

    def _cmd(self):
        cmd = ["mysql", "--batch", "--raw", "--skip-column-names", "--default-character-set=utf8mb4"]
        if self.host:
            cmd += ["-h", str(self.host)]
        if self.port:
            cmd += ["-P", str(self.port)]
        if self.user:
            cmd += ["-u", self.user]
        if self.password:
            cmd += ["--password=" + self.password]
        cmd.append(self.database)
        return cmd

    def run(self, sql, check=True):
        p = subprocess.run(self._cmd(), input=sql, capture_output=True, text=True)
        if check and p.returncode != 0:
            raise RuntimeError("mysql 执行失败: %s\nSQL 头: %s" % (p.stderr.strip(), sql[:200]))
        return p

    def query(self, sql):
        p = self.run(sql)
        return [line.split("\t") for line in p.stdout.split("\n") if line]


def sql_str(v):
    """SQL 字符串字面量转义（含换行/反斜杠/单引号）。"""
    return "'" + v.replace("\\", "\\\\").replace("'", "\\'") \
                  .replace("\n", "\\n").replace("\r", "\\r").replace("\t", "\\t") + "'"


def load_db_words(db):
    """读出库里现有行，返回 {word: [10 列值]}。"""
    cols = ",".join("HEX(%s)" % col for _, col in FIELDS)
    rows = db.query("SELECT %s FROM %s;" % (cols, TABLE))
    out = {}
    for r in rows:
        if len(r) != len(FIELDS):
            continue
        # 用 HEX 避免中文/换行/制表符破坏 TSV 切分；NULL 的 HEX 是空串。
        # 注意 freq 是 INT，HEX(freq)=十六进制数值本身（如 233 -> 'E9'），
        # 其余列为 utf8mb4 字节的十六进制串，二者都要还原成十进制/文本。
        vals = []
        for (js_key, _col), hexv in zip(FIELDS, r):
            if js_key == "freq":
                vals.append(str(int(hexv, 16)) if hexv else "0")
            else:
                vals.append(bytes.fromhex(hexv).decode("utf-8") if hexv else "")
        out[vals[0]] = vals
    return out


def main():
    os.chdir(ROOT)
    ap = argparse.ArgumentParser(description="data.js -> MySQL 增量同步")
    ap.add_argument("--data", default=DATA_JS, help="data.js 路径")
    ap.add_argument("--host", default=None)
    ap.add_argument("--port", default=None)
    ap.add_argument("--user", default=None)
    ap.add_argument("--password", default=None)
    ap.add_argument("--database", default=None)
    ap.add_argument("--dry-run", action="store_true", help="只统计，不写库")
    ap.add_argument("--check", action="store_true", help="有差异则 exit 1（不写库）")
    ap.add_argument("--prune", action="store_true", help="删除 data.js 里已不存在的 word")
    ap.add_argument("--full", action="store_true", help="忽略比对，全量 upsert")
    args = ap.parse_args()

    data = read_data_js(args.data)
    by_word = {}
    for item in data:
        w = norm(item.get("word", ""))
        if not w:
            print("[warn] 跳过空 word 的条目: %r" % item, file=sys.stderr)
            continue
        if w in by_word:
            print("[warn] data.js 里 word 重复: %s（保留后者）" % w, file=sys.stderr)
        by_word[w] = row_of(item)

    db = Mysql(host=args.host, port=args.port, user=args.user,
               password=args.password, database=args.database)
    db.database = args.database or SCHEMA
    db.run(DDL.format(schema=SCHEMA, table=TABLE).replace("CREATE TABLE", "USE `%s`;\nCREATE TABLE" % SCHEMA, 1))

    existing = load_db_words(db)
    print("[sync-mysql] data.js %d 条，库内 %d 条" % (len(by_word), len(existing)))

    inserts, updates, unchanged = [], [], 0
    for w, new in by_word.items():
        old = existing.get(w)
        if old is None:
            inserts.append(new)
        elif args.full or old != new:
            updates.append(new)
        else:
            unchanged += 1

    # 库里有、源里没有
    orphans = [w for w in existing if w not in by_word]

    print("[sync-mysql] 新增 %d，更新 %d，未变 %d，源中已删除 %d" %
          (len(inserts), len(updates), unchanged, len(orphans)))
    if orphans and args.prune:
        print("[sync-mysql] --prune: 将删除 %d 个词（如 %s）" %
              (len(orphans), ", ".join(orphans[:5])))
    elif orphans:
        print("[sync-mysql] 源中已删除但库中仍存在 %d 个词（加 --prune 才删除）: %s" %
              (len(orphans), ", ".join(orphans[:5])))

    if args.check:
        raise SystemExit(1 if (inserts or updates or orphans) else 0)
    if args.dry_run:
        return
    if not inserts and not updates and not (orphans and args.prune):
        print("[sync-mysql] 无需改动")
        return

    cols = ",".join(c for _, c in FIELDS)
    parts = ["SET NAMES utf8mb4;", "START TRANSACTION;"]
    for r in inserts + updates:
        vals = ",".join(sql_str(x) for x in r)
        upd = ",".join("%s=VALUES(%s)" % (c, c) for _, c in FIELDS if c != "word")
        parts.append("INSERT INTO %s (%s) VALUES (%s) ON DUPLICATE KEY UPDATE %s;" %
                     (TABLE, cols, vals, upd))
    if orphans and args.prune:
        for w in orphans:
            parts.append("DELETE FROM %s WHERE word=%s;" % (TABLE, sql_str(w)))
    parts.append("COMMIT;")
    db.run("\n".join(parts))
    print("[sync-mysql] 已提交：写入 %d 行%s" %
          (len(inserts) + len(updates),
           ("，删除 %d 行" % len(orphans)) if (orphans and args.prune) else ""))


if __name__ == "__main__":
    main()
