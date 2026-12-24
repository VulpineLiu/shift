use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
};

use chrono::Local;
use image::GenericImageView;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::{
    editor,
    files::app_cache_dir,
    models::{ActionOutcome, CaptureSessionInfo, CaptureSource, NormalizedRect, PixelColor},
    result_card, settings, AppState,
};

#[cfg(target_os = "macos")]
#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGPreflightScreenCaptureAccess() -> bool;
    fn CGRequestScreenCaptureAccess() -> bool;
}

#[cfg(target_os = "macos")]
fn ensure_screen_capture_access() -> Result<(), String> {
    unsafe {
        if screen_capture_access_allowed() || CGRequestScreenCaptureAccess() {
            return Ok(());
        }
    }
    Err("errScreenPermission".into())
}

#[cfg(not(target_os = "macos"))]
fn ensure_screen_capture_access() -> Result<(), String> {
    Ok(())
}

#[cfg(target_os = "macos")]
fn screen_capture_access_allowed() -> bool {
    unsafe { CGPreflightScreenCaptureAccess() }
}

#[cfg(not(target_os = "macos"))]
fn screen_capture_access_allowed() -> bool {
    true
}

#[tauri::command]
pub fn screen_capture_access_status() -> bool {
    screen_capture_access_allowed()
}

fn monitor_at_cursor(app: &AppHandle) -> Result<tauri::Monitor, String> {
    let cursor = app.cursor_position().map_err(|error| error.to_string())?;
    let monitors = app
        .available_monitors()
        .map_err(|error| error.to_string())?;
    monitors
        .into_iter()
        .find(|monitor| {
            let x = monitor.position().x as f64;
            let y = monitor.position().y as f64;
            cursor.x >= x
                && cursor.y >= y
                && cursor.x <= x + monitor.size().width as f64
                && cursor.y <= y + monitor.size().height as f64
        })
        .or_else(|| app.primary_monitor().ok().flatten())
        .ok_or_else(|| "errNoMonitor".to_string())
}

fn capture_screen(app: &AppHandle, monitor: &tauri::Monitor) -> Result<CaptureSource, String> {
    let directory = app_cache_dir(app)?;
    let filename = format!("screen-{}.png", Local::now().format("%Y%m%d-%H%M%S-%3f"));
    let output = directory.join(filename);

    #[cfg(target_os = "macos")]
    {
        let scale = monitor.scale_factor();
        let region = format!(
            "{},{},{},{}",
            (monitor.position().x as f64 / scale).round() as i64,
            (monitor.position().y as f64 / scale).round() as i64,
            (monitor.size().width as f64 / scale).round() as u32,
            (monitor.size().height as f64 / scale).round() as u32,
        );
        let status = crate::process::command("/usr/sbin/screencapture")
            .args([
                "-x",
                "-R",
                &region,
                "-t",
                "png",
                output.to_string_lossy().as_ref(),
            ])
            .status()
            .map_err(|error| format!("Could not launch screencapture: {error}"))?;
        if !status.success() {
            return Err("errCaptureBlocked".into());
        }
    }

    #[cfg(target_os = "windows")]
    {
        capture_windows_screen(monitor, &output)?;
    }

    #[cfg(target_os = "linux")]
    {
        let status = if let Some(grim) = crate::files::resolve_tool("grim") {
            if let Some(name) = monitor.name() {
                crate::process::command(grim)
                    .args(["-o", name, output.to_string_lossy().as_ref()])
                    .status()
            } else {
                crate::process::command(grim)
                    .arg(output.to_string_lossy().as_ref())
                    .status()
            }
        } else if let Some(gnome_screenshot) = crate::files::resolve_tool("gnome-screenshot") {
            crate::process::command(gnome_screenshot)
                .args(["-f", output.to_string_lossy().as_ref()])
                .status()
        } else {
            return Err("errCaptureToolMissing".into());
        };
        let status = status.map_err(|error| error.to_string())?;
        if !status.success() {
            return Err("errCaptureFailed".into());
        }
    }

    let (width, height) = match image::image_dimensions(&output) {
        Ok(dimensions) => dimensions,
        Err(error) => {
            let _ = fs::remove_file(&output);
            return Err(format!("Invalid capture: {error}"));
        }
    };
    Ok(CaptureSource {
        path: output.to_string_lossy().to_string(),
        width,
        height,
        monitor_x: monitor.position().x as f64,
        monitor_y: monitor.position().y as f64,
        scale_factor: monitor.scale_factor(),
    })
}

