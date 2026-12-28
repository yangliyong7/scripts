#!/bin/sh
# 部署后自检：检查 /var/www/vocab 下的页面是否齐全、与源文件一致、关键数据是否已注入。
#
# 用法:
#   sh tools/test_deploy.sh               # 只做本地文件 + 线上 HTTP 检查
#   sh tools/test_deploy.sh --inject      # 额外做「数据供数」检查（sentence.txt 例句是否已进后端库
#                                         # /api/vocab/all，以及 dashboard.html 是否改为从 API 取数、无内嵌数据）
#
# 设计原则:
#   - 只读，不改任何文件。
#   - 退出码: 0 = 全部通过；1 = 有条目失败（供 post-merge 钩子判断，但不阻断 git 操作）。
#   - 公网不可达时不判失败（只警告），避免内网/断网机器误报。

set -u

ROOT=$(git rev-parse --show-toplevel 2>/dev/null) || ROOT=$(pwd)
cd "$ROOT" || exit 1

DEST=/var/www/vocab
SITE=http://www.easybuyvip.com
CHECK_INJECT=0
[ "${1:-}" = "--inject" ] && CHECK_INJECT=1

FAIL=0
WARN=0

ok()   { printf '  \033[32mOK\033[0m   %s\n' "$*"; }
bad()  { printf '  \033[31mFAIL\033[0m %s\n' "$*"; FAIL=$((FAIL + 1)); }
warn() { printf '  \033[33mWARN\033[0m %s\n' "$*"; WARN=$((WARN + 1)); }

echo "=== [1/3] 本地文件存在 & 与源一致 ==="
# 一对一对：源文件 目标文件
check_pair() {
  src=$1; dst=$2
  if [ ! -f "$src" ]; then
    _w=$(warn "源文件不存在，跳过: $src")
    return
  fi
  if [ ! -f "$dst" ]; then
    bad "目标缺失: $dst（源 $src 存在）"
  elif cmp -s "$src" "$dst"; then
    ok "$(basename "$dst") 与源一致"
  else
    bad "内容不一致: $dst ≠ $src（部署后又被改过？）"
  fi
}

check_pair src/main/resources/static/spelling-trainer.html "$DEST/spelling-trainer.html"
check_pair src/main/resources/static/encyclopedia.html     "$DEST/encyclopedia.html"
check_pair src/main/resources/static/reading.html          "$DEST/reading.html"
check_pair src/main/resources/static/dashboard.html        "$DEST/dashboard.html"
check_pair src/main/resources/static/js/vocab.js          "$DEST/js/vocab.js"
check_pair src/main/resources/data/sentence.txt            "$DEST/sentence.txt"

# 权限检查（必须是 www-data 可读）
for f in spelling-trainer.html encyclopedia.html reading.html dashboard.html js/vocab.js; do
  p="$DEST/$f"
  [ -f "$p" ] || continue
  owner=$(stat -c '%U' "$p" 2>/dev/null)
  if [ "$owner" = "www-data" ]; then
    ok "$f 属主 www-data"
  else
    warn "$f 属主为 $owner（期望 www-data），可能影响 nginx 读取"
  fi
done

if [ "$CHECK_INJECT" = "1" ]; then
  echo "=== [2/3] 数据供数检查 ==="
  python3 - "$ROOT" <<'PY'
import re, sys, os, json
root = sys.argv[1]
fail = warn = 0

def ok(m):  print("  \033[32mOK\033[0m   " + m)
def bad(m):
    global fail; fail += 1; print("  \033[31mFAIL\033[0m " + m)
def wrn(m):
    global warn; warn += 1; print("  \033[33mWARN\033[0m " + m)

sp = os.path.join(root, "src/main/resources/data/sentence.txt")
dh = os.path.join(root, "src/main/resources/static/dashboard.html")
# 关键结构（PREPS/CATEGORIES）与 window.VOCAB 使用都在抽取出来的 js 里
DH_JS = [dh] + [os.path.join(root, "src/main/resources/static/js", n)
                for n in ("dashboard.js", "dashboard.vocab.js")]
dhjs = ""
for _f in DH_JS:
    if os.path.isfile(_f):
        with open(_f, encoding="utf-8", errors="ignore") as _h:
            dhjs += _h.read()
