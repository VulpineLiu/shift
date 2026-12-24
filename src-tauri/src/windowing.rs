use std::{
    sync::{mpsc::sync_channel, OnceLock},
    thread::{self, ThreadId},
    time::Duration,
};

use tauri::{AppHandle, Manager};

static MAIN_THREAD: OnceLock<ThreadId> = OnceLock::new();

pub fn init() {
    let _ = MAIN_THREAD.set(thread::current().id());
}

pub fn run_on_main<T, F>(app: &AppHandle, work: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> T + Send + 'static,
{
    if MAIN_THREAD.get().copied() == Some(thread::current().id()) {
        return Ok(work());
    }
    let (sender, receiver) = sync_channel(1);
    app.run_on_main_thread(move || {
        let _ = sender.send(work());
    })
    .map_err(|error| error.to_string())?;
    receiver
        .recv_timeout(Duration::from_secs(3))
        .map_err(|_| "The macOS main thread did not answer the window request.".to_string())
}

#[derive(Clone, Copy)]
pub struct CaptureFrame {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[cfg(target_os = "macos")]
fn native_window(window: &tauri::WebviewWindow) -> Result<&objc2_app_kit::NSWindow, String> {
    let pointer = window.ns_window().map_err(|error| error.to_string())?;
    Ok(unsafe { &*pointer.cast::<objc2_app_kit::NSWindow>() })
}

pub fn is_window_visible(app: &AppHandle, label: &'static str) -> bool {
    let worker = app.clone();
    run_on_main(app, move || {
        worker
            .get_webview_window(label)
            .and_then(|window| window.is_visible().ok())
            .unwrap_or(false)
    })
    .unwrap_or(false)
}

pub fn hide_window(app: &AppHandle, label: &'static str) {
    let worker = app.clone();
    let _ = run_on_main(app, move || {
        if let Some(window) = worker.get_webview_window(label) {
            #[cfg(target_os = "macos")]
            if let Ok(native) = native_window(&window) {
                native.orderOut(None);
            } else {
                let _ = window.hide();
            }
            #[cfg(not(target_os = "macos"))]
            let _ = window.hide();
        }
    });
}

pub fn prepare_capture_overlay(
    app: &AppHandle,
    label: &'static str,
    frame: CaptureFrame,
) -> Result<(), String> {
    let worker = app.clone();
    run_on_main(app, move || {
        let window = worker
            .get_webview_window(label)
            .ok_or_else(|| "Capture window is unavailable.".to_string())?;

        #[cfg(target_os = "macos")]
        {
            use objc2::MainThreadMarker;
            use objc2_app_kit::{NSScreen, NSScreenSaverWindowLevel, NSWindowCollectionBehavior};
            use objc2_foundation::{NSPoint, NSRect, NSSize};

            let main_thread = MainThreadMarker::new().ok_or_else(|| {
                "The capture overlay must be configured on the main thread.".to_string()
            })?;
            let main_height = NSScreen::mainScreen(main_thread)
                .map(|screen| screen.frame().size.height)
                .unwrap_or(frame.y + frame.height);
            let native = native_window(&window)?;
            native.setFrame_display(
                NSRect::new(
                    NSPoint::new(frame.x, main_height - frame.y - frame.height),
                    NSSize::new(frame.width, frame.height),
                ),
                true,
            );
            native.setLevel(NSScreenSaverWindowLevel);
            native.setCollectionBehavior(
                NSWindowCollectionBehavior::CanJoinAllSpaces
                    | NSWindowCollectionBehavior::Stationary
                    | NSWindowCollectionBehavior::FullScreenAuxiliary
                    | NSWindowCollectionBehavior::IgnoresCycle,
            );
            native.setHidesOnDeactivate(false);
        }

        #[cfg(not(target_os = "macos"))]
        {
            use tauri::{LogicalPosition, LogicalSize};

            window
                .set_position(LogicalPosition::new(frame.x, frame.y))
                .map_err(|error| error.to_string())?;
            window
                .set_size(LogicalSize::new(frame.width, frame.height))
                .map_err(|error| error.to_string())?;
            #[cfg(target_os = "windows")]
            if let Ok(handle) = window.hwnd() {
                crate::grab::prepare_overlay(handle.0 as isize);
            }
        }

        window.show().map_err(|error| error.to_string())?;
        window.set_focus().map_err(|error| error.to_string())?;
        crate::focus_page(&worker, label);
        Ok(())
    })?
}

pub fn show_without_focus(app: &AppHandle, label: &str) -> Result<(), String> {
    let label = label.to_string();
    let worker = app.clone();
    run_on_main(app, move || {
        let window = worker
            .get_webview_window(&label)
            .ok_or_else(|| format!("Window {label} is unavailable."))?;
        #[cfg(target_os = "macos")]
        {
            let native = native_window(&window)?;
            native.setHidesOnDeactivate(false);
            native.orderFrontRegardless();
            Ok(())
        }
        #[cfg(not(target_os = "macos"))]
        {
            window.show().map_err(|error| error.to_string())
        }
    })?
}

pub fn focus_window(app: &AppHandle, label: &'static str) -> Result<(), String> {
    let worker = app.clone();
    run_on_main(app, move || {
        let window = worker
            .get_webview_window(label)
            .ok_or_else(|| format!("Window {label} is unavailable."))?;
        window.show().map_err(|error| error.to_string())?;
        let _ = window.unminimize();
        window.set_focus().map_err(|error| error.to_string())?;
        crate::focus_page(&worker, label);
        Ok(())
    })?
}

pub fn remember_frontmost_app(app: &AppHandle) -> Option<i32> {
    run_on_main(app, || {
        #[cfg(target_os = "macos")]
        {
            use objc2_app_kit::NSWorkspace;

            NSWorkspace::sharedWorkspace()
                .frontmostApplication()
                .map(|application| application.processIdentifier())
                .filter(|pid| *pid != std::process::id() as i32)
        }
        #[cfg(not(target_os = "macos"))]
        {
            None
        }
    })
    .ok()
    .flatten()
}

pub fn activate_app(app: &AppHandle, pid: i32) {
    let _ = run_on_main(app, move || {
        #[cfg(target_os = "macos")]
        {
            use objc2_app_kit::{NSApplicationActivationOptions, NSRunningApplication};

            if let Some(application) =
                NSRunningApplication::runningApplicationWithProcessIdentifier(pid)
            {
                #[allow(deprecated)]
                application.activateWithOptions(
                    NSApplicationActivationOptions::ActivateAllWindows
                        | NSApplicationActivationOptions::ActivateIgnoringOtherApps,
                );
            }
        }
        #[cfg(not(target_os = "macos"))]
        {
            let _ = pid;
        }
    });
}

pub fn deactivate_app(app: &AppHandle) {
    let _ = run_on_main(app, || {
        #[cfg(target_os = "macos")]
        {
            use objc2::MainThreadMarker;
            use objc2_app_kit::NSApplication;

            if let Some(main_thread) = MainThreadMarker::new() {
                NSApplication::sharedApplication(main_thread).deactivate();
            }
        }
    });
}
