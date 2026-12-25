# Shift documentation

Start with the user guide ([`USAGE.md`](USAGE.md) / [`USAGE.en.md`](USAGE.en.md)), then choose the engineering document that matches the work. [`INSTALL.md`](INSTALL.md) keeps the detailed installer and troubleshooting reference.

| Document | Audience | Contents |
| --- | --- | --- |
| [`../README.md`](../README.md) (中文) / [`../README.en.md`](../README.en.md) (English) | Users | Overview, features, install, documentation links, build, license |
| [`USAGE.md`](USAGE.md) / [`USAGE.en.md`](USAGE.en.md) | Users | 使用帮助：手势、快捷键、输出与命名、OCR、历史库、局域网互传、隐私与 FAQ / Usage guide |
| [`INSTALL.md`](INSTALL.md) | Users and support | Installation, first run, permissions, optional components, troubleshooting, uninstall |
| [`FEATURES.md`](FEATURES.md) / [`FEATURES.en.md`](FEATURES.en.md) | Users | 功能说明：支持文件、格式转换矩阵、工具环、标注、压缩规则、平台状态 / Feature matrices |
| [`../CHANGELOG.md`](../CHANGELOG.md) (中文) / [`../CHANGELOG.en.md`](../CHANGELOG.en.md) (English) | Users and maintainers | What changed in each version / 各版本变更记录 |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) (中文) / [`ARCHITECTURE.en.md`](ARCHITECTURE.en.md) (English) | Contributors | Process/window model, module ownership, events, data flows / 进程窗口模型、模块边界与数据流 |
| [`SPECIFICATION.md`](SPECIFICATION.md) | Product and QA | Observable behaviour, naming, limits, acceptance criteria |
| [`SECURITY.md`](SECURITY.md) | Security reviewers and maintainers | Trust boundaries, update and LAN risk, residual gaps |
| [`ENGINEERING-NOTES.md`](ENGINEERING-NOTES.md) | Contributors | Regression ledger and non-negotiable implementation constraints |
| [`RELEASE.md`](RELEASE.md) | Release maintainers | Channel layout, signing, update handoff and verification |
| [`BUILD_WINDOWS.md`](BUILD_WINDOWS.md) | Builders | Windows prerequisites, cross-build and installer notes |
| [`ROADMAP.md`](ROADMAP.md) | Contributors | Completed milestones and next desktop work |
| [`MOBILE.md`](MOBILE.md) | Product planning | Mobile feasibility and architecture plan |
| [`../CONTRIBUTING.md`](../CONTRIBUTING.md) | Contributors | Setup, checks, change rules and manual matrix |

## Source of truth

- Current code and tests define implemented behavior.
- The conversion/tool tables in `README` describe the user-visible catalogue;
  the runtime catalogue lives in `src/lib/conversionFormats.ts` and
  `src/lib/radialOrder.ts`.
- Platform/runtime limitations must be stated as unverified when no real
  hardware run exists.
- Do not claim a CI run without linking its log.

