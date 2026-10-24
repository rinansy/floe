mod window_manager;
mod media_manager;
pub mod db;

use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};
use window_manager::{
    set_click_through_internal, setup_floe_window, start_hit_test_loop, FloeState, InteractiveRect,
    WindowState,
};
use windows::Win32::Foundation::HWND;

#[tauri::command]
fn set_click_through(
    enable: bool,
    window: WebviewWindow,
    state: State<'_, Arc<WindowState>>,
) -> Result<(), String> {
    let raw_hwnd = window
        .hwnd()
        .map_err(|e| format!("Failed to get HWND: {}", e))?
        .0;
    let hwnd = HWND(raw_hwnd as *mut core::ffi::c_void);
    set_click_through_internal(hwnd, enable);
    state
        .is_transparent
        .store(enable, std::sync::atomic::Ordering::Relaxed);
    Ok(())
}

#[tauri::command]
fn update_interactive_rects(
    rects: Vec<InteractiveRect>,
    state: State<'_, Arc<WindowState>>,
) -> Result<(), String> {
    let mut lock = state.interactive_rects.lock().unwrap();
    *lock = rects;
    Ok(())
}

#[tauri::command]
fn set_floe_state(
    state_name: String,
    window: WebviewWindow,
    state: State<'_, Arc<WindowState>>,
) -> Result<(), String> {
    let new_state = match state_name.as_str() {
        "compact" => FloeState::Compact,
        "expanded" => FloeState::Expanded,
        "settings" => FloeState::Settings,
        "drag_drop" => FloeState::DragDrop,
        "camera" => FloeState::Camera,
        "camera_gallery" => FloeState::CameraGallery,
        _ => FloeState::Dormant,
    };

    {
        let mut lock = state.current_state.lock().unwrap();
        *lock = new_state.clone();
    }

    let raw_hwnd = window
        .hwnd()
        .map_err(|e| format!("Failed to get HWND: {}", e))?
        .0;
    let hwnd = HWND(raw_hwnd as *mut core::ffi::c_void);

    // Only force full-window solid clicks during active full-screen Drag & Drop operations.
    // In all other modes (Camera, Gallery, Settings, Expanded, Dormant), the hit-test loop
    // dynamically and accurately sets click-through based on the precise pod bounds.
    if new_state == FloeState::DragDrop {
        set_click_through_internal(hwnd, false);
        state
            .is_transparent
            .store(false, std::sync::atomic::Ordering::Relaxed);
    }

    Ok(())
}

#[derive(serde::Serialize)]
pub struct SystemTelemetry {
    pub cpu_usage: f32,
    pub ram_usage: f32,
    pub battery_percent: Option<u8>,
    pub is_charging: Option<bool>,
}

#[derive(serde::Serialize, serde::Deserialize, Clone, Debug)]
pub struct MonitorInfo {
    pub id: usize,
    pub name: String,
    pub width: u32,
    pub height: u32,
    pub is_primary: bool,
}

#[tauri::command]
fn get_available_monitors(window: WebviewWindow) -> Result<Vec<MonitorInfo>, String> {
    let monitors = window.available_monitors().map_err(|e| e.to_string())?;
    let primary_pos = window
        .primary_monitor()
        .ok()
        .flatten()
        .map(|m| *m.position());

    let mut temp = Vec::new();
    for (original_id, m) in monitors.into_iter().enumerate() {
        let is_primary = if let Some(p_pos) = primary_pos {
            *m.position() == p_pos
        } else {
            original_id == 0
        };

        let size = m.size();
        temp.push((original_id, size.width, size.height, is_primary));
    }

    // Sort so that the Primary Display is ALWAYS first (Display 1)!
    temp.sort_by(|a, b| b.3.cmp(&a.3));

    let mut result = Vec::new();
    for (idx, (original_id, width, height, is_primary)) in temp.into_iter().enumerate() {
        let display_num = idx + 1;
        let label = if is_primary {
            format!("Display {} (Primary • Built-in)", display_num)
        } else {
            format!("Display {} (External)", display_num)
        };

        result.push(MonitorInfo {
            id: original_id,
            name: label,
            width,
            height,
            is_primary,
        });
    }

    Ok(result)
}

