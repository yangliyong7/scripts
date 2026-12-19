#!/usr/bin/env bash
# fetch_kokoro.sh — 在新机器上补齐「整句朗读」所需的本地 Kokoro TTS 运行环境。
#
# 仓库里**不提交**模型权重（170MB onnx + 27MB voices，超过 GitHub 限制），
# 所以 clone 之后需要跑一次本脚本，把三样东西装好：
#   1) 模型权重  -> scripts/models/kokoro/{kokoro-v1.0.fp16.onnx, voices.bin, vocab.json}
#   2) python 依赖 -> /opt/kokoro-deps (onnxruntime==1.19.2, espeakng-loader, phonemizer, numpy)
#   3) kokoro_onnx 包 -> /opt/kokoro-lib (py + dist-info，dist-info 缺了 importlib.metadata 会报错)
# 然后按 tools/kokoro-tts.service 启动常驻服务（127.0.0.1:8099）。
#
# 用法：  bash tools/fetch_kokoro.sh            # 缺什么装什么
#        KOKORO_DEPS=/opt/kokoro-deps bash ...  # 改依赖目录
# 依赖：  curl、python3、pip3、ffmpeg（运行时把 wav 转 mp3）
set -euo pipefail

cd "$(dirname "$0")/.." || exit 1
ROOT="$(pwd)"
MODEL_DIR="$ROOT/models/kokoro"
DEPS_DIR="${KOKORO_DEPS:-/opt/kokoro-deps}"
LIB_DIR="${KOKORO_LIB:-/opt/kokoro-lib}"

# GitHub release 直连很慢/易断，默认走 gh-proxy（国内）；失败回退直连
GH_PROXY="https://gh-proxy.com/"
REL="https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"
PYPI="${PYPI:-https://mirrors.tencentyun.com/pypi/simple}"
KOKORO_ONNX_VER="${KOKORO_ONNX_VER:-0.6.1}"

mkdir -p "$MODEL_DIR"

# 断点续传式下载：反复 -C - 直到大小匹配（gh-proxy 常中途断流）
dl() { # dl <outfile> <expected_size> <remote_path>
  local out="$1" size="$2" path="$3"
  if [ -f "$out" ] && [ "$(stat -c%s "$out")" = "$size" ]; then
    echo "  已就绪: $out"; return 0
  fi
  echo "  下载: $out  ($size bytes)"
  local n=0
  while :; do
    n=$((n + 1))
    [ "$n" -gt 12 ] && { echo "  !! 下载失败: $out"; return 1; }
    curl -sL -C - --max-time 120 -o "$out" "${GH_PROXY}${REL}/${path}" || true
    local have; have=$(stat -c%s "$out" 2>/dev/null || echo 0)
    [ "$have" = "$size" ] && { echo "    完成 ($have)"; return 0; }
    echo "    续传第 $n 次: $have / $size"
  done
}

echo "== 1/4 Kokoro 模型权重 =="
dl "$MODEL_DIR/kokoro-v1.0.fp16.onnx" 177464787 "kokoro-v1.0.fp16.onnx"
dl "$MODEL_DIR/voices.bin"            28214398  "voices-v1.0.bin"
# vocab.json（114 个音素 token 的映射）体积小，随仓库跟踪；缺失时补一份
if [ ! -s "$MODEL_DIR/vocab.json" ]; then
  echo "  !! 缺 $MODEL_DIR/vocab.json（应在 git 里，检查 clone 是否完整）"
fi

echo "== 2/4 python 依赖 -> $DEPS_DIR =="
# onnxruntime 1.32 加载本模型会 segfault，必须钉 1.19.2
if [ ! -d "$DEPS_DIR/onnxruntime" ]; then
  mkdir -p "$DEPS_DIR"
  pip3 install --break-system-packages --no-input -i "$PYPI" --target "$DEPS_DIR" \
    "onnxruntime==1.19.2" espeakng-loader phonemizer numpy
else
  echo "  已存在，跳过"
fi

echo "== 3/4 kokoro_onnx 包 -> $LIB_DIR =="
if [ ! -d "$LIB_DIR/kokoro_onnx" ]; then
  mkdir -p "$LIB_DIR" /tmp/kkdl
  pip3 download --no-deps -i "$PYPI" -d /tmp/kkdl "kokoro-onnx==${KOKORO_ONNX_VER}"
  ( cd /tmp/kkdl && unzip -oq kokoro_onnx-*.whl -d "$LIB_DIR" )
else
  echo "  已存在，跳过"
fi

echo "== 4/4 自检 =="
if ! command -v ffmpeg >/dev/null; then
  echo "  !! 缺 ffmpeg（运行时 wav->mp3），请 apt-get install -y ffmpeg"; fi
if ! command -v espeak-ng >/dev/null; then
  echo "  !! 缺 espeak-ng（音素化），请 apt-get install -y espeak-ng"; fi
cd "$ROOT"
PYTHONPATH="$LIB_DIR:$DEPS_DIR" python3 - <<'PY'
from kokoro_onnx import Kokoro
k = Kokoro("models/kokoro/kokoro-v1.0.fp16.onnx", "models/kokoro/voices.bin")
a, sr = k.create("Kokoro is ready.", voice="af_heart", speed=1.0, lang="en-us")
print("  OK: %.2fs audio @ %d Hz" % (len(a)/sr, sr))
PY

cat <<'TXT'

== 下一步 ==
  sudo cp tools/kokoro-tts.service /etc/systemd/system/
  sudo systemctl daemon-reload && sudo systemctl enable --now kokoro-tts
  curl -s http://127.0.0.1:8099/health      # {"ok":true,"ready":true}
TXT
