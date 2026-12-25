# 功能说明

**中文** | [English](FEATURES.en.md)

Shift 把文件转换、截图录屏、图片标注、离线 OCR 与局域网互传收进同一个类型感知的圆环界面，运行于 Tauri 2（Rust + React 19），面向 macOS 与 Windows（Linux 为源码构建目标）。

## 圆环交互

- **格式环（默认 `Shift` 拖拽）**：按文件类型列出所有真实支持的目标格式，自动排除源格式。中心是毛玻璃文件预览（文件名、体积、缩略图），多选时显示最多三张卡片的层叠图标与总大小。
- **工具环（默认 `Shift + Ctrl` 拖拽）**：提供该类型的一次手势工具；「发送」扇区始终排在工具环最后。
- **快捷键可配置**：**设置 → 快捷键** 可修改区域截屏、区域录屏、全屏截屏三项全局快捷键，以及文件转换与文件处理两项拖拽修饰键，并可一键恢复默认。
- **极坐标命中**：外半径 `310`、内半径 `128`（`760 px` 舞台），内圈 `92 px` 为取消区；靠近屏幕边缘时整个圆环自动平移进光标所在显示器。
- **落点纪律**：主窗口三个按钮（文件转换、文件工具、文字识别）是仅有的拖放目标。处理不了文件的按钮在拖拽期间禁用并显示禁止光标；OCR 只接受图片；文件工具始终可用。

## 支持的文件

按扩展名分类（见 `src-tauri/src/files.rs`）。加粗扩展名支持真正转换；其余仅识别并提供打开、在文件夹中显示或提示先导出。

| 类型 | 扩展名 |
| --- | --- |
| `image` | **`png` `jpg` `jpeg` `webp` `tiff` `tif` `bmp` `gif` `heic` `heif` `avif`** |
| `video` | **`mp4` `mov` `m4v` `avi` `mkv` `webm`** |
| `audio` | **`mp3` `wav` `m4a` `aiff` `aif` `caf` `flac` `ogg`** |
| `pdf` | **`pdf`** |
| `document` | **`docx` `rtf` `odt` `txt` `md` `html` `htm`** `doc` `pages` |
| `presentation` | **`pptx`** `ppt` `key` |
| `spreadsheet` | **`xlsx` `xls` `xlsb` `ods` `csv` `tsv`** `numbers` |
| `other` | 任何未识别扩展名 —— 仅打开与在文件夹中显示 |

解码与编码并非完全对称：

- **图片解码**：PNG、JPEG、WebP、TIFF、BMP、GIF 由 Rust `image` 原生解码；HEIC/HEIF/AVIF 走系统解码器（macOS `sips`，其他系统 ImageMagick）后再转换或执行像素工具。由于像素路径不输出 HEIC/AVIF，对 HEIC/AVIF 执行旋转等像素工具会输出 PNG。
- **图片编码**：PNG、JPG、WebP、TIFF、BMP、GIF 原生输出；HEIC 在 macOS 走 `sips`、其他系统需 ImageMagick。AVIF 仅作输入，不作为导出目标。
- **Office**：电子表格用 `calamine`、PPTX 用 `zip` + `quick-xml` 在纯 Rust 中解析，无需安装 Microsoft Office。`.doc`、`.pages`、`.ppt`、`.key`、`.numbers` 不支持直接解析。

## 格式转换矩阵

运行时每行自动排除与源相同的格式；能真实逐页处理的任务上报 `正在转换第 N/M 页…`（图片型 DOCX→PDF、带图 PDF→DOCX），无法可靠分页的一次性排版显示 `处理中…`。

| 源类型 | 圆环目标 | 引擎 | 说明 |
| --- | --- | --- | --- |
| 图片 | `PNG` `JPG` `WEBP` `TIFF` `BMP` `GIF` | Rust `image` | 编码器允许时走无损路径 |
| 图片 | `HEIC` | `sips` / ImageMagick | macOS 原生；Windows/Linux 需 `magick` |
| 图片 | `PDF` | `printpdf` | 每张图一页，按 300 dpi 定尺寸 |
| 视频 | `MP4` `MOV` | FFmpeg | 优先 `libx264`，回退 `h264_videotoolbox`、`mpeg4` |
| 视频 | `GIF` | FFmpeg | 仅前 15 秒、12 fps、宽 480 px、上限 8 MB |
| 视频 | `M4A` | FFmpeg | 提取音轨，192k AAC |
| 音频 | `M4A` `WAV` `MP3` | FFmpeg | 若 FFmpeg 无 `libmp3lame` 则回退 `lame` |
| PDF | `TXT` `MD` | `lopdf` | 抽取文字层；扫描件明确报错并提示 OCR |
| PDF | `DOCX` | 页面渲染 + DOCX 封装 | macOS PDFKit、Windows/Linux Poppler；保留图片与版式，无需 Word |
| PDF | `RTF` | `lopdf` + Pandoc | 以文字层为正文，需要 Pandoc |
| PDF | `HEIC` | PDFKit / Poppler + `sips` | 需系统 HEIC 编码器 |
| PDF | `PNG` `JPG` `TIFF` | PDFKit / Poppler | 每页一个文件，输出到 `… pages` 文件夹 |
| 文档 `docx` `rtf` `odt` `txt` `md` `html` | `PDF` | AppKit（macOS）· Pandoc + Typst（其他系统） | macOS 不需 LaTeX；含图片的 DOCX 先经 Pandoc 转 HTML 保留插图 |
| 文档 `docx` `rtf` `odt` `txt` `md` `html` | `DOCX` `RTF` `HTML` `TXT` `MD` | Pandoc | 省略源格式；Markdown 输出 GFM；HTML 为图片内嵌单文件 |
| 演示文稿 `.pptx` | `MD` `PDF` | 纯 Rust + Pandoc | 按页输出标题、要点与**真正的 Markdown 表格**；PDF 为文字摘要，非版面还原 |
| 电子表格 | `MD` `PDF` | `calamine` / 纯 Rust | 每个工作表一张 Markdown 表；`csv`/`tsv` 直接解析 |

