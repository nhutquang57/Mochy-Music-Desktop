use crate::downloads::DownloadedSong;
use crate::state::{AppState, LocalTrackView};
use crate::youtube::models::SongItem;
use tauri::{AppHandle, State};

#[tauri::command]
pub async fn local_tracks(state: State<'_, AppState>) -> Result<Vec<LocalTrackView>, String> {
    Ok(state
        .local
        .all()
        .await
        .into_iter()
        .map(|t| LocalTrackView {
            song: t.song(),
            quality: t.quality(),
            bytes: t.bytes,
            path: t.path,
        })
        .collect())
}

#[tauri::command]
pub async fn local_rescan(state: State<'_, AppState>) -> Result<usize, String> {
    let folders = state.library.get_settings().await.shared_folders;
    Ok(state.local.rescan(folders).await)
}

#[tauri::command]
pub async fn downloads_list(state: State<'_, AppState>) -> Result<Vec<DownloadedSong>, String> {
    Ok(state.downloads.list().await)
}

#[tauri::command]
pub async fn download_song(
    app: AppHandle,
    state: State<'_, AppState>,
    song: SongItem,
    quality: Option<String>,
) -> Result<DownloadedSong, String> {
    state
        .downloads
        .download(&app, &state.innertube, song, quality.as_deref())
        .await
}

#[tauri::command]
pub async fn download_remove(state: State<'_, AppState>, song_id: String) -> Result<bool, String> {
    Ok(state.downloads.remove(&song_id).await)
}

#[tauri::command]
pub async fn download_bytes(state: State<'_, AppState>) -> Result<u64, String> {
    Ok(state.downloads.total_bytes().await)
}
