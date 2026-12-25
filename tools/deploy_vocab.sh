#!/bin/sh
# 部署 vocab 站点到 /var/www/vocab/
#
# 用法:  sh tools/deploy_vocab.sh [文件名...]
#        不带参数 = 部署 spelling-trainer.html + encyclopedia.html + reading.html
#                   + dashboard.html + sentence.txt
#                   + js/vocab.js（页面运行时从后端 /api/vocab/all 取数）+ 派生 js 文件
#                   + 两个 .backup.html 备份文件
#                   + 首页 index.html（仓库根 -> /var/www/index.html）
#
# 数据源已是 MySQL vocabulary 库：页面运行时用 js/vocab.js 调 GET /api/vocab/all 渲染，
# 不再随包部署 js/data.js。改词只写库，无需重新部署这些静态文件。
#
# 部署前自动执行一个同步：
#   1) review.xlsx -> REVIEW_WORDS (spelling-trainer.html)
# 保证线上永远是「最新 Excel 词表 + 现有代码逻辑」。
# 部署后做 JS 语法检查，失败则不覆盖线上文件。

set -e

ROOT=$(git rev-parse --show-toplevel 2>/dev/null) || ROOT=$(pwd)
cd "$ROOT"

DEST=/var/www/vocab
SRC=src/main/resources/static
DATA=src/main/resources/data
FILES=${*:-spelling-trainer.html encyclopedia.html reading.html dashboard.html sentence.txt js/vocab.js js/roots.js js/paraphrase.js js/extras.js js/vectors.js spelling-trainer.backup.html encyclopedia.backup.html index.html}

# index.html 是站点首页，对外是 http://www.easybuyvip.com/index.html
# nginx: location = / -> 301 /index.html；location = /index.html -> root /var/www
default_src() { [ "$1" = "index.html" ] && [ -f "$SRC/index.html" ]; }

# 1) 先同步词表与例句
echo "[deploy] 同步 review.xlsx 词表..."
sh tools/hooks/sync_review_words.sh

echo "[deploy] 同步 sentence.txt 例句 -> 数据库..."
sh tools/hooks/sync_sentences.sh

# 2) 只部署指定文件（先在 static/ 下找，再到 data/ 找，如 sentence.txt）
for f in $FILES; do
  dest="$DEST/$f"
  src="$SRC/$f"
  if default_src "$f"; then
    src="$SRC/index.html"
    dest=/var/www/index.html
  elif [ ! -f "$src" ] && [ -f "$DATA/$f" ]; then
    src="$DATA/$f"
  fi
  if [ ! -f "$src" ]; then
    echo "[deploy] 跳过（不存在）: $f" >&2
    continue
  fi

  # 3) 单文件 HTML 先查 JS 语法
  case "$f" in
    *.html)
      tmp=$(mktemp /tmp/deployjs.XXXXXX.js)
      python3 - "$src" "$tmp" <<'PY'
import re, sys
html = open(sys.argv[1], encoding="utf-8").read()
blocks = re.findall(r"<script([^>]*)>(.*?)</script>", html, re.S)
js = []
for attrs, body in blocks:
    m = re.search(r'type\s*=\s*["\']([^"\']+)["\']', attrs, re.I)
    t = (m.group(1).strip().lower() if m else "")
    # 只检查可执行 JS；跳过 application/json / text/template 等数据块
    if t in ("", "text/javascript", "application/javascript", "module"):
        js.append(body)
open(sys.argv[2], "w", encoding="utf-8").write("\n".join(js))
PY
      if command -v node >/dev/null 2>&1; then
        if ! node --check "$tmp" 2>/dev/null; then
          echo "[deploy] JS 语法检查失败，已中止，线上文件未改动: $src" >&2
          rm -f "$tmp"
          exit 1
        fi
      fi
      rm -f "$tmp"
      ;;
  esac

  mkdir -p "$(dirname "$dest")"
  install -o www-data -g www-data -m 644 "$src" "$dest"
  echo "[deploy] 已部署 $src -> $dest"
done

# 3.5) 同步 reading 分页：static/read/*.html -> /var/www/vocab/read/
#      课文阅读改为每篇一个页面，由 reading.html 列表页进入
if [ -d "$SRC/read" ]; then
  mkdir -p "$DEST/read"
  n=0
  for pg in "$SRC"/read/*.html; do
    [ -f "$pg" ] || continue
    base=$(basename "$pg")
    dst="$DEST/read/$base"
    if [ ! -f "$dst" ] || ! cmp -s "$pg" "$dst"; then
      install -o www-data -g www-data -m 644 "$pg" "$dst"
      n=$((n + 1))
    fi
  done
  echo "[deploy] 课文分页同步完成，新增/更新 $n 个 -> $DEST/read/"
fi

# 3.5) 同步配图：static/images/*.webp -> /var/www/vocab/images/
#      缺图不会让页面报错，但图片会变空白；这里做增量同步（只复制缺失或更新的）
if [ -d "$SRC/images" ]; then
  n=0
  for img in "$SRC"/images/*; do
    [ -f "$img" ] || continue
    base=$(basename "$img")
    dst="$DEST/images/$base"
    if [ ! -f "$dst" ] || ! cmp -s "$img" "$dst"; then
      install -o www-data -g www-data -m 644 "$img" "$dst"
      n=$((n + 1))
    fi
  done
  echo "[deploy] 配图同步完成，新增/更新 $n 个"
fi

# 4) 校验公开访问
if command -v curl >/dev/null 2>&1; then
  for u in / /vocab/spelling-trainer.html /vocab/js/vocab.js /vocab/reading.html; do
    code=$(curl -s -o /dev/null -w '%{http_code}' "http://www.easybuyvip.com$u" || echo 000)
    echo "[deploy] 线上 $u HTTP $code"
  done
fi

# 5) Spring Boot 服务（8081）：java 有变更时必须重新打包 + 重启，否则 admin 站点跑的是旧 jar
#    （静态页/资源是 nginx 直接读磁盘的，热生效；但 /java 下的改动必须重启才生效）
if command -v systemctl >/dev/null 2>&1 && systemctl list-unit-files scripts.service >/dev/null 2>&1; then
  if [ -f target/scripts-0.1.0.jar ]; then
    newer=$(find src/main/java src/main/resources/application.yml -newer target/scripts-0.1.0.jar 2>/dev/null | head -1)
    if [ -n "$newer" ] || [ "${RESTART_SCRIPTS:-0}" = "1" ]; then
      echo "[deploy] 检测到 java 变更，重新打包并重启 scripts ..."
      sh tools/restart_scripts.sh || echo "[deploy] 警告: scripts 打包/重启失败" >&2
    else
      echo "[deploy] java 无变更，跳过打包重启"
    fi
  fi
fi
