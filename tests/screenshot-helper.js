// -*- mode: js; js-indent-level: 4; indent-tabs-mode: nil -*-
//
// 仅供开发测试：以 org.gnome.Screenshot 的身份调用 GNOME Shell 截图接口。
// GNOME Shell 42 只允许特定 D-Bus 名称调用该接口。
//
// 用法：gjs tests/screenshot-helper.js /path/to/output.png

const { Gio, GLib } = imports.gi;

const filename = ARGV[0];
if (!filename) {
    printerr('用法：gjs tests/screenshot-helper.js <输出路径>');
    imports.system.exit(1);
}

const loop = new GLib.MainLoop(null, false);
let finished = false;

function finish(message, code) {
    if (finished)
        return;
    finished = true;
    print(message);
    loop.quit();
    if (code)
        imports.system.exit(code);
}

Gio.bus_own_name(
    Gio.BusType.SESSION,
    'org.gnome.Screenshot',
    Gio.BusNameOwnerFlags.NONE,
    () => {
        // 给 GNOME Shell 的 DBusSenderChecker 一点时间更新名称所有者
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 800, () => {
            Gio.DBus.session.call(
                'org.gnome.Shell.Screenshot',
                '/org/gnome/Shell/Screenshot',
                'org.gnome.Shell.Screenshot',
                'Screenshot',
                new GLib.Variant('(bbs)', [false, false, filename]),
                new GLib.VariantType('(bs)'),
                Gio.DBusCallFlags.NONE,
                -1,
                null,
                (connection, result) => {
                    try {
                        const reply = connection.call_finish(result);
                        finish(`OK ${reply.print(true)}`);
                    } catch (e) {
                        finish(`ERR ${e.message}`, 1);
                    }
                });
            return GLib.SOURCE_REMOVE;
        });
    },
    () => {},
    () => finish('ERR 无法获取 org.gnome.Screenshot 名称', 1));

GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 15, () => {
    finish('ERR 截图超时', 1);
    return GLib.SOURCE_REMOVE;
});

loop.run();
