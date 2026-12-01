use super::http::LyricsHTTP;
use super::matching::{best_match, LyricsMatch, TimedLine, TrackCandidate};
use crate::lyrics::models::{LyricsQuery, Script};
use crate::lyrics::ttml::TTMLParser;
use crate::youtube::json::Json;
use serde_json::json;
use std::sync::Arc;

pub async fn better_lyrics(http: &LyricsHTTP, query: &LyricsQuery) -> Option<String> {
    let clean_title = LyricsMatch::clean_title(&query.title);
    let dur_str = if query.duration > 0 {
        Some(query.duration.to_string())
    } else {
        None
    };
    let album = query.album.as_deref().filter(|a| !a.is_empty());
    let json = http
        .get_json(
            "https://lyrics-api.boidu.dev/getLyrics",
            &[
                ("s", Some(&clean_title)),
                ("a", Some(&query.artist)),
                ("d", dur_str.as_deref()),
                ("al", album),
            ],
            &[],
            15,
        )
        .await
        .ok()?;
    let ttml = json.get("ttml").string()?;
    TTMLParser::to_lrc(&ttml)
}

pub async fn youlyplus_lyrics(http: &Arc<LyricsHTTP>, query: &LyricsQuery) -> Option<String> {
    let servers = [
        "https://lyricsplus.binimum.org",
        "https://lyricsplus.prjktla.my.id",
    ];
    for server in servers {
        if let Some(res) = youlyplus_fetch(http, server, query).await {
            if !res.is_empty() {
                return Some(res);
            }
        }
    }
    None
}

async fn youlyplus_fetch(
    http: &LyricsHTTP,
    server: &str,
    query: &LyricsQuery,
) -> Option<String> {
    let clean_title = LyricsMatch::clean_title(&query.title);
    let dur_str = query.duration.to_string();
    let json = http
        .get_json(
            &format!("{}/v2/lyrics/get", server),
            &[
                ("title", Some(&clean_title)),
                ("artist", Some(&query.artist)),
                ("duration", Some(&dur_str)),
                ("album", query.album.as_deref()),
                ("id", Some(&query.video_id)),
            ],
            &[],
            8,
        )
        .await
        .ok()?;
    if let Some(synced) = json.get("syncedLyrics").string() {
        if !synced.is_empty() {
            return Some(synced);
        }
    }
    if let Some(converted) = youlyplus_convert(&json.get("lyrics").array()) {
        if !converted.is_empty() {
            return Some(converted);
        }
    }
    if let Some(plain) = json.get("plainLyrics").string() {
        if !plain.is_empty() {
            return Some(plain);
        }
    }
    None
}

fn youlyplus_convert(items: &[Json]) -> Option<String> {
    if items.is_empty() {
        return None;
    }
    let fmt = |ms: i64, syllable: bool| -> String {
        let body = format!(
            "{:02}:{:02}.{:03}",
            ms / 60_000,
            (ms / 1000) % 60,
            ms % 1000
        );
        if syllable {
            format!("<{}>", body)
        } else {
            format!("[{}]", body)
        }
    };
    let lines: Vec<String> = items
        .iter()
        .map(|item| {
            let line_stamp = fmt(item.get("time").int().unwrap_or(0), false);
            let syllables = item.get("syllabus").array();
            let is_bg = syllables
                .iter()
                .any(|s| s.get("isBackground").bool() == Some(true));
            let singer = item
                .get("element")
                .get("singer")
                .string()
                .unwrap_or_default();
            let marker = if is_bg {
                "{bg}".to_string()
            } else if singer.is_empty() {
                String::new()
            } else {
                format!("{{agent:{}}}", singer)
            };
            if syllables.is_empty() {
                return format!(
                    "{}{}{}",
                    line_stamp,
                    marker,
                    item.get("text").string().unwrap_or_default()
                );
            }
            let texts: Vec<String> = syllables
                .iter()
                .map(|s| s.get("text").string().unwrap_or_default())
                .collect();
            let spaced_by_api = texts
                .iter()
                .take(texts.len().saturating_sub(1))
                .any(|t| t.chars().next_back().map(|c| c.is_whitespace()).unwrap_or(false));
            let mut line = format!("{}{}", line_stamp, marker);
            for (idx, syl) in syllables.iter().enumerate() {
                line.push_str(&fmt(syl.get("time").int().unwrap_or(0), true));
                line.push_str(&texts[idx]);
                if !spaced_by_api
                    && idx + 1 < syllables.len()
                    && !texts[idx]
                        .chars()
                        .next_back()
                        .map(|c| c.is_whitespace())
                        .unwrap_or(false)
                {
                    line.push(' ');
                }
            }
            line.trim().to_string()
        })
        .collect();
    Some(lines.join("\n"))
}

