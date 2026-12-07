// -*- mode: js; js-indent-level: 4; indent-tabs-mode: nil -*-
//
// Status Bar Traffic - 在 GNOME 顶栏显示实时网速与系统状态。
// 适用于 GNOME Shell 42 ~ 44（使用传统 imports 模块系统）。

const { Clutter, GLib, GObject, St } = imports.gi;
const Main = imports.ui.main;
const PanelMenu = imports.ui.panelMenu;
const PopupMenu = imports.ui.popupMenu;

const Me = imports.misc.extensionUtils.getCurrentExtension();
const SysInfo = Me.imports.lib.sysinfo;
const Format = Me.imports.lib.format;
const SettingsModule = Me.imports.lib.settings;

const VERSION = '1.0.1';
const GRAPH_WIDTH = 360;
const GRAPH_HEIGHT = 72;

const COLOR_DOWN = [0.22, 0.55, 0.93];
const COLOR_UP = [0.96, 0.55, 0.16];

const TOGGLES = [
    ['showNet', '网速（下载 / 上传）'],
    ['showMemory', '内存占用'],
    ['showCpuTemp', 'CPU 温度'],
    ['showCpuUsage', 'CPU 使用率'],
    ['showDisk', '磁盘占用'],
    ['showBattery', '电池电量'],
    ['showLatency', '网络延迟'],
];

const INTERVALS = [
    [500, '0.5 秒'],
    [1000, '1 秒'],
    [2000, '2 秒'],
    [5000, '5 秒'],
];

// ----------------------------------------------------------------------
// 菜单项：左侧名称 + 右侧数值
// ----------------------------------------------------------------------

