use crate::integrations::SongAboutInfo;
use crate::library::{
    AppSettings, LibrarySnapshot, LocalPlaylist, PlayerSession, ProviderMeta, SongEdit, StatsReport,
};
use crate::state::AppState;
use crate::youtube::models::{SongItem, YTItem};
use futures_util::StreamExt;
use tauri::State;

#[tauri::command]
pub async fn lib_snapshot(state: State<'_, AppState>) -> Result<LibrarySnapshot, String> {
    Ok(state.library.snapshot().await)
}

#[tauri::command]
pub async fn lib_toggle_like(
    state: State<'_, AppState>,
    song: SongItem,
) -> Result<LibrarySnapshot, String> {
    state.library.toggle_like(song).await;
    Ok(state.library.snapshot().await)
}

#[tauri::command]
pub async fn lib_record_play(
    state: State<'_, AppState>,
    song: SongItem,
) -> Result<LibrarySnapshot, String> {
    state.library.record_play(song).await;
    Ok(state.library.snapshot().await)
}

#[tauri::command]
pub async fn lib_create_playlist(
    state: State<'_, AppState>,
    name: String,
) -> Result<(LocalPlaylist, LibrarySnapshot), String> {
    let playlist = state.library.create_playlist(name).await;
    let snap = state.library.snapshot().await;
    Ok((playlist, snap))
}

#[tauri::command]
pub async fn lib_rename_playlist(
    state: State<'_, AppState>,
    id: String,
    name: String,
) -> Result<LibrarySnapshot, String> {
    state.library.rename_playlist(&id, name).await;
    Ok(state.library.snapshot().await)
}

#[tauri::command]
pub async fn lib_toggle_pin(
    state: State<'_, AppState>,
    id: String,
) -> Result<LibrarySnapshot, String> {
    state.library.toggle_pin(&id).await;
    Ok(state.library.snapshot().await)
}

#[tauri::command]
pub async fn lib_delete_playlist(
    state: State<'_, AppState>,
    id: String,
) -> Result<LibrarySnapshot, String> {
    state.library.delete_playlist(&id).await;
    Ok(state.library.snapshot().await)
}

#[tauri::command]
pub async fn lib_add_to_playlist(
    state: State<'_, AppState>,
    song: SongItem,
    playlist_id: String,
) -> Result<LibrarySnapshot, String> {
    state.library.add_to_playlist(song, &playlist_id).await;
    Ok(state.library.snapshot().await)
}

#[tauri::command]
pub async fn lib_add_songs_to_playlist(
    state: State<'_, AppState>,
    songs: Vec<SongItem>,
    playlist_id: String,
) -> Result<LibrarySnapshot, String> {
    state.library.add_songs_to_playlist(songs, &playlist_id).await;
    Ok(state.library.snapshot().await)
}

#[tauri::command]
pub async fn lib_remove_from_playlist(
    state: State<'_, AppState>,
    song_id: String,
    playlist_id: String,
) -> Result<LibrarySnapshot, String> {
    state
        .library
        .remove_from_playlist(&song_id, &playlist_id)
        .await;
    Ok(state.library.snapshot().await)
}

#[tauri::command]
pub async fn lib_clear_history(state: State<'_, AppState>) -> Result<LibrarySnapshot, String> {
    state.library.clear_history().await;
    Ok(state.library.snapshot().await)
}

#[tauri::command]
pub async fn lib_songs_by_ids(
    state: State<'_, AppState>,
    ids: Vec<String>,
) -> Result<Vec<SongItem>, String> {
    Ok(state.library.songs_by_ids(&ids).await)
}

#[tauri::command]
pub async fn lib_save_session(
    state: State<'_, AppState>,
    session: PlayerSession,
) -> Result<(), String> {
    state.library.save_session(session).await;
    Ok(())
}

