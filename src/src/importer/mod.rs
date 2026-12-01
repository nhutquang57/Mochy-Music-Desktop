mod parsers;
mod youtube;

use crate::youtube::innertube::InnerTube;
use crate::youtube::models::{SongItem, WatchEndpoint, YTItem};
use futures_util::stream::{self, StreamExt};
use parsers::{parse_apple_music_html, parse_csv_row, parse_spotify_embed};
use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::sync::OnceLock;
use youtube::{extract_query_param, extract_youtube_video_id, import_youtube_playlist};

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportResult {
    pub playlist_name: String,
    pub source_kind: String,
    pub matched: Vec<SongItem>,
    pub total_requested: usize,
    pub failed_queries: Vec<String>,
}

fn normalize_url(raw: &str) -> String {
    let t = raw.trim();
    if t.starts_with("http://") || t.starts_with("https://") {
        t.to_string()
    } else {
        format!("https://{}", t)
    }
}

pub async fn import_from_url(
    innertube: &InnerTube,
    raw_url: &str,
) -> Result<ImportResult, String> {
    let raw_trimmed = raw_url.trim();
    if raw_trimmed.is_empty() {
        return Err("Please paste a playlist or track URL.".into());
    }
    let mut url_str = normalize_url(raw_trimmed);

    if url_str.contains("spotify.link") || url_str.contains("spoti.fi") {
        if let Ok(resp) = innertube
            .http
            .get(&url_str)
            .header(
                "User-Agent",
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            )
            .send()
            .await
        {
            url_str = resp.url().to_string();
        }
    }

    if url_str.contains("youtube.com") || url_str.contains("youtu.be") {
        if let Some(idx) = url_str.find("/browse/") {
            let rest = &url_str[idx + 8..];
            let browse_id = rest.split(['?', '#', '/']).next().unwrap_or("").trim();
            if browse_id.starts_with("MPREb_") || browse_id.starts_with("OLAK5uy_") {
                if let Ok(album) = innertube.album(browse_id).await {
                    if !album.songs.is_empty() {
                        return Ok(ImportResult {
                            playlist_name: album.album.title,
                            source_kind: "YouTube Music Album".to_string(),
                            total_requested: album.songs.len(),
                            matched: album.songs,
                            failed_queries: Vec::new(),
                        });
                    }
                }
            }
            if browse_id.starts_with("VL") {
                return import_youtube_playlist(innertube, browse_id).await;
            }
        }

        if let Some(list_id) = extract_query_param(&url_str, "list") {
            if list_id.starts_with("OLAK5uy_") {
                if let Ok(res) = import_youtube_playlist(innertube, &list_id).await {
                    if !res.matched.is_empty() {
                        return Ok(res);
                    }
                }
            }
            return import_youtube_playlist(innertube, &list_id).await;
        }

        if let Some(vid) = extract_youtube_video_id(&url_str) {
            let next = innertube
                .next(
                    WatchEndpoint {
                        video_id: Some(vid),
                        playlist_id: None,
                        params: None,
                        index: None,
                    },
                    None,
                )
                .await?;
            let first = next.items.into_iter().take(1).collect::<Vec<_>>();
            if first.is_empty() {
                return Err("Could not load track details for this YouTube link.".into());
            }
            return Ok(ImportResult {
                playlist_name: first
                    .first()
                    .map(|s| s.title.clone())
                    .unwrap_or_else(|| "Imported Track".into()),
                source_kind: "YouTube".to_string(),
                total_requested: 1,
                matched: first,
                failed_queries: Vec::new(),
            });
        }

        return Err("Could not detect a YouTube playlist or video ID in this URL.".into());
    }

    if url_str.contains("open.spotify.com") {
        static SPOTIFY_URL_RE: OnceLock<Regex> = OnceLock::new();
        let re = SPOTIFY_URL_RE.get_or_init(|| {
            Regex::new(
                r"open\.spotify\.com/(?:intl-[a-zA-Z-]+/)?(?:embed/)?(playlist|album|track)/([A-Za-z0-9]+)",
            )
            .unwrap()
        });
        let Some(caps) = re.captures(&url_str) else {
            return Err("Invalid Spotify link. Paste a Spotify playlist, album, or track URL.".into());
        };
        let kind = &caps[1];
        let id = &caps[2];
        let embed_url = format!("https://open.spotify.com/embed/{}/{}", kind, id);

        let html = innertube
            .http
            .get(&embed_url)
            .header(
                "User-Agent",
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
            )
            .header("Accept-Language", "en-US,en;q=0.9")
            .send()
            .await
            .map_err(|e| format!("Network error fetching Spotify: {}", e))?
            .text()
            .await
            .map_err(|e| e.to_string())?;

        let (mut name, mut queries) = parse_spotify_embed(&html);

        if queries.is_empty() && kind == "track" {
            let oembed_url = format!(
                "https://open.spotify.com/oembed?url=https://open.spotify.com/track/{}",
                id
            );
            if let Ok(resp) = innertube.http.get(&oembed_url).send().await {
                if let Ok(val) = resp.json::<Value>().await {
                    if let Some(t) = val["title"].as_str() {
                        name = t.to_string();
                        queries.push(t.to_string());
                    }
                }
            }
        }

        if queries.is_empty() {
            return Err("Could not read tracks from this Spotify URL. Make sure the playlist is Public (not Private), or export it as CSV.".into());
        }
        return match_queries(innertube, name, "Spotify", queries).await;
    }

    if url_str.contains("music.apple.com") {
        let html = innertube
            .http
            .get(&url_str)
            .header(
                "User-Agent",
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
            )
            .send()
            .await
            .map_err(|e| format!("Network error fetching Apple Music: {}", e))?
            .text()
            .await
            .map_err(|e| e.to_string())?;
        let (name, queries) = parse_apple_music_html(&html);
        if queries.is_empty() {
            return Err(
                "Could not parse tracks from this Apple Music link. Try CSV or M3U import.".into(),
            );
        }
        return match_queries(innertube, name, "Apple Music", queries).await;
    }

    Err("Unsupported URL. Paste a YouTube Music, YouTube, Spotify, or Apple Music link, or import CSV / M3U / track list.".into())
}

