#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""vocab_merge_apply.py — 把 vocab_merge_data.js 导出的 JSON 灌进 MySQL vocabulary 库。

数据源已从 data.js 迁到本库：vocab_merge_data.js 只做抓取/合并并导出两个 JSON 产物，
本脚本负责把它们 upsert 进三张表（词、一级分类、二级分类），不再写 static/js/data.js。

用法（Windows 记得带 UTF-8 环境，见 DEPLOY.md 第 11 节）:
    PYTHONUTF8=1 PYTHONIOENCODING=utf-8 python tools/vocab_merge_apply.py [--dry-run] [连接参数...]

产物（与脚本同目录）:
    tools/vocab_merge.VOCAB.json  —— list[dict]，js 驼峰字段（word/phonetic/meaning/sentence/cat/…）
    tools/vocab_merge.CATS.json   —— list[dict(code,label,color,icon,order)]
"""
import argparse
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import vocabdb as vb  # noqa: E402  共用 MySQL 访问层（数据源＝vocabulary 库）

HERE = os.path.dirname(os.path.abspath(__file__))
VOCAB_JSON = os.path.join(HERE, "vocab_merge.VOCAB.json")
CATS_JSON = os.path.join(HERE, "vocab_merge.CATS.json")


def load_json(path):
    if not os.path.isfile(path):
        raise SystemExit("缺少产物文件：%s（先跑 node tools/vocab_merge_data.js）" % path)
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def derive_subs(vocab):
    """从词表里 distinct(cat, sub) + subLabel 反推二级分类清单。
    cat 为一级 code；sub 为二级 code；subLabel 为该二级中文名（取首个非空）。
    只保留 cat 与 sub 都非空的行。按 (cat, 首次出现顺序) 赋 sort_order。"""
    seen = {}
    order = {}
    for v in vocab:
        cat = (v.get("cat") or "").strip()
        sub = (v.get("sub") or "").strip()
        if not cat or not sub:
            continue
        key = (cat, sub)
        label = (v.get("subLabel") or "").strip()
        if key not in seen:
            seen[key] = label
            order[key] = len(order)
        elif label and not seen[key]:
            seen[key] = label
    return [{"catCode": cat, "code": sub, "label": seen[(cat, sub)], "order": order[(cat, sub)]}
            for (cat, sub) in seen]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="只打印将写入的行数，不落库")
    vb.add_conn_args(ap)
    args = ap.parse_args()

    vocab = load_json(VOCAB_JSON)
    cats = load_json(CATS_JSON)
    subs = derive_subs(vocab)
    print("读入：词 %d / 一级分类 %d / 派生二级分类 %d" % (len(vocab), len(cats), len(subs)))

    db = vb.conn_from_args(args)
    vb.upsert_categories(db, cats, dry_run=args.dry_run)
    vb.upsert_subcategories(db, subs, dry_run=args.dry_run)
    # 词：only_present=True —— 合并没产出的列（如 freq/memo）不会被空值冲掉
    vb.upsert_words(db, vocab, dry_run=args.dry_run, only_present=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