import urllib.request
API = os.environ.get("VocabAPI", "http://127.0.0.1:8081/api/vocab/all")

# --- 1) sentence.txt 例句条数 vs 后端库 /api/vocab/all 里已入库的例句 ---
# sentence.txt 每行格式: "word: sentence"
src_sentences = []
if os.path.isfile(sp):
    with open(sp, encoding="utf-8", errors="ignore") as f:
        for l in f:
            l = l.strip()
            if not l:
                continue
            _, _, sent = l.partition(":")
            sent = sent.strip()
            if sent:
                src_sentences.append(sent)
    ok(f"sentence.txt 解析出 {len(src_sentences)} 条例句")
else:
    wrn("sentence.txt 不存在，跳过例句数比对")

api_rows = None
try:
    with urllib.request.urlopen(API, timeout=15) as r:
        api_rows = json.loads(r.read().decode("utf-8", "ignore"))
except Exception as e:
    wrn(f"无法访问 {API}（{e}），跳过后端例句比对（Spring 没起？先跑 sh tools/restart_scripts.sh）")

if api_rows is not None and src_sentences:
    if not isinstance(api_rows, list) or not api_rows:
        bad("/api/vocab/all 返回空，后端词库疑似未就绪")
    else:
        db_sentences = [str(v.get("sentence") or "") for v in api_rows if isinstance(v, dict)]
        joined = "\n".join(db_sentences)
        n_db = sum(1 for s in db_sentences if s.strip())
        hit = sum(1 for s in src_sentences if s[:40] and s[:40] in joined)
        ratio = hit / len(src_sentences) if src_sentences else 0
        if n_db == 0:
            bad("/api/vocab/all 中未找到任何 sentence 字段，疑似例句未入库")
        elif ratio >= 0.9:
            ok(f"库中共 {n_db} 条句子，命中 sentence.txt {hit}/{len(src_sentences)}（{ratio:.0%}）")
        elif ratio >= 0.5:
            wrn(f"库中命中 {hit}/{len(src_sentences)} 条例句（{ratio:.0%}），可能未完全同步")
        else:
            bad(f"库中仅命中 {hit}/{len(src_sentences)} 条例句（{ratio:.0%}），疑似例句未入库")
elif api_rows is None:
    pass  # 已在上面 warn 过

# --- 2) dashboard.html 从后端 API 取数（不再引用 data.js、无内嵌数据）---
if os.path.isfile(dh):
    with open(dh, encoding="utf-8", errors="ignore") as f:
        html = f.read()

    # 必须从后端 /api/vocab/all 取数据（允许抽到 js/dashboard.vocab.js 里）
    if re.search(r'/api/vocab/all', html) or re.search(r"['\"]/?api/vocab/all", dhjs):
        ok("dashboard.html 调用 /api/vocab/all 取数")
    else:
        bad("dashboard.html 未调用 /api/vocab/all，数据来源有问题")

    # 不应再引用 data.js
    if re.search(r'<script[^>]+src=["\'](?:js/)?data\.js', html):
        bad("dashboard.html 仍引用 js/data.js（数据源应为后端 API）")
    else:
        ok("dashboard.html 不再引用 js/data.js")

    # 必须用 window.VOCAB
    if "window.VOCAB" in dhjs:
        ok("dashboard.html 从 window.VOCAB 取数")
    else:
        bad("dashboard.html 未使用 window.VOCAB，数据来源有问题")

    # 不应该再有内嵌的大数组（回归检测：有人又把数据写回去）
    embedded = re.findall(r'\["([^"]+)","((?:[^"\\]|\\.)*)"\]', html)
    embedded = [(w, s) for w, s in embedded if len(s) > 15 and len(w) < 40]
    if len(embedded) > 50:
        bad(f"dashboard.html 又内嵌了 {len(embedded)} 条数据，应为 0（应从后端 API 读取）")
    else:
        ok(f"dashboard.html 无内嵌数据（{len(embedded)} 条）")

    # 体积回归：去掉内嵌数据后应远小于 100KB
    size_kb = len(html.encode()) / 1024
    if size_kb < 100:
        ok(f"dashboard.html 体积 {size_kb:.1f}KB（轻量，无内嵌数据）")
    else:
        wrn(f"dashboard.html 体积 {size_kb:.0f}KB，偏大，可能又内嵌了数据")

    # 关键结构检查
    # 注：固定搭配统计（Verb + Prep / Phrasal Verb / Fixed Expression）已在
    # db6da215 重写 dashboard.html 时下线，故不再检查这三项。
    for kw, label in [
        ("chart", "Chart.js 图表"),
        ("PREPS", "介词集合 PREPS"),
        ("CATEGORIES", "二级分类 CATEGORIES"),
    ]:
        if kw in dhjs:
            ok(f"dashboard.html 含 {label}")
        else:
            bad(f"dashboard.html 缺少 {label}（'{kw}'）")

    # 介词分组: 常见介词是否在 PREPS 集合里
    preps = ["about", "with", "for", "of", "in", "on", "to", "from", "by"]
    found = [p for p in preps if re.search(r"'" + p + r"'", dhjs)]
    if len(found) >= 6:
        ok(f"dashboard PREPS 命中介词 {len(found)}/{len(preps)}: {', '.join(found)}")
    else:
        bad(f"dashboard 介词命中过少 {len(found)}/{len(preps)}，分组可能缺失")
