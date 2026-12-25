# Usage Guide

[中文](USAGE.md) | **English**

## Install

| Platform | How to install |
| --- | --- |
| Windows | Run `Shift-Setup-<version>-win-x64.exe` (installs to `%LOCALAPPDATA%\Programs\Shift` by default) |
| macOS | Open `Shift-<version>-macOS-universal.dmg` and drag `Shift.app` into Applications |
| Linux | No installer is published; build from source as described below |

Installers are ad-hoc signed and not notarized:

- **macOS**: If the first launch says “unidentified developer” or “is damaged”, right-click `Shift.app` → **Open**, or allow it under **System Settings → Privacy & Security**. `Signature=adhoc` is expected. In-app updates mount the same DMG directly and skip this prompt.
- **Windows**: If SmartScreen says “Windows protected your PC”, click **More info → Run anyway**. If the window opens blank, install the Microsoft Edge WebView2 Runtime first.
- **Requirements**: Windows 10 / 11 (x64 installer; ARM64 runs it through compatibility), macOS (universal Intel / Apple Silicon). Neither installing nor using Shift requires administrator rights.

Verification commands and more detail are in [INSTALL.md](INSTALL.md).

## Permissions

First launch shows a checklist card covering Screen Recording, whether the three output folders are writable, global shortcut ownership, and missing optional runtime components. It appears once per install (including the first launch after an upgrade), dismissing it changes nothing, and removing `setupReviewed` from `settings.json` shows it again.

| Permission | Purpose | Notes |
| --- | --- | --- |
| Screen Recording (macOS) | Area / full-screen screenshots and recording | Checked before the overlay opens, so denial gives an actionable message instead of a black frame |
| Files & Folders (macOS) | Writing to custom output directories | Settings deep-links to the privacy pane if a folder is not writable |
| Microphone (macOS) | Recording with audio | Only needed when recording with microphone |
| Local Network (macOS) / Firewall (Windows) | Send to a device | Without it, Shift still broadcasts but never receives beacons, leaving the device list empty |

Note: macOS ties grants to the ad-hoc code identity, which changes on rebuilds, so an upgrade may ask for Screen Recording or Accessibility again.

## Gestures & Quick Start

Shift lives in the menu bar (macOS) or notification area (Windows); no window has to stay open.

1. **Open the format ring**: Press and hold on a file in Finder / Explorer and start dragging, then hold `Shift` while dragging (pressing Shift after the drag starts works too). The ring appears around the pointer.
2. **Pick a target**: Move toward the format wedge — it lights up and its name appears at the bottom — and release to run it.
3. **Cancel**: Release back near the centre (inside 92 px) or outside the ring and nothing runs. Near a screen edge the whole 760 px ring is clamped onto the monitor under the pointer.
4. **Switch to the tool ring**: Hold `Shift + Ctrl` while dragging (the default). Once open, keep holding `Shift` and press or release `Ctrl` to flip between the format ring and the tool ring.
5. **Batch**: Multi-select with `⌘`/`Ctrl` and drag together. Selecting 2+ images or 2+ PDFs adds a **Merge** wedge.

Both drag shortcuts can be changed in **Settings → Shortcuts**; their defaults are `Shift` for Convert files and `Shift + Ctrl` for File tools.

**Without dragging**: In the main window, clicking **Convert files**, **File tools** or **OCR** opens a picker and then processes your choice. Dropping a file onto one of those three buttons runs that button's action. A button that cannot serve the dragged file is disabled for the gesture with a prohibition cursor (for example a non-image over **OCR**) and does nothing on release. **File tools** never disables, because it always offers Open, Reveal and Send.

## Conversions & Tools

- The ring builds at runtime from `src/lib/conversionFormats.ts` and `src/lib/radialOrder.ts`: only targets the backend actually supports appear, and the source format itself is never offered.
- When an external tool is missing (e.g. Pandoc, FFmpeg or Poppler on Windows), the affected wedge names what to install rather than failing silently.
- Compression rules: images re-encode at quality 68 (PNG kept when alpha); video to MP4 at CRF 28 / 2M target with 96k AAC audio; audio to 128k AAC; PDF embedded images above 1440 px resampled to q60 JPEG and objects pruned (nothing is written if the result is not smaller).
- Full matrices are in [Features](FEATURES.en.md).

## Output Locations & Naming

| Result | Default location |
| --- | --- |
| Screenshots | `~/Pictures/Shift` |
| Recordings | `~/Movies/Shift` |
| File action results | Beside the source file |