#[tauri::command]
fn set_active_monitor(monitor_id: usize, window: WebviewWindow) -> Result<(), String> {
    let monitors = window.available_monitors().map_err(|e| e.to_string())?;
    if let Some(target) = monitors.into_iter().nth(monitor_id) {
        let monitor_pos = target.position();
        let monitor_size = target.size();

        window
            .set_size(tauri::Size::Physical(tauri::PhysicalSize {
                width: monitor_size.width,
                height: monitor_size.height,
            }))
            .map_err(|e| e.to_string())?;

        window
            .set_position(tauri::Position::Physical(tauri::PhysicalPosition {
                x: monitor_pos.x,
                y: monitor_pos.y,
            }))
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use windows::Win32::UI::Shell::ShellExecuteW;
        use windows::core::PCWSTR;
        use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

        let op: Vec<u16> = "open\0".encode_utf16().collect();
        let url_w: Vec<u16> = url.encode_utf16().chain(std::iter::once(0)).collect();
        unsafe {
            ShellExecuteW(
                None,
                PCWSTR(op.as_ptr()),
                PCWSTR(url_w.as_ptr()),
                PCWSTR::null(),
                PCWSTR::null(),
                SW_SHOWNORMAL,
            );
        }
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(())
    }
}

fn decode_base64(input: &str) -> Result<Vec<u8>, String> {
    const TABLE: [i8; 256] = {
        let mut t = [-1i8; 256];
        let mut i = 0usize;
        while i < 26 { t[(b'A' + i as u8) as usize] = i as i8; i += 1; }
        let mut i = 0usize;
        while i < 26 { t[(b'a' + i as u8) as usize] = (26 + i) as i8; i += 1; }
        let mut i = 0usize;
        while i < 10 { t[(b'0' + i as u8) as usize] = (52 + i) as i8; i += 1; }
        t[b'+' as usize] = 62;
        t[b'/' as usize] = 63;
        t
    };
    let clean = input.trim();
    let mut out = Vec::with_capacity((clean.len() * 3) / 4);
    let mut buf = 0u32;
    let mut bits = 0u32;
    for &b in clean.as_bytes() {
        if b == b'=' || b == b'\r' || b == b'\n' || b == b' ' { continue; }
        let val = TABLE[b as usize];
        if val < 0 { return Err(format!("Invalid base64 byte: {}", b)); }
        buf = (buf << 6) | (val as u32);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((buf >> bits) as u8);
        }
    }
    Ok(out)
}

pub fn get_documents_dir() -> std::path::PathBuf {
    // 1. Check OneDriveConsumer environment variable (Windows personal OneDrive)
    if let Ok(onedrive) = std::env::var("OneDriveConsumer") {
        let p = std::path::PathBuf::from(onedrive).join("Documents");
        if p.exists() {
            return p;
        }
    }
    // 2. Check OneDrive environment variable (Windows standard OneDrive)
    if let Ok(onedrive) = std::env::var("OneDrive") {
        let p = std::path::PathBuf::from(onedrive).join("Documents");
        if p.exists() {
            return p;
        }
    }
    // 3. Check USERPROFILE\OneDrive\Documents
    if let Ok(user_profile) = std::env::var("USERPROFILE") {
        let one_drive_docs = std::path::PathBuf::from(&user_profile)
            .join("OneDrive")
            .join("Documents");
        if one_drive_docs.exists() {
            return one_drive_docs;
        }
        let std_docs = std::path::PathBuf::from(&user_profile).join("Documents");
        if std_docs.exists() {
            return std_docs;
        }
    }
    // 4. Fallback to HOME/Documents
    if let Ok(home) = std::env::var("HOME") {
        let p = std::path::PathBuf::from(home).join("Documents");
        if p.exists() {
            return p;
        }
    }
    std::env::current_dir().unwrap_or_default()
}