pub async fn import_from_text(
    innertube: &InnerTube,
    playlist_name: String,
    raw_text: &str,
) -> Result<ImportResult, String> {
    let mut queries: Vec<String> = Vec::new();
    let trimmed = raw_text.trim();

    if trimmed.starts_with("#EXTM3U") || trimmed.contains("#EXTINF:") {
        for line in trimmed.lines() {
            let l = line.trim();
            if let Some(rest) = l.strip_prefix("#EXTINF:") {
                if let Some((_, title)) = rest.split_once(',') {
                    let q = title.trim();
                    if !q.is_empty() {
                        queries.push(q.to_string());
                    }
                }
            }
        }
    } else if trimmed
        .lines()
        .next()
        .map(|h| {
            let low = h.to_lowercase();
            (low.contains("track") || low.contains("title")) && h.contains(',')
        })
        .unwrap_or(false)
    {
        let mut lines = trimmed.lines();
        let header: Vec<String> = parse_csv_row(lines.next().unwrap_or(""))
            .into_iter()
            .map(|h| h.to_lowercase())
            .collect();
        let title_col = header
            .iter()
            .position(|h| h.contains("track name") || h == "title" || h == "song" || h == "name")
            .unwrap_or(0);
        let artist_col = header
            .iter()
            .position(|h| h.contains("artist"))
            .unwrap_or(1);

        for line in lines {
            if line.trim().is_empty() {
                continue;
            }
            let cols = parse_csv_row(line);
            let t = cols.get(title_col).map(|s| s.trim()).unwrap_or("");
            let a = cols.get(artist_col).map(|s| s.trim()).unwrap_or("");
            if !t.is_empty() {
                let q = if !a.is_empty() {
                    format!("{} - {}", a, t)
                } else {
                    t.to_string()
                };
                queries.push(q);
            }
        }
    } else {
        for line in trimmed.lines() {
            let l = line.trim();
            if !l.is_empty() && !l.starts_with('#') {
                queries.push(l.to_string());
            }
        }
    }

    if queries.is_empty() {
        return Err("No tracks found in input.".into());
    }

    let name = if playlist_name.trim().is_empty() {
        "Imported Playlist".to_string()
    } else {
        playlist_name.trim().to_string()
    };
    match_queries(innertube, name, "Text / CSV", queries).await
}

async fn match_queries(
    innertube: &InnerTube,
    playlist_name: String,
    source_kind: &str,
    queries: Vec<String>,
) -> Result<ImportResult, String> {
    let limited: Vec<String> = queries.into_iter().take(100).collect();
    let total_requested = limited.len();

    let results: Vec<(String, Option<SongItem>)> = stream::iter(limited)
        .map(|q| async move {
            let song = match innertube.search(&q, "songs").await {
                Ok(res) => res.items.into_iter().find_map(|item| match item {
                    YTItem::Song(s) => Some(s),
                    _ => None,
                }),
                Err(_) => None,
            };
            if song.is_some() {
                return (q, song);
            }
            let fallback = match innertube.search_summary(&q).await {
                Ok(sum) => sum
                    .top
                    .into_iter()
                    .chain(sum.sections.into_iter().flat_map(|s| s.items))
                    .find_map(|item| match item {
                        YTItem::Song(s) => Some(s),
                        _ => None,
                    }),
                Err(_) => None,
            };
            (q, fallback)
        })
        .buffered(6)
        .collect()
        .await;

    let mut matched = Vec::new();
    let mut failed_queries = Vec::new();
    for (q, s) in results {
        match s {
            Some(song) => matched.push(song),
            None => failed_queries.push(q),
        }
    }

    Ok(ImportResult {
        playlist_name,
        source_kind: source_kind.to_string(),
        matched,
        total_requested,
        failed_queries,
    })
}