- In **Settings → System settings**, **File results** switches between **Next to original** and **Custom folder**; screenshot and recording folders can also be changed individually. Settings shows resolved paths and checks write access.
- **Never overwrites**: Every output goes through `unique_output` with a descriptive suffix; collisions append ` 2`, ` 3`… — e.g. `report (compressed).pdf`, then `report (compressed) 2.pdf`.
- PDF → image and PDF split create a new `Name pages` folder (`Page 001.png`…), or `Name pages 2` on a second run.
- With **Show results in Finder** enabled (default), finished results are revealed in the file manager (a received LAN batch is revealed once).

## Capture, Recording & Annotation

- **Shortcuts**: `Shift+Ctrl+2` area screenshot, `Shift+Ctrl+3` area recording (press again to stop), `Shift+Ctrl+4` full screen. All three can be changed or restored to defaults in **Settings → Shortcuts**.
- **Aiming & adjusting**: Area capture freezes the frame and shows a pixel loupe with a hex colour readout. Once drawn, drag edges/corners to resize or the middle to move; arrow keys move by 1 px, `Shift` resizes, `Alt` steps by 10 px, double-click takes the shot.
- **Recording options**: macOS uses `screencapture -v` to write MOV with a microphone toggle; Windows / Linux use FFmpeg to write MP4 with a 15 / 24 / 30 fps selector (unwired controls are never shown).
- **Result card**: Finished captures pop a bottom-right card with Copy, Pin, Send, Reveal and Edit. Hovering keeps it open; otherwise it steps aside.
- **Editor**: Annotation runs at native resolution with rectangle, arrow, highlight, text, redact (solid black bar burnt into pixels), pixelate (real mosaic sampling), blur, stamp, number, crop, add background and cutout. Only **Save copy / Copy** writes a new PNG — the source file is never modified. Videos open in a player; `txt` / `md` / `csv` and similar open read-only (text over 8 MB, or images over 64 MB / 40 MP, report a limit instead of loading).

## OCR

- English and Simplified Chinese recognition runs in-app on Tesseract.js WASM with bundled models in `public/tesseract/` — zero network requests.
- **Images**: Choose **OCR** on the main window, in the editor or in the tool ring; live progress is shown and the text can be copied to the clipboard.
- **Scanned PDFs**: Each page is rendered to an image and recognised in turn; output is a ` (OCR).txt` file with `--- Page N ---` separators.
- **Text PDFs**: Use **Extract text** (`TXT`/`MD`) for speed. Scanned PDFs without a text layer return a clear error suggesting OCR.

## History Library (Recent)

- Every screenshot, conversion output and received file is written by Rust into `history.json` in the app data directory (capped at 300 entries), shared by all windows and surviving app updates/reinstalls.
- Filter by file name, star favourites (kept through capacity limits and Clear), remove rows or clear the list.
- Click a row to open it in the editor; row buttons send, reveal or pin it; drag a row back onto the three main buttons to re-run an action, or out to Finder, Mail or a chat window.

## Send to a Device

1. Connect both computers to the same network, run Shift on each, and allow local-network / firewall prompts.
2. Release over **Send** in the **tool ring**, or click the send button on a **Recent** row (multiple files can be selected).
3. Click the target device card (shows machine name and OS).
4. The receiver sees a card naming the sender and file with **Decline / Accept** and a countdown. Declining, closing or letting it expire transfers zero bytes; an accepted batch asks once and subsequent files follow automatically.
5. Accepted files land in the receiver's Shift output folder and appear in its Recent list.

**How it works**: Every 2 seconds Shift sends discovery beacons via multicast `239.255.77.88:47888`, directed IPv4 broadcast and a bounded unicast subnet sweep; peers expire after 15 seconds of silence. File bytes move over a direct TCP connection (`SHSF` handshake + JSON header + payload + 1-byte ack), written to a temporary `.shift-part` file and renamed only when the full byte count arrives. **LAN transfers have no authentication or encryption** — use them on trusted networks (see [SECURITY.md](SECURITY.md)).

## Custom Wedge Order

There is no reorder tab in Settings, but `wedgeOrders` in `settings.json` is still honoured:

```json
{
  "wedgeOrders": {
    "image/formats": ["pdf", "webp", "png"],
    "image/tools": ["compress", "cutout"]
  }
}
```

Keys are `${fileKind}/${ring}` (such as `image/formats`, `image/actions`, `image/tools`). An order can only permute wedge ids already offered by the catalogue for that file kind: listed ids move to the front in the given order, unlisted ones follow in their default relative order, unknown ids are ignored, and **Send** always stays last. Changes apply on the next gesture with no restart. The file lives at `app_config_dir/settings.json` (on macOS typically `~/Library/Application Support/<bundle>/settings.json`).

## Shortcuts & Tray Menu

