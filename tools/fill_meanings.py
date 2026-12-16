#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""从有道词典 API 拉取中文释义，补全 data.js 中 meaning 为空的词条。

用法:
    python3 tools/fill_meanings.py --dry-run          # 只报告缺多少、抽样前 20 条
    python3 tools/fill_meanings.py                    # 全量拉取并写回 data.js
    python3 tools/fill_meanings.py --limit 100        # 只补 100 条（测试）
    python3 tools/fill_meanings.py --resume           # 从缓存继续（默认就会用缓存）

特性:
- 本地缓存 /tmp/youdao_cache.json —— 断了重跑不重复请求
- 单条失败重试 3 次（退避 1s/2s/4s），仍失败则跳过并记入 /tmp/fill_failed.txt
- 请求间隔 0.8s，避免被限流（429 会指数退避）
- 只填空字段，绝不覆盖已有释义（尊重用户数据）
- 写回前备份原文件
"""
import argparse
import json
import os
import random
import re
import shutil
import sys
import time
import urllib.parse
import urllib.request

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATAJS = os.path.join(ROOT, "src", "main", "resources", "static", "js", "data.js")
CACHE = "/tmp/youdao_cache.json"
FAILED = "/tmp/fill_failed.txt"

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


def extract_trs(word_obj):
    """把有道 trs 结构摊平成字符串列表"""
    out = []

    def walk(node):
        if isinstance(node, dict):
            for k, v in node.items():
                if k == "l":
                    walk(v)
                elif k == "i":
                    walk(v)
                elif k in ("tr", "pos", "def"):
                    walk(v)
        elif isinstance(node, list):
            for x in node:
                # 纯字符串项 = 一条释义
                if isinstance(x, str) and x.strip():
                    out.append(x.strip())
                else:
                    walk(x)

    walk(word_obj.get("trs", []))
    # 去重保持顺序
    seen = set()
    res = []
    for s in out:
        if s not in seen:
            seen.add(s)
            res.append(s)
    return res


def fetch(word, retries=3):
    url = "https://dict.youdao.com/jsonapi?q=" + urllib.parse.quote(word)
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
                return None  # 词典里没有这个词
            trs = extract_trs(words[0])
            if not trs:
                return None
            return "；".join(trs)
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
    args = ap.parse_args()

    src = open(DATAJS, encoding="utf-8").read()
    marker = "window.VOCAB="
    i = src.index(marker)
    start = src.index("[", i)
    dec = json.JSONDecoder()
    vocab, end = dec.raw_decode(src[start:])
    end += start

    empty = [e for e in vocab if not (e.get("meaning") or "").strip()]
    print("总词条 %d | 有释义 %d | 释义为空 %d"
          % (len(vocab), len(vocab) - len(empty), len(empty)))

    if args.dry_run:
        print("\n前 20 条待补:", ", ".join(e["word"] for e in empty[:20]))
        print("(加 --limit N 可先小批量试；直接跑则全量补全)")
        return 0

    cache = load_cache()
    print("缓存中已有 %d 条" % len(cache))

    todo = [e for e in empty if e["word"].lower() not in cache]
    if args.limit:
        todo = todo[:args.limit]
    print("本次需请求 %d 条" % len(todo))

    ok = skipped = failed = 0
    failed_words = []
    t0 = time.time()
    for n, e in enumerate(todo, 1):
        w = e["word"]
        try:
            m = fetch(w)
            if m:
                cache[w.lower()] = m
                ok += 1
            else:
                cache[w.lower()] = ""   # 标记查过但无结果，避免反复请求
                skipped += 1
        except Exception as ex:
            failed += 1
            failed_words.append(w)
            print("  !! %s: %s" % (w, ex))
        if n % 20 == 0:
            save_cache(cache)
            el = time.time() - t0
            rate = n / el if el else 0
            eta = (len(todo) - n) / rate if rate else 0
            print("  [%d/%d] ok=%d skip=%d fail=%d  %.1f/s  ETA %.0fmin"
                  % (n, len(todo), ok, skipped, failed, rate, eta / 60))
        time.sleep(args.sleep + random.uniform(0, 0.3))

    save_cache(cache)
    if failed_words:
        with open(FAILED, "w", encoding="utf-8") as f:
            f.write("\n".join(failed_words))

    print("\n拉取完成: ok=%d skip=%d fail=%d" % (ok, skipped, failed))

    # 写回
    changed = 0
    for e in vocab:
        if (e.get("meaning") or "").strip():
            continue
        m = cache.get(e["word"].lower())
        if m:
            e["meaning"] = m
            changed += 1

    print("可写回 %d 条" % changed)
    if not changed:
        print("没有可写回的释义。")
        return 0

    shutil.copy2(DATAJS, DATAJS + ".bak")
    new_arr = json.dumps(vocab, ensure_ascii=False, separators=(",", ":"))
    out = src[:start] + new_arr + src[end:]
    with open(DATAJS, "w", encoding="utf-8", newline="\n") as f:
        f.write(out)
    remain = sum(1 for e in vocab if not (e.get("meaning") or "").strip())
    print("已写盘 -> %s（备份 .bak）" % DATAJS)
    print("剩余仍为空: %d 条" % remain)
    return 0


if __name__ == "__main__":
    sys.exit(main())
