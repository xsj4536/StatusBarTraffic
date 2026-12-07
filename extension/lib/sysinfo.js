// -*- mode: js; js-indent-level: 4; indent-tabs-mode: nil -*-
//
// 系统信息采集。只依赖 GLib / Gio 与 Linux 的 /proc、/sys 文件，
// 因此可以脱离 GNOME Shell 用 gjs 单独测试。

const { GLib, Gio } = imports.gi;

const SECTOR_SIZE = 512;
const CPU_SENSOR_NAMES = [
    'k10temp', 'coretemp', 'zenpower',
    'cpu_thermal', 'soc_thermal', 'acpitz',
];
const DISK_NAME_RE = /^(sd[a-z]+|nvme\d+n\d+|vd[a-z]+|xvd[a-z]+|mmcblk\d+)$/;

function now() {
    return GLib.get_monotonic_time() / 1000000;
}

function readText(path) {
    try {
        const [ok, data] = GLib.file_get_contents(path);
        if (!ok || data === null)
            return null;
        if (data instanceof Uint8Array)
            return new TextDecoder('utf-8').decode(data);
        return data.toString();
    } catch (e) {
        return null;
    }
}

function readNumber(path) {
    const text = readText(path);
    if (text === null)
        return null;
    const value = parseFloat(text);
    return isFinite(value) ? value : null;
}

function listDir(path) {
    const result = [];
    try {
        const enumerator = Gio.File.new_for_path(path).enumerate_children(
            'standard::name', Gio.FileQueryInfoFlags.NONE, null);
        let info;
        while ((info = enumerator.next_file(null)) !== null)
            result.push(info.get_name());
        enumerator.close(null);
    } catch (e) {
        // 目录不存在时直接返回空列表
    }
    return result;
}

