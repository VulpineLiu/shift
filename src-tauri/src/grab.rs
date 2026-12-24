//! Windows screen grabbing: DXGI Desktop Duplication first, GDI `BitBlt` second.
//!
//! `BitBlt` reads the desktop through the window-manager DC, and inside an RDP
//! session that comes back as an all-black surface — a capture that reports
//! success and holds nothing. The duplication API reads the surface DWM has
//! already composed, so it has the real desktop there. GDI is still needed:
//! the channel cannot always be opened (software adapter, a session switch in
//! flight), and a machine can hand back a black frame from one monitor over a
//! channel that serves the others.
//!
//! Only one monitor is ever grabbed, so the virtual screen is never assembled
//! and no per-output compositing is needed.
//!
//! Nothing here declares the process DPI aware: the window toolkit already does,
//! per-monitor-v2, before any window exists — which is why the monitor bounds
//! below are usable as physical pixels.

#[cfg(target_os = "windows")]
mod duplication {
    use super::Rect;
    use windows::core::{Error, Interface};
    use windows::Win32::Foundation::HMODULE;
    use windows::Win32::Graphics::Direct3D::D3D_DRIVER_TYPE_HARDWARE;
    use windows::Win32::Graphics::Direct3D11::{
        D3D11CreateDevice, ID3D11Device, ID3D11DeviceContext, ID3D11Texture2D,
        D3D11_CPU_ACCESS_READ, D3D11_CREATE_DEVICE_BGRA_SUPPORT, D3D11_MAPPED_SUBRESOURCE,
        D3D11_MAP_READ, D3D11_SDK_VERSION, D3D11_TEXTURE2D_DESC, D3D11_USAGE_STAGING,
    };
    use windows::Win32::Graphics::Dxgi::Common::{DXGI_FORMAT_B8G8R8A8_UNORM, DXGI_SAMPLE_DESC};
    use windows::Win32::Graphics::Dxgi::{
        CreateDXGIFactory1, IDXGIAdapter, IDXGIDevice, IDXGIFactory1, IDXGIOutput1,
        IDXGIOutputDuplication, IDXGIResource, DXGI_ADAPTER_FLAG_SOFTWARE, DXGI_ERROR_ACCESS_LOST,
        DXGI_ERROR_UNSUPPORTED, DXGI_ERROR_WAIT_TIMEOUT, DXGI_OUTDUPL_FRAME_INFO,
    };

    /// E_FAIL, for the rare call that succeeds without handing back its object.
    fn e_fail() -> Error {
        Error::from_hresult(windows::core::HRESULT(0x8000_4005_u32 as i32))
    }

    struct Output {
        duplication: IDXGIOutputDuplication,
        /// Staging texture the duplication frame is copied into so the CPU can read it.
        staging: ID3D11Texture2D,
        context: ID3D11DeviceContext,
        left: i32,
        top: i32,
        width: usize,
        height: usize,
        /// Last frame this output was trusted to have given. An output whose
        /// content has not changed produces no frame at all, so this is what a
        /// `WAIT_TIMEOUT` falls back to.
        last: Vec<u8>,
    }

    struct Duplicator {
        outputs: Vec<Output>,
    }

    // The duplication interfaces are thread-affine: `DuplicateOutput` may only be
    // opened once and the interface may not cross threads, while capture requests
    // arrive on whichever thread the runtime picked. Keeping the channel in a
    // thread-local is what enforces "only ever touched there".
    thread_local! {
        static DUPLICATOR: std::cell::RefCell<Option<Duplicator>> = const { std::cell::RefCell::new(None) };
    }

    fn create_device() -> Result<(ID3D11Device, ID3D11DeviceContext), Error> {
        let mut device: Option<ID3D11Device> = None;
        let mut context: Option<ID3D11DeviceContext> = None;
        // SAFETY: every out parameter is a valid pointer for the duration of the call.
        unsafe {
            D3D11CreateDevice(
                None::<&IDXGIAdapter>,
                D3D_DRIVER_TYPE_HARDWARE,
                HMODULE::default(),
                D3D11_CREATE_DEVICE_BGRA_SUPPORT,
                None,
                D3D11_SDK_VERSION,
                Some(&mut device),
                None,
                Some(&mut context),
            )
        }?;
        Ok((device.ok_or_else(e_fail)?, context.ok_or_else(e_fail)?))
    }

