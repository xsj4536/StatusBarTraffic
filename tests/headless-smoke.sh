#!/usr/bin/env bash
# 开发用：在无头 GNOME Shell 中加载扩展并截图。
# 使用临时 XDG 目录和 keyfile 设置后端，不会修改当前桌面的配置。
#
# 用法：
#   ./tests/headless-smoke.sh [宽度] [高度] [--open-menu]
#   例：./tests/headless-smoke.sh 1920 1080 --open-menu
set -euo pipefail

WIDTH="${1:-1280}"
HEIGHT="${2:-720}"
MODE="${3:-}"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
UUID="statusbartraffic@local"
TMP="$(mktemp -d "${TMPDIR:-/tmp}/statusbartraffic-smoke.XXXXXX")"
OUT="$ROOT/tests/last-smoke.png"
LOG="$TMP/shell.log"

mkdir -p "$TMP/data/gnome-shell/extensions" "$TMP/config"
cp -R "$ROOT/extension" "$TMP/data/gnome-shell/extensions/$UUID"

if [ "$MODE" = "--open-menu" ]; then
    python3 - "$TMP/data/gnome-shell/extensions/$UUID/extension.js" <<'PY'
import sys

path = sys.argv[1]
source = open(path, encoding='utf-8').read()
needle = "        this._restartTimer();\n        this._update();\n"
hook = needle + (
    "        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1200, "
    "() => { this.menu.open(); return GLib.SOURCE_REMOVE; });\n")
if needle not in source:
    raise SystemExit('找不到用于注入测试钩子的位置')
open(path, 'w', encoding='utf-8').write(source.replace(needle, hook, 1))
PY
fi

export GSETTINGS_BACKEND=keyfile
export XDG_CONFIG_HOME="$TMP/config"
export XDG_DATA_HOME="$TMP/data"
gsettings set org.gnome.shell enabled-extensions "['$UUID']"

set +e
SMOKE_TMP="$TMP" SMOKE_OUT="$OUT" SMOKE_ROOT="$ROOT" \
SMOKE_WIDTH="$WIDTH" SMOKE_HEIGHT="$HEIGHT" \
timeout 60 dbus-run-session -- bash -c '
    export GSETTINGS_BACKEND=keyfile
    export XDG_CONFIG_HOME="$SMOKE_TMP/config"
    export XDG_DATA_HOME="$SMOKE_TMP/data"

    gnome-shell --headless --wayland --no-x11 \
        --virtual-monitor "${SMOKE_WIDTH}x${SMOKE_HEIGHT}" \
        > "$SMOKE_TMP/shell.log" 2>&1 &
    PID=$!

    sleep 9
    gjs "$SMOKE_ROOT/tests/screenshot-helper.js" "$SMOKE_OUT"
    RC=$?

    kill "$PID" 2>/dev/null || true
    sleep 1
    exit $RC
' > "$TMP/harness.out" 2>&1
RC=$?
set -e

if [ "$RC" -ne 0 ]; then
    tail -20 "$TMP/harness.out"
fi

if grep -q "JS ERROR: Extension $UUID" "$LOG"; then
    echo
    echo "扩展运行出错："
    grep -A 20 "JS ERROR: Extension $UUID" "$LOG" | head -40
    echo
    echo "完整日志：$LOG"
    exit 1
fi

if [ "$RC" -ne 0 ] || [ ! -f "$OUT" ]; then
    echo "截图失败（退出码 $RC）。完整日志：$LOG"
    tail -30 "$LOG"
    exit 1
fi

rm -rf "$TMP"
echo "截图已保存：$OUT"
