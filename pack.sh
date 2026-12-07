#!/usr/bin/env bash
# 打包成可安装/可上传的扩展 zip
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
UUID="statusbartraffic@local"
OUT="$ROOT/dist"

mkdir -p "$OUT"
rm -f "$OUT/$UUID.zip"

# zip 根目录必须直接包含 metadata.json / extension.js
(cd "$ROOT/extension" && zip -qr "$OUT/$UUID.zip" .)

echo "已生成：$OUT/$UUID.zip"
echo "安装：gnome-extensions install --force \"$OUT/$UUID.zip\""
