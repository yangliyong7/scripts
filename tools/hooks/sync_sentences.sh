#!/bin/sh
# 每次更新代码时自动把 pre-sentence.txt + sentence.txt 的例句同步进
# MySQL vocabulary.vocab_word（唯一数据源）
#
# vocab_word 是词汇唯一数据源：页面通过后端接口从库里取数。例句同步到 vocab_word
# 后，两个页面都会自动跟上，不再改 static/js/data.js，也不必动 encyclopedia.html。
#
# 由 deploy_vocab.sh 调用，也可手动执行:  sh tools/hooks/sync_sentences.sh
# 需要能连到 vocabulary 库：默认本机 vocabulary / scripts，或用 MYSQL_HOST/PORT/USER/PASSWORD/DATABASE 覆盖。
#
# 行为:
# - 两个例句源都缺失 -> 安静跳过（只缺一个时仍会同步另一个）
# - 例句无变化 -> 什么都不做
# - 有变化 -> 只 UPDATE vocab_word.sentence 并提示
# - 任何失败都不阻断 git 操作（永远 exit 0），但会打印警告

ROOT=$(git rev-parse --show-toplevel 2>/dev/null) || exit 0
cd "$ROOT" || exit 0

DATA=src/main/resources/data
[ -f "$DATA/sentence.txt" ] || [ -f "$DATA/pre-sentence.txt" ] || exit 0

python3 tools/sync_sentences.py 2>&1 || \
  echo >&2 "[sync-sentences] 警告: 例句同步失败（多为数据库未连上），已跳过（不影响本次 git 操作）"

exit 0