pub async fn paxsenix_lyrics(http: &LyricsHTTP, query: &LyricsQuery) -> Option<String> {
    let title = LyricsMatch::clean_title(&query.title);
    let artist = LyricsMatch::clean_artist(&query.artist);
    let mut queries = vec![format!("{} {}", title, artist), title.clone()];
    if let Some(ref alb) = query.album {
        if !alb.is_empty() {
            queries.push(format!("{} {} {}", title, artist, alb));
        }
    }
    let headers = [("User-Agent", "Mochy/0.1 (macOS)")];
    let mut hits = Vec::new();
    for q in queries {
        if let Ok(json) = http
            .get_json(
                "https://lyrics.paxsenix.org/apple-music/search",
                &[("q", Some(&q))],
                &headers,
                6,
            )
            .await
        {
            for item in json.array() {
                let id = item
                    .get("id")
                    .string()
                    .or_else(|| item.get("id").int().map(|v| v.to_string()));
                if let Some(id) = id {
                    hits.push(id);
                }
            }
            if !hits.is_empty() {
                break;
            }
        }
    }
    if hits.is_empty() {
        return None;
    }

    let mut fallback = None;
    for id in hits.into_iter().take(3) {
        if let Ok(json) = http
            .get_json(
                "https://lyrics.paxsenix.org/apple-music/lyrics",
                &[("id", Some(&id))],
                &headers,
                8,
            )
            .await
        {
            let lrc = json
                .get("ttmlContent")
                .string()
                .filter(|s| !s.is_empty())
                .and_then(|t| TTMLParser::to_lrc(&t))
                .or_else(|| json.get("elrcMultiPerson").string().filter(|s| !s.is_empty()))
                .or_else(|| json.get("elrc").string().filter(|s| !s.is_empty()))
                .or_else(|| json.get("plain").string().filter(|s| !s.is_empty()));
            if let Some(lrc) = lrc {
                if lrc.contains('<') && lrc.contains('>') {
                    return Some(lrc);
                }
                if fallback.is_none() {
                    fallback = Some(lrc);
                }
            }
        }
    }
    fallback
}

pub async fn simpmusic_lyrics(http: &LyricsHTTP, query: &LyricsQuery) -> Option<String> {
    let servers = [
        "https://api-lyrics.simpmusic.org/v1/",
        "https://musicfy-yt-music-server.onrender.com/v1/",
    ];
    for server in servers {
        let Ok(json) = http
            .get_json(
                &format!("{}{}", server, query.video_id),
                &[],
                &[("User-Agent", "SimpMusicLyrics/1.0")],
                10,
            )
            .await
        else {
            continue;
        };
        if json.get("type").str() != Some("success") {
            return None;
        }
        let mut tracks = json.get("data").array();
        if query.duration > 0 {
            tracks.retain(|t| {
                (t.get("durationSeconds").int().unwrap_or(0) - query.duration).abs() <= 10
            });
            tracks.sort_by_key(|t| {
                (t.get("durationSeconds").int().unwrap_or(0) - query.duration).abs()
            });
        }
        let best = tracks.first()?;
        for key in ["richSyncLyrics", "syncedLyrics", "plainLyric"] {
            if let Some(text) = best.get(key).string() {
                if !text.trim().is_empty() {
                    return Some(text);
                }
            }
        }
        return None;
    }
    None
}

pub async fn lrclib_lyrics(http: &LyricsHTTP, query: &LyricsQuery) -> Option<String> {
    #[derive(Clone)]
    struct Track {
        track_name: String,
        artist_name: String,
        duration: f64,
        synced: Option<String>,
        plain: Option<String>,
    }

    let clean_title = LyricsMatch::clean_title(&query.title);
    let clean_artist = LyricsMatch::clean_artist(&query.artist);
    let q_both = format!("{} {}", clean_artist, clean_title);

    let attempts: Vec<Vec<(&str, Option<&str>)>> = vec![
        vec![
            ("track_name", Some(&clean_title)),
            ("artist_name", Some(&clean_artist)),
            ("album_name", query.album.as_deref()),
        ],
        vec![("track_name", Some(&clean_title))],
        vec![("q", Some(&q_both))],
        vec![("q", Some(&clean_title))],
    ];

    let mut tracks: Vec<Track> = Vec::new();
    for params in attempts {
        let Ok(json) = http
            .get_json("https://lrclib.net/api/search", &params, &[], 10)
            .await
        else {
            continue;
        };
        for item in json.array() {
            let synced = item
                .get("syncedLyrics")
                .string()
                .filter(|s| !s.trim().is_empty());
            let plain = item
                .get("plainLyrics")
                .string()
                .filter(|s| !s.trim().is_empty());
            if synced.is_some() || plain.is_some() {
                tracks.push(Track {
                    track_name: item.get("trackName").string().unwrap_or_default(),
                    artist_name: item.get("artistName").string().unwrap_or_default(),
                    duration: item.get("duration").double().unwrap_or(0.0),
                    synced,
                    plain,
                });
            }
        }
        if !tracks.is_empty() {
            break;
        }
    }
    if tracks.is_empty() {
        return None;
    }

    let pick = if query.duration <= 0 {
        let score = |t: &Track| -> f64 {
            (LyricsMatch::similarity(&clean_title, &t.track_name)
                + LyricsMatch::similarity(&clean_artist, &t.artist_name))
                / 2.0
                + if t.synced.is_some() { 0.1 } else { 0.0 }
        };
        tracks
            .into_iter()
            .max_by(|a, b| score(a).partial_cmp(&score(b)).unwrap_or(std::cmp::Ordering::Equal))
            .filter(|t| score(t) > 0.6)
    } else {
        let close = |t: &Track| ((t.duration as i64) - query.duration).abs() <= 5;
        tracks
            .iter()
            .filter(|t| t.synced.is_some() && close(t))
            .min_by(|a, b| {
                (a.duration - query.duration as f64)
                    .abs()
                    .partial_cmp(&(b.duration - query.duration as f64).abs())
                    .unwrap_or(std::cmp::Ordering::Equal)
            })
            .cloned()
            .or_else(|| {
                tracks
                    .into_iter()
                    .filter(|t| close(t))
                    .min_by(|a, b| {
                        (a.duration - query.duration as f64)
                            .abs()
                            .partial_cmp(&(b.duration - query.duration as f64).abs())
                            .unwrap_or(std::cmp::Ordering::Equal)
                    })
            })
    };

    pick.and_then(|p| p.synced.or(p.plain))
}