/// Grab the monitor under the cursor and write it as the frozen frame.
///
/// Windows goes through [`crate::grab`], which prefers the DWM composition
/// surface over `BitBlt`; the other platforms shell out to their own tool.
#[cfg(target_os = "windows")]
fn capture_windows_screen(monitor: &tauri::Monitor, output: &Path) -> Result<(), String> {
    let mut pixels = crate::grab::grab_monitor(crate::grab::Rect {
        x: monitor.position().x,
        y: monitor.position().y,
        width: monitor.size().width,
        height: monitor.size().height,
    })?;
    // DXGI and `GetDIBits` both hand back BGRA8 with the alpha byte undefined, so
    // the channels are swapped and alpha is forced opaque here rather than left to
    // whatever the encoder assumes.
    for pixel in pixels.chunks_exact_mut(4) {
        pixel.swap(0, 2);
        pixel[3] = 255;
    }
    let image = image::RgbaImage::from_raw(monitor.size().width, monitor.size().height, pixels)
        .ok_or_else(|| "errWinSurfaceBuffer".to_string())?;
    image
        .save_with_format(output, image::ImageFormat::Png)
        .map_err(|error| format!("Could not save the screenshot: {error}"))
}

fn screenshot_directory(app: &AppHandle) -> Result<PathBuf, String> {
    settings::screenshot_dir(app)
}

/// Freeze the screen and raise the overlay for one capture mode.
///
/// The screen is taken as it is — the Shift panel is an ordinary desktop window
/// and is part of the frame when the region covers it. The overlay then sits on
/// top of everything.
pub fn begin_capture(app: &AppHandle, mode: &str) -> Result<CaptureSessionInfo, String> {
    ensure_screen_capture_access()?;
    remember_shift_windows(app);
    let result = begin_overlay(app, mode);
    if result.is_err() {
        // A capture that never reached the screen must not leave focus stranded.
        restore_windows(app);
    }
    result
}

fn begin_overlay(app: &AppHandle, mode: &str) -> Result<CaptureSessionInfo, String> {
    std::thread::sleep(std::time::Duration::from_millis(90));
    let monitor = monitor_at_cursor(app)?;
    let source = capture_screen(app, &monitor)?;
    let info = CaptureSessionInfo {
        mode: mode.to_string(),
        source: source.clone(),
    };
    let state = app.state::<AppState>();
    *state.capture.lock().map_err(|error| error.to_string())? = Some(info.clone());

    let scale = monitor.scale_factor();
    crate::windowing::prepare_capture_overlay(
        app,
        "capture",
        crate::windowing::CaptureFrame {
            x: monitor.position().x as f64 / scale,
            y: monitor.position().y as f64 / scale,
            width: monitor.size().width as f64 / scale,
            height: monitor.size().height as f64 / scale,
        },
    )?;
    app.get_webview_window("capture")
        .ok_or_else(|| "Capture window is unavailable.".to_string())?
        .emit("capture://ready", info.clone())
        .map_err(|error| error.to_string())?;
    Ok(info)
}

/// True while a region recording is on screen. `recording::stop` holds the session
/// lock while it finishes the file and restores the windows, so this reads the HUD
/// rather than that mutex — locking it from here would self-deadlock.
fn recording_active(app: &AppHandle) -> bool {
    crate::windowing::is_window_visible(app, "recorder")
}

fn restored_focus_label(visible: &[String]) -> Option<&'static str> {
    if visible.iter().any(|label| label == "main") {
        Some("main")
    } else if visible.iter().any(|label| label == "editor") {
        Some("editor")
    } else if visible.iter().any(|label| label == "radial") {
        Some("radial")
    } else {
        None
    }
}