    fn create_staging(
        device: &ID3D11Device,
        width: u32,
        height: u32,
    ) -> Result<ID3D11Texture2D, Error> {
        let description = D3D11_TEXTURE2D_DESC {
            Width: width,
            Height: height,
            MipLevels: 1,
            ArraySize: 1,
            Format: DXGI_FORMAT_B8G8R8A8_UNORM,
            SampleDesc: DXGI_SAMPLE_DESC {
                Count: 1,
                Quality: 0,
            },
            Usage: D3D11_USAGE_STAGING,
            BindFlags: 0,
            // A default-usage texture cannot be CPU-read; this flag is what makes
            // the `Map` below legal.
            CPUAccessFlags: D3D11_CPU_ACCESS_READ.0 as u32,
            MiscFlags: 0,
        };
        let mut texture: Option<ID3D11Texture2D> = None;
        // SAFETY: the description outlives the call and the out pointer is valid.
        unsafe { device.CreateTexture2D(&description, None, Some(&mut texture))? };
        texture.ok_or_else(e_fail)
    }

    fn open() -> Result<Duplicator, Error> {
        let (device, context) = create_device()?;
        let factory: IDXGIFactory1 = unsafe { CreateDXGIFactory1() }?;
        let dxgi_device: IDXGIDevice = device.cast()?;
        let mut outputs = Vec::new();
        let mut adapter_index = 0_u32;
        while let Ok(adapter) = unsafe { factory.EnumAdapters1(adapter_index) } {
            adapter_index += 1;
            // A software rasterizer has no output to duplicate.
            let flags = match unsafe { adapter.GetDesc1() } {
                Ok(description) => description.Flags,
                Err(_) => continue,
            };
            if flags & DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32 != 0 {
                continue;
            }
            let mut output_index = 0_u32;
            while let Ok(output) = unsafe { adapter.EnumOutputs(output_index) } {
                output_index += 1;
                let Ok(description) = (unsafe { output.GetDesc() }) else {
                    continue;
                };
                let bounds = description.DesktopCoordinates;
                let width = (bounds.right - bounds.left).max(0) as usize;
                let height = (bounds.bottom - bounds.top).max(0) as usize;
                if width == 0 || height == 0 {
                    continue;
                }
                // An output on another adapter reports INVALID_CALL; skip it.
                let Ok(duplication) =
                    (unsafe { output.cast::<IDXGIOutput1>()?.DuplicateOutput(&dxgi_device) })
                else {
                    continue;
                };
                let staging = match create_staging(&device, width as u32, height as u32) {
                    Ok(staging) => staging,
                    Err(_) => continue,
                };
                outputs.push(Output {
                    duplication,
                    staging,
                    context: context.clone(),
                    left: bounds.left,
                    top: bounds.top,
                    width,
                    height,
                    last: Vec::new(),
                });
            }
        }
        if outputs.is_empty() {
            return Err(Error::from(DXGI_ERROR_UNSUPPORTED));
        }
        // No warm-up frame is discarded: after `DuplicateOutput` the first frame
        // *is* the current desktop, and dropping it would leave a static desktop
        // with nothing to read until the next change.
        Ok(Duplicator { outputs })
    }