#[tauri::command]
pub async fn settings_update(
    state: State<'_, AppState>,
    settings: AppSettings,
) -> Result<(AppSettings, Vec<ProviderMeta>), String> {
    let before = state.library.get_settings().await;
    let updated = state.library.update_settings(settings).await;
    if before.shared_folders != updated.shared_folders {
        let local = state.local.clone();
        let folders = updated.shared_folders.clone();
        tokio::spawn(async move {
            local.rescan(folders).await;
        });
    }
    let metas = updated.provider_metas();
    Ok((updated, metas))
}

#[tauri::command]
pub async fn song_get_edit(
    state: State<'_, AppState>,
    song_id: String,
) -> Result<Option<SongEdit>, String> {
    Ok(state.library.get_song_edit(&song_id).await)
}

#[tauri::command]
pub async fn song_save_edit(
    state: State<'_, AppState>,
    edit: SongEdit,
) -> Result<LibrarySnapshot, String> {
    state.library.save_song_edit(edit).await;
    Ok(state.library.snapshot().await)
}

#[tauri::command]
pub async fn song_about(
    state: State<'_, AppState>,
    title: String,
    artist: String,
) -> Result<SongAboutInfo, String> {
    state.integrations.fetch_song_about(&title, &artist).await
}

#[tauri::command]
pub async fn stats_report(
    state: State<'_, AppState>,
    mode: String,
    year: Option<i32>,
    month: Option<u32>,
) -> Result<StatsReport, String> {
    let mut rep = state.library.stats_report(&mode, year, month).await;
    let it = state.innertube.clone();
    let cache = state.artist_thumbs.clone();

    let resolved: Vec<(usize, Option<String>, Option<String>)> = futures_util::stream::iter(
        rep.top_artists
            .iter()
            .enumerate()
            .map(|(i, a)| (i, a.name.clone(), a.id.clone()))
            .collect::<Vec<_>>(),
    )
    .map(|(idx, name, opt_id)| {
        let it = it.clone();
        let cache = cache.clone();
        async move {
            let key = name.trim().to_lowercase();
            if let Some((cid, url)) = cache.read().await.get(&key).cloned() {
                return (idx, cid, Some(url));
            }
            if let Some(ref aid) = opt_id {
                if !aid.is_empty() {
                    if let Ok(page) = it.artist(aid).await {
                        if let Some(t) = page.artist.thumbnail.filter(|u| !u.is_empty()) {
                            let mut guard = cache.write().await;
                            if guard.len() >= 512 {
                                guard.clear();
                            }
                            guard.insert(key, (Some(aid.clone()), t.clone()));
                            return (idx, Some(aid.clone()), Some(t));
                        }
                    }
                }
            }
            let primary_name = name.split([',', '&']).next().unwrap_or(&name).trim();
            if !primary_name.is_empty() {
                if let Ok(sr) = it.search(primary_name, "artists").await {
                    if let Some(a) = sr.items.into_iter().find_map(|item| match item {
                        YTItem::Artist(a) => Some(a),
                        _ => None,
                    }) {
                        if let Some(t) = a.thumbnail.filter(|u| !u.is_empty()) {
                            let aid = if a.id.is_empty() {
                                opt_id.clone()
                            } else {
                                Some(a.id)
                            };
                            let mut guard = cache.write().await;
                            if guard.len() >= 512 {
                                guard.clear();
                            }
                            guard.insert(key, (aid.clone(), t.clone()));
                            return (idx, aid, Some(t));
                        }
                    }
                }
            }
            (idx, opt_id, None)
        }
    })
    .buffer_unordered(6)
    .collect()
    .await;

    for (idx, aid, thumb) in resolved {
        if let Some(entry) = rep.top_artists.get_mut(idx) {
            if entry.id.is_none() && aid.is_some() {
                entry.id = aid;
            }
            if let Some(t) = thumb {
                entry.thumbnail = Some(t);
            }
        }
    }

    Ok(rep)
}