/// The Shift windows whose visibility decides where focus returns after a
/// capture. They are left exactly as they are: the capture takes the screen as
/// it is, panel included, and the overlay sits on top of everything.
const CAPTURE_COVERED: [&str; 3] = ["main", "radial", "editor"];

/// Remember which Shift windows were open before the capture takes the screen.
///
/// The panel is not hidden and not excluded from the grab — it is an ordinary
/// desktop window, so a region that covers it captures it. The record is only
/// for focus: when the overlay closes, the panel the user came from takes the
/// keyboard back.
fn remember_shift_windows(app: &AppHandle) {
    let overlay_up = crate::windowing::is_window_visible(app, "capture");
    let recording_up = recording_active(app);
    // Only a fresh capture writes the record. A second overlay raised on top of
    // the first, or a shot taken mid-recording, must leave the pending one alone
    // rather than trade the open panel for an empty list.
    if overlay_up || recording_up {
        return;
    }
    let return_app = crate::windowing::remember_frontmost_app(app);
    let visible: Vec<String> = CAPTURE_COVERED
        .iter()
        .filter(|label| crate::windowing::is_window_visible(app, label))
        .map(|label| (*label).to_string())
        .collect();
    if let Some(state) = app.try_state::<AppState>() {
        if let Ok(mut restore) = state.capture_restore.lock() {
            *restore = visible;
        }
        if let Ok(mut return_app_slot) = state.capture_return_app.lock() {
            *return_app_slot = return_app;
        }
    }
}

/// Put the keyboard back where the capture came from. Called when the capture
/// overlay leaves, whether the shot was taken, cancelled, or handed to the
/// recorder.
pub fn restore_windows(app: &AppHandle) {
    // Mid-recording the panel is still the panel the capture came from; the
    // recorder restores focus when the video is written.
    if recording_active(app) {
        return;
    }
    let Some(state) = app.try_state::<AppState>() else {
        return;
    };
    let Ok(mut restore) = state.capture_restore.lock() else {
        return;
    };
    let visible: Vec<String> = restore.drain(..).collect();
    drop(restore);
    let return_app = state
        .capture_return_app
        .lock()
        .ok()
        .and_then(|mut pid| pid.take());
    if visible.is_empty() && return_app.is_none() {
        return;
    }
    if let Some(focus_label) = restored_focus_label(&visible) {
        let _ = crate::windowing::focus_window(app, focus_label);
        return;
    }
    if let Some(pid) = return_app {
        crate::windowing::activate_app(app, pid);
    } else {
        crate::windowing::deactivate_app(app);
    }
}

pub fn crop_session(
    app: &AppHandle,
    state: &AppState,
    rect: &NormalizedRect,
) -> Result<PathBuf, String> {
    let session = state
        .capture
        .lock()
        .map_err(|error| error.to_string())?
        .clone()
        .ok_or_else(|| "No capture session is active.".to_string())?;
    let image = image::open(&session.source.path)
        .map_err(|error| format!("Could not read the screenshot: {error}"))?;
    let (width, height) = image.dimensions();
    let x = (rect.x.clamp(0.0, 1.0) * width as f64).round() as u32;
    let y = (rect.y.clamp(0.0, 1.0) * height as f64).round() as u32;
    let crop_width = (rect.width.clamp(0.0, 1.0) * width as f64).round() as u32;
    let crop_height = (rect.height.clamp(0.0, 1.0) * height as f64).round() as u32;
    if crop_width < 2 || crop_height < 2 || x >= width || y >= height {
        return Err("errNoSelection".into());
    }
    let cropped = image.crop_imm(x, y, crop_width.min(width - x), crop_height.min(height - y));
    let directory = screenshot_directory(app)?;
    let stem = format!("Shift-{}", Local::now().format("%Y%m%d-%H%M%S"));
    let output = unique_capture_path(&directory, &stem)?;
    cropped
        .save_with_format(&output, image::ImageFormat::Png)
        .map_err(|error| error.to_string())?;
    Ok(output)
}