## 工具环

| 工具 | 适用类型 | 输出 | 作用 |
| --- | --- | --- | --- |
| 压缩 | 图片、视频、音频、PDF | `.jpg`/`.png`、`.mp4`、`.m4a`、`.pdf`，后缀 ` (compressed)` | 见下方压缩规则 |
| 移除元数据 | 图片、PDF | 同类型，` (clean)` | 重写无 EXIF 图像，或清除 PDF `/Info` 与 `/Metadata`；只清除写出，不展示原元数据 |
| 旋转 | 图片、PDF | ` (rotated)` | 顺时针 90° |
| 翻转 | 图片 | ` (flipped)` | 水平镜像 |
| 黑白 | 图片 | ` (bw)` | 灰度化 |
| 50% | 图片 | ` (50%)` | Lanczos3 宽高各减半 |
| 裁剪 | 图片 | `.png`，` (cropped)` | 在编辑器中交互框选 |
| 抠图 | 图片 | 透明 PNG | 在编辑器中采样四角平均背景色并抠除 |
| 合并 | 2+ 图片 / 2+ PDF | `.pdf`，` (images)` / ` (merged)` | 按选择顺序合并为单个 PDF |
| 拆分 | PDF | `Page 001.pdf` … | 按页拆入 `… pages` 文件夹 |
| 提取文字 | PDF | `.txt` | 仅提取文字层 |
| 720p | 视频 | `.mp4`，` (720p)` | 保持宽高比缩放到 720p 高度 |
| 静音 | 视频 | 同容器，` (muted)` | 去掉音轨，视频流直接复制不重编码 |
| 帧 | 视频 | `.png`，` (frame)` | 导出首帧静帧 |
| 提取音频 | 视频 | `.m4a` | 192k AAC |
| 单声道 | 音频 | `.m4a`，` (mono)` | 混为单声道 128k AAC |
| 纯文本 | 文档 | `.txt` | 通过 Pandoc 导出纯文本 |
| OCR | 图片、PDF | `.txt`，` (OCR)` | 本地离线识别 |
| 编辑 / 标注 / 打码 / 加背景 | 图片 | 编辑器内处理 | 打开编辑器并切换到对应工具 |
| 打开 · 在文件夹中显示 | 任意文件 | — | 交给系统默认应用或文件管理器 |

## 压缩规则

| 输入 | 行为 |
| --- | --- |
| 图片 | 质量 68 重编码；带透明通道写 PNG，其余写 JPG |
| PDF | 大于 1440 px 的内嵌图片重采样为 q60 JPEG，再清理、重编号并压缩对象流；若结果不变小则不写文件。掩膜、索引色、CMYK、JPX/JBIG2/CCITT 等无法保证往返的图像会被主动跳过 |
| 视频 | CRF 28 / 2M 目标、AAC 96k 音频，输出 MP4 |
| 音频 | 128k AAC M4A |

## 截图、录屏与标注

- **截图**：冻结全屏画面后框选，像素放大与色值读数来自冻结帧本身；全屏截图跳过遮罩直接拍摄；始终对准光标所在显示器。
- **录屏**：独立子进程录制，停止时完成文件封装并恢复被隐藏的窗口；macOS 为 MOV（`screencapture -v`，支持 `-g` 麦克风），Windows/Linux 为 MP4（FFmpeg，帧率 15 / 24 / 30）。
- **结果卡片**：右下角浮动卡片提供复制、钉住、发送、在文件夹中显示、编辑；若卡片窗口创建失败会自动回退打开编辑器，保证截图绝不无处可去。

### 标注工具表

