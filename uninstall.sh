#!/usr/bin/env bash
# 卸载 Status Bar Traffic GNOME Shell 扩展
set -euo pipefail

UUID="statusbartraffic@local"
OLD_UUID="statusbartraffic@xsj"
DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
TARGET_DIR="$DATA_HOME/gnome-shell/extensions/$UUID"
OLD_TARGET_DIR="$DATA_HOME/gnome-shell/extensions/$OLD_UUID"

if command -v gnome-extensions >/dev/null 2>&1; then
    gnome-extensions disable "$UUID" 2>/dev/null || true
    gnome-extensions disable "$OLD_UUID" 2>/dev/null || true
fi

# 有些情况下 gnome-extensions disable 无法联系到正在运行的 Shell，
# 直接从用户配置中移除，避免下次登录时加载一个不存在的扩展。
if command -v gjs >/dev/null 2>&1; then
    gjs -c '
const { Gio } = imports.gi;
const [uuid, oldUuid] = ARGV;
const settings = new Gio.Settings({ schema_id: "org.gnome.shell" });
const before = settings.get_strv("enabled-extensions");
const after = before.filter(name => name !== uuid && name !== oldUuid);
if (JSON.stringify(after) !== JSON.stringify(before)) {
    settings.set_strv("enabled-extensions", after);
    settings.sync();
}
' "$UUID" "$OLD_UUID" >/dev/null 2>&1 || true
fi

removed=0
for dir in "$TARGET_DIR" "$OLD_TARGET_DIR"; do
    if [ -d "$dir" ]; then
        rm -rf "$dir"
        echo "已删除 $dir"
        removed=1
    fi
done

if [ "$removed" -eq 0 ]; then
    echo "未找到已安装的扩展（$TARGET_DIR）"
fi

echo
echo "配置文件仍保留在 ~/.config/status-bar-traffic/settings.json"
echo "如需彻底清理：rm -rf ~/.config/status-bar-traffic"
echo "注销并重新登录后生效。"
