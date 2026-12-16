#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""从有道词典 API 拉取英式音标，补全 data.js 中 phonetic 为空的词条。

用法:
    python3 tools/fill_phonetics.py --dry-run          # 只报告缺多少、抽样前 20 条
    python3 tools/fill_phonetics.py                    # 全量拉取并写回 data.js
    python3 tools/fill_phonetics.py --limit 100        # 只补 100 条（测试）
    python3 tools/fill_phonetics.py --accent us        # 用美式音标（默认英式）

设计要点（与 fill_meanings.py 保持一致）:
- 本地缓存 /tmp/youdao_phonetic_cache.json —— 断了重跑不重复请求
- 单条失败重试 3 次（退避 1s/2s/4s），仍失败则跳过并记入 /tmp/phonetic_failed.txt
- 请求间隔 0.8s，避免被限流（429 会指数退避）
- 只填空字段，绝不覆盖已有音标
- 写回前备份原文件
- 音标格式与现有数据一致：不加斜杠，纯 IPA 字符串
"""
import argparse
import json
import os
import re
import shutil
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATAJS = os.path.join(ROOT, "src", "main", "resources", "static", "js", "data.js")
CACHE = "/tmp/youdao_phonetic_cache.json"
FAILED = "/tmp/phonetic_failed.txt"

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/120.0 Safari/537.36")


def load_cache():
    if os.path.isfile(CACHE):
        try:
            with open(CACHE, encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return {}
    return {}


def save_cache(c):
    tmp = CACHE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(c, f, ensure_ascii=False)
    os.replace(tmp, CACHE)


def fetch(word, accent="uk", retries=3):
    """返回音标字符串（不含斜杠），无法获取则返回 None。"""
    url = "https://dict.youdao.com/jsonapi?q=" + urllib.parse.quote(word)
    key = "ukphone" if accent == "uk" else "usphone"
    last = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=15) as r:
                raw = r.read().decode("utf-8", "ignore")
            d = json.loads(raw)
            ec = d.get("ec") or {}
            words = ec.get("word") or []
            if not words:
                return None
            ph = (words[0].get(key) or "").strip()
            if not ph:
                # 回落：另一个口音也行，总比空着强
                other = "usphone" if accent == "uk" else "ukphone"
                ph = (words[0].get(other) or "").strip()
            # 只要第一个变体：有道有时返回 "ˈx; ˈy" 两个读音，取前者
            if ";" in ph:
                ph = ph.split(";")[0].strip()
            return ph or None
        except urllib.error.HTTPError as e:
            last = e
            if e.code == 429:
                time.sleep(3 * (attempt + 1))
            else:
                time.sleep(1.5 * (attempt + 1))
        except Exception as e:
            last = e
            time.sleep(1.5 * (attempt + 1))
    raise RuntimeError("fetch failed: %s" % last)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--sleep", type=float, default=0.8)
    ap.add_argument("--accent", choices=["uk", "us"], default="uk")
    args = ap.parse_args()

    src = open(DATAJS, encoding="utf-8").read()
    marker = "window.VOCAB="
    i = src.index(marker)
    start = src.index("[", i)
    dec = json.JSONDecoder()
    vocab, end = dec.raw_decode(src[start:])
    end += start

    empty = [e for e in vocab if not (e.get("phonetic") or "").strip()]
    print("总词条 %d | 有音标 %d | 音标为空 %d"
          % (len(vocab), len(vocab) - len(empty), len(empty)))

    if args.dry_run:
        print("\n前 20 条待补:")
        for e in empty[:20]:
            print("  %s" % e.get("word"))
        return

    if not empty:
        print("没有需要补的音标。")
        return

    if args.limit:
        empty = empty[:args.limit]
        print("本次只补 %d 条（--limit）" % len(empty))

    cache = load_cache()
    failed = []
    filled = 0
    skipped = 0

    for n, e in enumerate(empty, 1):
        w = e.get("word", "")
        if not w:
            continue
        lw = w.lower()
        if lw in cache:
            ph = cache[lw]
            if ph:
                e["phonetic"] = ph
                filled += 1
            else:
                skipped += 1
            continue
        try:
            ph = fetch(w, args.accent)
        except Exception as ex:
            failed.append("%s\t%s" % (w, ex))
            continue
        cache[lw] = ph or ""
        if ph:
            e["phonetic"] = ph
            filled += 1
        else:
            skipped += 1
        if n % 50 == 0:
            save_cache(cache)
            print("  进度 %d/%d | 已补 %d | 跳过 %d | 失败 %d"
                  % (n, len(empty), filled, skipped, len(failed)))
        time.sleep(args.sleep)

    save_cache(cache)

    if failed:
        with open(FAILED, "w", encoding="utf-8") as f:
            f.write("\n".join(failed))

    print("\n== 结果 ==")
    print("新补音标: %d" % filled)
    print("词典无此词/无音标: %d" % skipped)
    print("请求失败: %d" % len(failed))
    if failed:
        print("失败清单见 %s（重跑会自动跳过已缓存的）" % FAILED)

    if filled == 0 and skipped == 0:
        print("没有改动。")
        return

    # 备份 + 写回
    bak = DATAJS + ".bak"
    shutil.copy2(DATAJS, bak)
    new = src[:start] + json.dumps(vocab, ensure_ascii=False, separators=(",", ":")) + src[end:]
    with open(DATAJS, "w", encoding="utf-8") as f:
        f.write(new)
    print("已写回 %s（备份: %s）" % (os.path.relpath(DATAJS, ROOT), os.path.basename(bak)))

    # 复核
    s2 = open(DATAJS, encoding="utf-8").read()
    j2 = s2.index("window.VOCAB=")
    v2, _ = json.JSONDecoder().raw_decode(s2[s2.index("[", j2):])
    has = sum(1 for e in v2 if (e.get("phonetic") or "").strip())
    print("复核: 总 %d | 有音标 %d (%.1f%%)" % (len(v2), has, 100.0 * has / len(v2)))


if __name__ == "__main__":
    main()
