# Shift

[中文](README.md) | **English**

A radial file workspace for macOS and Windows. Built with Rust, React + TypeScript and Tauri 2. Drag a file, release over a wedge, and conversion, compression, screenshots, recording and offline OCR all happen on your machine.

## Features

- **Radial file workspace**: Hold `Shift` while dragging a file to open the format ring, or `Shift + Ctrl` for the tool ring (defaults, editable in **Settings → Shortcuts**). Wedges only offer targets the file can actually become (never repeating the source format); multi-file selections stack and process in one gesture, with merge for 2+ images or PDFs.
- **Local processing for every type**: Convert images, video, audio, PDF, Word/Markdown documents, PPTX and spreadsheets, plus tools for compression, background cutout, rotation and metadata stripping. Results land beside the source with descriptive suffixes and never overwrite — a numeric suffix is appended on collision.
- **Capture, recording & annotation**: Frozen-screen area capture, full-screen capture with a pixel loupe and colour readout, area recording with a floating timer; annotate with arrows, boxes, highlight, pixelate, black-bar redact, stamps and cutout, backed by a persistent Recent history library.
- **Offline OCR & privacy**: English and Simplified Chinese OCR run locally through a bundled Tesseract WASM engine and traineddata with zero network access. Conversion, compression and cutout stay on-device; no account, no cloud upload.
- **LAN transfer & customisation**: Send files AirDrop-style to other computers on the same network (multicast discovery at `239.255.77.88:47888`) — nothing is written until the receiver clicks Accept. Switch between English and Simplified Chinese, reorder wedges, and check for updates in-app.

## Download & Install

Installers are published on [GitHub Releases](https://github.com/VulpineLiu/shift/releases):

- Windows: `Shift-Setup-<version>-win-x64.exe` (ARM64 runs the x64 build through compatibility)
- macOS: `Shift-<version>-macOS-universal.dmg` (universal binary for Intel + Apple Silicon)

Installers are not commercially signed or notarized: on macOS right-click `Shift.app` → Open on first launch (or allow it in System Settings → Privacy & Security); on Windows choose More info → Run anyway at SmartScreen and make sure WebView2 Runtime is installed. Linux is source-build only. See the [Usage Guide](docs/USAGE.en.md) and [detailed install guide](docs/INSTALL.md) for permissions, optional components and troubleshooting.

## Documentation

- Usage Guide: [中文](docs/USAGE.md) · [English](docs/USAGE.en.md)
- Features: [中文](docs/FEATURES.md) · [English](docs/FEATURES.en.md)
- Architecture: [中文](docs/ARCHITECTURE.md) · [English](docs/ARCHITECTURE.en.md)
- Changelog: [中文](CHANGELOG.md) · [English](CHANGELOG.en.md)

## Build from Source

Prerequisites:

- Common: Node.js 20+, pnpm 8+, Rust 1.90+, Git
- Windows: VS Build Tools 2022 (Desktop development with C++), WebView2 Runtime
- macOS: macOS 13+, Xcode Command Line Tools

```bash
pnpm install
pnpm mac:drag-bridge   # macOS only: builds Swift drag, PDFKit and document render sidecars
pnpm tauri dev         # development
pnpm tauri build       # build installer for current platform

pnpm check             # TypeScript type check
pnpm test              # conversion matrix and ring catalogue unit tests
```

## Project Structure

```
src/                 React frontend (eight view kinds, radial menu, editor, i18n)
src/lib/             Conversion matrix, wedge catalogue and ordering helpers and tests
src-tauri/           Rust core (conversion, PDF/office, capture, history, LAN transfer, updates)
native/macos/        Swift sidecar sources (drag bridge, PDF renderer, document renderer)
public/tesseract/    Bundled Tesseract WASM core and English/Chinese traineddata
scripts/             OCR staging, sidecar build, installer and release scripts
docs/                Usage guide, features, architecture and engineering docs
```

## License

Licensed under [GPL-3.0](LICENSE) (SPDX: `GPL-3.0-only`). Copyright (C) 2026 mula.liu. Third-party licenses (Tauri MIT/Apache-2.0, React MIT, Lucide ISC, Tesseract.js and models Apache-2.0) are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