fn get_gallery_dir() -> std::path::PathBuf {
    let dir = get_documents_dir().join("Floe").join("Gallery");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

fn get_tray_dir() -> std::path::PathBuf {
    let dir = get_documents_dir().join("Floe").join("Tray");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

#[tauri::command]
fn save_camera_photo(data_base64: String) -> Result<String, String> {
    let payload = if let Some(idx) = data_base64.find("base64,") {
        &data_base64[idx + 7..]
    } else {
        &data_base64
    };

    let bytes = decode_base64(payload)?;
    let floe_gallery_dir = get_gallery_dir();

    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    let file_name = format!("Floe_{}.png", now);
    let file_path = floe_gallery_dir.join(file_name);

    std::fs::write(&file_path, &bytes).map_err(|e| format!("Failed to save photo: {}", e))?;
    Ok(file_path.to_string_lossy().to_string())
}

pub fn encode_base64(bytes: &[u8]) -> String {
    const CHARS: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut result = String::with_capacity((bytes.len() + 2) / 3 * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as usize;
        let b1 = if chunk.len() > 1 { chunk[1] as usize } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as usize } else { 0 };

        let n = (b0 << 16) | (b1 << 8) | b2;
        result.push(CHARS[(n >> 18) & 63] as char);
        result.push(CHARS[(n >> 12) & 63] as char);
        if chunk.len() > 1 {
            result.push(CHARS[(n >> 6) & 63] as char);
        } else {
            result.push('=');
        }
        if chunk.len() > 2 {
            result.push(CHARS[n & 63] as char);
        } else {
            result.push('=');
        }
    }
    result
}

#[derive(serde::Serialize, serde::Deserialize, Clone, Debug)]
pub struct LocalPhoto {
    pub id: String,
    pub data_url: String,
    pub file_path: String,
    pub timestamp: u64,
}

#[tauri::command]
fn get_camera_photos() -> Result<Vec<LocalPhoto>, String> {
    let floe_gallery_dir = get_gallery_dir();

    // Migrate any legacy photos from un-synced Documents/Floe/Gallery or Pictures/Floe if present
    if let Ok(user_profile) = std::env::var("USERPROFILE") {
        let old_dirs = [
            std::path::PathBuf::from(&user_profile).join("Documents").join("Floe").join("Gallery"),
            std::path::PathBuf::from(&user_profile).join("Pictures").join("Floe"),
        ];
        for old_dir in &old_dirs {
            if old_dir.exists() && old_dir != &floe_gallery_dir {
                if let Ok(entries) = std::fs::read_dir(old_dir) {
                    for entry in entries.flatten() {
                        let old_path = entry.path();
                        if old_path.is_file() {
                            let filename = old_path.file_name().unwrap_or_default();
                            let target = floe_gallery_dir.join(filename);
                            if !target.exists() {
                                let _ = std::fs::copy(&old_path, &target);
                            }
                        }
                    }
                }
            }
        }
    }

    let mut entries_with_time = Vec::new();
    if let Ok(dir_entries) = std::fs::read_dir(&floe_gallery_dir) {
        for entry in dir_entries.flatten() {
            let path = entry.path();
            if path.is_file() {
                let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
                if ext == "png" || ext == "jpg" || ext == "jpeg" {
                    let timestamp = entry
                        .metadata()
                        .ok()
                        .and_then(|m| m.modified().ok())
                        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                        .map(|d| d.as_millis() as u64)
                        .unwrap_or(0);

                    entries_with_time.push((path, timestamp));
                }
            }
        }
    }

    // Sort descending by timestamp (newest first)
    entries_with_time.sort_by(|a, b| b.1.cmp(&a.1));

    let mut photos = Vec::new();
    for (path, timestamp) in entries_with_time.into_iter().take(50) {
        if let Ok(bytes) = std::fs::read(&path) {
            let base64_str = encode_base64(&bytes);
            let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("png").to_lowercase();
            let mime = if ext == "jpg" || ext == "jpeg" { "image/jpeg" } else { "image/png" };
            let data_url = format!("data:{};base64,{}", mime, base64_str);
            let id = path.file_stem().and_then(|s| s.to_str()).unwrap_or("photo").to_string();

            photos.push(LocalPhoto {
                id,
                data_url,
                file_path: path.to_string_lossy().to_string(),
                timestamp,
            });
        }
    }

    Ok(photos)
}

#[derive(serde::Serialize, serde::Deserialize, Clone, Debug)]
pub struct TrayFileInfo {
    pub id: String,
    pub name: String,
    pub size: String,
    pub file_type: String,
    pub file_path: String,
    pub preview_url: Option<String>,
    pub timestamp: u64,
    pub is_downloaded: bool,
}

fn create_tray_file_info(path: &std::path::Path) -> Option<TrayFileInfo> {
    if !path.exists() || !path.is_file() {
        return None;
    }
    let name = path.file_name()?.to_string_lossy().to_string();
    let metadata = path.metadata().ok()?;
    let len = metadata.len();
    let size = if len > 1024 * 1024 {
        format!("{:.1} MB", len as f64 / (1024.0 * 1024.0))
    } else {
        format!("{:.1} KB", len as f64 / 1024.0)
    };
    let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
    let file_type = match ext.as_str() {
        "png" | "jpg" | "jpeg" | "webp" | "gif" | "svg" | "bmp" => "image",
        "ts" | "tsx" | "js" | "jsx" | "rs" | "py" | "json" | "html" | "css" | "cpp" | "c" | "h" | "go" | "toml" | "yaml" | "yml" => "code",
        "zip" | "tar" | "gz" | "rar" | "7z" => "archive",
        "pdf" | "txt" | "md" | "docx" | "doc" | "xlsx" | "pptx" => "document",
        _ => "file",
    };

    let preview_url = if file_type == "image" && len <= 10 * 1024 * 1024 {
        if let Ok(bytes) = std::fs::read(path) {
            let mime = if ext == "jpg" || ext == "jpeg" {
                "image/jpeg"
            } else if ext == "webp" {
                "image/webp"
            } else if ext == "gif" {
                "image/gif"
            } else {
                "image/png"
            };
            Some(format!("data:{};base64,{}", mime, encode_base64(&bytes)))
        } else {
            None
        }
    } else {
        None
    };

    let timestamp = metadata.modified().ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or_else(|| {
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as u64
        });

    Some(TrayFileInfo {
        id: format!("{}_{}", name, timestamp),
        name,
        size,
        file_type: file_type.to_string(),
        file_path: path.to_string_lossy().to_string(),
        preview_url,
        timestamp,
        is_downloaded: false,
    })
}

// Local files from Windows Explorer: copied into Documents/Floe/Tray as requested
#[tauri::command]
fn add_files_to_tray(paths: Vec<String>) -> Result<Vec<TrayFileInfo>, String> {
    let tray_dir = get_tray_dir();
    let mut added_items = Vec::new();

    for path_str in paths {
        let src_path = std::path::Path::new(&path_str);
        if src_path.exists() && src_path.is_file() {
            let filename = src_path.file_name().unwrap_or_default();
            let dest_path = tray_dir.join(filename);

            // Copy file to Floe/Tray if not already in tray_dir
            let final_path = if src_path != dest_path {
                let _ = std::fs::copy(&src_path, &dest_path);
                dest_path
            } else {
                src_path.to_path_buf()
            };

            if let Some(mut info) = create_tray_file_info(&final_path) {
                info.is_downloaded = true;
                added_items.push(info);
            }
        }
    }

    Ok(added_items)
}

// Download web image/file via URL into Documents/Floe/Tray
#[tauri::command]
fn download_url_to_tray(url: String) -> Result<TrayFileInfo, String> {
    let tray_dir = get_tray_dir();
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();

    let ext = if url.contains(".jpg") || url.contains(".jpeg") {
        "jpg"
    } else if url.contains(".webp") {
        "webp"
    } else if url.contains(".gif") {
        "gif"
    } else if url.contains(".svg") {
        "svg"
    } else {
        "png"
    };

    let file_name = format!("Floe_{}.{}", now, ext);
    let dest_path = tray_dir.join(&file_name);

    // Use built-in Windows curl.exe to reliably download without CORS
    let output = std::process::Command::new("curl.exe")
        .arg("-s")
        .arg("-L")
        .arg("--max-time")
        .arg("15")
        .arg(&url)
        .arg("-o")
        .arg(&dest_path)
        .output()
        .map_err(|e| format!("Failed to execute curl: {}", e))?;

    if !output.status.success() || !dest_path.exists() || dest_path.metadata().map(|m| m.len()).unwrap_or(0) == 0 {
        let _ = std::fs::remove_file(&dest_path);
        return Err("Download failed or received empty content".to_string());
    }

    let mut info = create_tray_file_info(&dest_path)
        .ok_or_else(|| "Failed to parse downloaded tray file".to_string())?;
    info.is_downloaded = true;
    Ok(info)
}

// Save browser image/blob dropped as Base64 into Documents/Floe/Tray
#[tauri::command]
fn save_web_base64_to_tray(file_name: String, data_base64: String) -> Result<TrayFileInfo, String> {
    let tray_dir = get_tray_dir();
    let payload = if let Some(idx) = data_base64.find("base64,") {
        &data_base64[idx + 7..]
    } else {
        &data_base64
    };

    let bytes = decode_base64(payload)?;
    let clean_name = if file_name.trim().is_empty() {
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis();
        format!("Floe_{}.png", now)
    } else {
        file_name
    };

    let dest_path = tray_dir.join(clean_name);
    std::fs::write(&dest_path, &bytes).map_err(|e| format!("Failed to write web tray file: {}", e))?;

    let mut info = create_tray_file_info(&dest_path)
        .ok_or_else(|| "Failed to read saved web tray file".to_string())?;
    info.is_downloaded = true;
    Ok(info)
}

// Files physically stored in Documents/Floe/Tray (downloaded images, web snips, copied files)
#[tauri::command]
fn get_tray_files() -> Result<Vec<TrayFileInfo>, String> {
    let tray_dir = get_tray_dir();

    // Migrate from un-synced Documents/Floe/Tray if present
    if let Ok(user_profile) = std::env::var("USERPROFILE") {
        let old_dir = std::path::PathBuf::from(&user_profile)
            .join("Documents")
            .join("Floe")
            .join("Tray");
        if old_dir.exists() && old_dir != tray_dir {
            if let Ok(entries) = std::fs::read_dir(&old_dir) {
                for entry in entries.flatten() {
                    let old_path = entry.path();
                    if old_path.is_file() {
                        let filename = old_path.file_name().unwrap_or_default();
                        let target = tray_dir.join(filename);
                        if !target.exists() {
                            let _ = std::fs::copy(&old_path, &target);
                        }
                    }
                }
            }
        }
    }

    let mut items = Vec::new();

    if let Ok(entries) = std::fs::read_dir(&tray_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_file() {
                if let Some(mut info) = create_tray_file_info(&path) {
                    info.is_downloaded = true;
                    items.push(info);
                }
            }
        }
    }

    items.sort_by(|a, b| b.timestamp.cmp(&a.timestamp));
    Ok(items)
}

