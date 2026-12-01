use super::ImportResult;
use crate::youtube::innertube::InnerTube;
use crate::youtube::models::WatchEndpoint;

pub(super) async fn import_youtube_playlist(
    innertube: &InnerTube,
    list_id: &str,
) -> Result<ImportResult, String> {
    let clean_id = list_id.strip_prefix("VL").unwrap_or(list_id);

    if let Ok(page) = innertube.playlist(clean_id).await {
        let mut songs = page.songs;
        let mut cont = page.continuation;

        for _ in 0..2 {
            let Some(tok) = cont.take() else { break };
            if songs.len() >= 200 {
                break;
            }
            if let Ok((more, next_tok)) = innertube.playlist_continuation(&tok).await {
                if more.is_empty() {
                    break;
                }
                songs.extend(more);
                cont = next_tok;
            } else {
                break;
            }
        }

        if !songs.is_empty() {
            return Ok(ImportResult {
                playlist_name: page.playlist.title,
                source_kind: "YouTube Music".to_string(),
                total_requested: songs.len(),
                matched: songs,
                failed_queries: Vec::new(),
            });
        }
    }

    if let Ok(next_res) = innertube
        .next(
            WatchEndpoint {
                video_id: None,
                playlist_id: Some(clean_id.to_string()),
                params: None,
                index: None,
            },
            None,
        )
        .await
    {
        let mut songs = next_res.items;
        let title = songs
            .first()
            .map(|s| format!("{} Mix", s.title))
            .unwrap_or_else(|| "YouTube Music Playlist".to_string());
        let mut cont = next_res.continuation;
        for _ in 0..2 {
            let Some(tok) = cont.take() else { break };
            if songs.len() >= 150 {
                break;
            }
            if let Ok(more) = innertube
                .next(
                    WatchEndpoint {
                        video_id: None,
                        playlist_id: Some(clean_id.to_string()),
                        params: None,
                        index: None,
                    },
                    Some(tok),
                )
                .await
            {
                if more.items.is_empty() {
                    break;
                }
                songs.extend(more.items);
                cont = more.continuation;
            } else {
                break;
            }
        }
        if !songs.is_empty() {
            return Ok(ImportResult {
                playlist_name: title,
                source_kind: "YouTube Music".to_string(),
                total_requested: songs.len(),
                matched: songs,
                failed_queries: Vec::new(),
            });
        }
    }

    Err("Could not read this YouTube playlist. Make sure it is Public or Unlisted (or sign in to YouTube Music for private playlists).".into())
}

pub(super) fn extract_query_param(url_str: &str, key: &str) -> Option<String> {
    let parsed = url::Url::parse(url_str).ok()?;
    for (k, v) in parsed.query_pairs() {
        if k == key && !v.is_empty() {
            return Some(v.into_owned());
        }
    }
    None
}

pub(super) fn extract_youtube_video_id(url_str: &str) -> Option<String> {
    if let Some(v) = extract_query_param(url_str, "v") {
        return Some(v);
    }
    let parsed = url::Url::parse(url_str).ok()?;
    if parsed
        .host_str()
        .map(|h| h.contains("youtu.be"))
        .unwrap_or(false)
    {
        let seg = parsed.path().trim_matches('/').split('/').next().unwrap_or("");
        if !seg.is_empty() {
            return Some(seg.to_string());
        }
    }
    None
}