fn unique_capture_path(directory: &Path, stem: &str) -> Result<PathBuf, String> {
    crate::files::unique_output_in(Path::new(stem), Some(directory), "", "png")
}

pub fn dismiss_capture(app: &AppHandle) {
    close_overlay(app, true)
}

/// End the overlay without touching focus, for the recorder. The panel is an
/// ordinary desktop window and stays exactly where it is; `recording::stop`
/// restores focus when the video is written.
pub fn dismiss_capture_for_recording(app: &AppHandle) {
    close_overlay(app, false)
}

fn close_overlay(app: &AppHandle, restore: bool) {
    let source = app
        .try_state::<AppState>()
        .and_then(|state| {
            state
                .capture
                .lock()
                .ok()
                .and_then(|mut session| session.take())
        })
        .map(|session| session.source.path);
    crate::windowing::hide_window(app, "capture");
    if let Some(path) = source {
        let _ = fs::remove_file(path);
    }
    // The frame the colour readout was holding is the file just deleted, so it
    // goes with it: holding a full-screen image for a capture that has ended is
    // memory with no reader.
    if let Ok(mut cache) = PIXEL_CACHE.lock() {
        *cache = None;
    }
    // The frozen frame is on disk by now, so the duplication channel and the
    // buffers around it are dead weight. See `grab::release_channel`.
    #[cfg(target_os = "windows")]
    crate::grab::release_channel();
    if restore {
        restore_windows(app);
    }
}

#[tauri::command]
pub fn get_capture_session(
    state: State<'_, AppState>,
) -> Result<Option<CaptureSessionInfo>, String> {
    Ok(state
        .capture
        .lock()
        .map_err(|error| error.to_string())?
        .clone())
}

/// Capture work runs off the main thread: freezing a screen, decoding the grab
/// and writing the crop all take longer than a frame budget.
#[tauri::command]
pub async fn start_capture(app: AppHandle, mode: String) -> Result<CaptureSessionInfo, String> {
    tauri::async_runtime::spawn_blocking(move || begin_capture(&app, &mode))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub fn cancel_capture(app: AppHandle) -> Result<(), String> {
    dismiss_capture(&app);
    Ok(())
}

#[tauri::command]
pub async fn capture_crop(app: AppHandle, rect: NormalizedRect) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        finish_capture(&app, &state, &rect)
    })
    .await
    .map_err(|error| error.to_string())?
}

fn finish_capture(
    app: &AppHandle,
    state: &AppState,
    rect: &NormalizedRect,
) -> Result<String, String> {
    let output = crop_session(app, state, rect)?;
    {
        use tauri_plugin_clipboard_manager::ClipboardExt;
        if let Ok(image) = tauri::image::Image::from_path(&output) {
            let _ = app.clipboard().write_image(&image);
        }
    }
    dismiss_capture(app);
    hand_off(app, &output);
    crate::history::publish_result(
        app,
        ActionOutcome {
            outputs: vec![output.to_string_lossy().to_string()],
            message: "outcomeSaved".into(),
        },
    );
    Ok(output.to_string_lossy().to_string())
}

/// Show the result card for a finished capture. The card is allowed to fail
/// silently: a screenshot that saved is more important than an overlay that could
/// not be built, and the file is already on disk and copied by then. The editor is
/// the fallback so a capture is never left with no way to act on it.
fn hand_off(app: &AppHandle, output: &Path) {
    if result_card::show(app, output).is_err() {
        let _ = editor::show_editor(app, output);
    }
}

pub fn capture_fullscreen_core(app: &AppHandle, state: &AppState) -> Result<String, String> {
    ensure_screen_capture_access()?;
    remember_shift_windows(app);
    std::thread::sleep(std::time::Duration::from_millis(90));
    let monitor = monitor_at_cursor(app)?;
    let source = capture_screen(app, &monitor)?;
    *state.capture.lock().map_err(|error| error.to_string())? = Some(CaptureSessionInfo {
        mode: "screenshot".into(),
        source,
    });
    finish_capture(
        app,
        state,
        &NormalizedRect {
            x: 0.0,
            y: 0.0,
            width: 1.0,
            height: 1.0,
        },
    )
}

