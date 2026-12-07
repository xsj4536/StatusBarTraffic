#!/usr/bin/env bash
# 安装 Status Bar Traffic GNOME Shell 扩展
set -euo pipefail

UUID="statusbartraffic@local"
OLD_UUID="statusbartraffic@xsj"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SOURCE_DIR="$SCRIPT_DIR/extension"
TARGET_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$UUID"
OLD_TARGET_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$OLD_UUID"

if [ ! -f "$SOURCE_DIR/metadata.json" ]; then
    echo "错误：找不到 $SOURCE_DIR/metadata.json" >&2
    exit 1
fi

# 从旧 UUID（statusbartraffic@xsj）迁移：先卸载并删除旧版本，避免同一扩展出现两份。
if [ -d "$OLD_TARGET_DIR" ]; then
    if command -v gnome-extensions >/dev/null 2>&1; then
        gnome-extensions disable "$OLD_UUID" 2>/dev/null || true
    fi
    rm -rf "$OLD_TARGET_DIR"
    echo "已移除旧 UUID 的用户级安装：$OLD_TARGET_DIR"
fi

echo "正在安装到 $TARGET_DIR ..."
rm -rf "$TARGET_DIR"
mkdir -p "$TARGET_DIR"
cp -R "$SOURCE_DIR/." "$TARGET_DIR/"

if command -v gnome-extensions >/dev/null 2>&1; then
    # 当前 GNOME Shell 尚未扫描到新安装的扩展时，enable 会失败，
    # 这时直接把 UUID 写入 enabled-extensions，重新登录后即可加载。
    gnome-extensions enable "$UUID" 2>/dev/null || true
fi

# 同步 enabled-extensions：移除旧 UUID，加入新 UUID。
if command -v gjs >/dev/null 2>&1; then
    gjs -c '
const { Gio } = imports.gi;
const [uuid, oldUuid] = ARGV;
const settings = new Gio.Settings({ schema_id: "org.gnome.shell" });
const before = settings.get_strv("enabled-extensions");
const after = before.filter(name => name !== oldUuid);
if (!after.includes(uuid))
    after.push(uuid);
if (JSON.stringify(after) !== JSON.stringify(before)) {
    settings.set_strv("enabled-extensions", after);
    settings.sync();
}
' "$UUID" "$OLD_UUID" >/dev/null 2>&1 || true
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
