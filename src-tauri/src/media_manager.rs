use serde::{Deserialize, Serialize};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, State};
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSessionManager,
    GlobalSystemMediaTransportControlsSessionMediaProperties,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus,
};
use windows::Storage::Streams::DataReader;

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct MediaPayload {
    pub has_media: bool,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub platform: String,
    pub is_playing: bool,
    pub position: u64,
    pub duration: u64,
    pub cover_url: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct MediaProgressPayload {
    pub position: u64,
    pub duration: u64,
}

pub enum MediaCommand {
    TogglePlay,
    Next,
    Prev,
    Seek(u64),
}

pub struct MediaState {
    pub latest: Arc<Mutex<MediaPayload>>,
    pub cmd_sender: tokio::sync::mpsc::UnboundedSender<MediaCommand>,
    pub seek_guard: Arc<Mutex<Option<(std::time::Instant, u64)>>>,
}

#[derive(Clone, Default, PartialEq)]
struct CachedMetadata {
    app_id: String,
    raw_title: String,
    raw_artist: String,
    album: String,
    platform: String,
    clean_title: String,
    clean_artist: String,
    cover_url: Option<String>,
}

pub fn classify_platform(
    app_id: &str,
    title: &str,
    artist: &str,
    album: &str,
) -> (&'static str, String, String) {
    let app_lower = app_id.to_lowercase();
    let title_lower = title.to_lowercase();
    let artist_lower = artist.to_lowercase();
    let album_lower = album.to_lowercase();

    // 1. Spotify
    if app_lower.contains("spotify") {
        return ("spotify", title.to_string(), artist.to_string());
    }

    // 2. Apple Music
    if app_lower.contains("applemusic")
        || app_lower.contains("apple")
        || title_lower.contains("apple music")
    {
        let clean = title
            .replace(" - Apple Music", "")
            .replace(" – Apple Music", "");
        return ("apple_music", clean, artist.to_string());
    }

    // 3. YouTube
    if title_lower.contains("youtube") || album_lower.contains("youtube") {
        let clean = title
            .replace(" - YouTube", "")
            .replace(" – YouTube", "")
            .replace(" | YouTube", "");

        let mut final_artist = artist.to_string();
        let mut final_title = clean;
        if final_artist.is_empty() || final_artist.eq_ignore_ascii_case("youtube") {
            if let Some((a, t)) = final_title.split_once(" - ") {
                final_artist = a.trim().to_string();
                final_title = t.trim().to_string();
            } else if let Some((a, t)) = final_title.split_once(" – ") {
                final_artist = a.trim().to_string();
                final_title = t.trim().to_string();
            }
        }
        return ("youtube", final_title, final_artist);
    }

    // 4. SoundCloud
    if title_lower.contains("soundcloud") || album_lower.contains("soundcloud") {
        let clean = title
            .replace(" | Listen online for free on SoundCloud", "")
            .replace(" | Free Listening on SoundCloud", "")
            .replace(" | Stream on SoundCloud", "")
            .replace(" on SoundCloud", "")
            .replace(" - SoundCloud", "")
            .replace(" – SoundCloud", "");
        return ("soundcloud", clean, artist.to_string());
    }

    // 5. TikTok
    if title_lower.contains("tiktok")
        || artist_lower.contains("tiktok")
        || album_lower.contains("tiktok")
    {
        let clean = title
            .replace(" | TikTok", "")
            .replace(" - TikTok", "")
            .replace(" on TikTok", "");
        return ("tiktok", clean, artist.to_string());
    }

    ("other", title.to_string(), artist.to_string())
}

async fn fetch_cover_art(
    props: &GlobalSystemMediaTransportControlsSessionMediaProperties,
) -> Option<String> {
    let stream_op = {
        let thumb_ref = props.Thumbnail().ok()?;
        thumb_ref.OpenReadAsync().ok()?
    };
    let stream = tokio::time::timeout(Duration::from_millis(300), stream_op)
        .await
        .ok()?
        .ok()?;
    let size = stream.Size().ok()?;
    if size == 0 || size > 12 * 1024 * 1024 {
        return None;
    }
    let reader = DataReader::CreateDataReader(&stream).ok()?;
    let load_op = reader.LoadAsync(size as u32).ok()?;
    tokio::time::timeout(Duration::from_millis(300), load_op)
        .await
        .ok()?
        .ok()?;
    let mut buffer = vec![0u8; size as usize];
    reader.ReadBytes(&mut buffer).ok()?;
    let b64 = crate::encode_base64(&buffer);
    let mime = if buffer.starts_with(&[0x89, b'P', b'N', b'G']) {
        "image/png"
    } else if buffer.starts_with(&[0xFF, 0xD8]) {
        "image/jpeg"
    } else {
        "image/jpeg"
    };
    Some(format!("data:{};base64,{}", mime, b64))
}

#[tauri::command]
pub fn get_current_media(state: State<'_, Arc<MediaState>>) -> MediaPayload {
    state.latest.lock().unwrap().clone()
}

#[tauri::command]
pub fn media_toggle_play(state: State<'_, Arc<MediaState>>) -> Result<(), String> {
    state
        .cmd_sender
        .send(MediaCommand::TogglePlay)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn media_next(state: State<'_, Arc<MediaState>>) -> Result<(), String> {
    state
        .cmd_sender
        .send(MediaCommand::Next)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn media_prev(state: State<'_, Arc<MediaState>>) -> Result<(), String> {
    state
        .cmd_sender
        .send(MediaCommand::Prev)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn media_seek(seconds: u64, state: State<'_, Arc<MediaState>>) -> Result<(), String> {
    *state.seek_guard.lock().unwrap() = Some((std::time::Instant::now(), seconds));
    state
        .cmd_sender
        .send(MediaCommand::Seek(seconds))
        .map_err(|e| e.to_string())
}

pub fn start_media_service(app_handle: AppHandle) -> Arc<MediaState> {
    let latest = Arc::new(Mutex::new(MediaPayload::default()));
    let seek_guard = Arc::new(Mutex::new(None::<(std::time::Instant, u64)>));
    let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel::<MediaCommand>();

    let media_state = Arc::new(MediaState {
        latest: latest.clone(),
        cmd_sender: tx,
        seek_guard: seek_guard.clone(),
    });

    let seek_guard_clone = seek_guard.clone();
    std::thread::Builder::new()
        .name("floe_media_service".into())
        .spawn(move || {
            let rt = match tokio::runtime::Builder::new_current_thread()
                .enable_time()
                .build()
            {
                Ok(r) => r,
                Err(_) => return,
            };

            rt.block_on(async move {
        let mut session_manager: Option<GlobalSystemMediaTransportControlsSessionManager> = None;
        let mut cached_meta = CachedMetadata::default();
        let mut last_payload = MediaPayload::default();
        let mut last_emitted_pos = 0u64;
        let mut ticker = 0u32;

        loop {
            // 1. Maintain connection to GSMTC session manager without spamming RequestAsync
            if session_manager.is_none() {
                if let Ok(op) = GlobalSystemMediaTransportControlsSessionManager::RequestAsync() {
                    if let Ok(Ok(mgr)) = tokio::time::timeout(Duration::from_millis(800), op).await {
                        session_manager = Some(mgr);
                    }
                }
            }

            // 2. Fetch current session (fast in-memory reference)
            let session = session_manager.as_ref().and_then(|m| m.GetCurrentSession().ok());

            // 3. Process any queued media commands
            let mut force_meta_refresh = false;
            while let Ok(cmd) = rx.try_recv() {
                match cmd {
                    MediaCommand::TogglePlay => {
                        if let Some(ref s) = session {
                            if let Ok(op) = s.TryTogglePlayPauseAsync() {
                                let _ = tokio::time::timeout(Duration::from_millis(300), op).await;
                            }
                        }
                    }
                    MediaCommand::Next => {
                        if let Some(ref s) = session {
                            if let Ok(op) = s.TrySkipNextAsync() {
                                let _ = tokio::time::timeout(Duration::from_millis(300), op).await;
                            }
                        }
                        force_meta_refresh = true;
                    }
                    MediaCommand::Prev => {
                        if let Some(ref s) = session {
                            if let Ok(op) = s.TrySkipPreviousAsync() {
                                let _ = tokio::time::timeout(Duration::from_millis(300), op).await;
                            }
                        }
                        force_meta_refresh = true;
                    }
                    MediaCommand::Seek(seconds) => {
                        if let Some(ref s) = session {
                            let ticks = (seconds as i64) * 10_000_000;
                            if let Ok(op) = s.TryChangePlaybackPositionAsync(ticks) {
                                let _ = tokio::time::timeout(Duration::from_millis(300), op).await;
                            }
                        }
                    }
                }
            }

            // 4. If no active session, clear media state if previously active
            let session = match session {
                Some(s) => s,
                None => {
                    cached_meta = CachedMetadata::default();
                    if last_payload.has_media {
                        let empty = MediaPayload::default();
                        {
                            let mut lock = latest.lock().unwrap();
                            *lock = empty.clone();
                        }
                        let _ = app_handle.emit("media://changed", empty.clone());
                        last_payload = empty;
                    }
                    tokio::time::sleep(Duration::from_millis(500)).await;
                    continue;
                }
            };

            // 5. App Id (fast in-memory HSTRING getter)
            let app_id = session
                .SourceAppUserModelId()
                .map(|s| s.to_string())
                .unwrap_or_default();

            // 6. Check if seeking is active
            let is_seeking = {
                let guard = seek_guard_clone.lock().unwrap();
                if let Some((seek_time, _)) = *guard {
                    seek_time.elapsed() < Duration::from_millis(1500)
                } else {
                    false
                }
            };

            // 7. Check if metadata should be queried/refreshed
            // CRITICAL: NEVER query TryGetMediaPropertiesAsync while Chrome is seeking/buffering!
            ticker = ticker.wrapping_add(1);
            let should_query_meta = !is_seeking
                && (force_meta_refresh
                    || cached_meta.clean_title.is_empty()
                    || cached_meta.app_id != app_id
                    || ticker % 16 == 0); // Heartbeat every ~4s

            if should_query_meta {
                if let Ok(p_op) = session.TryGetMediaPropertiesAsync() {
                    if let Ok(Ok(props)) = tokio::time::timeout(Duration::from_millis(250), p_op).await {
                        let raw_title = props.Title().map(|s| s.to_string()).unwrap_or_default();
                        let raw_artist = props.Artist().map(|s| s.to_string()).unwrap_or_default();
                        let album = props.AlbumTitle().map(|s| s.to_string()).unwrap_or_default();

                        if !raw_title.is_empty() || !raw_artist.is_empty() {
                            let (platform, clean_title, clean_artist) =
                                classify_platform(&app_id, &raw_title, &raw_artist, &album);

                            let track_changed = clean_title != cached_meta.clean_title
                                || clean_artist != cached_meta.clean_artist
                                || app_id != cached_meta.app_id;

                            let cover_url = if track_changed || cached_meta.cover_url.is_none() {
                                fetch_cover_art(&props).await
                            } else {
                                cached_meta.cover_url.clone()
                            };

                            cached_meta = CachedMetadata {
                                app_id: app_id.clone(),
                                raw_title,
                                raw_artist,
                                album,
                                platform: platform.to_string(),
                                clean_title,
                                clean_artist,
                                cover_url,
                            };
                        }
                    }
                }
            }

            // 8. Playback status (Synchronous, 0ms, in-memory)
            let (is_playing, is_inactive) = if let Ok(playback) = session.GetPlaybackInfo() {
                if let Ok(status) = playback.PlaybackStatus() {
                    let playing = status == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing;
                    let inactive = status == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Closed
                        || status == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Stopped;
                    (playing, inactive)
                } else {
                    (false, false)
                }
            } else {
                (false, false)
            };

            if is_inactive {
                cached_meta = CachedMetadata::default();
                if last_payload.has_media {
                    let empty = MediaPayload::default();
                    {
                        let mut lock = latest.lock().unwrap();
                        *lock = empty.clone();
                    }
                    let _ = app_handle.emit("media://changed", empty.clone());
                    last_payload = empty;
                }
                tokio::time::sleep(Duration::from_millis(500)).await;
                continue;
            }

            // 9. Timeline properties (Synchronous, 0ms, in-memory)
            let (position, duration) = if let Ok(timeline) = session.GetTimelineProperties() {
                let raw_pos = timeline
                    .Position()
                    .map(|t| (t.Duration / 10_000_000).max(0) as u64)
                    .unwrap_or(0);
                let dur = timeline
                    .EndTime()
                    .map(|t| (t.Duration / 10_000_000).max(0) as u64)
                    .unwrap_or(0);

                let pos = if is_playing {
                    if let Ok(last_updated) = timeline.LastUpdatedTime() {
                        let sys_time = std::time::SystemTime::now();
                        if let Ok(since_epoch) = sys_time.duration_since(std::time::UNIX_EPOCH) {
                            let now_ticks = (since_epoch.as_nanos() / 100) as i64 + 116_444_736_000_000_000i64;
                            if last_updated.UniversalTime > 116_444_736_000_000_000i64
                                && now_ticks >= last_updated.UniversalTime
                            {
                                let elapsed_ticks = now_ticks - last_updated.UniversalTime;
                                let elapsed_secs = (elapsed_ticks / 10_000_000) as u64;
                                let calculated = raw_pos + elapsed_secs;
                                if dur > 0 { calculated.min(dur) } else { calculated }
                            } else {
                                raw_pos
                            }
                        } else {
                            raw_pos
                        }
                    } else {
                        raw_pos
                    }
                } else {
                    raw_pos
                };

                (pos, dur)
            } else {
                (0, 0)
            };

            // 10. Apply seek guard to protect recent user seek from stale GSMTC latency
            let mut final_position = position;
            {
                let mut guard = seek_guard_clone.lock().unwrap();
                if let Some((seek_time, target_sec)) = *guard {
                    let elapsed = seek_time.elapsed();
                    if elapsed < Duration::from_millis(1500) {
                        let sim = target_sec + if is_playing { elapsed.as_secs() } else { 0 };
                        final_position = if duration > 0 { sim.min(duration) } else { sim };
                    } else {
                        *guard = None;
                    }
                }
            }

            // 11. Construct payload
            let current = if !cached_meta.clean_title.is_empty() || !cached_meta.clean_artist.is_empty() {
                MediaPayload {
                    has_media: true,
                    title: cached_meta.clean_title.clone(),
                    artist: cached_meta.clean_artist.clone(),
                    album: cached_meta.album.clone(),
                    platform: cached_meta.platform.clone(),
                    is_playing,
                    position: final_position,
                    duration,
                    cover_url: cached_meta.cover_url.clone(),
                }
            } else {
                MediaPayload::default()
            };

            {
                let mut lock = latest.lock().unwrap();
                *lock = current.clone();
            }

            // 12. Emit events to frontend
            let metadata_changed = current.has_media != last_payload.has_media
                || current.title != last_payload.title
                || current.artist != last_payload.artist
                || current.platform != last_payload.platform
                || current.is_playing != last_payload.is_playing
                || (current.cover_url != last_payload.cover_url);

            if metadata_changed {
                let _ = app_handle.emit("media://changed", current.clone());
                last_payload = current.clone();
                last_emitted_pos = current.position;
            } else if current.has_media {
                let pos_changed = current.position != last_emitted_pos;
                if pos_changed || (current.is_playing && ticker % 4 == 0) {
                    let progress = MediaProgressPayload {
                        position: current.position,
                        duration: current.duration,
                    };
                    let _ = app_handle.emit("media://progress", progress);
                    last_emitted_pos = current.position;
                }
            }

            tokio::time::sleep(Duration::from_millis(250)).await;
        }
            });
        })
        .expect("Failed to spawn floe_media_service thread");

    media_state
}