    /// Drain the queue down to the newest frame and read it into `output.last`.
    fn acquire(output: &mut Output, wait: u32) -> Result<(), Error> {
        // The queue holds stale frames after a while, so taking the first one
        // yields old content. Each drained frame is copied on the GPU and
        // released straight away; only one CPU read happens at the end.
        let mut drained = false;
        loop {
            let mut info = DXGI_OUTDUPL_FRAME_INFO::default();
            let mut resource: Option<IDXGIResource> = None;
            let queued = unsafe {
                output.duplication.AcquireNextFrame(
                    if drained { 0 } else { wait },
                    &mut info,
                    &mut resource,
                )
            };
            if let Err(error) = queued {
                // Nothing changed since the last acquire: `output.last` is the
                // current screen.
                if error.code() == DXGI_ERROR_WAIT_TIMEOUT {
                    break;
                }
                return Err(error);
            }
            let Some(resource) = resource else {
                // SAFETY: a frame was acquired, so it must be released.
                let _ = unsafe { output.duplication.ReleaseFrame() };
                break;
            };
            let frame: ID3D11Texture2D = match resource.cast() {
                Ok(texture) => texture,
                Err(_) => {
                    let _ = unsafe { output.duplication.ReleaseFrame() };
                    break;
                }
            };
            // SAFETY: both textures belong to the same device.
            unsafe { output.context.CopyResource(&output.staging, &frame) };
            // SAFETY: a frame was acquired, so it must be released. Missing this
            // on any path leaks a queued frame and eventually stalls acquisition.
            let _ = unsafe { output.duplication.ReleaseFrame() };
            drained = true;
        }
        if !drained {
            return Ok(());
        }
        let mut mapped = D3D11_MAPPED_SUBRESOURCE::default();
        // SAFETY: the staging texture is CPU-readable and the pointer is valid
        // until `Unmap`.
        if unsafe {
            output
                .context
                .Map(&output.staging, 0, D3D11_MAP_READ, 0, Some(&mut mapped))
        }
        .is_err()
        {
            return Ok(());
        }
        let row = output.width * 4;
        let mut buffer = vec![0_u8; row * output.height];
        for index in 0..output.height {
            let source = unsafe {
                std::slice::from_raw_parts(
                    mapped
                        .pData
                        .cast::<u8>()
                        .add(index * mapped.RowPitch as usize),
                    row,
                )
            };
            buffer[index * row..(index + 1) * row].copy_from_slice(source);
        }
        // SAFETY: the mapping taken above is still open.
        unsafe { output.context.Unmap(&output.staging, 0) };
        // A transient black (session switch) must not poison the fallback for the
        // rest of the session, so it only replaces an empty cache.
        if !super::is_black(&buffer) || output.last.is_empty() {
            output.last = buffer;
        }
        Ok(())
    }

    /// Grab the monitor at `rect`, if this channel serves it and the geometry
    /// still matches. Anything else is left to GDI.
    pub fn grab(rect: Rect) -> Result<Vec<u8>, Error> {
        DUPLICATOR.with(|slot| -> Result<Vec<u8>, Error> {
            let mut slot = slot.borrow_mut();
            if slot.is_none() {
                *slot = Some(open()?);
            }
            let duplicator = slot
                .as_mut()
                .ok_or_else(|| Error::from(DXGI_ERROR_UNSUPPORTED))?;
            let Some(index) = duplicator.outputs.iter().position(|output| {
                output.left == rect.x
                    && output.top == rect.y
                    && output.width as u32 == rect.width
                    && output.height as u32 == rect.height
            }) else {
                // Layout changed under the channel; rebuild it next time.
                *slot = None;
                return Err(Error::from(DXGI_ERROR_UNSUPPORTED));
            };
            let output = &mut duplicator.outputs[index];
            // The first frame of a fresh channel arrives at the next VSync, so a
            // zero wait would miss it and leave a static monitor black.
            let wait = if output.last.is_empty() { 250 } else { 0 };
            match acquire(output, wait) {
                Ok(()) => {}
                // Connecting or disconnecting a session, or the GPU being reset,
                // invalidates the channel; drop it so the next capture opens a
                // fresh one.
                Err(error)
                    if error.code() == DXGI_ERROR_ACCESS_LOST
                        || error.code() == DXGI_ERROR_UNSUPPORTED =>
                {
                    *slot = None;
                    return Err(error);
                }
                Err(error) => return Err(error),
            }
            if output.last.is_empty() || super::is_black(&output.last) {
                // Some machines drive part of the desktop from an adapter this
                // channel was not opened on, and those frames come back black.
                // GDI reads them.
                return Err(Error::from(DXGI_ERROR_UNSUPPORTED));
            }
            // Cloned, not taken: the cached frame is what a screen that has not
            // changed answers with, so taking it would make the *next* capture of
            // a static desktop find nothing and fall back.
            Ok(output.last.clone())
        })
    }

