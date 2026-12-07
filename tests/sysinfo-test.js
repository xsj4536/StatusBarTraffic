// -*- mode: js; js-indent-level: 4; indent-tabs-mode: nil -*-
//
// 脱离 GNOME Shell 测试系统信息采集：
//   gjs tests/sysinfo-test.js
//

const GLib = imports.gi.GLib;

const scriptPath = imports.system.programInvocationName;
const scriptDir = GLib.path_get_dirname(
    GLib.canonicalize_filename(scriptPath, GLib.get_current_dir()));
imports.searchPath.unshift(GLib.build_filenamev([scriptDir, '..', 'extension']));

const SysInfo = imports.lib.sysinfo;
const Format = imports.lib.format;

const monitor = new SysInfo.SystemMonitor();
const loop = new GLib.MainLoop(null, false);

let ticks = 0;
const MAX_TICKS = 5;

function pad(text, width) {
    text = String(text);
    while (text.length < width)
        text += ' ';
    return text;
}

GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => {
    const sample = monitor.sample();

    print(`--- 第 ${ticks + 1} 次采样 ---`);
    print(`网络    ${sample.net.iface || '--'}  ` +
          `↓ ${pad(Format.formatSpeed(sample.net.down), 12)}` +
          `↑ ${Format.formatSpeed(sample.net.up)}`);
    print(`累计    ↓ ${Format.formatBytes(sample.net.totalRx)}  ` +
          `↑ ${Format.formatBytes(sample.net.totalTx)}`);
    print(`内存    ${Format.formatPercent(sample.memory.percent)}  ` +
          `${Format.formatBytes(sample.memory.used)} / ${Format.formatBytes(sample.memory.total)}`);
    print(`CPU     ${Format.formatPercent(sample.cpu.usage)}  ` +
          `${Format.formatTemp(sample.cpu.temp)}  ` +
          `${sample.cpu.freqMHz ? (sample.cpu.freqMHz / 1000).toFixed(2) + ' GHz' : '--'}`);
    print(`负载    ${Format.formatLoad(sample.cpu.load)}`);
    print(`磁盘    ${sample.disk.usage ? Format.formatPercent(sample.disk.usage.percent) : '--'}  ` +
          `读 ${Format.formatSpeed(sample.disk.readSpeed)}  ` +
          `写 ${Format.formatSpeed(sample.disk.writeSpeed)}`);
    print(`电池    ${sample.battery ? Format.formatPercent(sample.battery.percent) : '未检测到'}`);

    ticks++;
    if (ticks >= MAX_TICKS) {
        loop.quit();
        return GLib.SOURCE_REMOVE;
    }
    return GLib.SOURCE_CONTINUE;
});

loop.run();

print('测试完成。');
