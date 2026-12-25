# Changelog

[中文](CHANGELOG.md) | **English**

All notable changes to Shift are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html). Shift is at `0.x`,
so a minor bump may still change behaviour.

Installers and the update manifest live on the `releases` branch of the upstream
repository, not in the source tree. See [`docs/INSTALL.md`](docs/INSTALL.md)
for installation and [`docs/RELEASE.md`](docs/RELEASE.md) for the channel
itself.

## 0.1.18 — 2026-12-25

### Added

- **Settings → Shortcuts** is a dedicated panel for recording the three global
  capture shortcuts and the two drag modifiers for Convert files and File tools,
  with a one-click restore to defaults. A global shortcut must include `Ctrl`,
  `Alt`, or `⌘`/`Win`; an invalid binding, a conflict with another action, or a
  shortcut already held by another app is reported while the previous setting is
  kept.

### Changed

- The capture shortcuts are now `Shift+Ctrl+2` for an area screenshot,
  `Shift+Ctrl+3` for an area recording and `Shift+Ctrl+4` for full screen, and the
  main window, the tray menu and the docs all list them in that order. While
  dragging a file, Convert files defaults to holding `Shift` and File tools to
  `Shift+Ctrl`; the old `Option + Shift` and `Alt + Shift` bindings are gone.

## 0.1.17 — 2026-12-22

### Added

- A finished selection can be adjusted instead of redrawn: the four edges and four
  corners each resize it, and dragging the middle moves it. The cursor says which
  before the click, and a grip lights up when the pointer is near it.
- The capture overlay magnifies what is under the cursor and reads its colour,
  both from the frozen frame, so aiming at small text no longer means guessing.
- The selection can be adjusted after the drag: the arrow keys move it a pixel at
  a time, `Shift` with them resizes, `Alt` covers ten, and a double click takes the
  shot. Both are named in the hint the overlay starts with.

### Changed

- Windows that are hidden between uses suspend their web content, so the panel,
  the ring, the editor and the recorder stop holding a live renderer while they are
  not on screen. The capture overlay is exempt: it is created hidden and its script
  has to run before the frame is shown, or the first shot would come up empty.
- Windows captures read the DWM composition surface instead of the desktop DC.
  `BitBlt` returns an all-black surface inside a remote-desktop session, which
  produced a screenshot that reported success and held nothing; the duplication
  API is what Snipaste and OBS use for the same reason. `BitBlt` remains as the
  fallback for the machines and moments where the channel cannot be opened.
- A capture that comes back empty is retried once before it is reported, so a
  session that is still reconnecting no longer yields a black screenshot.
- The overlay is kept out of the next capture entirely, and its open-window
  transition is disabled, which removes the flash over a frame that was already
  drawn.
- Small selections are read by the text recogniser at two magnifications and the
  better reading is kept; whole document pages are read once, so reading a long
  PDF is not slowed down.
- Text the recogniser splits character by character is rejoined: spaces between
  CJK characters are dropped, while spaces that mean something — a line break, an
  indent, or a Japanese or Korean word boundary — are left alone.
- Windows now shows the coloured Shift mark in the notification area, while macOS
  keeps the alpha-only template that follows the menu bar.

### Fixed

- The Shift panel is no longer hidden or excluded while a capture or recording
  runs: it stays on screen as an ordinary desktop window and the capture overlay
  sits above everything, so a region that covers the panel includes it in the
  screenshot or video.
- Recording result cards now say that the recording was saved instead of reusing
  the screenshot wording. A visible Shift panel also takes focus back when a
  capture or recording ends, rather than being shown behind the previous app.
- macOS capture and recording no longer switch the whole application into simple
  fullscreen or let the recorder HUD and result card steal keyboard focus. The
  overlay uses its own native window level, and ending a capture returns focus to
  the Shift panel or application the user came from.
- Selection edges and corners now resize and the middle drags with the mouse on
  macOS; presses are resolved from their coordinates rather than the DOM element
  that happened to sit under the pointer.
- A double click in a capture is recognised against the selection that was there
  before the press, which the first press of the pair would otherwise have
  collapsed to a point.
- The colour readout decodes the frame once rather than once per pointer move, and
  lets go of it when the capture ends.
- Dragging a Recent row out of the main panel no longer shows the prohibition cursor
  as soon as it leaves a button: only a quick-action button that cannot serve the
  file refuses it, and the rest of the gesture stays welcome so the row can still be
  dropped on another app.

## 0.1.16 — 2026-12-01

### Fixed

- The Linux build compiles again: the recording path resolves the capture
  region and output file before the Wayland branch uses them, and the
  wf-recorder command receives the output as a path instead of a string.
- The Windows history-import test builds its fixture with `serde_json` instead
  of pasting a path into a raw JSON string, so a path containing backslashes
  no longer fails to parse.
- The Recent list's main row keeps its layout after the component-library
  move, and long runtime-component paths ellipsize instead of overflowing.

## 0.1.15 — 2026-11-30

### Changed

- Unified the front-end component library: the main window, editor, annotation
  toolbar, capture overlay, sharing panels, settings and update screens now use
  one set of buttons, inputs, tabs, switches, banners, badges and progress
  controls from `src/ui`.
