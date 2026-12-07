#!/usr/bin/env bash
# 安装 Status Bar Traffic GNOME Shell 扩展
set -euo pipefail

UUID="statusbartraffic@xsj"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SOURCE_DIR="$SCRIPT_DIR/extension"
TARGET_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$UUID"

if [ ! -f "$SOURCE_DIR/metadata.json" ]; then
    echo "错误：找不到 $SOURCE_DIR/metadata.json" >&2
    exit 1
fi

echo "正在安装到 $TARGET_DIR ..."
rm -rf "$TARGET_DIR"
mkdir -p "$TARGET_DIR"
cp -R "$SOURCE_DIR/." "$TARGET_DIR/"

if command -v gnome-extensions >/dev/null 2>&1; then
    # 当前 GNOME Shell 尚未扫描到新安装的扩展时，enable 会失败，
    # 这时直接把 UUID 写入 enabled-extensions，重新登录后即可加载。
    if ! gnome-extensions enable "$UUID" 2>/dev/null; then
        if command -v gjs >/dev/null 2>&1; then
            gjs -c '
const { Gio } = imports.gi;
const uuid = ARGV[0];
const settings = new Gio.Settings({ schema_id: "org.gnome.shell" });
const enabled = settings.get_strv("enabled-extensions");
if (!enabled.includes(uuid)) {
    enabled.push(uuid);
    settings.set_strv("enabled-extensions", enabled);
    settings.sync();
}
' "$UUID" >/dev/null 2>&1 || true
        fi
    fi
fi

echo
echo "安装完成。"
echo
echo "接下来："
echo "  1. 注销并重新登录（Wayland 会话必须这样做；X11 也可以按 Alt+F2 输入 r 回车）。"
echo "  2. 打开“扩展”应用，确认 Status Bar Traffic 已启用。"
echo "     或执行：gnome-extensions enable $UUID"
echo
echo "如果顶栏没有出现内容，可以查看日志："
echo "  journalctl --user -f -o cat /usr/bin/gnome-shell"
