#!/usr/bin/env python3
"""vocabdb — 词汇脚本共用的 MySQL 访问层（数据源已从 data.js 迁到 vocabulary 库）。

背景：以前 fill_* / move_words / sync_sentences 等工具直接就地改写 static/js/data.js。
现在 MySQL 表 vocabulary.vocab_word 是唯一数据源，这些工具改为「从库里读、把结果写回库」。

本模块只提供两件事：
  - load_words(db)      读出全部词条为 list[dict]（key 用 data.js 里的驼峰字段名）
  - apply_updates(db, …)  按 word 做字段级 UPDATE（单事务），只写真正变化的列

连接参数与环境变量沿用 sync_mysql.py：MYSQL_HOST/PORT/USER/PASSWORD/DATABASE。
注意：一律用「字节流」把 SQL 喂给 mysql CLI，绕开 Windows 默认 GBK 文本模式
在遇到中文/emoji 时编码阻塞的老问题（见 sync 迁移记录）。
"""
import os
import subprocess

SCHEMA = "vocabulary"
TABLE = "vocab_word"

# (js_key, db_column) —— 顺序与 sync_mysql.py 保持一致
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
JS_KEYS = [k for k, _ in FIELDS]
INT_FIELDS = {"freq"}


def add_conn_args(ap):
    ap.add_argument("--host", default=None, help="MYSQL_HOST")
    ap.add_argument("--port", default=None, help="MYSQL_PORT")
    ap.add_argument("--user", default=None, help="MYSQL_USER")
    ap.add_argument("--password", default=None, help="MYSQL_PASSWORD")
    ap.add_argument("--database", default=None, help="MYSQL_DATABASE (默认 vocabulary)")


