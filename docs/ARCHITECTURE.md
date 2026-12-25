# 技术架构

**中文** | [English](ARCHITECTURE.en.md)

## 总览

Shift 是一个在本机运行的单体桌面进程，没有后端服务、账号系统或云端数据库。Rust 负责原生能力、持久状态与进程边界；React 负责界面呈现与临时交互状态。

本文描述当前工程结构。可观察的产品行为要求见 [`SPECIFICATION.md`](SPECIFICATION.md)，安全边界见 [`SECURITY.md`](SECURITY.md)，历史故障教训与不可简化的实现约束见 [`ENGINEERING-NOTES.md`](ENGINEERING-NOTES.md)。

- 前端：React 19 + TypeScript + Vite + Tauri API，自研组件原语位于 `src/ui/`，双语文案位于 `src/i18n.ts`。
- 后端：Rust + Tauri 2，负责文件转换、PDF/Office 解析、截图录屏、拖拽检测、历史库、局域网互传与应用内升级。
- 离线 OCR：Tesseract.js（WASM）在前端进程内运行，语言模型与核心文件打包在 `public/tesseract/`。

```
┌──────────────────────────────────────────────────────────┐
│ Tauri v2 进程（单实例）                                  │
│ Webview 视图：main · radial · capture · recorder ·       │
│              editor · result-card · share-notice · pin   │
│                        │ Tauri IPC / Events              │
├────────────────────────▼─────────────────────────────────┤
│ Rust 核心（src-tauri/src/）                              │
│ files.rs  pdf.rs  office.rs  capture.rs  recording.rs    │
│ drag_bridge.rs  history.rs  settings.rs  share.rs  update.rs│
└──────┬──────────────────┬──────────────────────┬─────────┘
       │ 外部工具          │ 系统框架 / sidecar    │ 局域网直连
       ▼                  ▼                      ▼
  FFmpeg / Pandoc     AppKit / PDFKit / Win32    组播发现 + TCP 传输
  Poppler / Typst     screencapture / sips      （不经过公网）
```

## 进程与窗口模型

Tauri 进程只打包一份 webview 资源。`src/App.tsx` 根据 URL 的 `view` 查询参数选择八类视图之一：

| `view` 参数 | 窗口 label | 职责 |
| --- | --- | --- |
| `main` | `main` | 文件选择、三个拖放按钮、最近使用历史库、设置、首次运行检查 |
| `radial` | `radial` | 透明置顶圆环，按极坐标扇区命中 |
| `capture` | `capture` | 冻结画面遮罩、框选与放大镜 |
| `recorder` | `recorder` | 录屏悬浮计时与停止按钮 |
| `editor` | `editor` | 图片标注、视频播放、只读文本预览、OCR |
| `result-card` | `result-*` | 截图/录屏完成后的操作卡片，每次捕获一个窗口 |
| `share-notice` | `share-*` | 收到局域网文件时的确认卡片 |
| `pin` | `pin` | 置顶图片参考窗口 |

关闭主窗口、编辑器、圆环或钉图窗口只是隐藏而非退出应用，托盘与全局快捷键可随时唤回。`tauri-plugin-single-instance` 把第二次启动路由到已有进程：只有主进程持有全局快捷键，在 Windows 上也只有它持有共享的发现端口。

## 状态所有权

由 Rust 托管的运行时状态注册为 Tauri managed state：

- `AppState`：截图会话、录屏子进程、编辑器会话、圆环拖拽上下文、原生拖拽桥进程与需恢复的窗口列表。
- `ShareState`：本机信标、有界对等节点表、待确认请求、已接收批次窗口与分享开关。
- `HistoryState`：内存中的最近文件列表，持久化到 `app_data_dir/history.json`。
- `UpdateState`：最近一次更新状态与签名校验是否通过。

设置以单个 JSON 文档持久化在 `app_config_dir/settings.json`，通过进程级互斥锁 + 原子替换（临时文件后重命名）写入。历史库是便利缓存：缺失或损坏时回退为空列表。前端状态对文件产出、历史、下载或编辑结果都不具权威性——渲染进程被隐藏重建后，持久数据仍在 Rust 或磁盘上。

## 模块划分

