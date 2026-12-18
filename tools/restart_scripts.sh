#!/bin/sh
# 重启 scripts Spring Boot 服务（systemd 单元 scripts.service）。
# 用法: sh tools/restart_scripts.sh
#   - 默认先打 jar（mvnw -DskipTests package），再 systemctl restart scripts
#   - sh tools/restart_scripts.sh --no-build   只重启，不打包
#   - sh tools/restart_scripts.sh --build-only 只打包，不重启
set -e

ROOT=$(git rev-parse --show-toplevel 2>/dev/null || pwd)
cd "$ROOT"

BUILD=1
RESTART=1
case "${1:-}" in
  --no-build)   BUILD=0 ;;
  --build-only) RESTART=0 ;;
  "")           ;;
  *) echo "用法: sh tools/restart_scripts.sh [--no-build|--build-only]" >&2; exit 2 ;;
esac

if [ "$BUILD" = 1 ]; then
  echo "[restart] 打包 target/scripts-0.1.0.jar ..."
  chmod +x mvnw 2>/dev/null || true
  JAVA_HOME=${JAVA_HOME:-/usr/lib/jvm/java-21-openjdk-amd64} sh mvnw -q -o -DskipTests package
  echo "[restart] 打包完成 $(date '+%F %T')"
fi

if [ "$RESTART" = 1 ]; then
  echo "[restart] systemctl restart scripts ..."
  systemctl restart scripts
  sleep 3
  systemctl --no-pager -l status scripts | head -8
fi
