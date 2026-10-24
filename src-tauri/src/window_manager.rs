use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};
use windows::Win32::Foundation::{HWND, POINT, RECT};
use windows::Win32::UI::Shell::{
    SHQueryUserNotificationState, QUNS_RUNNING_D3D_FULL_SCREEN,
};
use windows::Win32::UI::WindowsAndMessaging::{
    GetCursorPos, GetWindowLongPtrW, GetWindowRect, SetWindowLongPtrW, SetWindowPos,
    GWL_EXSTYLE, GWL_STYLE, HWND_TOPMOST, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
    WS_EX_LAYERED, WS_EX_TOOLWINDOW, WS_EX_TOPMOST, WS_EX_TRANSPARENT,
    WS_THICKFRAME,
};

#[derive(Clone, serde::Serialize, serde::Deserialize, Debug, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum FloeState {
    Dormant,
    Compact,
    Expanded,
    Settings,
    DragDrop,
    Camera,
    CameraGallery,
}

#[derive(Clone, serde::Serialize, serde::Deserialize, Debug)]
pub struct InteractiveRect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

pub struct WindowState {
    pub current_state: Mutex<FloeState>,
    pub is_transparent: AtomicBool,
    pub interactive_rects: Mutex<Vec<InteractiveRect>>,
}

impl WindowState {
    pub fn new() -> Self {
        Self {
            current_state: Mutex::new(FloeState::Dormant),
            is_transparent: AtomicBool::new(false),
            interactive_rects: Mutex::new(Vec::new()),
        }
    }
}

/// Applies Win32 styling (toolwindow, noactivate, topmost, layered)
/// and centers the window on the top bezel.
pub fn setup_floe_window(window: &WebviewWindow) -> Result<(), String> {
    let raw_hwnd = window
        .hwnd()
        .map_err(|e| format!("Failed to get HWND: {}", e))?
        .0;
    let hwnd = HWND(raw_hwnd as *mut core::ffi::c_void);

    unsafe {
        // Strip WS_THICKFRAME so Windows never displays sizing/resize arrows (↕) at the top bezel
        let current_style = GetWindowLongPtrW(hwnd, GWL_STYLE);
        let non_resizable_style = current_style & !(WS_THICKFRAME.0 as isize);
        SetWindowLongPtrW(hwnd, GWL_STYLE, non_resizable_style);

        // Retrieve current ex_style
        let current_ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        
        // WS_EX_TOOLWINDOW (prevents taskbar & alt-tab)
        // WS_EX_TOPMOST (stays on top of other windows)
        // WS_EX_LAYERED (enables per-pixel alpha transparency)
        let new_ex_style = current_ex_style
            | (WS_EX_TOOLWINDOW.0 as isize)
            | (WS_EX_TOPMOST.0 as isize)
            | (WS_EX_LAYERED.0 as isize);

        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, new_ex_style);

        // Apply frame changes without resizing or moving
        let _ = SetWindowPos(
            hwnd,
            Some(HWND_TOPMOST),
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_FRAMECHANGED,
        );
    }

    // Span full active monitor so floating/dragged windows can move anywhere across the screen without clipping
    if let Ok(Some(monitor)) = window.current_monitor() {
        let monitor_size = monitor.size();
        let monitor_pos = monitor.position();

        let _ = window.set_size(tauri::Size::Physical(tauri::PhysicalSize {
            width: monitor_size.width,
            height: monitor_size.height,
        }));

        let _ = window.set_position(tauri::Position::Physical(tauri::PhysicalPosition {
            x: monitor_pos.x,
            y: monitor_pos.y,
        }));
    }

    Ok(())
}

