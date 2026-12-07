# Status Bar Traffic

[![GitHub release](https://img.shields.io/github/v/release/xsj4536/StatusBarTraffic)](https://github.com/xsj4536/StatusBarTraffic/releases/latest)

一个 GNOME Shell 顶栏扩展，在状态栏实时显示 **下载 / 上传网速**、**内存占用**、**CPU 温度与使用率**，并可按需显示磁盘、电池和网络延迟。

![顶栏效果](docs/panel.png)

![菜单效果](docs/preview.png)

## 功能

- 顶栏实时显示下载、上传速度（自动使用 B/KB/MB 单位）
- 内存占用百分比；菜单中显示已用 / 总量、交换分区
- CPU 温度（自动读取 `k10temp`、`coretemp`、`zenpower` 等传感器）
- CPU 使用率、平均负载、平均频率
- 磁盘根分区占用、磁盘读写速度
- 电池电量与充电状态（检测不到电池时自动隐藏）
- 网络延迟（TCP 握手耗时，默认测试 `223.5.5.5:443`）
- 弹出菜单中的 60 秒网速曲线（下载 / 上传双色）
- 所有显示项目都可以在菜单中开关，立即生效并保存
- 可切换刷新间隔：0.5 / 1 / 2 / 5 秒
- 一键重置本次流量统计

## 环境要求

- GNOME Shell **42 ~ 44**（在 Ubuntu 22.04 + GNOME 42.9 上测试通过）
- 不需要安装任何 Python / npm 依赖，纯 GJS + `/proc` + `/sys`
- 屏幕宽度低于 1280 时自动进入小屏模式：顶栏只保留网速、内存、温度、CPU，其余信息仍可在菜单中查看

> GNOME 45 及以上版本改用 ESM 模块系统，本扩展（传统 `imports` 写法）不兼容；如有需要可以再移植。

## 安装

```bash
cd StatusBarTraffic
./install.sh
```

安装脚本会把文件复制到：

```
~/.local/share/gnome-shell/extensions/statusbartraffic@local/
```

> `~` 会展开为**当前用户的主目录**，不是固定的 `/home/xxx`，换到其他机器也能正常使用。如果设置了 `XDG_DATA_HOME`，则实际路径为 `$XDG_DATA_HOME/gnome-shell/extensions/statusbartraffic@local/`。
> `statusbartraffic@local` 是扩展的 UUID（唯一标识），不包含用户名或机器名。

然后：

1. **注销并重新登录**（Wayland 会话必须这样做；X11 也可以按 `Alt+F2`，输入 `r` 回车）。
2. 打开“扩展”应用，确认 **Status Bar Traffic** 已启用。
   或者执行：

   ```bash
   gnome-extensions enable statusbartraffic@local
   ```

顶栏右侧（时钟右边）就会出现 `↓ 1.2M ↑ 300K  RAM 45%  52°C  CPU 12%` 这样的信息。

手动安装等价于：

```bash
mkdir -p ~/.local/share/gnome-shell/extensions/statusbartraffic@local
cp -R extension/. ~/.local/share/gnome-shell/extensions/statusbartraffic@local/
```

### 从旧版本升级（v1.0.1 及更早）

v1.0.2 起扩展 UUID 从 `statusbartraffic@xsj` 改为中性的 `statusbartraffic@local`。

- 运行 `./install.sh` 会自动禁用并删除旧 UUID 的用户级目录，同时清理 `enabled-extensions` 里的旧条目。
- 通过 deb 升级时，dpkg 会移除旧系统文件，安装脚本也会尽力清理旧 UUID 的启用项。
- 配置文件 `~/.config/status-bar-traffic/settings.json` 不受影响。
- 升级后同样需要注销并重新登录。

## 使用

- **单击顶栏文字**打开菜单，查看详细数据与网速曲线。
- **显示项目**：勾选或取消网速、内存、CPU 温度、CPU 使用率、磁盘、电池、网络延迟。
- **刷新间隔**：选择 0.5 / 1 / 2 / 5 秒。
- **重置流量统计**：清零“本次统计”的接收 / 发送字节数和曲线。

配置保存在：

```
~/.config/status-bar-traffic/settings.json
```

字段说明：

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `showNet` | `true` | 顶栏显示网速 |
| `showMemory` | `true` | 顶栏显示内存占用 |
| `showCpuTemp` | `true` | 顶栏显示 CPU 温度 |
| `showCpuUsage` | `true` | 顶栏显示 CPU 使用率 |
| `showDisk` | `false` | 顶栏显示磁盘占用（菜单中始终可见） |
| `showBattery` | `false` | 顶栏显示电池（菜单中始终可见） |
| `showLatency` | `false` | 顶栏显示网络延迟（菜单中始终可见） |
| `interval` | `1000` | 刷新间隔毫秒，可选 500/1000/2000/5000 |
| `latencyHost` | `"223.5.5.5"` | 延迟测试目标 |
| `latencyPort` | `443` | 延迟测试端口 |
| `graphSamples` | `60` | 曲线保留的采样点数（20 ~ 300） |

修改延迟目标示例：把 `latencyHost` 改成你的网关地址或 `1.1.1.1`，然后重新登录或重新启用扩展。

## 数据来源

| 信息 | 来源 |
| --- | --- |
| 网络速率 | `/proc/net/dev`（按默认路由接口计算，避免虚拟网卡重复计数） |
| 默认接口 | `/proc/net/route` |
| 内存 / 交换分区 | `/proc/meminfo` |
| CPU 使用率 / 负载 | `/proc/stat`、`/proc/loadavg` |
| CPU 频率 | `/sys/devices/system/cpu/cpu*/cpufreq/scaling_cur_freq` |
| CPU 温度 | `/sys/class/hwmon/*/temp*_input`，回退到 `/sys/class/thermal` |
| 磁盘占用 / 读写 | `statvfs`、`/proc/diskstats` |
| 电池 | `/sys/class/power_supply/BAT*/` |
| 延迟 | 对配置地址建立一次 TCP 连接并计时 |

所有信息都在本地读取；除了延迟测试会建立一次 TCP 连接外，不会发送任何数据。

## 卸载

```bash
./uninstall.sh
```

彻底清理配置：

```bash
rm -rf ~/.config/status-bar-traffic
```

## 生成 .deb 安装包

也可以直接从 [GitHub Releases](https://github.com/xsj4536/StatusBarTraffic/releases/latest) 下载预编译的 `.deb`，无需自行构建。

```bash
./build-deb.sh
```

输出：

```text
dist/gnome-shell-extension-status-bar-traffic_1.0.2-1_all.deb
```

安装（会把扩展安装到系统目录 `/usr/share/gnome-shell/extensions/`）：

```bash
sudo apt install ./dist/gnome-shell-extension-status-bar-traffic_1.0.2-1_all.deb
```

安装后注销并重新登录。如果顶栏没有出现，执行一次：

```bash
status-bar-traffic-enable
```

然后在“扩展”应用中确认 **Status Bar Traffic** 已启用。

卸载：

```bash
sudo apt remove gnome-shell-extension-status-bar-traffic
```

> 安装包的依赖中限制了 `gnome-shell (>= 42)` 且 `< 45`，在 GNOME 45+ 上会被阻止安装（因为本扩展不兼容）。
> `postinst` 会尽力为执行 `sudo apt install` 的桌面用户自动启用扩展；如果当时没有图形会话，重新登录后执行 `status-bar-traffic-enable` 即可。
>
> 如果之前运行过 `./install.sh` 做过用户级安装，建议先执行 `./uninstall.sh`，避免同一 UUID 同时存在用户级和系统级两份副本。

## 开发与测试

不依赖 GNOME Shell，单独测试数据采集：

```bash
gjs tests/sysinfo-test.js
```

在无头 GNOME Shell 中加载扩展并截图（使用临时配置，不会影响当前桌面）：

```bash
./tests/headless-smoke.sh 1280 720
./tests/headless-smoke.sh 1280 720 --open-menu
```

截图输出到 `tests/last-smoke.png`。

语法检查：

```bash
for f in extension/extension.js extension/lib/*.js; do node --check "$f"; done
```

打包成可分发 zip：

```bash
./pack.sh
```

生成 `dist/statusbartraffic@local.zip`（根目录直接包含 `metadata.json` 和 `extension.js`）。也可以手动执行：

```bash
cd extension && zip -qr ../dist/statusbartraffic@local.zip .
```

## 项目结构

```
StatusBarTraffic/
├── extension/
│   ├── extension.js        # 顶栏指示器、菜单、曲线绘制
│   ├── stylesheet.css      # 面板/菜单样式
│   ├── metadata.json       # 扩展元信息（GNOME 42-44）
│   └── lib/
│       ├── sysinfo.js      # /proc、/sys 数据采集 + 延迟测量
│       ├── format.js       # 速度/容量/温度/延迟格式化
│       └── settings.js     # JSON 配置读写
├── tests/
│   ├── sysinfo-test.js     # 独立采集测试
│   ├── headless-smoke.sh   # 无头 GNOME Shell 冒烟测试
│   └── screenshot-helper.js
├── docs/
│   ├── panel.png
│   └── preview.png
├── install.sh
├── uninstall.sh
├── pack.sh
├── build-deb.sh
├── debian/
│   ├── postinst
│   ├── changelog
│   ├── copyright
│   └── status-bar-traffic-enable
├── LICENSE
└── README.md
```

## 常见问题

**顶栏没有出现任何内容？**

```bash
gnome-extensions info statusbartraffic@local
gnome-extensions enable statusbartraffic@local
journalctl --user -f -o cat /usr/bin/gnome-shell
```

在 Wayland 下修改扩展文件后必须注销 / 重新登录，或使用“Extensions”应用里的重新加载功能（部分版本支持）。

**温度显示 `--°C`？**

说明没有找到可读的 CPU 温度传感器。可以检查：

```bash
for h in /sys/class/hwmon/hwmon*; do echo "$h: $(cat $h/name)"; done
```

**延迟一直显示“超时”？**

目标地址或 443 端口可能被防火墙拦截。编辑 `settings.json` 中的 `latencyHost` / `latencyPort`，换成网关或允许的地址。

**同时打开全部项目后顶栏很挤？**

在 1280 及以上分辨率会自动显示全部已启用项目；低于 1280 时磁盘、电池、延迟只显示在菜单中。也可以手动在“显示项目”里关闭不需要的项。
