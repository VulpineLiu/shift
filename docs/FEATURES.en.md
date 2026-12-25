# Features

[中文](FEATURES.md) | **English**

Shift brings file conversion, screenshots and recording, image annotation, offline OCR and LAN transfer into one type-aware radial workspace built on Tauri 2 (Rust + React 19). It targets macOS and Windows (Linux is a source-build target).

## Radial Interaction

- **Format ring (`Shift` drag by default)**: Lists every target format the file type genuinely supports and excludes the source format. The centre shows a glass preview (thumbnail, name, size); multi-file selections render a stacked deck of up to three cards and the combined size.
- **Tool ring (`Shift + Ctrl` drag by default)**: One-gesture tools for that file type; **Send** is always appended last.
- **Configurable shortcuts**: **Settings → Shortcuts** edits the three global capture bindings plus the two drag modifiers for Convert files and File tools, with a one-click restore to defaults.
- **Polar hit-testing**: Outer radius `310`, inner radius `128` (a `760 px` stage); inside `92 px` is cancel. Near a screen edge the whole ring slides onto the monitor under the pointer.
- **Drop discipline**: Only the three main-window buttons (Convert files, File tools, OCR) accept drops. A button that cannot serve the dragged file is disabled for the gesture with a prohibition cursor; OCR only accepts images; File tools is always active.

## Supported Files

Classified by extension in `src-tauri/src/files.rs`. **Bold** extensions truly convert; others are recognised for Open/Reveal or receive an export-first hint.

| Kind | Extensions |
| --- | --- |
| `image` | **`png` `jpg` `jpeg` `webp` `tiff` `tif` `bmp` `gif` `heic` `heif` `avif`** |
| `video` | **`mp4` `mov` `m4v` `avi` `mkv` `webm`** |
| `audio` | **`mp3` `wav` `m4a` `aiff` `aif` `caf` `flac` `ogg`** |
| `pdf` | **`pdf`** |
| `document` | **`docx` `rtf` `odt` `txt` `md` `html` `htm`** `doc` `pages` |
| `presentation` | **`pptx`** `ppt` `key` |
| `spreadsheet` | **`xlsx` `xls` `xlsb` `ods` `csv` `tsv`** `numbers` |
| `other` | Anything unrecognised — Open and Reveal only |

Decode and encode are not symmetric:

- **Image decode**: Rust `image` natively decodes PNG, JPEG, WebP, TIFF, BMP and GIF. HEIC/HEIF/AVIF go through system codecs (`sips` on macOS, ImageMagick elsewhere) before converting or running pixel tools. Because the pixel path cannot write HEIC/AVIF, pixel tools on a HEIC/AVIF input write PNG.
- **Image encode**: PNG, JPG, WebP, TIFF, BMP and GIF are native. HEIC uses `sips` on macOS and ImageMagick elsewhere. AVIF is input-only, never an export target.
- **Office**: Spreadsheets (`calamine`) and PPTX (`zip` + `quick-xml`) parse in pure Rust — Microsoft Office is not required. `.doc`, `.pages`, `.ppt`, `.key` and `.numbers` are not parsed.

## Conversion Matrix

Each row automatically omits the source's own format at runtime. Conversions that enumerate real pages report `Converting page N/M…` (image-only DOCX→PDF, image-bearing PDF→DOCX); one-shot layout jobs show `Processing…` rather than a fabricated percentage.

| Source | Ring targets | Engine | Notes |
| --- | --- | --- | --- |
| Image | `PNG` `JPG` `WEBP` `TIFF` `BMP` `GIF` | Rust `image` | Lossless path when codec allows |
| Image | `HEIC` | `sips` / ImageMagick | macOS native; needs `magick` on Windows/Linux |
| Image | `PDF` | `printpdf` | One page per image sized at 300 dpi |
| Video | `MP4` `MOV` | FFmpeg | `libx264`, fallback `h264_videotoolbox`, `mpeg4` |
| Video | `GIF` | FFmpeg | First 15 s, 12 fps, 480 px wide, 8 MB cap |
| Video | `M4A` | FFmpeg | Audio only, 192k AAC |
| Audio | `M4A` `WAV` `MP3` | FFmpeg | MP3 falls back to `lame` if FFmpeg lacks `libmp3lame` |
| PDF | `TXT` `MD` | `lopdf` | Text-layer extraction; errors clearly on scans |
| PDF | `DOCX` | Page render + DOCX packaging | PDFKit on macOS, Poppler elsewhere; keeps images/layout without Word |
| PDF | `RTF` | `lopdf` + Pandoc | Text layer as body; needs Pandoc |
| PDF | `HEIC` | PDFKit / Poppler + `sips` | Needs system HEIC encoder |
| PDF | `PNG` `JPG` `TIFF` | PDFKit / Poppler | One file per page into `… pages` folder |
| Document `docx` `rtf` `odt` `txt` `md` `html` | `PDF` | AppKit (macOS) · Pandoc + Typst (elsewhere) | macOS needs no LaTeX; DOCX with images goes via Pandoc → HTML to keep pictures |
| Document `docx` `rtf` `odt` `txt` `md` `html` | `DOCX` `RTF` `HTML` `TXT` `MD` | Pandoc | Source format omitted; Markdown as GFM; self-contained HTML with embedded images |
| Presentation `.pptx` | `MD` `PDF` | Pure Rust + Pandoc | Per-slide headings, bullets and **real Markdown tables**; PDF is a text summary, not layout-accurate |
| Spreadsheet | `MD` `PDF` | `calamine` / Rust | One Markdown table per sheet; `csv`/`tsv` parsed directly |