| 模块 | 职责 |
| --- | --- |
| `files.rs` | 扩展名分类、缩略图、转换与工具执行、防覆盖输出命名、编辑器数据接口、外部进程封装 |
| `pdf.rs` | PDF 合并/拆分/旋转/文字/渲染/压缩与 PDF 转 DOCX 封装 |
| `office.rs` | DOCX 图片页提取、PPTX 文字/表格、电子表格解析 |
| `markdown.rs` | 内置 Markdown 转 HTML 回退渲染 |
| `capture.rs` | 屏幕权限检查、显示器选择、截图、裁剪与结果交接 |
| `recording.rs` | `screencapture`、FFmpeg、`wf-recorder` 后端与信号收尾 |
| `drag_bridge.rs` | 原生拖拽检测、圆环模式与上下文定位 |
| `editor.rs` | 编辑器会话与钉图窗口状态 |
| `history.rs` | 最近列表合并、容量、收藏、持久化与事件 |
| `settings.rs` | 设置结构、输出目录、写入权限检查、界面语言 |
| `share.rs` | 局域网发现、对等节点表、`SHSF` 传输协议与接收确认 |
| `update.rs` | 清单获取/解析/签名验证、下载、SHA256 门禁与安装交接 |
| `result_card.rs` | 结果卡片生命周期与自动退场 |
| `runtime.rs` | 外部运行组件探测与安装指引 |
| `process.rs` | 在 Windows 上抑制控制台窗口的子进程启动器 |

`pdf.rs`、`office.rs` 与 `markdown.rs` 刻意不管理任何 Tauri 窗口，只对路径和值操作，便于脱离应用句柄写单元测试。前端纯函数目录在 `src/lib/conversionFormats.ts` 与 `src/lib/radialOrder.ts`，与 Rust 执行端通过转换矩阵测试保持一致。

## 核心数据流

### 文件处理任务

1. 拖拽、文件选择器或最近列表选定一个动作与若干源路径。
2. `RadialMenu.tsx` 生成 `jobId` 并调用 `perform_file_action`。
3. Rust 在非 UI 线程执行 `files::perform_action`。
4. 进度通过 `app://file-action-progress` 推送；结束通过 `app://file-action-finished` 返回 `ActionOutcome` 或稳定错误码。
5. 新路径写入 `history.json`，广播 `history://changed` 并发送 `app://file-result`。
6. 仅在「完成后在访达中显示」开启时自动在文件管理器中定位结果。

源文件始终以只读打开。所有输出经过 `unique_output` 或 `unique_output_in`，重名时追加 ` 2`、` 3`……而不是覆盖。

### 截图与录屏

1. `start_capture` 检查屏幕录制权限并选定光标所在显示器。
2. 屏幕写入临时文件，隐藏 Shift 自身窗口后显示带冻结画面的 `capture` 遮罩。
3. 裁剪区域经与转换相同的防覆盖命名写出。全屏截图跳过遮罩。
4. 创建结果卡片窗口；若创建失败则直接打开编辑器作为兜底操作面。
5. 录屏是独立子进程；停止时完成文件封装、恢复隐藏窗口并交给编辑器/卡片流程。

### 编辑器

图片由 Rust 读入并以 data URL 返回，保证画布导出不受跨域污染（taint）限制。标注在渲染进程中合成，保存时把 PNG 交回 Rust 解码、检查尺寸限制并写出新文件。文本文件由 Rust 读取并以只读 `<pre>` 展示；视频通过 asset 协议交给 webview 播放。编辑器从不回写源文件，`Copy` 与 `Save As` 相互独立。

### OCR

图片 OCR 在前端通过 Tesseract.js/WASM 运行，worker、核心与 `eng` / `chi_sim` 模型全部来自 `public/tesseract/` 本地文件。PDF OCR 是 Rust 与前端之间的协作循环：Rust 把每页渲染到缓存目录，前端识别页面图像，再由 Rust 把合并文本写出并清理缓存。任何 OCR 路径都不会上传文件或在运行时下载模型。

### 局域网互传

一个常驻 UDP 发现线程发送组播、子网定向广播、有限广播与有界单播扫描。对等节点表上限 256 条，15 秒未收到信标即过期；仅在可见签名变化时发送 `share://peers` 事件。

传输使用对端信标通告端口的直连 TCP：

```text
"SHSF" | 4 字节大端头长度 | JSON 头 | 0/1 接收决定 | 文件体 | 1 字节确认
```

