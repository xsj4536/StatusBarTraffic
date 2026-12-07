// -*- mode: js; js-indent-level: 4; indent-tabs-mode: nil -*-
//
// 数值格式化工具。全部使用 1024 进制。

function trimZeros(text) {
    if (text.indexOf('.') < 0)
        return text;
    return text.replace(/\.?0+$/, '');
}

var formatSpeed = function (bytesPerSecond, compact) {
    let value = Number(bytesPerSecond);
    if (!isFinite(value) || value < 0)
        value = 0;

    const fullUnits = ['B/s', 'KB/s', 'MB/s', 'GB/s', 'TB/s'];
    const shortUnits = ['B', 'K', 'M', 'G', 'T'];
    const units = compact ? shortUnits : fullUnits;

    let index = 0;
    while (value >= 1024 && index < units.length - 1) {
        value /= 1024;
        index++;
    }

    let text;
    if (index === 0)
        text = String(Math.round(value));
    else if (value >= 100)
        text = String(Math.round(value));
    else
        text = trimZeros(value.toFixed(1));

    return compact ? `${text}${units[index]}` : `${text} ${units[index]}`;
};

var formatBytes = function (bytes) {
    let value = Number(bytes);
    if (!isFinite(value) || value < 0)
        value = 0;

    const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
    let index = 0;
    while (value >= 1024 && index < units.length - 1) {
        value /= 1024;
        index++;
    }

    let text;
    if (index === 0)
        text = String(Math.round(value));
    else if (value >= 100)
        text = String(Math.round(value));
    else
        text = trimZeros(value.toFixed(1));

    return `${text} ${units[index]}`;
};

var formatPercent = function (ratio) {
    const value = Number(ratio);
    if (!isFinite(value))
        return '--%';
    return `${Math.round(value)}%`;
};

var formatTemp = function (celsius, digits) {
    if (celsius === null || celsius === undefined || !isFinite(celsius))
        return '--';
    const places = digits === undefined ? 1 : digits;
    return `${celsius.toFixed(places)} °C`;
};

var formatLatency = function (milliseconds, compact) {
    if (milliseconds === null || milliseconds === undefined || !isFinite(milliseconds))
        return '超时';
    return compact ? `${Math.round(milliseconds)}ms` : `${Math.round(milliseconds)} ms`;
};

var formatLoad = function (load) {
    if (!load)
        return '--';
    return load.map(value => value.toFixed(2)).join('  ');
};

var formatBatteryStatus = function (status) {
    switch (status) {
    case 'Charging':
        return '充电中';
    case 'Discharging':
        return '放电中';
    case 'Full':
        return '已充满';
    case 'Not charging':
        return '未充电';
    case 'Unknown':
        return '未知';
    default:
        return status || '未知';
    }
};