var InfoItem = GObject.registerClass(
class InfoItem extends PopupMenu.PopupBaseMenuItem {
    _init(name) {
        super._init({ reactive: false, can_focus: false });

        this._nameLabel = new St.Label({
            text: name,
            style_class: 'sbt-item-name',
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._valueLabel = new St.Label({
            text: '--',
            style_class: 'sbt-item-value',
            x_expand: true,
            x_align: Clutter.ActorAlign.END,
            y_align: Clutter.ActorAlign.CENTER,
            opacity: 170,
        });

        this.add_child(this._nameLabel);
        this.add_child(this._valueLabel);
    }

    setValue(text) {
        if (this._valueLabel.text !== text)
            this._valueLabel.text = text;
    }
});

// ----------------------------------------------------------------------
// 菜单项：网速曲线
// ----------------------------------------------------------------------

var GraphItem = GObject.registerClass(
class GraphItem extends PopupMenu.PopupBaseMenuItem {
    _init() {
        super._init({ reactive: false, can_focus: false });
        this.add_style_class_name('sbt-graph-item');

        this._down = [];
        this._up = [];
        this._maxSamples = 60;
        this._scale = 1024;

        this._area = new St.DrawingArea({
            width: GRAPH_WIDTH,
            height: GRAPH_HEIGHT,
            style_class: 'sbt-graph',
        });
        this._area.connect('repaint', () => this._draw());
        this.add_child(this._area);
    }

    setData(down, up, maxSamples) {
        this._down = down.slice();
        this._up = up.slice();
        this._maxSamples = Math.max(2, maxSamples || 60);

        let peak = 0;
        for (const value of this._down)
            peak = Math.max(peak, value);
        for (const value of this._up)
            peak = Math.max(peak, value);
        this._scale = Math.max(64 * 1024, peak * 1.15);

        this._area.queue_repaint();
    }

    _draw() {
        const area = this._area;
        const cr = area.get_context();
        const width = area.width;
        const height = area.height;

        const foreground = area.get_theme_node().get_foreground_color();
        const fgR = foreground.red / 255;
        const fgG = foreground.green / 255;
        const fgB = foreground.blue / 255;

        cr.setSourceRGBA(fgR, fgG, fgB, 0.05);
        cr.rectangle(0, 0, width, height);
        cr.fill();

        // 水平网格
        cr.setSourceRGBA(fgR, fgG, fgB, 0.12);
        cr.setLineWidth(1);
        for (let i = 1; i < 4; i++) {
            const y = Math.round(height * i / 4) + 0.5;
            cr.moveTo(0, y);
            cr.lineTo(width, y);
        }
        cr.stroke();

        this._drawSeries(cr, this._down, width, height, COLOR_DOWN);
        this._drawSeries(cr, this._up, width, height, COLOR_UP);

        cr.$dispose();
    }

    _drawSeries(cr, data, width, height, color) {
        if (!data.length)
            return;

        const count = this._maxSamples;
        const stepX = width / Math.max(1, count - 1);
        const offset = Math.max(0, count - data.length);
        const usableHeight = height - 6;

        const points = [];
        for (let i = 0; i < data.length; i++) {
            const x = (offset + i) * stepX;
            const ratio = Math.min(1, data[i] / this._scale);
            const y = height - 2 - ratio * usableHeight;
            points.push([x, y]);
        }

        // 曲线下方的浅色填充
        cr.moveTo(points[0][0], height);
        for (const point of points)
            cr.lineTo(point[0], point[1]);
        cr.lineTo(points[points.length - 1][0], height);
        cr.closePath();
        cr.setSourceRGBA(color[0], color[1], color[2], 0.13);
        cr.fill();

        // 曲线
        cr.moveTo(points[0][0], points[0][1]);
        for (let i = 1; i < points.length; i++)
            cr.lineTo(points[i][0], points[i][1]);
        cr.setSourceRGBA(color[0], color[1], color[2], 0.95);
        cr.setLineWidth(1.6);
        cr.stroke();
    }
});

// ----------------------------------------------------------------------
// 顶栏指示器
// ----------------------------------------------------------------------

var TrafficIndicator = GObject.registerClass(
class TrafficIndicator extends PanelMenu.Button {
    _init() {
        super._init(0.0, 'Status Bar Traffic');

        this._settings = new SettingsModule.Settings();
        this._monitor = new SysInfo.SystemMonitor();
        this._latency = new SysInfo.LatencyMonitor(
            this._settings.get('latencyHost'),
            this._settings.get('latencyPort'),
            (ms, ok) => this._onLatencyUpdate(ms, ok));

        this._lastSample = null;
        this._latencyMs = null;
        this._latencyOk = true;

        this._historyDown = [];
        this._historyUp = [];

        this._timerId = 0;
        this._rebuildId = 0;
        this._monitorsChangedId = 0;

        this._buildPanel();
        this._buildMenu();

        this.menu.connect('open-state-changed', (menu, open) => {
            if (open) {
                this._updateSubmenuHeights();
                this._update();
            }
        });

        this._monitorsChangedId = Main.layoutManager.connect('monitors-changed', () => {
            this._syncPanelVisibility();
            if (this._lastSample)
                this._updatePanel(this._lastSample);
            this._scheduleMenuRebuild();
        });

        this._restartTimer();
        this._update();

        if (this._settings.get('showLatency'))
            this._latency.start(10000);
    }

    // ------------------------------------------------------------------
    // 顶栏
    // ------------------------------------------------------------------

    _buildPanel() {
        this._panelBox = new St.BoxLayout({
            style_class: 'sbt-panel-box',
            y_align: Clutter.ActorAlign.CENTER,
        });
        this.add_child(this._panelBox);

        this._labels = {};
        const definitions = [
            ['net', 'sbt-net'],
            ['memory', 'sbt-memory'],
            ['temp', 'sbt-temp'],
            ['cpu', 'sbt-cpu'],
            ['disk', 'sbt-disk'],
            ['battery', 'sbt-battery'],
            ['latency', 'sbt-latency'],
        ];

        for (const [key, styleClass] of definitions) {
            const label = new St.Label({
                text: '',
                style_class: `sbt-label ${styleClass}`,
                y_align: Clutter.ActorAlign.CENTER,
            });
            this._labels[key] = label;
            this._panelBox.add_child(label);
        }

        this._labels.latency.text = '…';
        this._syncPanelVisibility();
    }

    _syncPanelVisibility() {
        const settings = this._settings;
        const narrow = this._isNarrow();

        if (narrow)
            this._panelBox.add_style_class_name('sbt-compact');
        else
            this._panelBox.remove_style_class_name('sbt-compact');

        const visibility = {
            net: settings.get('showNet'),
            memory: settings.get('showMemory'),
            temp: settings.get('showCpuTemp'),
            cpu: settings.get('showCpuUsage'),
            disk: settings.get('showDisk') && !narrow,
            battery: settings.get('showBattery') && !narrow &&
                (!this._lastSample || Boolean(this._lastSample.battery)),
            latency: settings.get('showLatency') && !narrow,
        };

        for (const key of Object.keys(visibility))
            this._labels[key].visible = Boolean(visibility[key]);
    }

    _updatePanel(sample) {
        const settings = this._settings;
        const net = sample.net;
        const narrow = this._isNarrow();

        if (settings.get('showNet')) {
            const down = Format.formatSpeed(net.down, true);
            const up = Format.formatSpeed(net.up, true);
            this._labels.net.text = narrow
                ? `↓${down} ↑${up}`
                : `↓ ${down}  ↑ ${up}`;
        }

        if (settings.get('showMemory')) {
            const percent = Format.formatPercent(sample.memory.percent);
            this._labels.memory.text = narrow ? `RAM${percent}` : `RAM ${percent}`;
        }

        if (settings.get('showCpuTemp')) {
            this._labels.temp.text = sample.cpu.temp === null
                ? '--°C'
                : `${Math.round(sample.cpu.temp)}°C`;
        }

        if (settings.get('showCpuUsage')) {
            const percent = Format.formatPercent(sample.cpu.usage);
            this._labels.cpu.text = narrow ? `CPU${percent}` : `CPU ${percent}`;
        }

        if (settings.get('showDisk')) {
            const percent = sample.disk.usage
                ? Format.formatPercent(sample.disk.usage.percent)
                : '--%';
            this._labels.disk.text = narrow ? `D${percent}` : `D ${percent}`;
        }

        if (settings.get('showBattery')) {
            const battery = sample.battery;
            this._labels.battery.visible = Boolean(battery) && !narrow;
            if (battery) {
                const percent = Format.formatPercent(battery.percent);
                this._labels.battery.text = narrow ? percent : `BAT ${percent}`;
            }
        }

        if (settings.get('showLatency'))
            this._labels.latency.text = this._latencyText(narrow);
    }

    _isNarrow() {
        const monitor = Main.layoutManager.primaryMonitor;
        return Boolean(monitor && monitor.width < 1280);
    }

    // ------------------------------------------------------------------
    // 菜单
    // ------------------------------------------------------------------

    _buildMenu() {
        this.menu.removeAll();
        this._items = {};

        const settings = this._settings;

        // 设置项放在菜单顶部：菜单内容较长时，位于底部的子菜单会因
        // 超出屏幕高度而无法获得布局空间（表现为点了没反应）。
        const displayMenu = new PopupMenu.PopupSubMenuMenuItem('显示项目');
        for (const [key, label] of TOGGLES) {
            const toggle = new PopupMenu.PopupSwitchMenuItem(
                label, Boolean(settings.get(key)));
            toggle.connect('toggled', (item, state) => {
                this._setToggle(key, state);
            });
            displayMenu.menu.addMenuItem(toggle);
        }
        if (this._isNarrow()) {
            displayMenu.menu.addMenuItem(new PopupMenu.PopupMenuItem(
                '小屏模式：顶栏仅显示网速、内存、温度和 CPU',
                { reactive: false }));
        }
        displayMenu.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        displayMenu.menu.addMenuItem(new PopupMenu.PopupMenuItem(
            `Status Bar Traffic v${VERSION}`, { reactive: false }));
        this.menu.addMenuItem(displayMenu);

        const intervalMenu = new PopupMenu.PopupSubMenuMenuItem('刷新间隔');
        for (const [value, label] of INTERVALS) {
            const item = new PopupMenu.PopupMenuItem(label);
            if (settings.get('interval') === value)
                item.setOrnament(PopupMenu.Ornament.DOT);
            item.connect('activate', () => {
                this._settings.set('interval', value);
                this._restartTimer();
                this._scheduleMenuRebuild();
            });
            intervalMenu.menu.addMenuItem(item);
        }
        this.menu.addMenuItem(intervalMenu);

        const resetItem = new PopupMenu.PopupMenuItem('重置流量统计');
        resetItem.connect('activate', () => {
            this._monitor.resetCounters();
            this._historyDown = [];
            this._historyUp = [];
            this._update();
        });
        this.menu.addMenuItem(resetItem);

        this._displayMenu = displayMenu;
        this._intervalMenu = intervalMenu;

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        if (settings.get('showNet')) {
            this._addHeader('网络');
            this._items.netDown = this._addInfo('下载速度');
            this._items.netUp = this._addInfo('上传速度');
            this._items.netIface = this._addInfo('活动接口');
            this._items.netTotal = this._addInfo('本次统计');
            this._graphItem = new GraphItem();
            this.menu.addMenuItem(this._graphItem);
        } else {
            this._graphItem = null;
        }

        if (settings.get('showMemory')) {
            this._addHeader('内存');
            this._items.memUsage = this._addInfo('物理内存');
            this._items.memSwap = this._addInfo('交换分区');
        }

        if (settings.get('showCpuTemp') || settings.get('showCpuUsage')) {
            this._addHeader('处理器');
            if (settings.get('showCpuUsage'))
                this._items.cpuUsage = this._addInfo('使用率');
            if (settings.get('showCpuTemp'))
                this._items.cpuTemp = this._addInfo('温度');
            this._items.cpuLoad = this._addInfo('平均负载');
            this._items.cpuFreq = this._addInfo('平均频率');
        }

        if (settings.get('showDisk')) {
            this._addHeader('磁盘');
            this._items.diskUsage = this._addInfo('根分区');
            this._items.diskIo = this._addInfo('读写速度');
        }

        if (settings.get('showBattery')) {
            this._addHeader('电池');
            this._items.batteryLevel = this._addInfo('电量');
            this._items.batteryStatus = this._addInfo('状态');
        }

        if (settings.get('showLatency')) {
            this._addHeader('网络延迟');
            this._items.latency = this._addInfo(
                `延迟（${settings.get('latencyHost')}）`);
        }
    }

    _addHeader(text) {
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem(text));
    }

    // 顶层菜单在内容超过屏幕高度时不会滚动，位于底部的子菜单会被
    // 压成 0 高度。这里给子菜单设置一个最小高度，使其始终可见，
    // 内容过多时子菜单内部可滚动。
    _updateSubmenuHeights() {
        const workArea = Main.layoutManager.getWorkAreaForMonitor(
            Main.layoutManager.primaryIndex);
        const limit = Math.round(workArea.height * 0.7);

        for (const item of [this._displayMenu, this._intervalMenu]) {
            if (!item)
                continue;

            const [, natural] = item.menu.box.get_preferred_height(-1);
            const height = natural > 0 ? Math.min(natural, limit) : limit;
            item.menu.actor.set_style(`min-height: ${Math.max(60, height)}px;`);
        }
    }

    _addInfo(name) {
        const item = new InfoItem(name);
        this.menu.addMenuItem(item);
        return item;
    }

    _updateMenu(sample) {
        if (!this._items)
            return;

        const items = this._items;
        const net = sample.net;
        const memory = sample.memory;
        const cpu = sample.cpu;

        if (items.netDown) {
            items.netDown.setValue(`${Format.formatSpeed(net.down)}`);
            items.netUp.setValue(`${Format.formatSpeed(net.up)}`);
            items.netIface.setValue(net.iface || '--');
            items.netTotal.setValue(
                `↓ ${Format.formatBytes(net.totalRx)}  ↑ ${Format.formatBytes(net.totalTx)}`);
        }

        if (items.memUsage) {
            items.memUsage.setValue(
                `${Format.formatBytes(memory.used)} / ${Format.formatBytes(memory.total)}` +
                `  (${Format.formatPercent(memory.percent)})`);
        }
        if (items.memSwap) {
            items.memSwap.setValue(
                memory.swapTotal
                    ? `${Format.formatBytes(memory.swapUsed)} / ${Format.formatBytes(memory.swapTotal)}` +
                      `  (${Format.formatPercent(memory.swapPercent)})`
                    : '未启用');
        }

        if (items.cpuUsage)
            items.cpuUsage.setValue(Format.formatPercent(cpu.usage));
        if (items.cpuTemp)
            items.cpuTemp.setValue(Format.formatTemp(cpu.temp));
        if (items.cpuLoad)
            items.cpuLoad.setValue(Format.formatLoad(cpu.load));
        if (items.cpuFreq) {
            items.cpuFreq.setValue(cpu.freqMHz === null
                ? '--'
                : `${(cpu.freqMHz / 1000).toFixed(2)} GHz`);
        }

        if (items.diskUsage) {
            const usage = sample.disk.usage;
            items.diskUsage.setValue(usage
                ? `${Format.formatBytes(usage.used)} / ${Format.formatBytes(usage.size)}` +
                  `  (${Format.formatPercent(usage.percent)})`
                : '不可用');
            items.diskIo.setValue(
                `读 ${Format.formatSpeed(sample.disk.readSpeed)}   ` +
                `写 ${Format.formatSpeed(sample.disk.writeSpeed)}`);
        }

        if (items.batteryLevel) {
            const battery = sample.battery;
            items.batteryLevel.setValue(
                battery ? Format.formatPercent(battery.percent) : '未检测到电池');
            items.batteryStatus.setValue(
                battery ? Format.formatBatteryStatus(battery.status) : '--');
        }

        if (items.latency)
            items.latency.setValue(this._latencyText());
    }

    // ------------------------------------------------------------------
    // 数据刷新
    // ------------------------------------------------------------------

    _update() {
        let sample;
        try {
            sample = this._monitor.sample();
        } catch (e) {
            logError(e, 'status-bar-traffic: 采集系统信息失败');
            return;
        }

        this._lastSample = sample;

        this._historyDown.push(sample.net.down);
        this._historyUp.push(sample.net.up);
        const limit = this._settings.get('graphSamples');
        if (this._historyDown.length > limit) {
            this._historyDown.splice(0, this._historyDown.length - limit);
            this._historyUp.splice(0, this._historyUp.length - limit);
        }

        this._updatePanel(sample);
        this._updateMenu(sample);

        if (this._graphItem)
            this._graphItem.setData(this._historyDown, this._historyUp, limit);
    }

    _restartTimer() {
        if (this._timerId) {
            GLib.source_remove(this._timerId);
            this._timerId = 0;
        }

        const interval = Math.max(200, Number(this._settings.get('interval')) || 1000);
        this._timerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, interval, () => {
            this._update();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _setToggle(key, value) {
        this._settings.set(key, value);

        if (key === 'showLatency') {
            if (value) {
                this._latencyMs = null;
                this._latencyOk = true;
                this._labels.latency.text = '…';
                this._latency.start(10000);
            } else {
                this._latency.stop();
            }
        }

        this._syncPanelVisibility();
        this._scheduleMenuRebuild();
    }

    _scheduleMenuRebuild() {
        if (this._rebuildId)
            return;

        this._rebuildId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._rebuildId = 0;
            this._buildMenu();
            this._syncPanelVisibility();
            if (this._lastSample) {
                this._updateMenu(this._lastSample);
                if (this._graphItem) {
                    this._graphItem.setData(
                        this._historyDown, this._historyUp,
                        this._settings.get('graphSamples'));
                }
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    _latencyText(compact) {
        if (!this._latencyOk)
            return '超时';
        if (this._latencyMs === null)
            return '…';
        return Format.formatLatency(this._latencyMs, compact);
    }

    _onLatencyUpdate(ms, ok) {
        this._latencyMs = ms;
        this._latencyOk = ok;

        if (this._settings.get('showLatency'))
            this._labels.latency.text = this._latencyText(this._isNarrow());

        if (this._items && this._items.latency)
            this._items.latency.setValue(this._latencyText(false));
    }

    destroy() {
        if (this._timerId) {
            GLib.source_remove(this._timerId);
            this._timerId = 0;
        }

        if (this._rebuildId) {
            GLib.source_remove(this._rebuildId);
            this._rebuildId = 0;
        }

        if (this._latency) {
            this._latency.destroy();
            this._latency = null;
        }

        if (this._monitorsChangedId) {
            Main.layoutManager.disconnect(this._monitorsChangedId);
            this._monitorsChangedId = 0;
        }

        super.destroy();
    }
});

// ----------------------------------------------------------------------
// 扩展入口
// ----------------------------------------------------------------------

let _indicator = null;

function init() {
}

function enable() {
    _indicator = new TrafficIndicator();
    Main.panel.addToStatusArea('statusbartraffic', _indicator, 0, 'right');
}

function disable() {
    if (_indicator) {
        _indicator.destroy();
        _indicator = null;
    }
}