def conn_from_args(args):
    return Mysql(
        host=getattr(args, "host", None),
        port=getattr(args, "port", None),
        user=getattr(args, "user", None),
        password=getattr(args, "password", None),
        database=getattr(args, "database", None),
    )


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
        # bytes in / bytes out：绝不让 Python 用 locale(GBK) 去编码含中文/emoji 的 SQL。
        p = subprocess.run(self._cmd(), input=sql.encode("utf-8"),
                           stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        p.stdout = p.stdout.decode("utf-8", "replace")
        p.stderr = p.stderr.decode("utf-8", "replace")
        if check and p.returncode != 0:
            raise RuntimeError("mysql 执行失败: %s\nSQL 头: %s" % (p.stderr.strip(), sql[:200]))
        return p

    def query(self, sql):
        p = self.run(sql)
        return [line.split("\t") for line in p.stdout.split("\n") if line]


def sql_str(v):
    v = "" if v is None else str(v)
    return "'" + v.replace("\\", "\\\\").replace("'", "\\'") \
                  .replace("\n", "\\n").replace("\r", "\\r").replace("\t", "\\t") + "'"


def sql_lit(field, v):
    if field in INT_FIELDS:
        try:
            return str(int(v))
        except (TypeError, ValueError):
            return "0"
    return sql_str(v)


def load_words(db):
    """读全部词条 -> list[dict]（js 驼峰 key）。用 HEX 规避中文/换行破坏 TSV。"""
    cols = ",".join("HEX(%s)" % col for _, col in FIELDS)
    rows = db.query("SELECT %s FROM %s ORDER BY id;" % (cols, TABLE))
    out = []
    for r in rows:
        if len(r) != len(FIELDS):
            continue
        d = {}
        for (js_key, _col), hexv in zip(FIELDS, r):
            if js_key in INT_FIELDS:
                d[js_key] = int(hexv, 16) if hexv else 0
            else:
                d[js_key] = bytes.fromhex(hexv).decode("utf-8") if hexv else ""
        out.append(d)
    return out


def apply_updates(db, updates, dry_run=False):
    """updates: {word: {js_key: new_value, ...}}，仅更新给出且与库内不同的列。

    返回 (updated_rows, skipped)。只写 vocab_word，绝不碰 data.js。
    """
    if not updates:
        return 0, 0
    existing = {w["word"]: w for w in load_words(db)}
    parts = ["SET NAMES utf8mb4;", "START TRANSACTION;"]
    n = 0
    skipped = 0
    for word, fields in updates.items():
        cur = existing.get(word)
        if cur is None:
            # 词不在库里 —— 本层不新增词（新增走单独的 INSERT 流程），跳过并计 skipped。
            skipped += 1
            continue
        sets = []
        for js_key, val in fields.items():
            if js_key == "word":
                continue
            if (cur.get(js_key) or "") == (val or ""):
                continue
            col = dict(FIELDS)[js_key]
            sets.append("`%s`=%s" % (col, sql_lit(js_key, val)))
        if not sets:
            continue
        parts.append("UPDATE `%s` SET %s WHERE `word`=%s;" % (TABLE, ",".join(sets), sql_str(word)))
        n += 1
    parts.append("COMMIT;")
    if dry_run:
        print("[vocabdb] dry-run：将更新 %d 行，跳过(库中无此词) %d 行" % (n, skipped))
        return n, skipped
    db.run("\n".join(parts))
    print("[vocabdb] 已提交：更新 %d 行%s" % (n, ("，跳过 %d 行" % skipped) if skipped else ""))
    return n, skipped


def upsert_words(db, rows, dry_run=False, only_present=False):
    """整行 upsert（INSERT ... ON DUPLICATE KEY UPDATE），用于 vocab_merge 这类重建。
    rows: list[dict]（js 驼峰 key）。

    only_present=True 时，每行只写它自身携带的列（word 始终保留），
    这样合并脚本没产出的列（如 freq/memo）不会被空值覆盖。
    """
    if not rows:
        return 0
    fmap = dict(FIELDS)
    all_cols = ", ".join("`%s`" % c for _, c in FIELDS)
    all_upd = ", ".join("`%s`=VALUES(`%s`)" % (c, c) for _, c in FIELDS if c != "word")
    parts = ["SET NAMES utf8mb4;", "START TRANSACTION;"]
    for r in rows:
        if only_present:
            keys = [k for k, _ in FIELDS if k == "word" or k in r]
            cols = ", ".join("`%s`" % fmap[k] for k in keys)
            vals = ", ".join(sql_lit(k, r.get(k, "")) for k in keys)
            upd = ", ".join("`%s`=VALUES(`%s`)" % (fmap[k], fmap[k])
                            for k in keys if k != "word")
        else:
            cols, vals, upd = all_cols, ", ".join(sql_lit(k, r.get(k, "")) for k, _ in FIELDS), all_upd
        parts.append("INSERT INTO `%s` (%s) VALUES (%s) ON DUPLICATE KEY UPDATE %s;"
                     % (TABLE, cols, vals, upd))
    parts.append("COMMIT;")
    if dry_run:
        print("[vocabdb] dry-run：将 upsert %d 行%s"
              % (len(rows), "（仅写来源携带列）" if only_present else ""))
        return len(rows)
    db.run("\n".join(parts))
    print("[vocabdb] 已提交：upsert %d 行" % len(rows))
    return len(rows)


def load_categories(db):
    """读 vocab_category -> list[dict(code,label,color,icon,order)]，按 sort_order 升序。"""
    rows = db.query(
        "SELECT HEX(`code`),HEX(`label`),HEX(`color`),HEX(`icon`),`sort_order` "
        "FROM vocab_category ORDER BY sort_order;")
    out = []
    for r in rows:
        if len(r) != 5:
            continue
        out.append({
            "code": bytes.fromhex(r[0]).decode("utf-8") if r[0] else "",
            "label": bytes.fromhex(r[1]).decode("utf-8") if r[1] else "",
            "color": bytes.fromhex(r[2]).decode("utf-8") if r[2] else "",
            "icon": bytes.fromhex(r[3]).decode("utf-8") if r[3] else "",
            "order": int(r[4]) if r[4] else 0,
        })
    return out


def load_subcategories(db):
    """读 vocab_subcategory -> list[dict(catCode,code,label)]。"""
    rows = db.query(
        "SELECT HEX(`cat_code`),HEX(`code`),HEX(`label`) FROM vocab_subcategory "
        "ORDER BY cat_code,sort_order;")
    out = []
    for r in rows:
        if len(r) != 3:
            continue
        out.append({
            "catCode": bytes.fromhex(r[0]).decode("utf-8") if r[0] else "",
            "code": bytes.fromhex(r[1]).decode("utf-8") if r[1] else "",
            "label": bytes.fromhex(r[2]).decode("utf-8") if r[2] else "",
        })
    return out


def upsert_categories(db, rows, dry_run=False):
    """rows: list[dict(code,label,color,icon,order)] -> upsert vocab_category。
    唯一键 code。不写 count（改由后端实时聚合）。icon 是 emoji，需 utf8mb4。"""
    rows = [r for r in rows if r.get("code") and r.get("label")]
    if not rows:
        return 0
    parts = ["SET NAMES utf8mb4;", "START TRANSACTION;"]
    for r in rows:
        parts.append(
            "INSERT INTO vocab_category (`code`,label,color,icon,sort_order) "
            "VALUES (%s,%s,%s,%s,%s) "
            "ON DUPLICATE KEY UPDATE label=VALUES(label), color=VALUES(color), "
            "icon=VALUES(icon), sort_order=VALUES(sort_order);"
            % (sql_str(r["code"]), sql_str(r["label"]), sql_str(r.get("color", "")),
               sql_str(r.get("icon", "")), int(r.get("order", 0) or 0)))
    parts.append("COMMIT;")
    if dry_run:
        print("[vocabdb] dry-run：将 upsert vocab_category %d 行" % len(rows))
        return len(rows)
    db.run("\n".join(parts))
    print("[vocabdb] 已提交：upsert vocab_category %d 行" % len(rows))
    return len(rows)


def upsert_subcategories(db, rows, dry_run=False):
    """rows: list[dict(catCode,code,label,order)] -> upsert vocab_subcategory。
    唯一键 uk_cat_sub(cat_code,code)。不写 count。"""
    rows = [r for r in rows if r.get("catCode") and r.get("code")]
    if not rows:
        return 0
    parts = ["SET NAMES utf8mb4;", "START TRANSACTION;"]
    for r in rows:
        parts.append(
            "INSERT INTO vocab_subcategory (cat_code,`code`,label,sort_order) "
            "VALUES (%s,%s,%s,%s) "
            "ON DUPLICATE KEY UPDATE label=VALUES(label), sort_order=VALUES(sort_order);"
            % (sql_str(r["catCode"]), sql_str(r["code"]), sql_str(r.get("label", "")),
               int(r.get("order", 0) or 0)))
    parts.append("COMMIT;")
    if dry_run:
        print("[vocabdb] dry-run：将 upsert vocab_subcategory %d 行" % len(rows))
        return len(rows)
    db.run("\n".join(parts))
    print("[vocabdb] 已提交：upsert vocab_subcategory %d 行" % len(rows))
    return len(rows)