    /// Let go of the channel and every buffer it holds.
    ///
    /// A duplicated frame is the size of the monitor it came from, so one
    /// 4K display holds three of them — staging texture, cached frame, and
    /// whatever DWM keeps alongside. None of it is needed once the capture is
    /// over, and the next one pays for a fresh channel in about the time it
    /// takes to draw a frame. Must run on the thread that owns the channel.
    pub fn release() {
        DUPLICATOR.with(|slot| {
            if slot.borrow().is_some() {
                *slot.borrow_mut() = None;
            }
        });
    }
}

#[cfg(target_os = "windows")]
mod gdi {
    use super::{Failure, Rect};
    use windows_sys::Win32::Graphics::Gdi::{
        BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC,
        GetDIBits, ReleaseDC, SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, CAPTUREBLT,
        DIB_RGB_COLORS, HGDIOBJ, SRCCOPY,
    };
    use windows_sys::Win32::UI::HiDpi::{
        SetThreadDpiAwarenessContext, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2,
    };

    /// `BitBlt` one rectangle into top-down BGRA8.
    ///
    /// `BitBlt` and `GetDIBits` report failure by leaving the buffer zero-filled,
    /// which the caller's black-frame test already catches. The causes that the
    /// test *cannot* tell apart — no desktop DC, no surface, no rows — are
    /// reported here so the user gets a specific message instead of "could not
    /// copy the screen surface".
    pub fn grab_rect(rect: Rect) -> Result<Vec<u8>, Failure> {
        let width = rect.width as i32;
        let height = rect.height as i32;
        unsafe {
            // Tauri reports monitor bounds in physical pixels, but a thread that
            // is not per-monitor aware gets a scaled virtual desktop from
            // `GetDC(NULL)` and the rectangle no longer lines up.
            let previous = SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
            let screen = GetDC(std::ptr::null_mut());
            if width <= 0 || height <= 0 {
                if !screen.is_null() {
                    ReleaseDC(std::ptr::null_mut(), screen);
                }
                if !previous.is_null() {
                    SetThreadDpiAwarenessContext(previous);
                }
                return Err(Failure::NoDesktop);
            }
            let pixels = if screen.is_null() {
                Err(Failure::NoDesktop)
            } else {
                let memory = CreateCompatibleDC(screen);
                let bitmap = CreateCompatibleBitmap(screen, width, height);
                if memory.is_null() || bitmap.is_null() {
                    if !bitmap.is_null() {
                        DeleteObject(bitmap as HGDIOBJ);
                    }
                    if !memory.is_null() {
                        DeleteDC(memory);
                    }
                    Err(Failure::NoSurface)
                } else {
                    let previous_bitmap = SelectObject(memory, bitmap as HGDIOBJ);
                    BitBlt(
                        memory,
                        0,
                        0,
                        width,
                        height,
                        screen,
                        rect.x,
                        rect.y,
                        // CAPTUREBLT so layered windows (tooltips, cursors) are in the shot.
                        SRCCOPY | CAPTUREBLT,
                    );
                    let mut info = BITMAPINFO {
                        bmiHeader: BITMAPINFOHEADER {
                            biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                            biWidth: width,
                            // Negative height asks GDI for top-down rows, matching PNG.
                            biHeight: -height,
                            biPlanes: 1,
                            biBitCount: 32,
                            biCompression: BI_RGB,
                            biSizeImage: 0,
                            biXPelsPerMeter: 0,
                            biYPelsPerMeter: 0,
                            biClrUsed: 0,
                            biClrImportant: 0,
                        },
                        bmiColors: [windows_sys::Win32::Graphics::Gdi::RGBQUAD {
                            rgbBlue: 0,
                            rgbGreen: 0,
                            rgbRed: 0,
                            rgbReserved: 0,
                        }],
                    };
                    let mut buffer = vec![0_u8; rect.width as usize * rect.height as usize * 4];
                    let rows = GetDIBits(
                        memory,
                        bitmap,
                        0,
                        height as u32,
                        buffer.as_mut_ptr().cast(),
                        &mut info,
                        DIB_RGB_COLORS,
                    );
                    // A leaked DC or 4K bitmap per capture is a leak the user
                    // sees in Task Manager, so the handles always go back.
                    SelectObject(memory, previous_bitmap);
                    DeleteObject(bitmap as HGDIOBJ);
                    DeleteDC(memory);
                    if rows == 0 {
                        Err(Failure::BadBuffer)
                    } else {
                        Ok(buffer)
                    }
                }
            };
            if !screen.is_null() {
                ReleaseDC(std::ptr::null_mut(), screen);
            }
            if !previous.is_null() {
                SetThreadDpiAwarenessContext(previous);
            }
            pixels
        }
    }
}