#[tauri::command]
pub async fn capture_fullscreen(app: AppHandle) -> Result<String, String> {
    let result = tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let result = capture_fullscreen_core(&app, &state);
        if result.is_err() {
            restore_windows(&app);
        }
        result
    })
    .await
    .map_err(|error| error.to_string())?;
    result
}

#[tauri::command]
pub async fn copy_file_to(source: String, destination: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        fs::copy(Path::new(&source), Path::new(&destination))
            .map(|_| ())
            .map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}

/// The colour of one pixel of the frozen frame.
///
/// The overlay magnifier reads the frame through a canvas, and a canvas that has
/// been drawn to from another origin is not readable — so the value comes over
/// IPC instead, from the same PNG the overlay is already showing. Decoding costs
/// milliseconds per move and only while the pointer is over the overlay.
#[tauri::command]
pub async fn capture_pixel(path: String, x: u32, y: u32) -> Result<PixelColor, String> {
    tauri::async_runtime::spawn_blocking(move || cached_pixel(Path::new(&path), x, y))
        .await
        .map_err(|error| error.to_string())?
}

/// The frame the colour readout last decoded, kept so a moving pointer does not
/// re-decode a full-screen PNG for every pixel it crosses.
///
/// Held by path as well as pixels: the overlay asks by path, and a path that no
/// longer matches means the frame changed and the cache is wrong. One entry is
/// enough — there is only ever one capture on screen.
struct PixelCache {
    path: String,
    pixels: image::RgbaImage,
}

static PIXEL_CACHE: Mutex<Option<PixelCache>> = Mutex::new(None);

/// Read a pixel, decoding the frame only when it is not already held.
///
/// The frame is a full-screen image, so decoding it once per pointer move would
/// dominate the overlay. Holding it by path means the second and every later ask
/// is a lookup; a path that no longer matches means the frame changed.
fn cached_pixel(path: &Path, x: u32, y: u32) -> Result<PixelColor, String> {
    let text = path.to_string_lossy().to_string();
    // The lock is only ever held to read or install the frame, never across an
    // await, and the pixel is read under it — so nothing is copied out.
    let mut cache = PIXEL_CACHE
        .lock()
        .map_err(|error| format!("Could not read the frame cache: {error}"))?;
    if cache
        .as_ref()
        .map(|held| held.path != text.as_str())
        .unwrap_or(false)
    {
        *cache = None;
    }
    if cache.is_none() {
        let decoded =
            image::open(path).map_err(|error| format!("Could not read the screenshot: {error}"))?;
        *cache = Some(PixelCache {
            path: text,
            pixels: decoded.to_rgba8(),
        });
    }
    let held = cache
        .as_ref()
        .ok_or_else(|| "errWinSurfaceBuffer".to_string())?;
    let (width, height) = held.pixels.dimensions();
    if width == 0 || height == 0 {
        return Err("errWinSurfaceBuffer".into());
    }
    let pixel = held.pixels.get_pixel(x.min(width - 1), y.min(height - 1));
    Ok(PixelColor {
        red: pixel[0],
        green: pixel[1],
        blue: pixel[2],
    })
}

#[tauri::command]
pub async fn open_screen_recording_settings() -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(open_screen_recording_settings_sync)
        .await
        .map_err(|error| error.to_string())?
}