| Action | macOS | Windows / Linux |
| --- | --- | --- |
| Capture area | `⌃⇧2` | `Shift+Ctrl+2` |
| Record area (start/stop) | `⌃⇧3` | `Shift+Ctrl+3` |
| Capture full screen | `⌃⇧4` | `Shift+Ctrl+4` |
| Format ring while dragging | hold `⇧` | hold `Shift` |
| Tool ring while dragging | `⌃⇧` | `Shift+Ctrl` |
| Quit from tray | `⌘Q` | `Ctrl+Q` |

> These are the defaults. **Settings → Shortcuts** edits the three global bindings plus the two drag modifiers for Convert files and File tools, and **Restore defaults** brings them all back. A global shortcut must include `Ctrl`, `Alt`, or `⌘`/`Win`; drag shortcuts may only use `Shift`, `Ctrl`, and `Alt`, and the two must differ. If a new binding is already in use, Shift reports it and keeps the previous setting.

The tray menu offers Open Shift, Capture area, Record area, Capture full screen, OCR, an update entry (only while an update is available), and Quit (finalises any in-flight recording first). **Settings → System settings** holds **Drag rings** (master switch for the gesture), **Launch at login** and **Show results in Finder**; shortcuts live in **Settings → Shortcuts**.

## Runtime Components (Optional External Tools)

Core conversion, rings, screenshots and OCR need nothing external. **Settings → Runtime components** lists detected tools, versions, paths and what each unlocks:

| Component | Unlocks | macOS | Windows / Linux |
| --- | --- | --- | --- |
| FFmpeg | Media convert/compress, 720p, mute, frame, mono; screen recording off-macOS | Optional (Homebrew) | **Required** for Windows recording and media (WinGet `Gyan.FFmpeg`) |
| Pandoc (+ Typst) | Document ↔ DOCX/RTF/HTML/TXT/MD; document → PDF off-macOS | Optional | Required (WinGet Pandoc, Typst) |
| Poppler `pdftoppm` | PDF → images, PDF → Word, scanned-PDF OCR | Not needed (built-in PDFKit) | Required (WinGet `oschwartz10612.Poppler`) |
| ImageMagick `magick` | HEIC/HEIF/AVIF decode and HEIC encode | Not needed (built-in `sips`) | Required (WinGet `ImageMagick.ImageMagick`) |
| `wf-recorder` | Area recording under Wayland | Not needed | Needed on Linux Wayland sessions |

The panel offers per-row **Install** and **Install all** when several are missing (running sequentially through Homebrew or WinGet without overwriting tools you already have). Missing tools only disable wedges that depend on them.

## Updates

- Shift reads `shift-update.json` from the upstream `releases` branch, checking automatically at most once a day at startup or when you press **Check for updates** in **Settings → Software updates**. Builds from a checkout without a git remote report no feed.
- An available version raises a persistent “Shift x.y.z is available” banner on the main window. Downloads must match the manifest's exact byte length and SHA256 (and the `shift-update.sig` ed25519 signature if a public key is baked in); both checks run again immediately before handoff, and mismatches delete the file.
- **Install & relaunch**: On macOS a helper replaces `.app` after Shift quits and relaunches it; on Windows the installer runs silently and relaunches the app. **Discard** removes a downloaded installer you no longer want.

## Privacy

File processing and OCR never touch the internet or upload anything. Two paths use the network:

1. **Update checks**: fetch `shift-update.json` over HTTPS at most once a day; an installer downloads only when you click.
2. **Send to a device**: UDP beacons on `239.255.77.88:47888` and direct TCP to the machine you choose; silent while sharing is disabled, and transfer begins only after the receiver accepts (the protocol itself is unencrypted).

## FAQ

**Holding Shift while dragging shows no ring.**
Start dragging the file past the system drag threshold first, then hold Shift; merely selecting a file and pressing Shift does nothing. Also check that **Drag rings** is enabled in Settings.

**It says this file type has no formats.**
Unrecognised extensions only get Open and Reveal. Legacy `.doc`, `.pages`, `.ppt`, `.key`, `.numbers` are recognised but not converted — export them to DOCX, PPTX or XLSX first.

**Device list is empty.**
Check macOS Local Network permission or the Windows private-network firewall rule. Guest or corporate Wi-Fi with client isolation prevents peers from reaching each other. On Windows only one Shift copy can hold the discovery port.

**Where did my output go?**
Check the **Recent** card on the right of the main window (click to open). By default results sit beside the source; custom folders are listed in Settings.

**How do I run on Linux?**
Build from source with `pnpm install && pnpm tauri dev` (or `pnpm tauri build`, using `scripts/linux/Dockerfile` as a recipe). Because no Linux artifact is published, in-app updates report no artifact for the platform.

## Uninstall

- **macOS**: Quit Shift from the menu bar and move `Shift.app` to the Trash.
- **Windows**: **Settings → Apps** → Shift → Uninstall.

Settings and history remain in the app config/data directories; delete `settings.json` and `history.json` manually for a clean reset. Output files are never removed.
