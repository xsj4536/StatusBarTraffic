#!/usr/bin/env bash
# 卸载 Status Bar Traffic GNOME Shell 扩展
set -euo pipefail

UUID="statusbartraffic@xsj"
TARGET_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$UUID"

if command -v gnome-extensions >/dev/null 2>&1; then
    gnome-extensions disable "$UUID" 2>/dev/null || true
fi

# 有些情况下 gnome-extensions disable 无法联系到正在运行的 Shell，
# 直接从用户配置中移除，避免下次登录时加载一个不存在的扩展。
if command -v gjs >/dev/null 2>&1; then
    gjs -c '
const { Gio } = imports.gi;
const uuid = ARGV[0];
const settings = new Gio.Settings({ schema_id: "org.gnome.shell" });
const enabled = settings.get_strv("enabled-extensions");
if (enabled.includes(uuid)) {
    settings.set_strv("enabled-extensions", enabled.filter(name => name !== uuid));
    settings.sync();
}
' "$UUID" >/dev/null 2>&1 || true
fi

if [ -d "$TARGET_DIR" ]; then
    rm -rf "$TARGET_DIR"
    echo "已删除 $TARGET_DIR"
else
    echo "未找到已安装的扩展（$TARGET_DIR）"
fi

echo
echo "配置文件仍保留在 ~/.config/status-bar-traffic/settings.json"
echo "如需彻底清理：rm -rf ~/.config/status-bar-traffic"
echo "注销并重新登录后生效。"
