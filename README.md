# Shift

**中文** | [English](README.en.md)

一款面向 macOS 与 Windows 的环形文件工作台。底层 Rust，前端 React + TypeScript，基于 Tauri 2 构建。拖住文件、松开在某个扇区上，格式转换、压缩抠图、截图录屏与离线 OCR 就在你自己的机器上完成。

## 特性

- **环形文件工作台**：拖拽文件时按住 `Shift` 呼出格式环，按 `Option + Shift`（Windows 为 `Alt + Shift`）呼出工具环；圆环只列出当前文件真正能转换的格式并自动排除源格式，多选文件自动层叠，支持一次手势批量处理与多图/多 PDF 合并。
- **全类型本地处理**：覆盖图片、音视频、PDF、Word/Markdown 文档、PPTX 与电子表格转换；支持压缩、抠图、旋转翻转、移除元数据等工具。结果默认保存在原文件旁并附带描述性后缀，重名自动追加序号，永不覆盖原文件。
- **截图、录屏与标注**：冻结画面的区域截图、全屏截图、带像素级放大镜与色值读数的瞄准、带悬浮计时器的区域录屏；内置箭头、方框、高亮、马赛克、黑条打码、印章、抠图等标注工具，并配有跨重启保留的「最近使用」历史库。
- **离线 OCR 与隐私**：中英文文字识别由随应用打包的 Tesseract WASM 引擎与模型在本机完成，全程不联网；文件转换、压缩、抠图均在本机处理，无账号、无云端上传。
- **局域网互传与自定义**：像 AirDrop 一样把文件发给同一局域网内的其他电脑（组播发现地址 `239.255.77.88:47888`），对方弹窗确认「接收」后才会写入磁盘；支持简体中文 / English 切换、自定义扇区顺序与应用内检查更新。

## 下载与安装

安装包发布在 [GitHub Releases](https://github.com/VulpineLiu/shift/releases)：

- Windows：`Shift-Setup-<版本>-win-x64.exe`（ARM64 设备通过兼容层运行 x64 版本）
- macOS：`Shift-<版本>-macOS-universal.dmg`（Intel + Apple Silicon 通用包）

安装包未做商业签名与公证：macOS 首次打开请右键 `Shift.app` →「打开」（或在「系统设置 → 隐私与安全性」中允许）；Windows 如弹出 SmartScreen，请选择「更多信息 → 仍要运行」，并保持 WebView2 Runtime 已安装。Linux 仅支持从源码构建，不发布安装包。完整权限配置、可选运行组件与排障说明见 [使用帮助](docs/USAGE.md) 与 [详细安装指南](docs/INSTALL.md)。

## 文档

- 使用帮助：[中文](docs/USAGE.md) · [English](docs/USAGE.en.md)
- 功能说明：[中文](docs/FEATURES.md) · [English](docs/FEATURES.en.md)
- 技术架构：[中文](docs/ARCHITECTURE.md) · [English](docs/ARCHITECTURE.en.md)
- 版本说明：[中文](CHANGELOG.md) · [English](CHANGELOG.en.md)

## 从源码构建

前置依赖：

- 通用：Node.js 20+、pnpm 8+、Rust 1.90+、Git
- Windows：VS Build Tools 2022（C++ 桌面开发）、WebView2 Runtime
- macOS：macOS 13+、Xcode Command Line Tools

```bash
pnpm install
pnpm mac:drag-bridge   # 仅 macOS 需要：编译 Swift 拖拽、PDFKit 与文档渲染 sidecar
pnpm tauri dev         # 开发模式
pnpm tauri build       # 生成当前平台安装包

pnpm check             # TypeScript 类型检查
pnpm test              # 前端转换矩阵与圆环目录测试
```

## 项目结构

```
src/                 React 前端（八类窗口视图、圆环组件、编辑器、双语 i18n）
src/lib/             转换矩阵、圆环扇区目录与排序等纯函数及单元测试
src-tauri/           Rust 核心（文件转换、PDF/Office、截图录屏、历史库、局域网传输、升级）
native/macos/        Swift sidecar 源码（全局拖拽桥、PDF 渲染、文档渲染）
public/tesseract/    内置 Tesseract WASM 核心与中英文离线模型
scripts/             模型准备、平台 sidecar、安装包构建与发布脚本
docs/                使用帮助、功能说明、技术架构与工程文档
```

## 许可

本项目以 [GPL-3.0](LICENSE) 协议开源（SPDX：`GPL-3.0-only`），版权归 mula.liu 所有。第三方组件及其许可证（Tauri MIT/Apache-2.0、React MIT、Lucide ISC、Tesseract.js 与识别模型 Apache-2.0）见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