var SystemMonitor = class SystemMonitor {
    constructor() {
        this._lastSampleTime = now();
        this._lastNet = this._readNet();
        this._lastCpu = this._readCpu();
        this._lastDisk = this._readDisk();
        this._lastDiskTime = now();

        this._tempPaths = null;
        this._tempPathsTime = 0;

        this._defaultIface = null;
        this._defaultIfaceTime = 0;

        this._baseRx = this._lastNet ? this._lastNet.totalRx : 0;
        this._baseTx = this._lastNet ? this._lastNet.totalTx : 0;
    }

    resetCounters() {
        const net = this._readNet();
        if (net) {
            this._baseRx = net.totalRx;
            this._baseTx = net.totalTx;
        }
    }

    sample() {
        const time = now();
        let dt = time - this._lastSampleTime;
        let reset = false;
        if (dt > 30) {
            // 系统休眠/挂起后恢复，重置速率避免出现虚假的巨大尖峰
            reset = true;
            dt = 1;
        } else if (!(dt > 0.05)) {
            dt = 1;
        }
        this._lastSampleTime = time;

        const net = this._sampleNet(dt, time, reset);
        const cpu = this._sampleCpu(time, reset);
        const diskUsage = this._readDiskUsage();
        const disk = this._sampleDisk(dt, time, reset);
        const memory = this._readMemory();

        return {
            timestamp: Date.now(),
            net,
            memory,
            cpu,
            disk: {
                usage: diskUsage,
                readSpeed: disk ? disk.readSpeed : 0,
                writeSpeed: disk ? disk.writeSpeed : 0,
            },
            battery: this._readBattery(),
            uptime: readNumber('/proc/uptime'),
        };
    }

    // ------------------------------------------------------------------
    // 网络
    // ------------------------------------------------------------------

    _readNet() {
        const text = readText('/proc/net/dev');
        if (text === null)
            return null;

        const ifaces = [];
        let totalRx = 0;
        let totalTx = 0;

        for (const line of text.split('\n')) {
            const colon = line.indexOf(':');
            if (colon < 0)
                continue;

            const name = line.slice(0, colon).trim();
            if (!name || name === 'lo')
                continue;

            const fields = line.slice(colon + 1).trim().split(/\s+/).map(Number);
            if (fields.length < 9 || !isFinite(fields[0]) || !isFinite(fields[8]))
                continue;

            const rx = fields[0];
            const tx = fields[8];
            ifaces.push({ name, rx, tx });
            totalRx += rx;
            totalTx += tx;
        }

        return { ifaces, totalRx, totalTx };
    }

    _sampleNet(dt, time, reset) {
        const current = this._readNet();
        const result = {
            iface: null,
            down: 0,
            up: 0,
            totalRx: 0,
            totalTx: 0,
            ifaces: [],
        };

        if (!current)
            return result;

        const previous = {};
        if (this._lastNet && !reset) {
            for (const iface of this._lastNet.ifaces)
                previous[iface.name] = iface;
        }

        let busiest = null;
        for (const iface of current.ifaces) {
            const prev = previous[iface.name];
            const down = prev ? Math.max(0, iface.rx - prev.rx) / dt : 0;
            const up = prev ? Math.max(0, iface.tx - prev.tx) / dt : 0;

            result.ifaces.push({
                name: iface.name,
                down,
                up,
                rx: iface.rx,
                tx: iface.tx,
            });

            if (!busiest || down + up > busiest.down + busiest.up)
                busiest = { name: iface.name, down, up };
        }

        result.ifaces.sort((a, b) => (b.down + b.up) - (a.down + a.up));

        const defaultIface = this._getDefaultIface(time);
        const active = result.ifaces.find(iface => iface.name === defaultIface) || busiest;
        if (active) {
            result.iface = active.name;
            result.down = active.down;
            result.up = active.up;
        }

        result.totalRx = Math.max(0, current.totalRx - this._baseRx);
        result.totalTx = Math.max(0, current.totalTx - this._baseTx);

        this._lastNet = current;
        return result;
    }

    _getDefaultIface(time) {
        if (time - this._defaultIfaceTime < 10)
            return this._defaultIface;

        this._defaultIfaceTime = time;
        this._defaultIface = null;

        const text = readText('/proc/net/route');
        if (text === null)
            return null;

        let bestMetric = Infinity;
        for (const line of text.split('\n').slice(1)) {
            const fields = line.trim().split(/\s+/);
            if (fields.length < 8 || fields[1] !== '00000000')
                continue;

            const flags = parseInt(fields[3], 16);
            if (!(flags & 0x2))
                continue;

            const metric = parseInt(fields[6], 10);
            if (metric < bestMetric) {
                bestMetric = metric;
                this._defaultIface = fields[0];
            }
        }

        return this._defaultIface;
    }

    // ------------------------------------------------------------------
    // CPU
    // ------------------------------------------------------------------

    _readCpu() {
        const text = readText('/proc/stat');
        if (text === null)
            return null;

        const line = text.split('\n')[0];
        const values = line.trim().split(/\s+/).slice(1).map(Number);
        if (values.length < 5)
            return null;

        const idle = values[3] + (values[4] || 0);
        let total = 0;
        for (const value of values)
            total += value;

        return { idle, total };
    }

    _sampleCpu(time, reset) {
        const current = this._readCpu();
        let usage = 0;

        if (current && this._lastCpu && !reset) {
            const totalDelta = current.total - this._lastCpu.total;
            const idleDelta = current.idle - this._lastCpu.idle;
            if (totalDelta > 0)
                usage = Math.max(0, Math.min(100, (1 - idleDelta / totalDelta) * 100));
        }

        this._lastCpu = current;

        let freqSum = 0;
        let freqCount = 0;
        for (const cpu of listDir('/sys/devices/system/cpu')) {
            if (!/^cpu\d+$/.test(cpu))
                continue;
            const khz = readNumber(`/sys/devices/system/cpu/${cpu}/cpufreq/scaling_cur_freq`);
            if (khz !== null && khz > 0) {
                freqSum += khz;
                freqCount++;
            }
        }

        const loadText = readText('/proc/loadavg');
        let load = null;
        if (loadText)
            load = loadText.trim().split(/\s+/).slice(0, 3).map(Number);

        return {
            usage,
            temp: this._readCpuTemp(time),
            freqMHz: freqCount ? freqSum / freqCount / 1000 : null,
            load,
        };
    }

    _getTempPaths(time) {
        if (this._tempPaths && time - this._tempPathsTime < 60)
            return this._tempPaths;

        this._tempPathsTime = time;
        const paths = [];

        for (const hwmon of listDir('/sys/class/hwmon')) {
            const base = `/sys/class/hwmon/${hwmon}`;
            const name = (readText(`${base}/name`) || '').trim();
            if (!CPU_SENSOR_NAMES.includes(name))
                continue;

            for (const file of listDir(base)) {
                if (/^temp\d+_input$/.test(file))
                    paths.push(`${base}/${file}`);
            }
        }

        if (paths.length === 0) {
            for (const zone of listDir('/sys/class/thermal')) {
                if (!zone.startsWith('thermal_zone'))
                    continue;
                const base = `/sys/class/thermal/${zone}`;
                const type = (readText(`${base}/type`) || '').trim();
                if (/cpu|pkg|x86/i.test(type))
                    paths.push(`${base}/temp`);
            }
        }

        this._tempPaths = paths;
        return paths;
    }

    _readCpuTemp(time) {
        let temperature = null;

        for (const path of this._getTempPaths(time)) {
            const raw = readNumber(path);
            if (raw === null)
                continue;

            // 绝大多数传感器以毫摄氏度为单位
            const celsius = raw > 1000 ? raw / 1000 : raw;
            if (!isFinite(celsius) || celsius <= 0 || celsius > 150)
                continue;

            if (temperature === null || celsius > temperature)
                temperature = celsius;
        }

        return temperature;
    }

    // ------------------------------------------------------------------
    // 内存 / 磁盘 / 电池
    // ------------------------------------------------------------------

    _readMemory() {
        const text = readText('/proc/meminfo');
        const info = {};

        if (text) {
            for (const line of text.split('\n')) {
                const match = line.match(/^(\w+):\s+(\d+)/);
                if (match)
                    info[match[1]] = Number(match[2]) * 1024;
            }
        }

        const total = info.MemTotal || 0;
        const available = info.MemAvailable !== undefined
            ? info.MemAvailable
            : (info.MemFree || 0);
        const used = Math.max(0, total - available);

        const swapTotal = info.SwapTotal || 0;
        const swapFree = info.SwapFree || 0;
        const swapUsed = Math.max(0, swapTotal - swapFree);

        return {
            total,
            available,
            used,
            percent: total ? used / total * 100 : 0,
            swapTotal,
            swapUsed,
            swapPercent: swapTotal ? swapUsed / swapTotal * 100 : 0,
        };
    }

    _readDiskUsage() {
        try {
            const info = Gio.File.new_for_path('/').query_filesystem_info(
                'filesystem::size,filesystem::free', null);
            const size = info.get_attribute_uint64('filesystem::size');
            const free = info.get_attribute_uint64('filesystem::free');
            const used = Math.max(0, size - free);
            return {
                size,
                used,
                free,
                percent: size ? used / size * 100 : 0,
            };
        } catch (e) {
            return null;
        }
    }

    _readDisk() {
        const text = readText('/proc/diskstats');
        if (text === null)
            return null;

        let read = 0;
        let write = 0;

        for (const line of text.split('\n')) {
            const fields = line.trim().split(/\s+/);
            if (fields.length < 10 || !DISK_NAME_RE.test(fields[2]))
                continue;

            read += Number(fields[5]) * SECTOR_SIZE;
            write += Number(fields[9]) * SECTOR_SIZE;
        }

        return { read, write };
    }

    _sampleDisk(dt, time, reset) {
        const current = this._readDisk();
        if (!current)
            return null;

        let readSpeed = 0;
        let writeSpeed = 0;

        if (this._lastDisk && !reset) {
            const elapsed = Math.max(0.05, time - this._lastDiskTime);
            readSpeed = Math.max(0, current.read - this._lastDisk.read) / elapsed;
            writeSpeed = Math.max(0, current.write - this._lastDisk.write) / elapsed;
        }

        this._lastDisk = current;
        this._lastDiskTime = time;

        return { readSpeed, writeSpeed };
    }

    _readBattery() {
        const base = '/sys/class/power_supply';
        let sum = 0;
        let count = 0;
        let status = null;

        for (const entry of listDir(base)) {
            const path = `${base}/${entry}`;
            if ((readText(`${path}/type`) || '').trim() !== 'Battery')
                continue;

            const capacity = readNumber(`${path}/capacity`);
            if (capacity === null || !isFinite(capacity))
                continue;

            sum += capacity;
            count++;
            status = (readText(`${path}/status`) || '').trim() || status;
        }

        if (count === 0)
            return null;

        return {
            percent: sum / count,
            status,
        };
    }
};

