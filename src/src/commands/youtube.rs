use crate::state::{AppState, DiscoverPick};
use crate::youtube::models::*;
use std::collections::HashSet;
use tauri::State;

#[tauri::command]
pub async fn yt_home(
    state: State<'_, AppState>,
    params: Option<String>,
) -> Result<HomePage, String> {
    state.innertube.home(params.as_deref()).await
}

#[tauri::command]
pub async fn yt_home_continuation(
    state: State<'_, AppState>,
    token: String,
) -> Result<HomePage, String> {
    state.innertube.home_continuation(&token).await
}

#[tauri::command]
pub async fn yt_discover(
    state: State<'_, AppState>,
    seeds: Vec<SongItem>,
    liked_ids: Vec<String>,
    known_ids: Vec<String>,
) -> Result<Vec<DiscoverPick>, String> {
    let liked_set: HashSet<String> = liked_ids.into_iter().collect();
    let mut taken: HashSet<String> = known_ids.into_iter().collect();
    let mut handles = Vec::new();
    for seed in seeds.into_iter().filter(|s| s.source.is_none()).take(4) {
        let it = state.innertube.clone();
        handles.push(tokio::spawn(async move {
            let items = it
                .next(
                    WatchEndpoint {
                        video_id: Some(seed.id.clone()),
                        playlist_id: None,
                        params: None,
                        index: None,
                    },
                    None,
                )
                .await
                .map(|r| r.items)
                .unwrap_or_default();
            (seed, items)
        }));
    }

    let mut picks = Vec::new();
    for h in handles {
        if let Ok((seed, items)) = h.await {
            if let Some(pick) = items
                .into_iter()
                .find(|i| i.id != seed.id && !taken.contains(&i.id) && !i.thumbnail.is_empty())
            {
                taken.insert(pick.id.clone());
                let seed_liked = liked_set.contains(&seed.id);
                picks.push(DiscoverPick {
                    seed,
                    seed_liked,
                    recommendation: pick,
                });
            }
        }
    }
    Ok(picks)
}

#[tauri::command]
pub async fn yt_search_suggestions(
    state: State<'_, AppState>,
    input: String,
) -> Result<SearchSuggestions, String> {
    state.innertube.search_suggestions(&input).await
}

#[tauri::command]
pub async fn yt_search_summary(
    state: State<'_, AppState>,
    query: String,
) -> Result<SearchSummary, String> {
    state.innertube.search_summary(&query).await
}

#[tauri::command]
pub async fn yt_search(
    state: State<'_, AppState>,
    query: String,
    filter: String,
) -> Result<SearchResult, String> {
    state.innertube.search(&query, &filter).await
}

#[tauri::command]
pub async fn yt_search_continuation(
    state: State<'_, AppState>,
    token: String,
) -> Result<SearchResult, String> {
    state.innertube.search_continuation(&token).await
}

#[tauri::command]
pub async fn yt_album(state: State<'_, AppState>, browse_id: String) -> Result<AlbumPage, String> {
    state.innertube.album(&browse_id).await
}

#[tauri::command]
pub async fn yt_artist(
    state: State<'_, AppState>,
    browse_id: String,
) -> Result<ArtistPage, String> {
    state.innertube.artist(&browse_id).await
}

#[tauri::command]
pub async fn yt_playlist(
    state: State<'_, AppState>,
    playlist_id: String,
) -> Result<PlaylistPage, String> {
    state.innertube.playlist(&playlist_id).await
}

#[tauri::command]
pub async fn yt_playlist_continuation(
    state: State<'_, AppState>,
    token: String,
) -> Result<(Vec<SongItem>, Option<String>), String> {
    state.innertube.playlist_continuation(&token).await
}

#[tauri::command]
pub async fn yt_browse_section(
    state: State<'_, AppState>,
    browse_id: String,
    params: Option<String>,
) -> Result<Vec<YTItem>, String> {
    state
        .innertube
        .browse_section(&browse_id, params.as_deref())
        .await
}

#[tauri::command]
pub async fn yt_moods(state: State<'_, AppState>) -> Result<Vec<MoodSection>, String> {
    state.innertube.moods_and_genres().await
}

#[tauri::command]
pub async fn yt_next(
    state: State<'_, AppState>,
    endpoint: WatchEndpoint,
    continuation: Option<String>,
) -> Result<NextResult, String> {
    state.innertube.next(endpoint, continuation).await
}

#[tauri::command]
pub async fn yt_stream(
    state: State<'_, AppState>,
    video_id: String,
    prefer_high_quality: bool,
    quality: Option<String>,
    force_refresh: Option<bool>,
) -> Result<StreamInfo, String> {
    if force_refresh == Some(true) {
        state.innertube.invalidate_stream(&video_id).await;
    }
    state
        .innertube
        .stream_with_quality(&video_id, prefer_high_quality, quality.as_deref())
        .await
}
