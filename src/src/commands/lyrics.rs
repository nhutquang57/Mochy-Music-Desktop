use crate::lyrics::models::{Lyrics, LyricsCandidate, LyricsOutcome, LyricsProvider, LyricsQuery};
use crate::lyrics::parser::LyricsParser;
use crate::lyrics::romanize;
use crate::state::AppState;
use crate::youtube::models::SongItem;
use tauri::State;

fn providers_for(song: &SongItem, enabled: Vec<LyricsProvider>) -> Vec<LyricsProvider> {
    if song.source.is_none() {
        return enabled;
    }
    enabled
        .into_iter()
        .filter(|p| {
            !matches!(
                p,
                LyricsProvider::YouTubeSubtitle
                    | LyricsProvider::YouTubeMusic
                    | LyricsProvider::YouTubeCaptions
            )
        })
        .collect()
}

#[tauri::command]
pub async fn lyrics_get(
    state: State<'_, AppState>,
    song: SongItem,
    duration: Option<i64>,
    lyrics_browse_id: Option<String>,
) -> Result<LyricsOutcome, String> {
    if song.source.as_deref() == Some("local") {
        if let Some(raw) = state.local.sidecar_lyrics(&song.id).await {
            if let Some(mut lyrics) = LyricsParser::parse(&raw, LyricsProvider::LrcLib) {
                lyrics.provider_name = "Lyrics file".into();
                romanize::populate_romanisation(&mut lyrics).await;
                return Ok(LyricsOutcome {
                    best: Some(lyrics),
                    candidates: Vec::new(),
                });
            }
        }
    }
    let settings = state.library.get_settings().await;
    let enabled = providers_for(&song, settings.ordered_enabled_providers());
    let query = LyricsQuery::from_song(&song, duration, lyrics_browse_id);
    let mut outcome = state.lyrics.lyrics(query, &enabled).await;
    if let Some(ref mut best) = outcome.best {
        romanize::populate_romanisation(best).await;
    }
    Ok(outcome)
}

#[tauri::command]
pub async fn lyrics_all_candidates(
    state: State<'_, AppState>,
    song: SongItem,
    duration: Option<i64>,
    lyrics_browse_id: Option<String>,
) -> Result<Vec<LyricsCandidate>, String> {
    let settings = state.library.get_settings().await;
    let enabled = providers_for(&song, settings.ordered_enabled_providers());
    let query = LyricsQuery::from_song(&song, duration, lyrics_browse_id);
    Ok(state.lyrics.all_candidates(query, &enabled).await)
}

#[tauri::command]
pub async fn lyrics_choose(
    state: State<'_, AppState>,
    video_id: String,
    mut lyrics: Lyrics,
) -> Result<Lyrics, String> {
    romanize::populate_romanisation(&mut lyrics).await;
    state.lyrics.choose(lyrics.clone(), &video_id).await;
    Ok(lyrics)
}

#[tauri::command]
pub async fn lyrics_forget(state: State<'_, AppState>, video_id: String) -> Result<(), String> {
    state.lyrics.forget(&video_id).await;
    Ok(())
}

#[tauri::command]
pub async fn lyrics_get_offset(state: State<'_, AppState>, song_id: String) -> Result<i64, String> {
    Ok(state.library.get_lyrics_offset(&song_id).await)
}

#[tauri::command]
pub async fn lyrics_set_offset(
    state: State<'_, AppState>,
    song_id: String,
    offset_ms: i64,
) -> Result<i64, String> {
    Ok(state.library.set_lyrics_offset(song_id, offset_ms).await)
}

#[tauri::command]
pub async fn lyrics_translate(
    state: State<'_, AppState>,
    song_id: String,
    lines: Vec<String>,
    target_lang: String,
) -> Result<Vec<String>, String> {
    state
        .integrations
        .translate_lyrics_lines(&song_id, lines, &target_lang)
        .await
}
