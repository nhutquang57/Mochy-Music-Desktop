use super::http::LyricsHTTP;
use super::matching::{best_match, best_match_tol, parse_lrc_lines, LyricsMatch, TimedLine, TrackCandidate};
use crate::lyrics::models::LyricsQuery;
use base64::Engine;
use regex::Regex;
use serde_json::json;
use std::sync::OnceLock;

async fn netease_search_id(
    http: &LyricsHTTP,
    title: &str,
    artist: &str,
    duration: i64,
    tol: i64,
) -> Option<i64> {
    let s = if artist.is_empty() {
        title.to_string()
    } else {
        format!("{} {}", title, artist)
    };
    let search = http
        .get_json(
            "https://music.163.com/api/search/get",
            &[
                ("s", Some(&s)),
                ("type", Some("1")),
                ("limit", Some("10")),
            ],
            &[],
            10,
        )
        .await
        .ok()?;
    let candidates: Vec<TrackCandidate<i64>> = search
        .get("result")
        .get("songs")
        .array()
        .into_iter()
        .filter_map(|song| {
            let id = song.get("id").int()?;
            let mut titles = vec![song.get("name").string().unwrap_or_default()];
            titles.extend(
                song.get("alias")
                    .array()
                    .into_iter()
                    .filter_map(|a| a.string()),
            );
            let artists = song
                .get("artists")
                .array()
                .into_iter()
                .filter_map(|a| a.get("name").string())
                .collect();
            Some(TrackCandidate {
                titles,
                artists,
                duration_sec: song.get("duration").int().unwrap_or(0) / 1000,
                r#ref: id,
            })
        })
        .collect();
    best_match_tol(&candidates, title, artist, duration, tol)
}

pub async fn netease_lyrics(http: &LyricsHTTP, query: &LyricsQuery) -> Option<String> {
    let clean_title = LyricsMatch::clean_title(&query.title);
    let mut song_id = netease_search_id(http, &clean_title, &query.first_artist, query.duration, 8).await;
    if song_id.is_none() {
        if let Some((orig_title, orig_artist)) = LyricsMatch::cover_fallback(&query.title, &query.artist) {
            song_id = netease_search_id(http, &orig_title, &orig_artist, query.duration, 14).await;
        }
    }
    let song_id = song_id?;
    let id_str = song_id.to_string();
    let response = http
        .get_json(
            "https://music.163.com/api/song/lyric",
            &[
                ("id", Some(&id_str)),
                ("lv", Some("1")),
                ("yv", Some("1")),
            ],
            &[],
            10,
        )
        .await
        .ok()?;
    let mut lines = response
        .get("yrc")
        .get("lyric")
        .string()
        .map(|y| parse_yrc(&y))
        .unwrap_or_default();
    if lines.is_empty() {
        lines = response
            .get("lrc")
            .get("lyric")
            .string()
            .map(|l| parse_lrc_lines(&l))
            .unwrap_or_default();
    }
    let clean = TimedLine::without_credits(&lines);
    if TimedLine::has_lyrics(&clean) {
        Some(TimedLine::to_lrc(&clean))
    } else {
        None
    }
}

fn parse_yrc(yrc: &str) -> Vec<TimedLine> {
    static YRC_LINE_RE: OnceLock<Regex> = OnceLock::new();
    static YRC_WORD_RE: OnceLock<Regex> = OnceLock::new();
    let line_re = YRC_LINE_RE.get_or_init(|| Regex::new(r"^\[(\d+),\d+\](.*)$").unwrap());
    let word_re = YRC_WORD_RE.get_or_init(|| Regex::new(r"\((\d+),(\d+),-?\d+\)([^\(]*)").unwrap());
    yrc.lines()
        .filter_map(|raw| {
            let row = raw.trim();
            let caps = line_re.captures(row)?;
            let start = caps.get(1)?.as_str().parse::<i64>().unwrap_or(0);
            let body = caps.get(2)?.as_str();
            let words: Vec<(String, i64, i64)> = word_re
                .captures_iter(body)
                .filter_map(|wc| {
                    let ws = wc.get(1)?.as_str().parse::<i64>().unwrap_or(0);
                    let wl = wc.get(2)?.as_str().parse::<i64>().unwrap_or(0);
                    let wt = wc.get(3)?.as_str().to_string();
                    Some((wt, ws, ws + wl))
                })
                .collect();
            let text: String = words.iter().map(|(t, _, _)| t.as_str()).collect();
            Some(TimedLine {
                start_ms: start,
                text: text.trim().to_string(),
                words,
            })
        })
        .collect()
}