#[tauri::command]
fn delete_tray_file(file_path: String) -> Result<(), String> {
    let path = std::path::Path::new(&file_path);
    if path.exists() {
        std::fs::remove_file(path).map_err(|e| format!("Failed to delete tray file permanently: {}", e))?;
    }
    Ok(())
}

#[tauri::command]
fn clear_tray_files() -> Result<(), String> {
    let tray_dir = get_tray_dir();
    if let Ok(entries) = std::fs::read_dir(&tray_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_file() {
                let _ = std::fs::remove_file(path);
            }
        }
    }
    Ok(())
}

#[tauri::command]
fn open_photo_folder(file_path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use windows::core::HSTRING;
        use windows::Win32::UI::Shell::ShellExecuteW;
        use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

        let win_path = file_path.replace('/', "\\");
        let param = format!("/select,\"{}\"", win_path);
        let file = HSTRING::from("explorer.exe");
        let params = HSTRING::from(param);

        let success = unsafe {
            let res = ShellExecuteW(
                None,
                windows::core::w!("open"),
                &file,
                &params,
                None,
                SW_SHOWNORMAL,
            );
            (res.0 as usize) > 32
        };

        if !success {
            let _ = std::process::Command::new("explorer.exe")
                .arg(format!("/select,\"{}\"", win_path))
                .stdin(std::process::Stdio::null())
                .stdout(std::process::Stdio::null())
                .stderr(std::process::Stdio::null())
                .spawn();
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let parent = std::path::Path::new(&file_path)
            .parent()
            .unwrap_or(std::path::Path::new("."));
        let _ = std::process::Command::new("open")
            .arg(parent)
            .spawn();
    }
    Ok(())
}