接收端先写入临时 `.shift-part` 文件，只有收到精确声明字节数后才原子重命名。发送端严格按声明大小复制字节，源文件在传输中变大也不会污染后续确认字节。进入的文件批次只弹一次确认，同一已接收批次的后续文件在两分钟信任窗口内自动接收。

该协议无认证、无加密：确认机制防止的是未经同意自动写盘，而非发送者身份伪造。详见 [`SECURITY.md`](SECURITY.md)。

### 应用内升级

1. 清单地址在构建时由 git remote 推导，或用 `SHIFT_UPDATE_URL` 覆盖。
2. 拉取清单（上限 256 KiB），解析 `schema: 1` 结构，每个产物必须是安全文件名、非零大小并带 SHA256。
3. 若构建时内嵌了公钥（`SHIFT_UPDATE_PUBKEY`），分离签名 `shift-update.sig` 必须能对清单原始字节通过验签。
4. 产物下载到临时更新目录后核对精确字节数与 SHA256。
5. 安装交接前再次复核两项校验，失败则删除文件。
6. macOS 与 Windows 都在 Shift 退出后才把安装包交给独立辅助脚本；路径作为进程参数传递，绝不拼进可执行脚本文本。

## 事件一览

事件按归属模块分组，不替代持久状态：

| 事件 | 产生方 | 用途 |
| --- | --- | --- |
| `app://error` | Rust | 用户可见的原生错误 |
| `app://file-action-progress` | `files.rs` | 任务级进度 |
| `app://file-action-finished` | `files.rs` | 单任务成功或失败结果 |
| `app://file-result` | history/capture/share | 新结果可用 |
| `capture://ready` | capture | 遮罩会话数据 |
| `editor://open` | editor | 新编辑器会话 |
| `pin://show` | editor | 钉图内容数据 |
| `history://changed` | history | 共享最近列表变化 |
| `radial://*` | drag bridge | 拖拽上下文、模式、落点与关闭 |
| `recording://started` | recording | 录屏会话数据 |
| `share://peers` | share | 可见设备列表变化 |
| `share://transfer` | share | 发送中/已收到/错误等传输状态 |
| `update://progress` | update | 下载进度 |
| `update://status` | update | 已校验更新或错误状态 |

## 平台适配器

| 关注点 | macOS | Windows | Linux |
| --- | --- | --- | --- |
| 拖拽检测 | AppKit 拖拽桥 sidecar | Win32 拖拽状态轮询 + 原生 drop | 暂无全局拖拽桥，仅主窗口选择 |
| 截图 | `screencapture` | 图形捕获（远程桌面 DWM 合成表面，`BitBlt` 回退） | `grim`，回退 `gnome-screenshot` |
| 录屏 | `screencapture -v` | FFmpeg / X11 | Wayland `wf-recorder`，X11 FFmpeg |
| 文档 / PDF 渲染 | AppKit / PDFKit Swift sidecars | Poppler / Pandoc | Poppler / Pandoc |
| 网卡枚举（发现） | `getifaddrs` | `GetAdaptersAddresses` | `getifaddrs` |

所有外部进程统一经 `process::command` 启动，在 Windows 隐藏控制台窗口；源码检查测试禁止在发布代码中出现裸 `Command::new`。

## 核心不变量

- 转换或工具绝不覆盖源文件或已有输出。
- 可见扇区只可能因为格式目录列出且后端有对应处理函数而存在。
- 界面映射的错误使用稳定后端错误码；第三方原始诊断信息可原样透传。
- 传输或更新只有在全部声明字节到齐且所需哈希匹配后才算完成。
- 辅助进程接收不可信路径时只作为参数传递，绝不作为可执行脚本文本拼接。
- 可能接收大体积本地输入的路径，必须在无界分配前执行资源上限检查。

## 相关文档

- [`SPECIFICATION.md`](SPECIFICATION.md)：可观察行为与验收口径（中文）。
- [`SECURITY.md`](SECURITY.md)：威胁模型与残余风险（英文）。
- [`ENGINEERING-NOTES.md`](ENGINEERING-NOTES.md)：回归约束台账（英文）。
- [`RELEASE.md`](RELEASE.md)：更新通道、签名与交接细节（英文）。
- [`../CONTRIBUTING.md`](../CONTRIBUTING.md)：本地开发、测试门禁与贡献约定（英文）。
