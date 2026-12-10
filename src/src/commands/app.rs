use crate::animated_art::{self, AnimatedCoverInfo};
use crate::library::{AppSettings, LibrarySnapshot};
use crate::palette::{self, Palette};
use crate::state::{AppState, InitData, StorageStatsView};
use crate::youtube::models::SongItem;
use base64::Engine as _;
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

fn first_name() -> String {
    whoami::realname()
        .ok()
        .and_then(|name| name.split_whitespace().next().map(str::to_string))
        .unwrap_or_default()
}

fn small_cover(url: &str) -> String {
    if url.contains("googleusercontent.com") || url.contains("ggpht.com") {
        if let Some(pos) = url.rfind('=') {
            return format!("{}=w96-h96-l90-rj", &url[..pos]);
        }
    }
    url.to_string()
}

#[tauri::command]
pub async fn app_init(state: State<'_, AppState>) -> Result<InitData, String> {
    let proxy_port = state.innertube.get_proxy_port().await;
    let settings = state.library.get_settings().await;
    let providers = settings.provider_metas();
    let library = state.library.snapshot().await;
    let session = state.library.get_session().await;
    let it = state.innertube.clone();
    tokio::spawn(async move {
        it.ensure_visitor_data().await;
    });
    state.link.window_shown();
    Ok(InitData {
        proxy_port,
        platform: std::env::consts::OS.to_string(),
        settings,
        providers,
        library,
        session,
        device_id: state.link.id().to_string(),
        device_name: state.link.name().await,
        user_name: first_name(),
    })
}

#[tauri::command]
pub async fn storage_stats(state: State<'_, AppState>) -> Result<StorageStatsView, String> {
    let local_all = state.local.all().await;
    let local_audio_bytes: u64 = local_all.iter().map(|t| t.bytes).sum();
    Ok(StorageStatsView {
        data_dir: state.library.data_dir().to_string_lossy().into_owned(),
        library_bytes: state.library.store_size_bytes().await,
        local_track_count: local_all.len(),
        local_audio_bytes,
        stream_cache_count: state.innertube.stream_cache_len().await,
        lyrics_cache_count: state.lyrics.cache_len().await,
        palette_cache_count: state.palettes.len(),
    })
}

#[tauri::command]
pub async fn clear_app_caches(state: State<'_, AppState>) -> Result<usize, String> {
    let a = state.innertube.clear_stream_cache().await;
    let b = state.lyrics.clear_cache().await;
    let c = state.palettes.clear();
    Ok(a + b + c)
}

#[tauri::command]
pub async fn pick_local_folder(app: AppHandle) -> Result<Option<String>, String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog().file().pick_folder(move |folder| {
        let _ = tx.send(
            folder
                .and_then(|f| f.into_path().ok())
                .map(|p| p.to_string_lossy().into_owned()),
        );
    });
    rx.await.map_err(|_| "Folder picker canceled".to_string())
}

#[tauri::command]
pub async fn export_user_data(app: AppHandle, state: State<'_, AppState>) -> Result<bool, String> {
    let json = state.library.export_json().await?;
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .set_file_name("mochy-backup.json")
        .add_filter("JSON", &["json"])
        .save_file(move |file| {
            let _ = tx.send(file.and_then(|f| f.into_path().ok()));
        });
    let Some(path) = rx.await.ok().flatten() else {
        return Ok(false);
    };
    tokio::task::spawn_blocking(move || std::fs::write(path, json))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())?;
    Ok(true)
}

#[tauri::command]
pub async fn import_user_data(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<(AppSettings, LibrarySnapshot)>, String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .add_filter("JSON", &["json"])
        .pick_file(move |file| {
            let _ = tx.send(file.and_then(|f| f.into_path().ok()));
        });
    let Some(path) = rx.await.ok().flatten() else {
        return Ok(None);
    };
    let raw = tokio::task::spawn_blocking(move || std::fs::read_to_string(path))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())?;
    let snap = state.library.import_json(&raw).await?;
    let settings = state.library.get_settings().await;
    Ok(Some((settings, snap)))
}

#[tauri::command]
pub async fn cover_palette(
    state: State<'_, AppState>,
    url: String,
) -> Result<Option<Palette>, String> {
    if url.is_empty() {
        return Ok(None);
    }
    if let Some(hit) = state.palettes.get(&url) {
        return Ok(Some(hit));
    }
    let bytes: Option<Vec<u8>> = if let Some(id) = url.strip_prefix("local-art:") {
        state.local.art(id).await.map(|(b, _)| b)
    } else if let Some(rest) = url.strip_prefix("link-art:") {
        let (device, file) = rest.split_once(':').unwrap_or((rest, ""));
        match state.link.file_url(device, &format!("/art/{}", file)).await {
            Some(u) => match state.link.stream_client().get(u).send().await {
                Ok(r) => r.bytes().await.ok().map(|b| b.to_vec()),
                Err(_) => None,
            },
            None => None,
        }
    } else {
        match state.innertube.http.get(small_cover(&url)).send().await {
            Ok(r) => r.bytes().await.ok().map(|b| b.to_vec()),
            Err(_) => None,
        }
    };
    let Some(bytes) = bytes else {
        return Ok(None);
    };
    let palette = tokio::task::spawn_blocking(move || palette::from_bytes(&bytes))
        .await
        .ok()
        .flatten();
    if let Some(p) = &palette {
        state.palettes.put(url, p.clone());
    }
    Ok(palette)
}

#[tauri::command]
pub async fn animated_cover(
    state: State<'_, AppState>,
    song: SongItem,
) -> Result<Option<AnimatedCoverInfo>, String> {
    let data_dir = state.library.data_dir();
    Ok(animated_art::resolve_song_animated_cover(&state.innertube.http, &data_dir, &song).await)
}

#[tauri::command]
pub async fn save_png_data_url(
    app: AppHandle,
    default_name: String,
    data_url: String,
) -> Result<bool, String> {
    let b64 = data_url
        .split_once(',')
        .map(|(_, b)| b)
        .unwrap_or(&data_url);
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(b64)
        .map_err(|e| e.to_string())?;
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .set_file_name(&default_name)
        .add_filter("PNG Image", &["png"])
        .save_file(move |file| {
            let _ = tx.send(file.and_then(|f| f.into_path().ok()));
        });
    let Some(path) = rx.await.ok().flatten() else {
        return Ok(false);
    };
    tokio::task::spawn_blocking(move || std::fs::write(path, bytes))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())?;
    Ok(true)
}
