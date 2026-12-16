#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
为 data.js 中的每个单词生成记忆技巧（memo 字段）
格式：<word> = <简洁的英文释义>
使用 DeepSeek API 批量生成
"""

import json
import time
import urllib.request
import urllib.error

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
    # 读取 data.js
    data_file = "C:/Users/ICN00069/Downloads/scripts/src/main/resources/static/js/data.js"
    print(f"读取 {data_file}...")
    
    with open(data_file, 'r', encoding='utf-8') as f:
        content = f.read()
    
    # 提取 VOCAB 数组
    start = content.find('window.VOCAB = ') + len('window.VOCAB = ')
    end = content.find(';', start)
    vocab_str = content[start:end]
    vocab = json.loads(vocab_str)
    
    print(f"共 {len(vocab)} 个词")
    
    # 检查哪些词已经有 memo
    need_memo = [v for v in vocab if 'memo' not in v]
    print(f"需要生成记忆技巧: {len(need_memo)} 个词")
    
    if not need_memo:
        print("所有词都已有记忆技巧！")
        return
    
    # 分批处理
    total_batches = (len(need_memo) + BATCH_SIZE - 1) // BATCH_SIZE
    print(f"将分 {total_batches} 批处理\n")
    
    for i in range(0, len(need_memo), BATCH_SIZE):
        batch = need_memo[i:i+BATCH_SIZE]
        batch_num = i // BATCH_SIZE + 1
        print(f"[{batch_num}/{total_batches}] 处理: {', '.join(v['word'] for v in batch)}")
        
        words = [v['word'] for v in batch]
        results = call_deepseek(words)
        
        if results:
            # 将结果写回 vocab
            for item in results:
                for v in vocab:
                    if v['word'] == item['word']:
                        v['memo'] = item['memo']
                        print(f"  ✓ {item['word']}: {item['memo']}")
                        break
        else:
            print(f"  ✗ 批次处理失败")
        
        time.sleep(DELAY)
    
    # 写回文件
    print(f"\n写回文件...")
    vocab_str_new = json.dumps(vocab, ensure_ascii=False, indent=2)
    content_new = content[:start] + vocab_str_new + content[end:]
    
    with open(data_file, 'w', encoding='utf-8') as f:
        f.write(content_new)
    
    print("完成！")

if __name__ == "__main__":
    main()
