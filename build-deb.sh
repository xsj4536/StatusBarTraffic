#!/usr/bin/env bash
# 构建可分享的 .deb 安装包
#
# 用法：./build-deb.sh
# 输出：dist/gnome-shell-extension-status-bar-traffic_1.0.2-1_all.deb
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PKG="gnome-shell-extension-status-bar-traffic"
UUID="statusbartraffic@local"
VERSION="1.0.2"
REVISION="1"
DEB_VERSION="${VERSION}-${REVISION}"
ARCH="all"

BUILD="$ROOT/build/deb"
STAGE="$BUILD/${PKG}_${DEB_VERSION}_${ARCH}"
OUT="$ROOT/dist"
DEB="$OUT/${PKG}_${DEB_VERSION}_${ARCH}.deb"

rm -rf "$BUILD"
mkdir -p "$STAGE/DEBIAN" \
         "$STAGE/usr/share/gnome-shell/extensions/$UUID" \
         "$STAGE/usr/share/doc/$PKG/docs" \
         "$STAGE/usr/bin"

# 扩展本体
cp -R "$ROOT/extension/." "$STAGE/usr/share/gnome-shell/extensions/$UUID/"

# 统一权限：目录 755，文件 644
find "$STAGE/usr/share/gnome-shell/extensions/$UUID" -type d -exec chmod 0755 {} +
find "$STAGE/usr/share/gnome-shell/extensions/$UUID" -type f -exec chmod 0644 {} +

# 文档
install -m 0644 "$ROOT/README.md" "$STAGE/usr/share/doc/$PKG/README.md"
install -m 0644 "$ROOT/LICENSE" "$STAGE/usr/share/doc/$PKG/LICENSE"
install -m 0644 "$ROOT/debian/copyright" "$STAGE/usr/share/doc/$PKG/copyright"
install -m 0644 "$ROOT/docs/panel.png" "$STAGE/usr/share/doc/$PKG/docs/panel.png"
gzip -9n -c "$ROOT/debian/changelog" > "$STAGE/usr/share/doc/$PKG/changelog.Debian.gz"

# 辅助命令与维护脚本
install -m 0755 "$ROOT/debian/status-bar-traffic-enable" \
    "$STAGE/usr/bin/status-bar-traffic-enable"
install -m 0755 "$ROOT/debian/postinst" "$STAGE/DEBIAN/postinst"

SIZE="$(du -sk "$STAGE/usr" | cut -f1)"

cat > "$STAGE/DEBIAN/control" <<EOF
Package: $PKG
Version: $DEB_VERSION
Section: gnome
Priority: optional
Architecture: $ARCH
Installed-Size: $SIZE
Depends: gnome-shell (>= 42), gnome-shell (<< 45)
Recommends: gnome-shell-extension-prefs | gnome-shell-extension-manager
Maintainer: xskingvel <228282539+xsj4536@users.noreply.github.com>
Description: GNOME Shell extension showing network speed and system status
 Shows real-time download and upload speed, memory usage, CPU temperature,
 CPU usage, disk usage, battery status and network latency directly in the
 GNOME top bar, plus a detailed drop-down menu with a live network graph.
 .
 This extension supports GNOME Shell 42 to 44. It is implemented in GJS and
 reads data from /proc and /sys only; no extra runtime dependencies are
 required.
EOF

# 校验和
(cd "$STAGE" && find usr -type f -print0 | LC_ALL=C sort -z | xargs -0 md5sum \
    > DEBIAN/md5sums)

mkdir -p "$OUT"
rm -f "$DEB"
dpkg-deb --build --root-owner-group "$STAGE" "$DEB"

echo
echo "已生成：$DEB"
echo "安装：sudo apt install \"$DEB\""
echo "卸载：sudo apt remove $PKG"
