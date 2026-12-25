#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把词条在一级分类之间移动 —— 直接编辑唯一数据源 MySQL vocabulary.vocab_word。

架构说明：
- vocab_word 是词汇唯一数据源；encyclopedia.html 运行时从后端接口渲染。
- 因此"移动词条"修改的是该词的分类字段：cat / catLabel（一级 code+中文）
  与 c（该词强调色 = 目标分类主题色）。
- 二级 sub/subLabel 默认保持不变（换一级、保留原二级）。
  如需同时改二级，用 `word=一级/二级` 写法（见下）。
- 分类的 code / 主题色来自 vocab_category，二级 code 来自 vocab_subcategory，均从库里读，不再硬编码。

用法:
    python3 tools/move_words.py word1=目标分类 word2=目标分类 ...   # 只改一级
    python3 tools/move_words.py duck=动物世界/鸟类                   # 一级+二级一起改
    python3 tools/move_words.py duck=动物世界/鸟类 --dry-run         # 只预演

连接: --host/--port/--user/--password/--database 或环境变量 MYSQL_*（默认本机 vocabulary 库）。
"""
import argparse
import os
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
except Exception:
    pass

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import vocabdb as vb  # noqa: E402  共用 MySQL 访问层（数据源＝vocabulary 库）


def main():
    ap = argparse.ArgumentParser(description="移动词条的一级/二级分类（写数据库）")
    ap.add_argument("moves", nargs="*", metavar="word=目标分类",
                    help='形如 duck=动物世界 或 duck=动物世界/鸟类')
    ap.add_argument("--dry-run", action="store_true", help="只预演，不落库")
    vb.add_conn_args(ap)
    args = ap.parse_args()

    targets = {}
    for a in args.moves:
        w, _, cat = a.partition("=")
        if w.strip() and cat.strip():
            targets[w.strip()] = cat.strip()
    if not targets:
        print("用法: move_words.py word=目标分类 [word2=目标分类2 ...] [--dry-run]")
        return 2

    db = vb.conn_from_args(args)
    vocab = vb.load_words(db)
    cats = vb.load_categories(db)

    # 一级中文名 -> (code, color)，来自 vocab_category，避免硬编码
    by_label = {c["label"]: c for c in cats}
    labels = set(by_label)

    # 二级：目标一级 code -> {二级中文名: code}
    subs = vb.load_subcategories(db)
    sub_by_cat = {}
    for s in subs:
        if s["label"] and s["code"]:
            sub_by_cat.setdefault(s["catCode"], {})[s["label"]] = s["code"]

    # 兜底：从现有词条扫描 subLabel -> sub code（跨一级，兼容表里缺配的历史二级）
    sub_global = {}
    for e in vocab:
        sl, sc = e.get("subLabel"), e.get("sub")
        if sl and sc and sl not in sub_global:
            sub_global[sl] = sc

    # 建立 word(原样) -> entry 索引；查找按精确 word，命中不到再退大小写不敏感
    exact = {e["word"]: e for e in vocab if e.get("word")}
    lower = {e["word"].lower(): e for e in vocab if e.get("word")}

    todo = []
    for w, target in targets.items():
        # 支持 "一级/二级" 写法
        cat_label, _, sub_label = target.partition("/")
        cat_label, sub_label = cat_label.strip(), sub_label.strip()

        if cat_label not in labels:
            print("!! 目标分类不存在:", cat_label, "（可用:", "、".join(sorted(labels))[:60], "...）")
            return 1
        cat = by_label[cat_label]
        sub_code_val = None
        if sub_label:
            sub_code_val = sub_by_cat.get(cat["code"], {}).get(sub_label) or sub_global.get(sub_label)
            if not sub_code_val:
                print("!! 二级分类不存在:", sub_label)
                return 1

        e = exact.get(w) or lower.get(w.lower())
        if not e:
            print("!! 找不到词条:", w)
            return 1
        if e.get("catLabel") == cat_label and (not sub_label or e.get("subLabel") == sub_label):
            print("   %-14s 已在「%s%s」，跳过" % (w, cat_label, "/" + sub_label if sub_label else ""))
            continue
        todo.append((e, e.get("catLabel", ""), cat_label, sub_label, sub_code_val, cat))

    if not todo:
        print("无需改动。")
        return 0

    for e, old, new, sub_label, _, _ in todo:
        extra = ""
        if sub_label and e.get("subLabel") != sub_label:
            extra = "  [二级 %s -> %s]" % (e.get("subLabel") or "(无)", sub_label)
        print("   %-14s %s -> %s%s" % (e["word"], old or "(无分类)", new, extra))

    # 投影各分类计数（dry-run 也准确）
    from collections import Counter
    proj = Counter(e.get("catLabel") for e in vocab)
    for e, old, new, _, _, _ in todo:
        if old:
            proj[old] -= 1
        proj[new] += 1
    for label in sorted({t[2] for t in todo} | {t[1] for t in todo if t[1]}):
        print("   「%s」变更后 %d 词" % (label, proj.get(label, 0)))

    # 组装字段级更新
    updates = {}
    for e, old, new, sub_label, sub_code_val, cat in todo:
        fields = {"cat": cat["code"], "catLabel": new, "c": cat["color"]}
        if sub_label:
            fields["sub"] = sub_code_val
            fields["subLabel"] = sub_label
        updates[e["word"]] = fields

    if args.dry_run:
        vb.apply_updates(db, updates, dry_run=True)
        print("\n(dry-run，未落库；去掉 --dry-run 即写库)")
        return 0

    vb.apply_updates(db, updates, dry_run=False)
    print("\n已写库 vocabulary.vocab_word（本次移动 %d 词条）" % len(updates))
    return 0


if __name__ == "__main__":
    sys.exit(main())
