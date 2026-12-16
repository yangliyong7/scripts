#!/usr/bin/env bash
# fetch_models.sh — 在新部署机器上，把语义搜索 + 语音转文字所需的
# 推理库(vendor/) 和模型权重(model/) 下载到静态资源目录
# (src/main/resources/static/)。
# 这些目录被 .gitignore 排除、不随 git 走，所以 clone 后需跑一次本脚本补齐。
#
# 用法：  bash tools/vocab/fetch_models.sh   （在仓库根目录执行）
# 依赖：  curl。国内机器默认走 hf-mirror；若失败自动回退 huggingface.co。
set -euo pipefail

# 切到静态资源目录（脚本在 tools/vocab/ 下）
cd "$(cd "$(dirname "$0")" && pwd)/../../src/main/resources/static"
ROOT="$(pwd)"
echo "== 目标目录: $ROOT =="

HF_PRIMARY="${HF_PRIMARY:-https://hf-mirror.com}"
HF_FALLBACK="${HF_FALLBACK:-https://huggingface.co}"
JSD="${JSD:-https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2/dist}"

fetch() { # fetch <url_primary> <url_fallback> <outfile>
  local up="$1" uf="$2" out="$3"
  if [ -s "$out" ]; then echo "  已存在，跳过: $out"; return 0; fi
  mkdir -p "$(dirname "$out")"
  echo "  下载: $out"
  curl -fL --retry 3 --connect-timeout 15 -o "$out" "$up" \
    || curl -fL --retry 3 --connect-timeout 15 -o "$out" "$uf" \
    || { echo "  !! 失败: $out"; rm -f "$out"; return 1; }
}

echo "-- 1/3 推理库 + WASM (vendor/transformers) --"
for f in transformers.min.js ort-wasm.wasm ort-wasm-simd.wasm ort-wasm-simd-threaded.wasm ort-wasm-threaded.wasm; do
  fetch "$JSD/$f" "$JSD/$f" "vendor/transformers/$f"
done

echo "-- 2/3 语义搜索模型 (MiniLM) --"
M="Xenova/paraphrase-multilingual-MiniLM-L12-v2"
for f in config.json tokenizer.json tokenizer_config.json onnx/model_quantized.onnx; do
  fetch "$HF_PRIMARY/$M/resolve/main/$f" "$HF_FALLBACK/$M/resolve/main/$f" "model/$M/$f"
done

echo "-- 3/3 语音转文字模型 (whisper-tiny.en) --"
W="Xenova/whisper-tiny.en"
for f in config.json generation_config.json preprocessor_config.json tokenizer.json tokenizer_config.json \
         onnx/encoder_model_quantized.onnx onnx/decoder_model_merged_quantized.onnx; do
  fetch "$HF_PRIMARY/$W/resolve/main/$f" "$HF_FALLBACK/$W/resolve/main/$f" "model/$W/$f"
done

echo "== 完成。校验关键文件大小 =="
du -sh model vendor 2>/dev/null || true
echo "已完成：model/ 与 vendor/ 位于 $ROOT，随 Spring Boot 从 classpath:/static/ 提供服务。"
