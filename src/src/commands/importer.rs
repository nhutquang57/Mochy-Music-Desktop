use crate::importer::{self, ImportResult};
use crate::state::AppState;
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

#[tauri::command]
pub async fn import_playlist_url(
    state: State<'_, AppState>,
    url: String,
) -> Result<ImportResult, String> {
    importer::import_from_url(&state.innertube, &url).await
}

#[tauri::command]
pub async fn import_playlist_text(
    state: State<'_, AppState>,
    playlist_name: String,
    text: String,
) -> Result<ImportResult, String> {
    importer::import_from_text(&state.innertube, playlist_name, &text).await
}

#[tauri::command]
pub async fn import_playlist_file(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<ImportResult>, String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .add_filter("Playlist files", &["csv", "m3u", "m3u8", "txt"])
        .pick_file(move |file| {
            let _ = tx.send(file.and_then(|f| f.into_path().ok()));
        });
    let Some(path) = rx.await.ok().flatten() else {
        return Ok(None);
    };
    let name = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Imported Playlist")
        .to_string();
    let raw = tokio::task::spawn_blocking(move || std::fs::read_to_string(&path))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())?;
    let res = importer::import_from_text(&state.innertube, name, &raw).await?;
    Ok(Some(res))
}