## Tool Ring

| Tool | Applies to | Output | Behaviour |
| --- | --- | --- | --- |
| Compress | Image, video, audio, PDF | `.jpg`/`.png`, `.mp4`, `.m4a`, `.pdf`, ` (compressed)` | See compression rules below |
| Strip metadata | Image, PDF | Same type, ` (clean)` | Rewrites image with no EXIF or strips PDF `/Info` and `/Metadata`; writes a clean copy, never displays metadata |
| Rotate | Image, PDF | ` (rotated)` | 90° clockwise |
| Flip | Image | ` (flipped)` | Horizontal mirror |
| B&W | Image | ` (bw)` | Grayscale |
| 50% | Image | ` (50%)` | Half width and height, Lanczos3 |
| Crop | Image | `.png`, ` (cropped)` | Interactive selection in the editor |
| Cutout | Image | Transparent PNG | Editor samples average corner background and keys it out |
| Merge | 2+ images / 2+ PDFs | `.pdf`, ` (images)` / ` (merged)` | Combines in selection order into one PDF |
| Split | PDF | `Page 001.pdf` … | One PDF per page into a `… pages` folder |
| Extract text | PDF | `.txt` | Embedded text layer only |
| 720p | Video | `.mp4`, ` (720p)` | Scales height to 720p preserving aspect |
| Mute | Video | Same container, ` (muted)` | Drops audio track; video stream copied without re-encoding |
| Frame | Video | `.png`, ` (frame)` | First frame as a still |
| Extract audio | Video | `.m4a` | 192k AAC |
| Mono | Audio | `.m4a`, ` (mono)` | Downmix to single-channel 128k AAC |
| Plain | Document | `.txt` | Plain-text dump via Pandoc |
| OCR | Image, PDF | `.txt`, ` (OCR)` | Offline local recognition |
| Edit / Annotate / Redact / Add BG | Image | In editor | Opens editor with that tool selected |
| Open · Reveal | Any file | — | System default app or file manager |

## Compression Rules

| Input | Behaviour |
| --- | --- |
| Image | Quality 68 re-encode; PNG when alpha is present, otherwise JPG |
| PDF | Embedded images above 1440 px resampled to q60 JPEG, then objects pruned, renumbered and saved compressed. If not smaller, nothing is written. Masks, indexed or CMYK colour, JPX/JBIG2/CCITT are deliberately skipped when round-trip cannot be proven |
| Video | CRF 28 / 2M target, AAC 96k audio, into MP4 |
| Audio | 128k AAC M4A |

## Capture, Recording & Annotation

- **Capture**: Area capture freezes the frame first — loupe pixels and colour readout come from that frozen frame. Full-screen skips the overlay. Both aim at the monitor under the pointer.
- **Recording**: Separate child process, finalised on stop with hidden windows restored. macOS writes MOV via `screencapture -v` (microphone via `-g`); Windows/Linux write MP4 via FFmpeg at 15 / 24 / 30 fps.
- **Result card**: Floating bottom-right card with Copy, Pin, Send, Reveal and Edit. If the card window cannot be created it falls back to opening the editor so no capture is left without actions.

### Annotation Tools