// ----------------------------------------------------------------------
// 网络延迟：对指定 IP 建立一次 TCP 连接，测量握手耗时。
// 不需要 root 权限，也不依赖 ping 命令。
// ----------------------------------------------------------------------

var LatencyMonitor = class LatencyMonitor {
    constructor(host, port, onUpdate) {
        this._host = host || '223.5.5.5';
        this._port = port || 443;
        this._onUpdate = onUpdate;

        this._timeoutId = 0;
        this._pending = null;
        this._cancelled = false;
        this._destroyed = false;

        this.lastMs = null;
        this.ok = false;
    }

    start(intervalMs) {
        this.stop();
        this._cancelled = false;

        this._tick();
        this._timeoutId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT, intervalMs || 10000, () => {
                this._tick();
                return GLib.SOURCE_CONTINUE;
            });
    }

    stop() {
        this._cancelled = true;

        if (this._timeoutId) {
            GLib.source_remove(this._timeoutId);
            this._timeoutId = 0;
        }

        if (this._pending) {
            this._pending.cancel();
            this._pending = null;
        }
    }

    destroy() {
        this._destroyed = true;
        this.stop();
        this._onUpdate = null;
    }

    _tick() {
        if (this._destroyed || this._cancelled)
            return;

        const started = GLib.get_monotonic_time();
        const client = new Gio.SocketClient({ timeout: 2 });
        const cancellable = new Gio.Cancellable();
        this._pending = cancellable;

        try {
            client.connect_to_host_async(this._host, this._port, cancellable, (source, result) => {
                if (this._destroyed || this._cancelled)
                    return;

                this._pending = null;
                try {
                    const connection = source.connect_to_host_finish(result);
                    this.lastMs = (GLib.get_monotonic_time() - started) / 1000;
                    this.ok = true;
                    try {
                        connection.close(null);
                    } catch (e) {
                        // 忽略关闭错误
                    }
                } catch (e) {
                    if (!(e instanceof GLib.Error) ||
                        !e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED)) {
                        this.lastMs = null;
                        this.ok = false;
                    }
                }

                if (this._onUpdate)
                    this._onUpdate(this.lastMs, this.ok);
            });
        } catch (e) {
            this._pending = null;
            this.lastMs = null;
            this.ok = false;
            if (this._onUpdate)
                this._onUpdate(null, false);
        }
    }
};
