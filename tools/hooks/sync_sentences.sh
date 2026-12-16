#!/bin/sh
# 每次更新代码时自动把 pre-sentence.txt + sentence.txt 的例句同步进
# static/js/data.js（唯一数据源）
#
# data.js 是词汇唯一数据源：encyclopedia.html 运行时从 data.js 渲染词条，
# spelling-trainer.html 读 data.js 的 VOCAB_SENTENCES。例句只需同步到 data.js，
# 两个页面都会自动跟上，不必再改 encyclopedia.html 的静态词条。
#
# 由 deploy_vocab.sh 调用，也可手动执行:  sh tools/hooks/sync_sentences.sh
#
# 行为:
# - 两个例句源都缺失、或 data.js 不存在 -> 安静跳过（只缺一个时仍会同步另一个）
# - 例句无变化 -> 什么都不做
# - 有变化 -> 只重写 data.js 的 window.VOCAB 数组并提示
# - 任何失败都不阻断 git 操作（永远 exit 0），但会打印警告

ROOT=$(git rev-parse --show-toplevel 2>/dev/null) || exit 0
cd "$ROOT" || exit 0

SRC=src/main/resources/static
DATA=src/main/resources/data
[ -f "$SRC/js/data.js" ] || exit 0
[ -f "$DATA/sentence.txt" ] || [ -f "$DATA/pre-sentence.txt" ] || exit 0

python3 tools/sync_sentences.py 2>&1 || \
  echo >&2 "[sync-sentences] 警告: 例句同步失败，已跳过（不影响本次 git 操作）"

exit 0