#[tauri::command]
fn open_photo(file_path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use windows::core::HSTRING;
        use windows::Win32::UI::Shell::ShellExecuteW;
        use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

        let win_path = file_path.replace('/', "\\");
        let file = HSTRING::from(win_path);
        unsafe {
            let _ = ShellExecuteW(
                None,
                windows::core::w!("open"),
                &file,
                &HSTRING::new(),
                None,
                SW_SHOWNORMAL,
            );
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = std::process::Command::new("open")
            .arg(&file_path)
            .spawn();
    }
    Ok(())
}

#[tauri::command]
fn delete_camera_photo(file_path: String) -> Result<(), String> {
    let path = std::path::Path::new(&file_path);
    if path.exists() {
        std::fs::remove_file(path).map_err(|e| format!("Failed to delete photo: {}", e))?;
    }
    Ok(())
}

pub fn start_gallery_watcher_loop(app_handle: AppHandle) {
    std::thread::spawn(move || {
        let gallery_dir = get_gallery_dir();
        let mut last_signature = String::new();

        loop {
            // Poll directory changes every 350ms
            std::thread::sleep(std::time::Duration::from_millis(350));

            let mut entries_meta = Vec::new();
            if let Ok(entries) = std::fs::read_dir(&gallery_dir) {
                for entry in entries.flatten() {
                    let path = entry.path();
                    if path.is_file() {
                        let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
                        if ext == "png" || ext == "jpg" || ext == "jpeg" || ext == "webp" {
                            let name = path.file_name().unwrap_or_default().to_string_lossy().to_string();
                            let (len, mtime) = if let Ok(m) = path.metadata() {
                                let l = m.len();
                                let t = m.modified()
                                    .ok()
                                    .and_then(|d| d.duration_since(std::time::UNIX_EPOCH).ok())
                                    .map(|d| d.as_millis())
                                    .unwrap_or(0);
                                (l, t)
                            } else {
                                (0, 0)
                            };
                            entries_meta.push((name, len, mtime));
                        }
                    }
                }
            }

            // Sort by filename for deterministic signature comparison
            entries_meta.sort_by(|a, b| a.0.cmp(&b.0));

            let mut current_signature = String::with_capacity(entries_meta.len() * 32);
            for (name, len, mtime) in entries_meta {
                use std::fmt::Write;
                let _ = write!(current_signature, "{}:{}:{};", name, len, mtime);
            }

            if !last_signature.is_empty() && current_signature != last_signature {
                // Emits immediately to frontend when images are added, deleted, or changed via Explorer!
                let _ = app_handle.emit("gallery://changed", ());
            }
            last_signature = current_signature;
        }
    });
}