pub async fn deezer_lyrics(http: &LyricsHTTP, query: &LyricsQuery) -> Option<String> {
    let clean_title = LyricsMatch::clean_title(&query.title);
    let q = format!("{} {}", clean_title, query.first_artist);
    let search = http
        .get_json(
            "https://api.deezer.com/search",
            &[("q", Some(&q)), ("limit", Some("10"))],
            &[],
            10,
        )
        .await
        .ok()?;
    let candidates: Vec<TrackCandidate<i64>> = search
        .get("data")
        .array()
        .into_iter()
        .filter_map(|track| {
            let id = track.get("id").int()?;
            Some(TrackCandidate {
                titles: vec![
                    track.get("title").string().unwrap_or_default(),
                    track.get("title_short").string().unwrap_or_default(),
                ],
                artists: vec![track.get("artist").get("name").string().unwrap_or_default()],
                duration_sec: track.get("duration").int().unwrap_or(0),
                r#ref: id,
            })
        })
        .collect();
    let track_id = best_match(&candidates, &clean_title, &query.artist, query.duration)?;
    let graphql = format!(
        "query {{ track(trackId: \"{}\") {{ lyrics {{ text synchronizedLines {{ milliseconds line }} synchronizedWordByWordLines {{ start words {{ start end word }} }} }} }} }}",
        track_id
    );
    let token = http.deezer_jwt().await.ok()?;
    let auth = format!("Bearer {}", token);
    let response = match http
        .post_json(
            "https://pipe.deezer.com/api",
            &json!({ "query": graphql }),
            &[("Authorization", &auth)],
        )
        .await
    {
        Ok(r) => r,
        Err(_) => {
            http.forget_deezer_jwt().await;
            return None;
        }
    };

    let lyrics = response.get("data").get("track").get("lyrics");
    let mut lines: Vec<TimedLine> = lyrics
        .get("synchronizedWordByWordLines")
        .array()
        .into_iter()
        .map(|line| {
            let words: Vec<(String, i64, i64)> = line
                .get("words")
                .array()
                .into_iter()
                .map(|w| {
                    (
                        w.get("word").string().unwrap_or_default(),
                        w.get("start").int().unwrap_or(0),
                        w.get("end").int().unwrap_or(0),
                    )
                })
                .collect();
            let text = join_deezer_words(&words);
            TimedLine {
                start_ms: line.get("start").int().unwrap_or(0),
                text,
                words,
            }
        })
        .collect();

    if lines.is_empty() {
        lines = lyrics
            .get("synchronizedLines")
            .array()
            .into_iter()
            .map(|l| TimedLine {
                start_ms: l.get("milliseconds").int().unwrap_or(0),
                text: l.get("line").string().unwrap_or_default().trim().to_string(),
                words: Vec::new(),
            })
            .collect();
    }

    if TimedLine::has_lyrics(&lines) {
        return Some(TimedLine::to_lrc(&lines));
    }
    lyrics
        .get("text")
        .string()
        .map(|s| s.replace("\r\n", "\n"))
        .filter(|s| !s.trim().is_empty())
}

fn join_deezer_words(words: &[(String, i64, i64)]) -> String {
    let mut out = String::new();
    for (w, _, _) in words {
        let word = w.trim();
        let Some(first) = word.chars().next() else {
            continue;
        };
        let attached = ",.!?;:)]}…".contains(first)
            || (out
                .chars()
                .next_back()
                .map(Script::is_char_unspaced)
                .unwrap_or(false)
                && Script::is_char_unspaced(first));
        if !out.is_empty() && !attached {
            out.push(' ');
        }
        out.push_str(word);
    }
    out
}
