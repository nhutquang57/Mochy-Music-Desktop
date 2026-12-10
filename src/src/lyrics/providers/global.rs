use super::http::{LyricsHTTP, USER_AGENT};
use super::matching::{best_match_tol, LyricsMatch, TimedLine, TrackCandidate};
use crate::lyrics::models::{LyricsQuery, Script};
use crate::lyrics::ttml::TTMLParser;
use crate::youtube::json::Json;
use serde_json::json;
use std::sync::Arc;
use std::time::Duration;

fn is_youtube_id(id: &str) -> bool {
    id.len() == 11
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

async fn better_lyrics_once(
    http: &LyricsHTTP,
    title: &str,
    artist: &str,
    duration: i64,
    album: Option<&str>,
) -> Option<String> {
    let dur_str = if duration > 0 {
        Some(duration.to_string())
    } else {
        None
    };
    let json = http
        .get_json(
            "https://lyrics-api.boidu.dev/getLyrics",
            &[
                ("s", Some(title)),
                ("a", Some(artist)),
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

pub async fn better_lyrics(http: &LyricsHTTP, query: &LyricsQuery) -> Option<String> {
    let clean_title = LyricsMatch::clean_title(&query.title);
    let album = query.album.as_deref().filter(|a| !a.is_empty());
    if let Some(res) = better_lyrics_once(http, &clean_title, &query.artist, query.duration, album).await {
        return Some(res);
    }
    if let Some((orig_title, orig_artist)) = LyricsMatch::cover_fallback(&query.title, &query.artist) {
        let artist = if orig_artist.is_empty() {
            query.artist.as_str()
        } else {
            orig_artist.as_str()
        };
        if let Some(res) = better_lyrics_once(http, &orig_title, artist, query.duration, None).await {
            return Some(res);
        }
    }
    None
}

// Unison (BetterLyrics crowdsourced API), matching by video id, song+artist, or cover fallback
pub async fn unison_lyrics(http: &LyricsHTTP, query: &LyricsQuery) -> Option<String> {
    const BASE: &str = "https://unison.betterlyrics.org/lyrics";
    let duration = (query.duration > 0).then(|| query.duration.to_string());
    let album = query.album.as_deref().filter(|a| !a.is_empty());
    let lead = query
        .artist
        .split([',', '&'])
        .next()
        .unwrap_or("")
        .split(" feat.")
        .next()
        .unwrap_or("")
        .trim()
        .to_string();
    let cover = LyricsMatch::cover_fallback(&query.title, &query.artist);

    let mut attempts: Vec<Vec<(&str, Option<&str>)>> = Vec::new();
    if is_youtube_id(&query.video_id) {
        attempts.push(vec![("v", Some(query.video_id.as_str()))]);
    }
    if !query.title.is_empty() && !query.artist.is_empty() {
        attempts.push(vec![
            ("song", Some(&query.title)),
            ("artist", Some(&query.artist)),
            ("album", album),
            ("duration", duration.as_deref()),
        ]);
    }
    if !lead.is_empty() && (lead != query.artist || album.is_some()) {
        attempts.push(vec![
            ("song", Some(&query.title)),
            ("artist", Some(&lead)),
            ("duration", duration.as_deref()),
        ]);
    }
    if let Some((ref ct, ref ca)) = cover {
        if !ca.is_empty() {
            attempts.push(vec![
                ("song", Some(ct.as_str())),
                ("artist", Some(ca.as_str())),
                ("duration", duration.as_deref()),
            ]);
        }
    }

    for params in attempts {
        let Ok(json) = http.get_json(BASE, &params, &[], 10).await else {
            continue;
        };
        if json.get("success").bool() != Some(true) {
            continue;
        }
        let data = json.get("data");
        let Some(lyrics) = data
            .get("lyrics")
            .string()
            .map(|l| l.trim().to_string())
            .filter(|l| !l.is_empty())
        else {
            continue;
        };
        let ttml = data
            .get("format")
            .str()
            .is_some_and(|f| f.eq_ignore_ascii_case("ttml"))
            || lyrics.starts_with("<tt");
        return if ttml {
            TTMLParser::to_lrc(&lyrics)
        } else {
            Some(lyrics)
        };
    }
    None
}

// lrc.red — Apple Music style word-synced TTML (with cover-title fallback)
pub async fn lrcred_lyrics(http: &LyricsHTTP, query: &LyricsQuery) -> Option<String> {
    const BASE: &str = "https://lrc.red";
    let title = LyricsMatch::clean_title(&query.title);
    let cover = LyricsMatch::cover_fallback(&query.title, &query.artist);

    let mut searches: Vec<(String, String, String, i64)> = vec![
        (format!("{title} {}", query.artist), title.clone(), query.artist.clone(), 8),
        (title.clone(), title.clone(), query.artist.clone(), 8),
    ];
    if let Some((ct, ca)) = cover {
        if !ca.is_empty() {
            searches.push((format!("{ct} {ca}"), ct.clone(), ca.clone(), 14));
        }
        searches.push((ct.clone(), ct, ca, 14));
    }

    for (search_q, match_title, match_artist, tol) in searches {
        let Ok(json) = http
            .get_json(&format!("{BASE}/search.json"), &[("q", Some(&search_q))], &[], 10)
            .await
        else {
            continue;
        };
        let candidates: Vec<TrackCandidate<String>> = json
            .get("hits")
            .array()
            .iter()
            .filter_map(|hit| {
                Some(TrackCandidate {
                    titles: vec![hit.get("title").string()?],
                    artists: vec![hit.get("artist").string().unwrap_or_default()],
                    duration_sec: hit.get("duration").double().unwrap_or(0.0).round() as i64,
                    r#ref: hit.get("isrc").string()?,
                })
            })
            .collect();
        let Some(isrc) = best_match_tol(&candidates, &match_title, &match_artist, query.duration, tol)
            .filter(|i| !i.is_empty() && i.chars().all(|c| c.is_ascii_alphanumeric()))
        else {
            continue;
        };
        let Ok(response) = http
            .client
            .get(format!("{BASE}/s/{isrc}.ttml"))
            .header("User-Agent", USER_AGENT)
            .timeout(Duration::from_secs(10))
            .send()
            .await
        else {
            continue;
        };
        let Ok(response) = response.error_for_status() else {
            continue;
        };
        let Ok(ttml) = response.text().await else {
            continue;
        };
        if let Some(lrc) = TTMLParser::to_lrc(&ttml) {
            return Some(lrc);
        }
    }
    None
}

pub async fn youlyplus_lyrics(http: &Arc<LyricsHTTP>, query: &LyricsQuery) -> Option<String> {
    let servers = [
        "https://lyricsplus.binimum.org",
        "https://lyricsplus.prjktla.my.id",
    ];
    let clean_title = LyricsMatch::clean_title(&query.title);
    for server in servers {
        if let Some(res) = youlyplus_fetch(
            http,
            server,
            &clean_title,
            &query.artist,
            query.duration,
            query.album.as_deref(),
            Some(&query.video_id),
        )
        .await
        {
            if !res.is_empty() {
                return Some(res);
            }
        }
    }
    if let Some((orig_title, orig_artist)) = LyricsMatch::cover_fallback(&query.title, &query.artist) {
        let artist = if orig_artist.is_empty() {
            query.artist.as_str()
        } else {
            orig_artist.as_str()
        };
        for server in servers {
            if let Some(res) = youlyplus_fetch(
                http,
                server,
                &orig_title,
                artist,
                query.duration,
                None,
                None,
            )
            .await
            {
                if !res.is_empty() {
                    return Some(res);
                }
            }
        }
    }
    None
}

async fn youlyplus_fetch(
    http: &LyricsHTTP,
    server: &str,
    title: &str,
    artist: &str,
    duration: i64,
    album: Option<&str>,
    video_id: Option<&str>,
) -> Option<String> {
    let dur_str = duration.to_string();
    let json = http
        .get_json(
            &format!("{}/v2/lyrics/get", server),
            &[
                ("title", Some(title)),
                ("artist", Some(artist)),
                ("duration", (duration > 0).then_some(dur_str.as_str())),
                ("album", album),
                ("id", video_id),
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

async fn lrclib_search(
    http: &LyricsHTTP,
    clean_title: &str,
    clean_artist: &str,
    album: Option<&str>,
    duration: i64,
    tol: i64,
) -> Option<String> {
    #[derive(Clone)]
    struct Track {
        track_name: String,
        artist_name: String,
        duration: f64,
        synced: Option<String>,
        plain: Option<String>,
    }

    let q_both = format!("{} {}", clean_artist, clean_title);
    let mut attempts: Vec<Vec<(&str, Option<&str>)>> = Vec::new();
    if !clean_artist.is_empty() {
        attempts.push(vec![
            ("track_name", Some(clean_title)),
            ("artist_name", Some(clean_artist)),
            ("album_name", album),
        ]);
        attempts.push(vec![("q", Some(&q_both))]);
    }
    attempts.push(vec![("track_name", Some(clean_title))]);
    attempts.push(vec![("q", Some(clean_title))]);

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

    let pick = if duration <= 0 {
        let score = |t: &Track| -> f64 {
            let t_sim = LyricsMatch::similarity(clean_title, &t.track_name);
            let a_sim = if clean_artist.is_empty() {
                0.7
            } else {
                LyricsMatch::similarity(clean_artist, &t.artist_name)
            };
            (t_sim + a_sim) / 2.0 + if t.synced.is_some() { 0.1 } else { 0.0 }
        };
        tracks
            .into_iter()
            .max_by(|a, b| score(a).partial_cmp(&score(b)).unwrap_or(std::cmp::Ordering::Equal))
            .filter(|t| score(t) > 0.6)
    } else {
        let close = |t: &Track| ((t.duration as i64) - duration).abs() <= tol;
        tracks
            .iter()
            .filter(|t| t.synced.is_some() && close(t))
            .min_by(|a, b| {
                (a.duration - duration as f64)
                    .abs()
                    .partial_cmp(&(b.duration - duration as f64).abs())
                    .unwrap_or(std::cmp::Ordering::Equal)
            })
            .cloned()
            .or_else(|| {
                tracks
                    .into_iter()
                    .filter(|t| close(t))
                    .min_by(|a, b| {
                        (a.duration - duration as f64)
                            .abs()
                            .partial_cmp(&(b.duration - duration as f64).abs())
                            .unwrap_or(std::cmp::Ordering::Equal)
                    })
            })
    };

    pick.and_then(|p| p.synced.or(p.plain))
}

pub async fn lrclib_lyrics(http: &LyricsHTTP, query: &LyricsQuery) -> Option<String> {
    let clean_title = LyricsMatch::clean_title(&query.title);
    let clean_artist = LyricsMatch::clean_artist(&query.artist);
    if let Some(res) = lrclib_search(
        http,
        &clean_title,
        &clean_artist,
        query.album.as_deref(),
        query.duration,
        6,
    )
    .await
    {
        return Some(res);
    }
    if let Some((orig_title, orig_artist)) = LyricsMatch::cover_fallback(&query.title, &query.artist) {
        if let Some(res) = lrclib_search(http, &orig_title, &orig_artist, None, query.duration, 12).await {
            return Some(res);
        }
    }
    None
}

async fn deezer_search_id(
    http: &LyricsHTTP,
    title: &str,
    artist: &str,
    duration: i64,
    tol: i64,
) -> Option<i64> {
    let q = if artist.is_empty() {
        title.to_string()
    } else {
        format!("{} {}", title, artist)
    };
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
    best_match_tol(&candidates, title, artist, duration, tol)
}

pub async fn deezer_lyrics(http: &LyricsHTTP, query: &LyricsQuery) -> Option<String> {
    let clean_title = LyricsMatch::clean_title(&query.title);
    let mut track_id = deezer_search_id(http, &clean_title, &query.first_artist, query.duration, 8).await;
    if track_id.is_none() {
        if let Some((orig_title, orig_artist)) = LyricsMatch::cover_fallback(&query.title, &query.artist) {
            track_id = deezer_search_id(http, &orig_title, &orig_artist, query.duration, 14).await;
        }
    }
    let track_id = track_id?;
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