| 工具 | 行为 |
| --- | --- |
| 矩形、箭头、高亮、文字 | 自由绘制，固定配色与线宽 |
| 打码（Redact） | 实心黑条，直接烧录进输出像素而非半透明覆盖层 |
| 马赛克（Pixelate） | 对下方区域做真实像素块采样 |
| 模糊 | 限定在所画区域内的 Gaussian 模糊 |
| 印章 | 对勾、叉、星形，点按放置 |
| 序号 | 自动递增的数字标注徽章 |
| 裁剪 | 交互裁剪，显式点击应用 |
| 加背景 | 圆角留白 + 渐变底衬，适合社交分享与幻灯片 |
| 抠图 | 采样四角平均背景色，抠为透明背景 |
| 撤销 | 先撤销标注，再撤销图像级操作 |
| 保存副本 / 复制 | 写出带后缀的新 PNG，或直接写入剪贴板；源文件永不修改 |
| 钉在屏幕上 | 生成始终置顶的图片参考窗口，支持放大、复制与关闭 |

## OCR

- 引擎：Tesseract.js（LSTM WASM 核心），`eng` 与 `chi_sim` 模型在构建时由 `pnpm prepare:ocr` 复制到 `public/tesseract/` 并随包发布。
- 小区域截图会自动以两种放大倍率识别并取更优结果；中文相邻字符间被模型拆出的多余空格会被合并，同时保留换行、缩进与日/韩词间空格。
- 图片识别一次完成并实时显示进度；扫描 PDF 逐页渲染后顺序识别，合并为 ` (OCR).txt`。

## 局域网发送到设备

- 组播 `239.255.77.88:47888` + 子网定向广播 + 受限单播网段扫描三重发现机制，适应过滤组播或广播的网络；15 秒心跳超时清理离线设备，可见列表仅在签名变化时广播给界面。
- 接收需显式点击「接收」；拒绝、关闭或超时零字节落盘；同批次确认一次即可，两分钟信任窗口内后续文件自动接收。
- 接收先写临时 `.shift-part` 文件，字节数完全收齐再原子重命名；重名自动加序号，不覆盖已有文件。
- **无身份认证与加密**：只证明「你点了接收」，不证明「对方是谁」，请在可信局域网使用。

## 扇区自定义顺序

- `settings.json` 的 `wedgeOrders` 按 `${kind}/${ring}`（如 `image/formats`、`image/actions`、`image/tools`）保存数组。
- `orderWedgeIds` 只重排目录中存在的 id：列表中有效项按序置顶，其余按默认顺序追加，`send` 始终最后。
- 应用内暂无编辑顺序的设置界面；手动写入 `settings.json` 后下一次呼出圆环即生效。

## 平台支持状态

| 能力 | macOS | Windows | Linux（源码构建） |
| --- | --- | --- | --- |
| 圆环、编辑器、托盘、双语界面 | 支持 | 支持 | 支持 |
| 全局拖拽呼出圆环 | AppKit 拖拽桥 sidecar | Win32 拖拽状态轮询 + 原生 drop | 暂无全局拖拽桥，仅主窗口选择与按钮 |
| 区域 / 全屏截图 | `screencapture` | Win32 图形捕获（远程桌面优先 DWM 合成表面，`BitBlt` 回退） | `grim` / `gnome-screenshot` |
| 区域录屏 | `screencapture -v`（`-g` 麦克风） | FFmpeg（帧率 15/24/30） | Wayland 用 `wf-recorder`，X11 用 FFmpeg |
| 图片转换与编辑 | 支持 | 支持 | 支持 |
| HEIC / AVIF 输入解码 | `sips` | ImageMagick | ImageMagick |
| HEIC 编码 | `sips` | ImageMagick | ImageMagick |
| PDF 文字、合并、拆分、旋转、压缩 | 支持 | 支持 | 支持 |
| PDF → 图片 | PDFKit（HEIC 配 `sips`） | Poppler（HEIC 需 ImageMagick） | Poppler（HEIC 需 ImageMagick） |
| PDF → Word | 内置页面渲染器 | 需要 Poppler | 需要 Poppler |
| 文档 → PDF | 内置 AppKit 渲染器 | Pandoc + PDF 引擎 | Pandoc + PDF 引擎 |
| PPTX / XLSX / ODS → Markdown | 支持（纯 Rust） | 支持 | 支持 |
| 本地中英 OCR | 支持 | 支持 | 支持 |
| 应用内升级产物 | 有（DMG） | 有（x64 EXE，ARM64 走回退） | 无已发布产物，检查更新返回无安装包 |

## 已知限制

- Windows / Linux 的文档转 PDF 依赖外部 Pandoc 与 Typst；PPTX/表格转 PDF 为文字与表格摘要而非原版式复刻。
- Linux 尚无官方安装包与系统安装器签名发布；Linux 截图/录屏路径以构建验证为主，建议在目标硬件上实测。拖拽历史库条目外出依赖 webview 的 `text/uri-list` 支持，最稳妥的交付方式是使用「发送」「在文件夹中显示」等按钮。
- 局域网发现依赖网络允许终端互通（部分访客/企业 Wi-Fi 开启客户端隔离会导致找不到设备）；协议本身未认证未加密。
- macOS ad-hoc 构建升级后代码身份变化，可能需重新批准屏幕录制等权限。