/// The duplication interfaces can only be used from one thread, and capture
/// requests arrive on whichever thread the runtime handed them to. Everything
/// that touches the channel is funnelled through here.
#[cfg(target_os = "windows")]
mod worker {
    use std::sync::mpsc::{self, Sender};
    use std::sync::OnceLock;

    type Job = Box<dyn FnOnce() + Send + 'static>;
    static SENDER: OnceLock<Sender<Job>> = OnceLock::new();

    fn sender() -> &'static Sender<Job> {
        SENDER.get_or_init(|| {
            let (sender, receiver) = mpsc::channel::<Job>();
            std::thread::Builder::new()
                .name("shift-grab".into())
                .spawn(move || {
                    while let Ok(job) = receiver.recv() {
                        job();
                    }
                })
                .expect("spawn the grab thread");
            sender
        })
    }

    /// Run `make` on the grab thread and wait for the result.
    ///
    /// A thread that never answers must not hang the capture, so this gives up
    /// after a few seconds and returns `fallback` instead.
    pub fn call<T: Send + 'static>(make: impl FnOnce() -> T + Send + 'static, fallback: T) -> T {
        let (reply, received) = mpsc::channel();
        let job = Box::new(move || {
            let _ = reply.send(make());
        });
        if sender().send(job).is_err() {
            return fallback;
        }
        received
            .recv_timeout(std::time::Duration::from_secs(3))
            .unwrap_or(fallback)
    }

    /// Queue work without waiting, for the teardown that must also run there.
    pub fn post(job: impl FnOnce() + Send + 'static) {
        let _ = sender().send(Box::new(job));
    }
}

/// A monitor rectangle in physical pixels, exactly as Tauri reports it.
#[cfg(target_os = "windows")]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

/// Why a grab produced nothing, which of the four causes is what the user is
/// told. Each maps to one of the existing `errWin*` messages.
#[cfg(target_os = "windows")]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Failure {
    NoDesktop,
    NoSurface,
    NoCopy,
    BadBuffer,
}

#[cfg(target_os = "windows")]
impl Failure {
    pub fn code(self) -> &'static str {
        match self {
            Self::NoDesktop => "errWinDesktopDC",
            Self::NoSurface => "errWinSurfaceAlloc",
            Self::NoCopy => "errWinSurfaceCopy",
            Self::BadBuffer => "errWinSurfaceBuffer",
        }
    }
}

/// Take the overlay out of the next capture.
///
/// Windows 10 2004 and newer make a window physically absent from screen
/// captures, which is what stops the previous frozen frame from appearing inside
/// the next one. Shift also hides its windows before grabbing, so this is the
/// second line rather than the first — but it is the one that keeps working when
/// a window is slow to hide.
///
/// Also turns off the DWM scale/fade-in a new window gets. That transition reads
/// as a flash over a frame that was already painted, which is the "it flickers"
/// report on a capture that is otherwise correct.
#[cfg(target_os = "windows")]
pub fn prepare_overlay(hwnd: isize) {
    if hwnd == 0 {
        return;
    }
    unsafe {
        use windows_sys::Win32::Graphics::Dwm::{
            DwmSetWindowAttribute, DWMWA_TRANSITIONS_FORCEDISABLED,
        };
        use windows_sys::Win32::UI::WindowsAndMessaging::{
            SetWindowDisplayAffinity, WDA_EXCLUDEFROMCAPTURE,
        };
        // The attribute is declared u32 but the value is read as a BOOL.
        let enabled: i32 = 1;
        DwmSetWindowAttribute(
            hwnd as *mut std::ffi::c_void,
            DWMWA_TRANSITIONS_FORCEDISABLED as u32,
            std::ptr::from_ref(&enabled).cast::<std::ffi::c_void>(),
            std::mem::size_of::<i32>() as u32,
        );
        SetWindowDisplayAffinity(hwnd as *mut std::ffi::c_void, WDA_EXCLUDEFROMCAPTURE);
    }
}