- Removed the duplicate OCR core copies at the root of `public/tesseract`; the
  worker already loads everything from `/tesseract/core/`.

## 0.1.14 — 2026-11-20

### Fixed

- **In-app updates on Windows now actually run.** The handoff script receives
  the process id, installer and log paths in its own body, and `cmd.exe` gets a
  single quoted script path. Profiles whose folder names contain spaces no
  longer lose the script's quotes and silently skip the install.
- The app icon is the orange ground with the white mark, matching the identity
  the product has shipped with, rather than a re-tinted variant.

### Changed

- Relicensed from MIT to GPL-3.0. Copyright is now held by mula.liu.

## 0.1.13 — 2026-11-19

### Added

- **Release banner in the main window.** A new version shows as
  “Shift *x.y.z* is available” with a button that opens Settings → Software
  updates. The notice is stored on disk, so it survives the launch that
  installs the update instead of disappearing with the process.

### Changed

- One icon mark drawn twice: a tinted version for the shell and tray, and the
  full-colour version for the dock.

## 0.1.12 — 2026-11-19

### Fixed

- **One-click component install works on Windows.** Missing Pandoc, FFmpeg,
  Poppler, ImageMagick or Typst can be installed from Settings → Runtime
  components and are re-detected when the install finishes.
- A pinned image has a working enlarge control again.
- Favourites are visible without hovering, and thumbnails are only decoded for
  rows that are actually on screen.
- The tray uses a black/white system mark instead of the colour wheel.

### Changed

- Sampling stops when no window is looking at the history, cutting idle cost.
  The measured A/B is recorded in `docs/ENGINEERING-NOTES.md`.

## 0.1.11 — 2026-11-06

### Fixed

- **Dropping onto a button now finishes the same way on Windows.** A row dragged
  from the Recent list, and a file dragged from Explorer, spend the button they
  land on instead of one path falling back to a different action.
- A button that cannot serve the dragged file is disabled for the gesture, and
  the prohibition is carried by the cursor instead of a second icon drawn on the
  button.
- The drag-end fallback no longer consumes the drop it was waiting for.

### Changed

- The OCR button is spent instead of explaining a refusal, and the app uses one
  voice across its panels.

## 0.1.10 — 2026-11-01

### Changed

- The drop gesture is quieter: only the three drop targets respond while a drag
  is in flight, and the panel around them stays still.
- OCR only accepts images; a non-image drop is refused during the gesture
  rather than opening an empty ring.

## 0.1.9 — 2026-11-01

### Added

- **Drop a file onto a button.** Convert files, File tools and OCR are drop
  targets in the main window, and the button you release on decides the action.

### Fixed

- The document renderer reports the bundled companion binary on macOS instead
  of a path that only exists on the build machine.

## 0.1.8 — 2026-10-27

### Added

- The release public key is baked into macOS packages, so a signed manifest can
  be verified by the build that ships it.
- `pnpm mac:release` produces the versioned DMG and its checksums in one step.

### Changed

- macOS ships a DMG only. The `.pkg` published for 0.1.7 is retired; the DMG is
  both the first-install path and the in-app update payload.

## 0.1.7 — 2026-10-26

### Fixed

- **Device discovery survives networks that drop both multicast and broadcast.**
  Instances fall back to a unicast scan of the local subnet, and every ordinary
  beacon is answered with a unicast reply so a device no longer appears once and
  then expires.
- The device list keeps an entry for 15 seconds, which clears stale peers after
  a network change while leaving room for older builds to answer.

## 0.1.6 — 2026-10-26

### Fixed

- Peers are discovered on Wi-Fi networks that filter multicast: each instance
  also sends a directed broadcast to every enabled IPv4 subnet.

## 0.1.5 — 2026-10-26

### Fixed

- Device discovery survives an upgrade, and the app declares the macOS local
  network usage description so the permission prompt names the feature.

## 0.1.4 — 2026-10-26

### Fixed

- **Figures survive every conversion.** Images referenced by relative paths are
  kept when a DOCX is printed to PDF and when a Markdown document is converted.
- Install and discard read as one decision in the update panel.

### Changed

- macOS builds are ad-hoc signed so a fresh machine can open them, and the DMG
  replaces the `.pkg` as the shipped artifact.

## 0.1.3 — 2026-10-26

### Added

- **The Recent list survives an upgrade.** History moved from Webview storage
  into `history.json` in the app data directory, and the first launch after the
  upgrade adopts records left in the old store.

## 0.1.2 — 2026-10-26

### Added

- **Install an update in place.** macOS replaces its own `.app` from the
  downloaded DMG, and Windows runs the installer after the process exits; both
  relaunch the new version.
- The update tab leads with the host, architecture, current version and feed it
  actually reads.

## 0.1.1 — 2026-10-26

First tagged release.

### Added

- **Git-backed update channel.** A `releases` branch carries the manifest and
  installers; the app checks it daily and verifies size and SHA256 before
  handing a download to the installer.
- macOS universal and Windows x64 installers, with a Linux source-build target
  that is not a shipped product.
- Settings and UI trims, plus the documentation set this file belongs to.