| Tool | Behaviour |
| --- | --- |
| Rectangle, Arrow, Highlight, Text | Free placement with fixed colours and line width |
| Redact | Solid black bar burnt into the output pixels, not an overlay |
| Pixelate | Real mosaic sampling of the underlying pixels |
| Blur | Gaussian blur clipped to the drawn shape |
| Stamp | Check, cross and star glyphs placed with a tap |
| Number | Auto-incrementing callout badges |
| Crop | Interactive crop with an explicit apply step |
| Add BG | Rounded-corner padding on a gradient mat |
| Cutout | Samples four corners, averages background and keys to transparency |
| Undo | Pops annotations first, then image-level operations |
| Save copy / Copy | Writes a suffixed new PNG or goes straight to the clipboard; source never modified |
| Pin | Always-on-top reference window with enlarge, copy and close |

## OCR

- Engine: Tesseract.js with the LSTM WASM core; `eng` and `chi_sim` models are copied to `public/tesseract/` by `pnpm prepare:ocr` at build time and shipped inside the app.
- Small selections are recognised at two magnifications and the better reading kept. Spurious spaces between CJK characters are rejoined while line breaks, indents and Japanese/Korean word boundaries are preserved.
- Images run in one pass with live progress. Scanned PDFs render and recognise page by page into ` (OCR).txt`.

## Send to a Device (LAN)

- Triple discovery: multicast `239.255.77.88:47888`, directed IPv4 subnet broadcast and a bounded unicast sweep, surviving networks that filter multicast or broadcast. Peers expire after 15 seconds of silence; the UI list updates only when its visible signature changes.
- Consent required: nothing writes without clicking **Accept**; declining, closing or timing out moves zero bytes. One confirmation covers a batch for a two-minute trust window.
- Atomic writes: incoming bytes go to a temporary `.shift-part` file and rename only when the exact byte count arrives; collisions append a number rather than overwriting.
- **No authentication or encryption**: Accepting proves you accepted, not who sent it. Use on trusted networks.

## Custom Wedge Order

- `wedgeOrders` in `settings.json` maps `${kind}/${ring}` (e.g. `image/formats`, `image/actions`, `image/tools`) to an array of wedge ids.
- `orderWedgeIds` only permutes ids the catalogue currently offers for that ring: listed valid ids come first in that order, unlisted ids keep their default relative order afterwards, and `send` always stays last.
- There is no reorder screen in the app. Edits to `settings.json` take effect on the next gesture without restarting.

## Platform Status

| Capability | macOS | Windows | Linux (source build) |
| --- | --- | --- | --- |
| Rings, editor, tray, i18n | Yes | Yes | Yes |
| Global drag-to-ring | AppKit drag bridge sidecar | Win32 drag-state poll + native drop | None yet — main-window picker only |
| Area / full-screen capture | `screencapture` | Win32 capture (DWM composition surface for RDP, `BitBlt` fallback) | `grim` / `gnome-screenshot` |
| Area recording | `screencapture -v` (`-g` mic) | FFmpeg (15 / 24 / 30 fps) | `wf-recorder` on Wayland, FFmpeg on X11 |
| Image convert & edit | Yes | Yes | Yes |
| HEIC / AVIF decode | `sips` | ImageMagick | ImageMagick |
| HEIC encode | `sips` | ImageMagick | ImageMagick |
| PDF text, merge, split, rotate, compress | Yes | Yes | Yes |
| PDF → images | PDFKit (`sips` for HEIC) | Poppler (ImageMagick for HEIC) | Poppler (ImageMagick for HEIC) |
| PDF → Word | Built-in page renderer | Poppler required | Poppler required |
| Document → PDF | Bundled AppKit renderer | Pandoc + PDF engine | Pandoc + PDF engine |
| PPTX / XLSX / ODS → Markdown | Yes (pure Rust) | Yes | Yes |
| Local EN + ZH OCR | Yes | Yes | Yes |
| In-app update artifact | Yes (DMG) | Yes (x64 EXE; ARM64 via fallback) | None published — checks report no artifact |

## Known Limitations

- Document → PDF on Windows/Linux depends on external Pandoc plus Typst. PPTX/spreadsheet → PDF is a text/table summary, not a layout-accurate render.
- Linux has no published installer or update artifact, and Linux capture paths are primarily build-verified rather than exercised on every desktop session; verify on your hardware. Dragging a Recent row out relies on the webview's `text/uri-list` support — **Send** and **Reveal** are the guaranteed handoff paths.
- LAN discovery requires peer traffic to be allowed on the network (guest/corporate Wi-Fi with client isolation can hide peers); the protocol itself is unauthenticated and unencrypted.
- macOS ad-hoc rebuilds change code identity, which can require re-approving Screen Recording or Accessibility after an upgrade.
