#!/usr/bin/env python3
"""把 pre-sentence.txt + sentence.txt 的例句同步进 static/js/data.js（window.VOCAB）。

架构变更说明：
- data.js 现在是词汇的唯一数据源；encyclopedia.html 与 spelling-trainer.html
  都从 data.js 取内容（encyclopedia 运行时渲染，spelling 读 VOCAB_SENTENCES）。
- 因此例句同步只需更新 data.js 里每条 VOCAB 的 sentence 字段即可，
  不再需要（也无法）去改 encyclopedia.html 的静态词条区。
- window.VOCAB_SENTENCES 是由 window.VOCAB 在运行时 filter/map 计算出来的，
  无需单独维护；本脚本只重写 window.VOCAB 这个数组字面量。

例句来源（均为「词:例句」每行一条，按小写 word 匹配）：
- pre-sentence.txt  预置/基础例句（当前 4085 词）—— **新词一律加在这里**
- sentence.txt      精选例句（当前 3914 词）—— 既有精选集，不再新增词
- 两者词集完全不相交；**若将来出现同名词，以 sentence.txt 为准**（用户精挑的优先）

行为：
- 逐词更新 VOCAB[].sentence
- 不新增/删除词条；txt 里多出来的、data.js 中不存在的词，记入日志提示
- data.js 里存在但两个 txt 都没有的词，保持原样
- 内容无变化时不写文件（避免无谓 diff）

用法：
    python3 tools/sync_sentences.py            # 同步（有变化才写）
    python3 tools/sync_sentences.py --check     # 只检查，不写；有差异则 exit 1
"""
import json
import os
import re
import sys

try:  # Windows 控制台默认 GBK，强制 UTF-8 以免中文日志乱码
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
except Exception:
    pass

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATAJS = os.path.join(BASE, "src", "main", "resources", "static", "js", "data.js")

# 顺序即优先级：靠后的覆盖靠前的（用户的精选例句优先）
SENTENCE_FILES = [
    ("pre-sentence.txt", os.path.join(BASE, "src", "main", "resources", "data", "pre-sentence.txt")),
    ("sentence.txt", os.path.join(BASE, "src", "main", "resources", "data", "sentence.txt")),
]


def norm_ws(s):
    """压缩空白，用于比较。"""
    return re.sub(r"\s+", " ", str(s or "")).strip()


def load_sentences():
    """读取所有例句源，返回 (合并后的 {word: sentence}, {word: 来源文件名})。

    SENTENCE_FILES 顺序即优先级，后面的覆盖前面的。
    """
    data = {}
    origin = {}
    for name, path in SENTENCE_FILES:
        if not os.path.isfile(path):
            print(f"[sync-sentences] 缺少 {name}，跳过该来源", file=sys.stderr)
            continue
        with open(path, encoding="utf-8") as fh:
            for line in fh:
                if ":" not in line:
                    continue
                word, sentence = line.split(":", 1)
                key = word.strip().lower()
                if not key:
                    continue
                data[key] = norm_ws(sentence)
                origin[key] = name
    return data, origin


def extract_array(text, start_marker):
    """从 start_marker 之后找到第一个 '['，做字符串感知的括号配平。
    返回 (json_text, start, end)。"""
    a = text.index(start_marker)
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
    raise ValueError("window.VOCAB 数组括号未配平，data.js 可能被破坏")


def main():
    check_only = "--check" in sys.argv[1:]

    if not os.path.isfile(DATAJS):
        print(f"[sync-sentences] 缺少 {DATAJS}，跳过", file=sys.stderr)
        return 0

    sentences, origin = load_sentences()
    if not sentences:
        print("[sync-sentences] 没有任何例句源可读，跳过", file=sys.stderr)
        return 0
    src_count = {}
    for name in origin.values():
        src_count[name] = src_count.get(name, 0) + 1
    with open(DATAJS, encoding="utf-8") as fh:
        src = fh.read()

    try:
        arr_text, arr_start, arr_end = extract_array(src, "window.VOCAB=")
    except (ValueError, IndexError) as e:
        print(f"[sync-sentences] 解析 data.js 失败：{e}", file=sys.stderr)
        return 0
    vocab = json.loads(arr_text)

    stats = {"updated": 0, "same": 0}
    present = set()
    for entry in vocab:
        key = str(entry.get("word", "")).strip().lower()
        if not key:
            continue
        present.add(key)
        if key not in sentences:
            continue  # 所有例句源都没有该词 -> 保持原样
        want = sentences[key]
        if norm_ws(entry.get("sentence")) == want:
            stats["same"] += 1
            continue
        entry["sentence"] = want
        stats["updated"] += 1

    missing = sorted(k for k in sentences if k not in present)
    if missing:
        print(
            f"[sync-sentences] 例句源有 {len(missing)} 个词不在 data.js"
            f"（新增词需先建词条/分类，本脚本不自动追加）：{', '.join(missing[:10])}",
            file=sys.stderr,
        )

    src_desc = " + ".join(f"{n} {c} 条" for n, c in src_count.items())
    total = stats["updated"] + stats["same"]
    if stats["updated"] == 0:
        print(f"[sync-sentences] 例句已是最新，无需改动（覆盖 {total} 条：{src_desc}）")
        return 0

    if check_only:
        print(
            f"[sync-sentences] 检测到 {stats['updated']} 条例句与例句源不一致 -> {DATAJS}",
            file=sys.stderr,
        )
        return 1

    new_arr = json.dumps(vocab, ensure_ascii=False, separators=(",", ":"))
    out = src[:arr_start] + new_arr + src[arr_end:]
    with open(DATAJS, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(out)
    print(
        f"[sync-sentences] 已同步 {stats['updated']} 条例句 -> {DATAJS}"
        f"（共 {len(vocab)} 词条；来源：{src_desc}）"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