else:
    bad("dashboard.html 不存在，无法做供数检查")

sys.exit(1 if fail else 0)
PY
  [ $? -ne 0 ] && FAIL=$((FAIL + 1))
else
  echo "=== [2/3] 数据供数检查（跳过，加 --inject 启用） ==="
fi

echo "=== [3/4] 线上 HTTP 可达性 ==="
if command -v curl >/dev/null 2>&1; then
  for u in / /vocab/spelling-trainer.html /vocab/encyclopedia.html \
           /vocab/reading.html /vocab/dashboard.html /vocab/js/vocab.js; do
    code=$(curl -s -o /dev/null -m 10 -w '%{http_code}' "$SITE$u" 2>/dev/null || echo 000)
    if [ "$code" = "200" ] || [ "$code" = "301" ]; then
      ok "线上 $u -> HTTP $code"
    elif [ "$code" = "000" ]; then
      warn "线上 $u 不可达（网络/GFW？）"
    else
      bad "线上 $u -> HTTP $code（期望 200）"
    fi
  done
else
  warn "未安装 curl，跳过线上检查"
fi

echo "=== [4/4] admin 站点 & Spring Boot 服务（8081） ==="
if command -v curl >/dev/null 2>&1; then
  code=$(curl -s -o /dev/null -m 10 -w '%{http_code}' http://127.0.0.1:8081/dashboard.html 2>/dev/null || echo 000)
  if [ "$code" = "200" ]; then
    ok "本机 8081 /dashboard.html -> HTTP 200"
  else
    bad "本机 8081 /dashboard.html -> HTTP $code（Spring Boot 没起来？跑 sh tools/restart_scripts.sh）"
  fi
  # admin.easybuyvip.com 自 2026-12-26 起整体 301 到 www，所以这里跟 -L 看最终码，
  # 301 本身是预期行为，不算失败。
  code=$(curl -s -L -o /dev/null -m 15 -w '%{http_code}' https://admin.easybuyvip.com/dashboard.html 2>/dev/null || echo 000)
  if [ "$code" = "200" ]; then
    ok "线上 admin.easybuyvip.com/dashboard.html -> HTTP 200（301 到 www 后）"
  elif [ "$code" = "000" ]; then
    warn "线上 admin 不可达（网络/GFW？）"
  else
    bad "线上 admin.easybuyvip.com/dashboard.html -> HTTP $code（502 = 8081 挂了；跑 sh tools/restart_scripts.sh）"
  fi
fi

echo "=========================================="
if [ "$FAIL" -eq 0 ]; then
  printf '\033[32m[test_deploy] 全部通过\033[0m（警告 %d 条）\n' "$WARN"
  exit 0
else
  printf '\033[31m[test_deploy] 失败 %d 项\033[0m（警告 %d 条）\n' "$FAIL" "$WARN"
  exit 1
fi