#[derive(serde::Serialize, Clone)]
pub struct UpdateProgressPayload {
    pub percent: u32,
    pub received_bytes: u64,
    pub total_bytes: u64,
}

#[tauri::command]
fn start_update_download(url: String, app_handle: AppHandle) -> Result<(), String> {
    std::thread::spawn(move || {
        let temp_dir = std::env::temp_dir();
        let dest_path = temp_dir.join("Floe_Setup.exe");
        if dest_path.exists() {
            let _ = std::fs::remove_file(&dest_path);
        }

        // 1. Query Content-Length via curl.exe -sI -L
        let mut total_bytes: u64 = 0;
        if let Ok(head_out) = std::process::Command::new("curl.exe")
            .arg("-sI")
            .arg("-L")
            .arg("--max-time")
            .arg("10")
            .arg(&url)
            .output()
        {
            let head_str = String::from_utf8_lossy(&head_out.stdout);
            for line in head_str.lines() {
                let lower = line.to_lowercase();
                if lower.starts_with("content-length:") {
                    if let Some(val) = line.split(':').nth(1) {
                        if let Ok(parsed) = val.trim().parse::<u64>() {
                            total_bytes = parsed;
                        }
                    }
                }
            }
        }

        let assumed_total = if total_bytes > 0 { total_bytes } else { 30 * 1024 * 1024 };

        // 2. Spawn curl download process
        let mut child = match std::process::Command::new("curl.exe")
            .arg("-s")
            .arg("-L")
            .arg(&url)
            .arg("-o")
            .arg(&dest_path)
            .spawn()
        {
            Ok(c) => c,
            Err(e) => {
                let _ = app_handle.emit("update://error", format!("Failed to start download: {}", e));
                return;
            }
        };

        // 3. Monitor download progress
        let mut last_percent = 0u32;
        loop {
            match child.try_wait() {
                Ok(Some(status)) => {
                    if status.success() && dest_path.exists() {
                        let final_size = dest_path.metadata().map(|m| m.len()).unwrap_or(0);
                        if final_size > 0 {
                            let _ = app_handle.emit(
                                "update://progress",
                                UpdateProgressPayload {
                                    percent: 100,
                                    received_bytes: final_size,
                                    total_bytes: final_size,
                                },
                            );
                            let _ = app_handle.emit(
                                "update://complete",
                                dest_path.to_string_lossy().to_string(),
                            );

                            // Auto-launch the downloaded installer
                            #[cfg(target_os = "windows")]
                            {
                                use windows::core::HSTRING;
                                use windows::Win32::UI::Shell::ShellExecuteW;
                                use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

                                let path_str = dest_path.to_string_lossy().to_string();
                                let path_h = HSTRING::from(path_str);
                                unsafe {
                                    let _ = ShellExecuteW(
                                        None,
                                        windows::core::w!("open"),
                                        &path_h,
                                        None,
                                        None,
                                        SW_SHOWNORMAL,
                                    );
                                }
                            }
                        } else {
                            let _ = app_handle.emit("update://error", "Downloaded installer is empty");
                        }
                    } else {
                        let _ = app_handle.emit("update://error", "Download failed or interrupted");
                    }
                    break;
                }
                Ok(None) => {
                    let current_len = dest_path.metadata().map(|m| m.len()).unwrap_or(0);
                    let percent = if total_bytes > 0 {
                        ((current_len as f64 / total_bytes as f64) * 100.0) as u32
                    } else {
                        let ratio = current_len as f64 / assumed_total as f64;
                        (ratio.min(0.95) * 100.0) as u32
                    };
                    let percent = percent.min(99);
                    if percent != last_percent {
                        let _ = app_handle.emit(
                            "update://progress",
                            UpdateProgressPayload {
                                percent,
                                received_bytes: current_len,
                                total_bytes: if total_bytes > 0 { total_bytes } else { current_len },
                            },
                        );
                        last_percent = percent;
                    }
                    std::thread::sleep(std::time::Duration::from_millis(150));
                }
                Err(e) => {
                    let _ = app_handle.emit("update://error", format!("Error monitoring download: {}", e));
                    break;
                }
            }
        }
    });

    Ok(())
}

