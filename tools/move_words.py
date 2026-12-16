#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把词条在一级分类之间移动 —— 直接编辑唯一数据源 static/js/data.js。

架构说明：
- data.js 是词汇唯一数据源；encyclopedia.html 运行时从 data.js 渲染。
- 因此"移动词条"不再改 encyclopedia.html，而是修改该词在 window.VOCAB 里的
  分类字段：cat / catLabel（一级 code+中文）与 c（该词强调色 = 目标分类主题色）。
- 二级 sub/subLabel 默认保持不变（与原 move_words 语义一致：换一级、保留原二级）。
  如需同时改二级，用 `word=一级/二级` 写法（见下）。
- 分类的 code / 主题色从 data.js 的 window.VOCAB_CATS 读取，不再硬编码。

用法:
    python3 tools/move_words.py word1=目标分类 word2=目标分类 ...   # 只改一级
    python3 tools/move_words.py duck=动物世界/鸟类                   # 一级+二级一起改
    python3 tools/move_words.py duck=动物世界/鸟类 --dry-run         # 只预演

二级的 code 会从现有同 subLabel 的词条里自动学习，跨一级时按 subLabel 全局查找。
"""
import json
import os
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
except Exception:
    pass

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATAJS = os.path.join(ROOT, "src", "main", "resources", "static", "js", "data.js")


def extract_array(text, marker):
    a = text.index(marker)
    i = text.index("[", a)
    depth = 0
    in_str = False
    esc = False
    j = i
    while j < len(text):
        c = text[j]
        if in_str:
            if esc:
                esc = False
            elif c == "\\":
                esc = True
            elif c == '"':
                in_str = False
        else:
            if c == '"':
                in_str = True
            elif c == "[":
                depth += 1
            elif c == "]":
                depth -= 1
                if depth == 0:
                    return text[i:j + 1], i, j + 1
        j += 1
    raise ValueError("数组括号未配平，data.js 可能已损坏")


def main():
    args = sys.argv[1:]
    dry = "--dry-run" in args
    moves = {}
    for a in args:
        if a.startswith("--"):
            continue
        w, _, cat = a.partition("=")
        if w.strip() and cat.strip():
            moves[w.strip()] = cat.strip()
    if not moves:
        print("用法: move_words.py word=目标分类 [word2=目标分类2 ...] [--dry-run]")
        return 2

    src = open(DATAJS, encoding="utf-8").read()
    vt, v_start, v_end = extract_array(src, "window.VOCAB=")
    ct, _, _ = extract_array(src, "window.VOCAB_CATS=")
    vocab = json.loads(vt)
    cats = json.loads(ct)

    # 一级中文名 -> (code, color)，来自 VOCAB_CATS，避免硬编码
    by_label = {c["label"]: c for c in cats}
    labels = set(by_label)

    # 建立 word(原样) -> entry 索引；查找按精确 word，命中不到再退大小写不敏感
    exact = {e["word"]: e for e in vocab if e.get("word")}
    lower = {e["word"].lower(): e for e in vocab if e.get("word")}

    # subLabel -> sub code（全网扫描，跨一级也能学到）
    sub_code = {}
    for e in vocab:
        sl, sc = e.get("subLabel"), e.get("sub")
        if sl and sc and sl not in sub_code:
            sub_code[sl] = sc

    todo = []
    for w, target in moves.items():
        # 支持 "一级/二级" 写法
        cat_label, _, sub_label = target.partition("/")
        cat_label, sub_label = cat_label.strip(), sub_label.strip()

        if cat_label not in labels:
            print("!! 目标分类不存在:", cat_label, "（可用:", "、".join(sorted(labels))[:60], "...）")
            return 1
        if sub_label and sub_label not in sub_code:
            print("!! 二级分类不存在:", sub_label)
            return 1

        e = exact.get(w) or lower.get(w.lower())
        if not e:
            print("!! 找不到词条:", w)
            return 1
        if e.get("catLabel") == cat_label and (not sub_label or e.get("subLabel") == sub_label):
            print("   %-14s 已在「%s%s」，跳过" % (w, cat_label, "/" + sub_label if sub_label else ""))
            continue
        todo.append((e, e.get("catLabel", ""), cat_label, sub_label, sub_code.get(sub_label)))

    if not todo:
        print("无需改动。")
        return 0

    for e, old, new, sub_label, _ in todo:
        extra = ""
        if sub_label and e.get("subLabel") != sub_label:
            extra = "  [二级 %s -> %s]" % (e.get("subLabel") or "(无)", sub_label)
        print("   %-14s %s -> %s%s" % (e["word"], old or "(无分类)", new, extra))

    # 投影各分类计数（dry-run 也准确）
    from collections import Counter
    proj = Counter(e.get("catLabel") for e in vocab)
    for e, old, new, _, _ in todo:
        if old:
            proj[old] -= 1
        proj[new] += 1
    for label in sorted({t[2] for t in todo} | {t[1] for t in todo if t[1]}):
        print("   「%s」变更后 %d 词" % (label, proj.get(label, 0)))

    if dry:
        print("\n(dry-run，未落盘；去掉 --dry-run 即写盘)")
        return 0

    for e, old, new, sub_label, sub_code_val in todo:
        cat = by_label[new]
        e["cat"] = cat["code"]
        e["catLabel"] = new
        e["c"] = cat["color"]
        if sub_label:
            e["sub"] = sub_code_val
            e["subLabel"] = sub_label

    new_arr = json.dumps(vocab, ensure_ascii=False, separators=(",", ":"))
    out = src[:v_start] + new_arr + src[v_end:]
    with open(DATAJS, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(out)
    print("\n已写盘 -> %s（共 %d 词条）" % (DATAJS, len(vocab)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