/// Enables or disables click-through (WS_EX_TRANSPARENT)
pub fn set_click_through_internal(hwnd: HWND, enable: bool) {
    unsafe {
        let current_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        let trans_flag = WS_EX_TRANSPARENT.0 as isize;

        let new_style = if enable {
            current_style | trans_flag
        } else {
            current_style & !trans_flag
        };

        if current_style != new_style {
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, new_style);
            let _ = SetWindowPos(
                hwnd,
                Some(HWND_TOPMOST),
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_FRAMECHANGED,
            );
        }
    }
}

/// Starts the background thread that monitors cursor position to toggle click-through
/// and checks for fullscreen games/apps to auto-hide.
pub fn start_hit_test_loop(app_handle: AppHandle, state: Arc<WindowState>) {
    thread::spawn(move || {
        let mut loop_count: u64 = 0;
        let mut was_fullscreen = false;
        let mut was_in_notch = false;

        loop {
            thread::sleep(Duration::from_millis(33)); // ~30Hz polling
            loop_count = loop_count.wrapping_add(1);

            let window = match app_handle.get_webview_window("main") {
                Some(w) => w,
                None => continue,
            };

            let raw_hwnd = match window.hwnd() {
                Ok(h) => h.0,
                Err(_) => continue,
            };
            let hwnd = HWND(raw_hwnd as *mut core::ffi::c_void);

            // 1. Fullscreen detection every ~1s (30 ticks)
            if loop_count % 30 == 0 {
                unsafe {
                    if let Ok(notif_state) = SHQueryUserNotificationState() {
                        let is_fs = notif_state == QUNS_RUNNING_D3D_FULL_SCREEN;

                        if is_fs != was_fullscreen {
                            was_fullscreen = is_fs;
                            let _ = app_handle.emit("system://fullscreen-changed", is_fs);
                        }
                    }
                }
            }

            // 2. Cursor Hit-Testing
            let mut cursor_point = POINT { x: 0, y: 0 };
            let cursor_ok = unsafe { GetCursorPos(&mut cursor_point).is_ok() };
            if !cursor_ok {
                continue;
            }

            let mut win_rect = RECT {
                left: 0,
                top: 0,
                right: 0,
                bottom: 0,
            };
            let rect_ok = unsafe { GetWindowRect(hwnd, &mut win_rect).is_ok() };
            if !rect_ok {
                continue;
            }

            let win_width = win_rect.right - win_rect.left;
            let win_center_x = win_rect.left + (win_width / 2);

            let current_floe_state = {
                let lock = state.current_state.lock().unwrap();
                lock.clone()
            };

            // Calculate responsive interactive region based on current monitor width
            let half_pill = (win_width as f64 * 0.13).clamp(135.0, 210.0).round() as i32;
            let half_hub = (win_width as f64 * 0.40).clamp(390.0, 610.0).round() as i32;

            let is_lbutton_down = unsafe {
                (windows::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState(0x01) as u16 & 0x8000) != 0
            };

            let in_notch = match current_floe_state {
                FloeState::Dormant | FloeState::Compact => {
                    // Default HUD notch bounds: width auto-scaled, centered horizontally at top
                    let pill_bottom = win_rect.top + 55;
                    let in_pill = cursor_point.x >= (win_center_x - half_pill)
                        && cursor_point.x <= (win_center_x + half_pill)
                        && cursor_point.y >= win_rect.top
                        && cursor_point.y <= pill_bottom;

                    // If dragging a file or item (left mouse button held down) approaching the top bezel near notch
                    let in_drag_approach = is_lbutton_down
                        && cursor_point.x >= (win_center_x - half_hub)
                        && cursor_point.x <= (win_center_x + half_hub)
                        && cursor_point.y >= win_rect.top
                        && cursor_point.y <= (win_rect.top + 75);

                    in_pill || in_drag_approach
                }
                FloeState::Expanded => {
                    // Expanded Notch bounds: auto-scaled based on screen size, height ~265px
                    let hub_bottom = win_rect.top + 265;
                    cursor_point.x >= (win_center_x - half_hub)
                        && cursor_point.x <= (win_center_x + half_hub)
                        && cursor_point.y >= win_rect.top
                        && cursor_point.y <= hub_bottom
                }
                FloeState::Camera => {
                    // Camera Pod bounds: centered horizontally, width 270px, height 250px
                    let cam_half_w = 140;
                    let cam_bottom = win_rect.top + 255;
                    cursor_point.x >= (win_center_x - cam_half_w)
                        && cursor_point.x <= (win_center_x + cam_half_w)
                        && cursor_point.y >= win_rect.top
                        && cursor_point.y <= cam_bottom
                }
                FloeState::CameraGallery => {
                    // Camera Gallery Pod bounds: centered horizontally, width 400px, height 400px
                    let cam_half_w = 205;
                    let cam_bottom = win_rect.top + 405;
                    cursor_point.x >= (win_center_x - cam_half_w)
                        && cursor_point.x <= (win_center_x + cam_half_w)
                        && cursor_point.y >= win_rect.top
                        && cursor_point.y <= cam_bottom
                }
                FloeState::DragDrop => true, // Keep notch expanded during drag
                FloeState::Settings => false,
            };

            // 3. Check extra floating interactive regions (e.g. detached Sticky Notes on desktop)
            let scale_factor = window.scale_factor().unwrap_or(1.0);
            let cursor_rel_x = (cursor_point.x - win_rect.left) as f64 / scale_factor;
            let cursor_rel_y = (cursor_point.y - win_rect.top) as f64 / scale_factor;

            let in_extra_rect = {
                let rects = state.interactive_rects.lock().unwrap();
                rects.iter().any(|r| {
                    cursor_rel_x >= r.x
                        && cursor_rel_x <= (r.x + r.width)
                        && cursor_rel_y >= r.y
                        && cursor_rel_y <= (r.y + r.height)
                })
            };

            // Dedicated hit-test for Settings dialog at center screen if in Settings state
            let in_settings = if current_floe_state == FloeState::Settings {
                let settings_w = 480.0;
                let settings_h = 370.0;
                let win_w_rel = win_width as f64 / scale_factor;
                let win_h_rel = (win_rect.bottom - win_rect.top) as f64 / scale_factor;
                let set_left = (win_w_rel - settings_w) / 2.0;
                let set_top = ((win_h_rel - settings_h) / 2.0).max(40.0);
                cursor_rel_x >= (set_left - 15.0)
                    && cursor_rel_x <= (set_left + settings_w + 15.0)
                    && cursor_rel_y >= (set_top - 15.0)
                    && cursor_rel_y <= (set_top + settings_h + 15.0)
            } else {
                false
            };

            let is_drag_or_full = current_floe_state == FloeState::DragDrop;
            let in_active_region = in_notch || in_extra_rect || in_settings || is_drag_or_full;

            // If cursor is within active region, disable click-through (allow mouse interaction).
            // If cursor is outside, enable click-through (pass clicks to underlying apps).
            let should_be_transparent = !in_active_region;
            let currently_transparent = state.is_transparent.load(Ordering::Relaxed);

            if should_be_transparent != currently_transparent {
                set_click_through_internal(hwnd, should_be_transparent);
                state.is_transparent.store(should_be_transparent, Ordering::Relaxed);
            }

            // Notify frontend ONLY when cursor enters or leaves the top notch HUD,
            // and suppress notifications when in Settings, DragDrop, Camera, or CameraGallery mode.
            if current_floe_state != FloeState::Settings
                && current_floe_state != FloeState::DragDrop
                && current_floe_state != FloeState::Camera
                && current_floe_state != FloeState::CameraGallery
            {
                if in_notch != was_in_notch {
                    was_in_notch = in_notch;
                    if in_notch {
                        let _ = app_handle.emit("cursor://enter-pill", ());
                    } else {
                        let _ = app_handle.emit("cursor://leave-pill", ());
                    }
                }
            }
        }
    });
}