#[tauri::command]
fn exit_app(app_handle: AppHandle) {
    app_handle.exit(0);
}

#[tauri::command]
fn focus_window(window: WebviewWindow) {
    let _ = window.set_focus();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let window_state = Arc::new(WindowState::new());

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(window_state.clone())
        .setup({
            let state_clone = window_state.clone();
            move |app| {
                if let Some(window) = app.get_webview_window("main") {
                    if let Err(e) = setup_floe_window(&window) {
                        eprintln!("Warning: Floe window setup failed: {}", e);
                    }
                }
                start_hit_test_loop(app.handle().clone(), state_clone);
                start_gallery_watcher_loop(app.handle().clone());
                let media_state = media_manager::start_media_service(app.handle().clone());
                app.manage(media_state);
                Ok(())
            }
        })
        .invoke_handler(tauri::generate_handler![
            set_click_through,
            set_floe_state,
            update_interactive_rects,
            focus_window,
            get_available_monitors,
            set_active_monitor,
            save_camera_photo,
            open_photo_folder,
            open_photo,
            get_camera_photos,
            delete_camera_photo,
            add_files_to_tray,
            get_tray_files,
            delete_tray_file,
            clear_tray_files,
            save_web_base64_to_tray,
            download_url_to_tray,
            media_manager::get_current_media,
            media_manager::media_toggle_play,
            media_manager::media_next,
            media_manager::media_prev,
            media_manager::media_seek,
            db::db_get_agenda,
            db::db_save_agenda_item,
            db::db_delete_agenda_item,
            db::db_set_agenda_status,
            db::db_get_sheets,
            db::db_save_sheets,
            open_external_url,
            start_update_download,
            exit_app
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}


