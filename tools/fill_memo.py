#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
为每个单词生成记忆技巧（memo 字段）——数据源＝MySQL vocabulary.vocab_word
格式：<word> = <简洁的英文释义>
使用 DeepSeek API 批量生成，结果写回数据库（不再改 data.js）
"""

import argparse
import json
import os
import sys
import time
import urllib.request
import urllib.error

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import vocabdb as vb  # noqa: E402  共用 MySQL 访问层（数据源＝vocabulary.vocab_word）

# DeepSeek API 配置
API_KEY = "sk-171695e4bf254a6493cebf6c583cb175"
API_URL = "https://api.deepseek.com/v1/chat/completions"
MODEL = "deepseek-chat"
BATCH_SIZE = 5  # 每批处理5个词，避免超出限制
DELAY = 2  # 请求间隔（秒）

def call_deepseek(words_batch):
    """调用 DeepSeek API 生成记忆技巧"""
    prompt = """You are a vocabulary coach. For each word below, generate ONE memory technique line in this exact format:
<word> = <concise English definition using simpler words>

Rules:
- Use ONLY English
- 5-15 words, simple and clear
- No explanations, just the definition line
- Return as JSON array: [{"word": "...", "memo": "..."}]

Words to process:
"""
    for w in words_batch:
        prompt += f"- {w}\n"

    headers = {
        "Authorization": f"Bearer {API_KEY}",
        "Content-Type": "application/json"
    }

    data = {
        "model": MODEL,
        "messages": [
            {"role": "system", "content": "You are a helpful vocabulary coach."},
            {"role": "user", "content": prompt}
        ],
        "temperature": 0.7,
        "max_tokens": 1000
    }

    req = urllib.request.Request(
        API_URL,
        data=json.dumps(data).encode('utf-8'),
        headers=headers,
        method='POST'
    )

    try:
        with urllib.request.urlopen(req, timeout=30) as response:
            result = json.loads(response.read().decode('utf-8'))
            content = result['choices'][0]['message']['content']
            # 提取 JSON 部分
            start = content.find('[')
            end = content.rfind(']') + 1
            if start >= 0 and end > start:
                return json.loads(content[start:end])
    except Exception as e:
        print(f"API 调用失败: {e}")
    return None

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="只生成不落库")
    vb.add_conn_args(ap)
    args = ap.parse_args()

    db = vb.conn_from_args(args)
    print("读取数据库 vocabulary.vocab_word ...")
    vocab = vb.load_words(db)
    print(f"共 {len(vocab)} 个词")

    # 检查哪些词已经有 memo
    need_memo = [v for v in vocab if not (v.get("memo") or "").strip()]
    print(f"需要生成记忆技巧: {len(need_memo)} 个词")

    if not need_memo:
        print("所有词都已有记忆技巧！")
        return

    # 分批处理
    total_batches = (len(need_memo) + BATCH_SIZE - 1) // BATCH_SIZE
    print(f"将分 {total_batches} 批处理\n")

    updates = {}
    for i in range(0, len(need_memo), BATCH_SIZE):
        batch = need_memo[i:i+BATCH_SIZE]
        batch_num = i // BATCH_SIZE + 1
        print(f"[{batch_num}/{total_batches}] 处理: {', '.join(v['word'] for v in batch)}")

        words = [v['word'] for v in batch]
        results = call_deepseek(words)

        if results:
            for item in results:
                memo = (item.get("memo") or "").strip()
                if memo and item.get("word"):
                    updates[item["word"]] = {"memo": memo}
                    print(f"  ✓ {item['word']}: {memo}")
        else:
            print(f"  ✗ 批次处理失败")

        time.sleep(DELAY)

    # 写回数据库
    print(f"\n可写回 {len(updates)} 条，写库...")
    if not updates:
        print("没有可写回的记忆技巧。")
        return

    vb.apply_updates(db, updates, dry_run=args.dry_run)
    print("完成！%s" % ("（dry-run 未落库）" if args.dry_run else ""))

if __name__ == "__main__":
    main()