fn open_screen_recording_settings_sync() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let status = crate::process::command("/usr/bin/open")
            .arg("x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture")
            .status()
            .map_err(|error| error.to_string())?;
        if status.success() {
            Ok(())
        } else {
            Err("Could not open Screen Recording settings.".into())
        }
    }
    #[cfg(not(target_os = "macos"))]
    {
        Err("Screen Recording settings are macOS-specific.".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn two_captures_in_the_same_second_do_not_overwrite() {
        let directory =
            std::env::temp_dir().join(format!("shift-capture-name-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&directory).unwrap();
        let stem = "Shift-20260101-120000";
        let first = unique_capture_path(&directory, stem).unwrap();
        fs::write(&first, b"first").unwrap();
        let second = unique_capture_path(&directory, stem).unwrap();
        assert_ne!(first, second);
        assert_eq!(second.file_name().unwrap(), "Shift-20260101-120000 2.png");
        assert_eq!(fs::read(&first).unwrap(), b"first");
        fs::remove_dir_all(directory).ok();
    }

    #[test]
    fn the_colour_readout_reports_the_pixel_it_was_asked_for() {
        let directory = std::env::temp_dir().join(format!("shift-pixel-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&directory).unwrap();
        let path = directory.join("frame.png");
        let mut image = image::RgbaImage::new(4, 3);
        image.put_pixel(2, 1, image::Rgba([10, 20, 30, 255]));
        image
            .save_with_format(&path, image::ImageFormat::Png)
            .unwrap();

        let asked = cached_pixel(&path, 2, 1).unwrap();
        assert_eq!((asked.red, asked.green, asked.blue), (10, 20, 30));
        // Past the edge it repeats the last pixel instead of failing: a readout
        // that blanks at the border is worse than one that holds the edge.
        let clamped = cached_pixel(&path, 99, 99).unwrap();
        let edge = cached_pixel(&path, 3, 2).unwrap();
        assert_eq!(
            (clamped.red, clamped.green, clamped.blue),
            (edge.red, edge.green, edge.blue)
        );
        drop_cache();
        fs::remove_dir_all(directory).ok();
    }

    /// The frame cache is process-wide and the tests run on one thread, so each
    /// one starts and ends from nothing rather than inheriting the last one's frame.
    fn drop_cache() {
        if let Ok(mut cache) = PIXEL_CACHE.lock() {
            *cache = None;
        }
    }

    #[test]
    fn the_colour_readout_does_not_decode_the_frame_on_every_ask() {
        // A moving pointer asks for a pixel per event, and the frame is a
        // full-screen image: decoding it every time would dominate the overlay.
        let directory =
            std::env::temp_dir().join(format!("shift-pixel-cache-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&directory).unwrap();
        let first = directory.join("first.png");
        let second = directory.join("second.png");
        // The two frames differ at the pixel being asked for, so a readout that
        // answered from the wrong one is visibly wrong rather than accidentally
        // right.
        for (path, red) in [(&first, 200_u8), (&second, 77_u8)] {
            let mut image = image::RgbaImage::new(4, 3);
            image.put_pixel(1, 1, image::Rgba([red, 100, 50, 255]));
            image
                .save_with_format(path, image::ImageFormat::Png)
                .unwrap();
        }

        // The cache is keyed by path, so a second frame is decoded rather than
        // served from the first one's pixels.
        let from_first = cached_pixel(&first, 1, 1).unwrap();
        assert_eq!(
            (from_first.red, from_first.green, from_first.blue),
            (200, 100, 50)
        );
        // A different frame is a different readout: the path is the key, so this
        // must not be answered from the pixels held for the first one.
        let from_second = cached_pixel(&second, 1, 1).unwrap();
        assert_eq!(
            (from_second.red, from_second.green, from_second.blue),
            (77, 100, 50)
        );
        // Asking the same frame again is served from what is held.
        let again = cached_pixel(&second, 1, 1).unwrap();
        assert_eq!((again.red, again.green, again.blue), (77, 100, 50));
        drop_cache();
        fs::remove_dir_all(directory).ok();
    }

    #[test]
    fn a_visible_shift_panel_takes_focus_back_from_the_previous_app() {
        assert_eq!(restored_focus_label(&["main".to_string()]), Some("main"));
        assert_eq!(
            restored_focus_label(&["editor".to_string(), "main".to_string()]),
            Some("main")
        );
        assert_eq!(
            restored_focus_label(&["radial".to_string()]),
            Some("radial")
        );
        assert_eq!(restored_focus_label(&[]), None);
    }
}