pub async fn qqmusic_lyrics(http: &LyricsHTTP, query: &LyricsQuery) -> Option<String> {
    let clean_title = LyricsMatch::clean_title(&query.title);
    let q = format!("{} {}", clean_title, query.first_artist);
    let search = http
        .post_json(
            "https://u.y.qq.com/cgi-bin/musicu.fcg",
            &json!({
                "req": {
                    "module": "music.search.SearchCgiService",
                    "method": "DoSearchForQQMusicDesktop",
                    "param": {
                        "query": q,
                        "num_per_page": 10,
                        "page_num": 1,
                        "search_type": 0
                    }
                }
            }),
            &[],
        )
        .await
        .ok()?;
    let candidates: Vec<TrackCandidate<(i64, String)>> = search
        .get("req")
        .get("data")
        .get("body")
        .get("song")
        .get("list")
        .array()
        .into_iter()
        .filter_map(|song| {
            let id = song.get("id").int()?;
            let mid = song.get("mid").string()?;
            Some(TrackCandidate {
                titles: vec![song.get("name").string().unwrap_or_default()],
                artists: song
                    .get("singer")
                    .array()
                    .into_iter()
                    .filter_map(|s| s.get("name").string())
                    .collect(),
                duration_sec: song.get("interval").int().unwrap_or(0),
                r#ref: (id, mid),
            })
        })
        .collect();
    let (id, mid) = best_match(&candidates, &clean_title, &query.artist, query.duration)?;
    let response = http
        .post_json(
            "https://u.y.qq.com/cgi-bin/musicu.fcg",
            &json!({
                "req": {
                    "module": "music.musichallSong.PlayLyricInfo",
                    "method": "GetPlayLyricInfo",
                    "param": {
                        "songMID": mid,
                        "songID": id
                    }
                }
            }),
            &[],
        )
        .await
        .ok()?;
    let encoded = response.get("req").get("data").get("lyric").string()?;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(encoded.trim())
        .ok()?;
    let lrc = String::from_utf8(bytes).ok()?;
    let lines = TimedLine::without_credits(&parse_lrc_lines(&lrc));
    if TimedLine::has_lyrics(&lines) {
        Some(TimedLine::to_lrc(&lines))
    } else {
        None
    }
}

pub async fn kugou_lyrics(http: &LyricsHTTP, query: &LyricsQuery) -> Option<String> {
    let title = LyricsMatch::clean_title(&query.title);
    let artist = query
        .artist
        .replace(", ", "、")
        .replace(" & ", "、")
        .replace('.', "");
    let mut keyword = format!("{} - {}", title, artist);
    if let Some(ref alb) = query.album {
        if !alb.is_empty() {
            keyword.push(' ');
            keyword.push_str(alb);
        }
    }

    if let Ok(songs) = http
        .get_json(
            "https://mobileservice.kugou.com/api/v3/search/song",
            &[
                ("version", Some("9108")),
                ("plat", Some("0")),
                ("pagesize", Some("8")),
                ("showtype", Some("0")),
                ("keyword", Some(&keyword)),
            ],
            &[],
            10,
        )
        .await
    {
        for song in songs.get("data").get("info").array() {
            let Some(hash) = song.get("hash").string() else {
                continue;
            };
            if query.duration > 0
                && (song.get("duration").int().unwrap_or(0) - query.duration).abs() > 8
            {
                continue;
            }
            if let Some((id, key)) = kugou_search_lyrics(http, &[("hash", Some(&hash))]).await {
                if let Some(lrc) = kugou_download(http, &id, &key).await {
                    return Some(lrc);
                }
            }
        }
    }

    let dur_ms = if query.duration > 0 {
        Some((query.duration * 1000).to_string())
    } else {
        None
    };
    let (id, key) = kugou_search_lyrics(
        http,
        &[
            ("keyword", Some(&keyword)),
            ("duration", dur_ms.as_deref()),
        ],
    )
    .await?;
    kugou_download(http, &id, &key).await
}

async fn kugou_search_lyrics(
    http: &LyricsHTTP,
    extra: &[(&str, Option<&str>)],
) -> Option<(String, String)> {
    let mut params = vec![
        ("ver", Some("1")),
        ("man", Some("yes")),
        ("client", Some("pc")),
    ];
    params.extend_from_slice(extra);
    let json = http
        .get_json("https://lyrics.kugou.com/search", &params, &[], 10)
        .await
        .ok()?;
    let cand = json.get("candidates").array().into_iter().next()?;
    let id = cand
        .get("id")
        .string()
        .or_else(|| cand.get("id").int().map(|v| v.to_string()))?;
    let key = cand.get("accesskey").string()?;
    Some((id, key))
}

async fn kugou_download(http: &LyricsHTTP, id: &str, key: &str) -> Option<String> {
    let json = http
        .get_json(
            "https://lyrics.kugou.com/download",
            &[
                ("fmt", Some("lrc")),
                ("charset", Some("utf8")),
                ("client", Some("pc")),
                ("ver", Some("1")),
                ("id", Some(id)),
                ("accesskey", Some(key)),
            ],
            &[],
            10,
        )
        .await
        .ok()?;
    let content = json.get("content").string()?;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(content.trim())
        .ok()?;
    let lrc = String::from_utf8(bytes).ok()?;
    let lines = TimedLine::without_credits(&parse_lrc_lines(&lrc));
    if TimedLine::has_lyrics(&lines) {
        Some(TimedLine::to_lrc(&lines))
    } else {
        None
    }
}