/// True when a grab came back with nothing on it.
///
/// A locked screen or a session that has not finished reconnecting is genuinely
/// black, but so is a grab taken too early. Only sampled pixels are summed: a
/// full-screen scan costs more than the retry it would trigger.
#[cfg(target_os = "windows")]
pub fn is_black(pixels: &[u8]) -> bool {
    if pixels.len() < 4096 {
        return false;
    }
    let stride = (pixels.len() / 4096).max(4) / 4 * 4;
    let mut ink = 0_u64;
    for pixel in pixels.chunks_exact(stride) {
        ink += pixel[0] as u64 + pixel[1] as u64 + pixel[2] as u64;
    }
    ink == 0
}

/// Grab one monitor as top-down BGRA8, retrying once if the first grab is empty.
///
/// An RDP session that has just reconnected, and a session that has just
/// switched, both answer with a black desktop for a moment. A single re-grab a
/// short while later is what tells "too early" from "genuinely a black screen",
/// which is a real capture the user can see and dismiss.
#[cfg(target_os = "windows")]
pub fn grab_monitor(rect: Rect) -> Result<Vec<u8>, String> {
    if rect.width == 0 || rect.height == 0 {
        return Err("errWinScreenSize".into());
    }
    for attempt in 0..2 {
        let grabbed: Result<Vec<u8>, Failure> = worker::call(
            move || match duplication::grab(rect) {
                Ok(pixels) => Ok(pixels),
                // The duplication channel can be unavailable, or can hand back a
                // frame that is uniformly black on some multi-GPU machines even
                // when GDI reads the monitor fine. Either way GDI gets it.
                Err(_) => gdi::grab_rect(rect),
            },
            Err(Failure::NoCopy),
        );
        let pixels = match grabbed {
            Ok(pixels) => pixels,
            Err(failure) => return Err(failure.code().into()),
        };
        if !is_black(&pixels) {
            return Ok(pixels);
        }
        if attempt == 0 {
            std::thread::sleep(std::time::Duration::from_millis(150));
        } else {
            // Both rounds came back empty: a locked screen, or a session that has
            // not finished reconnecting. That is what is actually on screen, so it
            // is a real capture rather than a failure — the user can see it and
            // press Escape.
            return Ok(pixels);
        }
    }
    Err("errWinSurfaceCopy".into())
}

/// Hand the duplication channel back once the capture that opened it is done.
///
/// The overlay's teardown calls this from whichever thread noticed the capture
/// ended; the channel itself is released on the thread that owns it.
#[cfg(target_os = "windows")]
pub fn release_channel() {
    worker::post(duplication::release);
}

#[cfg(test)]
mod tests {
    #[test]
    #[cfg(target_os = "windows")]
    fn a_frame_is_only_black_when_every_sample_is() {
        assert!(super::is_black(&vec![0_u8; 4096 * 4]));
        // The alpha byte is not part of the test: drivers leave it undefined.
        assert!(super::is_black(&[0_u8, 0, 0, 255].repeat(4096)));
        let mut lit = vec![0_u8; 4096 * 4];
        lit[4096 * 2] = 1;
        assert!(!super::is_black(&lit));
        // Too small to sample counts as content rather than a failure.
        assert!(!super::is_black(&[0_u8; 16]));
    }

    #[test]
    #[cfg(target_os = "windows")]
    fn a_monitor_rectangle_keeps_the_components_it_was_given() {
        let rect = super::Rect {
            x: -1280,
            y: 0,
            width: 2560,
            height: 1440,
        };
        assert_eq!(rect.x, -1280);
        assert_eq!((rect.width, rect.height), (2560, 1440));
    }
}
