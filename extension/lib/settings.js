// -*- mode: js; js-indent-level: 4; indent-tabs-mode: nil -*-
//
// 扩展配置。使用一个简单的 JSON 文件，避免依赖 GSettings schema，
// 便于直接拷贝安装。

const { GLib } = imports.gi;

const CONFIG_DIR = GLib.build_filenamev([GLib.get_user_config_dir(), 'status-bar-traffic']);
const CONFIG_FILE = GLib.build_filenamev([CONFIG_DIR, 'settings.json']);

var DEFAULT_SETTINGS = {
    showNet: true,
    showMemory: true,
    showCpuTemp: true,
    showCpuUsage: true,
    showDisk: false,
    showBattery: false,
    showLatency: false,
    interval: 1000,
    latencyHost: '223.5.5.5',
    latencyPort: 443,
    graphSamples: 60,
};

var Settings = class Settings {
    constructor() {
        this._data = Object.assign({}, DEFAULT_SETTINGS);
        this._load();
    }

    get(key) {
        if (key in this._data)
            return this._data[key];
        return DEFAULT_SETTINGS[key];
    }

    set(key, value) {
        this._data[key] = value;
        this._save();
    }

    reset() {
        this._data = Object.assign({}, DEFAULT_SETTINGS);
        this._save();
    }

    _load() {
        try {
            const [ok, data] = GLib.file_get_contents(CONFIG_FILE);
            if (!ok || data === null)
                return;

            const text = data instanceof Uint8Array
                ? new TextDecoder('utf-8').decode(data)
                : data.toString();
            const parsed = JSON.parse(text);
            if (parsed && typeof parsed === 'object')
                this._data = Object.assign({}, DEFAULT_SETTINGS, parsed);
        } catch (e) {
            // 配置损坏时使用默认值
        }

        this._validate();
    }

    _validate() {
        const interval = Number(this._data.interval);
        this._data.interval = [500, 1000, 2000, 5000].includes(interval) ? interval : 1000;

        const samples = Number(this._data.graphSamples);
        this._data.graphSamples = isFinite(samples) ? Math.max(20, Math.min(300, Math.round(samples))) : 60;

        for (const key of Object.keys(DEFAULT_SETTINGS)) {
            if (typeof DEFAULT_SETTINGS[key] === 'boolean')
                this._data[key] = Boolean(this._data[key]);
        }

        if (!this._data.latencyHost || typeof this._data.latencyHost !== 'string')
            this._data.latencyHost = DEFAULT_SETTINGS.latencyHost;

        const port = Number(this._data.latencyPort);
        this._data.latencyPort = isFinite(port) && port > 0 && port < 65536 ? port : 443;
    }

    _save() {
        try {
            GLib.mkdir_with_parents(CONFIG_DIR, 0o755);
            GLib.file_set_contents(CONFIG_FILE, JSON.stringify(this._data, null, 2));
        } catch (e) {
            logError(e, 'status-bar-traffic: 无法保存配置');
        }
    }
};
