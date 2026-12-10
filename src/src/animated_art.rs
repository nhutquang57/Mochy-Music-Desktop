use crate::youtube::models::SongItem;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};
use unicode_normalization::UnicodeNormalization;

const FALLBACK_APPLE_TOKEN: &str = "eyJ0eXAiOiJKV1QiLCJhbGciOiJFUzI1NiIsImtpZCI6IldlYlBsYXlLaWQifQ.eyJpc3MiOiJBTVBXZWJQbGF5IiwiaWF0IjoxNzkwODk0NTM2LCJleHAiOjE3OTY5NDI1MzYsInJvb3RfaHR0cHNfb3JpZ2luIjpbImFwcGxlLmNvbSJdfQ.VPhwMsGxew0uPgpC1HvhCyQmaWNI5AmJsCxSRT3NFlbF79Gtfdg2O1r-QZv6Gbj7lzYtCSxsmcVDbWA9ujHsHA";
const BROWSER_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

const TIDAL_INSTANCES: &[&str] = &[
    "https://eu-central.monochrome.tf/",
    "https://us-west.monochrome.tf/",
    "https://arran.monochrome.tf/",
    "https://api.monochrome.tf/",
];
const BOIDU_ALBUM_CANVAS: &str = "https://artwork.boidu.dev/";

const DURATION_TOLERANCE_SECS: f64 = 4.5;
const TOKEN_MARGIN_SECS: u64 = 600;
const TOKEN_GUESS_SECS: u64 = 6 * 3600;
const TOKEN_RETRY_COOLDOWN_SECS: u64 = 10 * 60;
const HIT_TTL: Duration = Duration::from_secs(24 * 3600);
const MISS_TTL: Duration = Duration::from_secs(10 * 60);
const MAX_CACHE_ENTRIES: usize = 256;
const MAX_CLIP_BYTES: usize = 28 * 1024 * 1024;
const MAX_PLAYLIST_SECS: f64 = 24.0;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnimatedCoverInfo {
    pub song_id: String,
    pub proxy_path: String,
    pub remote_url: String,
    pub gif_url: Option<String>,
}

#[derive(Default)]
struct TokenState {
    cached: Option<(String, u64)>,
    retry_after: u64,
}

static APPLE_TOKEN: OnceLock<tokio::sync::Mutex<TokenState>> = OnceLock::new();
static URL_CACHE: OnceLock<Mutex<HashMap<String, (Option<String>, Instant)>>> = OnceLock::new();

pub fn safe_clip_key(song_id: &str) -> String {
    song_id
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect()
}

pub fn clip_path(data_dir: &Path, song_id: &str) -> PathBuf {
    data_dir
        .join("cache")
        .join("canvas")
        .join(format!("{}.mp4", safe_clip_key(song_id)))
}

pub fn cached_clip(data_dir: &Path, song_id: &str) -> Option<PathBuf> {
    let path = clip_path(data_dir, song_id);
    if path.metadata().is_ok_and(|m| m.len() > 8192) {
        Some(path)
    } else {
        None
    }
}

pub async fn resolve_song_animated_cover(
    http: &reqwest::Client,
    data_dir: &Path,
    song: &SongItem,
) -> Option<AnimatedCoverInfo> {
    let proxy_path = format!("/animated-cover/{}", safe_clip_key(&song.id));
    if cached_clip(data_dir, &song.id).is_some() {
        return Some(AnimatedCoverInfo {
            song_id: song.id.clone(),
            proxy_path,
            remote_url: String::new(),
            gif_url: None,
        });
    }

    let album = song.album.as_ref().map(|a| a.name.as_str());
    let remote_url = lookup_canvas_url(http, &song.title, &song.artist_names(), album, song.duration).await?;

    if remote_url.to_ascii_lowercase().contains(".gif") {
        return Some(AnimatedCoverInfo {
            song_id: song.id.clone(),
            proxy_path: String::new(),
            remote_url: remote_url.clone(),
            gif_url: Some(remote_url),
        });
    }

    let dest = clip_path(data_dir, &song.id);
    if download_mp4(http, &remote_url, &dest, 720, MAX_PLAYLIST_SECS).await {
        if let Some(dir) = dest.parent() {
            prune_cache(dir, 24);
        }
        return Some(AnimatedCoverInfo {
            song_id: song.id.clone(),
            proxy_path,
            remote_url,
            gif_url: None,
        });
    }
    None
}

async fn lookup_canvas_url(
    http: &reqwest::Client,
    title: &str,
    artist: &str,
    album: Option<&str>,
    duration_sec: Option<i64>,
) -> Option<String> {
    let clean_title = clean_song_title(title);
    let clean_artist = clean_artist_name(artist);
    if clean_title.chars().count() < 2 || clean_artist.chars().count() < 2 {
        return None;
    }
    let cache_key = format!(
        "song|{}|{}|{}|{}",
        fold(&clean_title),
        fold(&clean_artist),
        album.map(fold).unwrap_or_default(),
        duration_sec.unwrap_or(0)
    );
    if let Some(cached) = cache_get(&URL_CACHE, &cache_key) {
        return cached;
    }

    let mut found = lookup_apple_song(http, &clean_title, &clean_artist, album, duration_sec).await;
    if found.is_none() {
        if let Some(alb) = album.map(str::trim).filter(|a| a.chars().count() >= 2) {
            found = lookup_boidu_album(http, alb, &clean_artist).await;
        }
    }
    if found.is_none() {
        found = lookup_boidu_album(http, &clean_title, &clean_artist).await;
    }
    if found.is_none() {
        found = lookup_tidal(http, &clean_title, &clean_artist, album, duration_sec).await;
    }

    cache_put(&URL_CACHE, cache_key, found.clone());
    found
}

async fn apple_token(http: &reqwest::Client) -> String {
    let lock = APPLE_TOKEN.get_or_init(|| tokio::sync::Mutex::new(TokenState::default()));
    let mut state = lock.lock().await;
    let now = unix_secs();
    if let Some((ref tok, expires)) = state.cached {
        if now + TOKEN_MARGIN_SECS < expires {
            return tok.clone();
        }
    }
    if now < state.retry_after {
        return state
            .cached
            .as_ref()
            .map(|(t, _)| t.clone())
            .unwrap_or_else(|| FALLBACK_APPLE_TOKEN.to_string());
    }
    match fetch_apple_web_token(http).await {
        Some((tok, expires)) => {
            state.cached = Some((tok.clone(), expires));
            state.retry_after = 0;
            tok
        }
        None => {
            state.retry_after = now + TOKEN_RETRY_COOLDOWN_SECS;
            state
                .cached
                .as_ref()
                .map(|(t, _)| t.clone())
                .unwrap_or_else(|| FALLBACK_APPLE_TOKEN.to_string())
        }
    }
}

async fn forget_apple_token() {
    if let Some(lock) = APPLE_TOKEN.get() {
        let mut state = lock.lock().await;
        state.cached = None;
        state.retry_after = 0;
    }
}

async fn fetch_apple_web_token(http: &reqwest::Client) -> Option<(String, u64)> {
    let html = http
        .get("https://music.apple.com/us/browse")
        .header("User-Agent", BROWSER_UA)
        .timeout(Duration::from_secs(10))
        .send()
        .await
        .ok()?
        .text()
        .await
        .ok()?;
    let now = unix_secs();
    let scripts = extract_apple_scripts(&html);
    for path in scripts.into_iter().take(6) {
        let Ok(resp) = http
            .get(&path)
            .header("User-Agent", BROWSER_UA)
            .timeout(Duration::from_secs(15))
            .send()
            .await
        else {
            continue;
        };
        let Ok(js) = resp.text().await else { continue };
        let mut fallback_jwt: Option<(String, u64)> = None;
        for (pos, _) in js.match_indices("eyJ") {
            let token: String = js[pos..]
                .chars()
                .take_while(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_' || *c == '.')
                .collect();
            if token.matches('.').count() != 2 || token.len() < 80 {
                continue;
            }
            let claims = token
                .split('.')
                .nth(1)
                .and_then(base64url)
                .and_then(|p| serde_json::from_str::<Value>(&p).ok());
            let Some(claims) = claims else { continue };
            let expires = claims
                .get("exp")
                .and_then(Value::as_u64)
                .unwrap_or(now + TOKEN_GUESS_SECS);
            if expires <= now + TOKEN_MARGIN_SECS {
                continue;
            }
            if claims.get("iss").and_then(Value::as_str) == Some("AMPWebPlay") {
                return Some((token, expires));
            }
            if fallback_jwt.is_none() && claims.get("root_https_origin").is_some() {
                fallback_jwt = Some((token, expires));
            }
        }
        if fallback_jwt.is_some() {
            return fallback_jwt;
        }
    }
    None
}

fn extract_apple_scripts(html: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    let mut push = |raw: &str| {
        let trimmed = raw.trim();
        if trimmed.is_empty() || !trimmed.contains(".js") {
            return;
        }
        let abs = if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
            trimmed.to_string()
        } else if trimmed.starts_with('/') {
            format!("https://music.apple.com{trimmed}")
        } else {
            format!("https://music.apple.com/{trimmed}")
        };
        if seen.insert(abs.clone()) {
            out.push(abs);
        }
    };
    for part in html.split("/assets/index").skip(1) {
        if let Some(end) = part.find(".js") {
            let suffix = &part[..end + 3];
            if suffix
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '~' | '-' | '_' | '.'))
            {
                push(&format!("/assets/index{suffix}"));
            }
        }
    }
    for part in html.split("<script").skip(1) {
        let Some(tag_end) = part.find('>') else { continue };
        let tag = &part[..tag_end];
        for needle in ["src=\"", "src='"] {
            if let Some(pos) = tag.find(needle) {
                let quote = &needle[4..5];
                let rest = &tag[pos + 5..];
                if let Some(end) = rest.find(quote) {
                    push(&rest[..end]);
                }
            }
        }
    }
    out
}

async fn apple_get(http: &reqwest::Client, url: &str, query: &[(&str, &str)]) -> Option<Value> {
    for attempt in 0..2 {
        let token = apple_token(http).await;
        let resp = http
            .get(url)
            .header("Authorization", format!("Bearer {token}"))
            .header("Origin", "https://music.apple.com")
            .header("Referer", "https://music.apple.com/")
            .header("User-Agent", BROWSER_UA)
            .query(query)
            .timeout(Duration::from_secs(12))
            .send()
            .await
            .ok()?;
        let status = resp.status();
        if matches!(status.as_u16(), 401 | 403) {
            forget_apple_token().await;
            if attempt == 0 {
                continue;
            }
            return None;
        }
        if !status.is_success() {
            return None;
        }
        return resp.json().await.ok();
    }
    None
}

async fn lookup_apple_song(
    http: &reqwest::Client,
    title: &str,
    artist: &str,
    album: Option<&str>,
    duration_sec: Option<i64>,
) -> Option<String> {
    let base = if title.to_lowercase().contains(&artist.to_lowercase()) {
        title.to_string()
    } else {
        format!("{artist} {title}")
    };
    let album = album.map(str::trim).filter(|a| !a.is_empty());
    let mut queries = Vec::with_capacity(2);
    if let Some(alb) = album.filter(|a| !base.to_lowercase().contains(&a.to_lowercase())) {
        queries.push(format!("{base} {alb}"));
    }
    queries.push(base);

    let mut tried_albums = HashSet::new();
    for query in &queries {
        if let Some(url) =
            search_apple_songs(http, query, title, artist, album, duration_sec, &mut tried_albums)
                .await
        {
            return Some(url);
        }
    }
    None
}

async fn search_apple_songs(
    http: &reqwest::Client,
    query: &str,
    title: &str,
    artist: &str,
    album: Option<&str>,
    duration_sec: Option<i64>,
    tried_albums: &mut HashSet<String>,
) -> Option<String> {
    let search = [
        ("term", query),
        ("types", "songs"),
        ("limit", "10"),
        ("extend", "editorialVideo"),
        ("include", "albums"),
    ];
    let root = apple_get(http, "https://amp-api.music.apple.com/v1/catalog/us/search", &search).await?;
    let data = root.pointer("/results/songs/data")?.as_array()?;

    let mut scored: Vec<(i32, Option<String>, Option<String>)> = Vec::new();
    for item in data {
        let Some(attrs) = item.get("attributes") else { continue };
        let r_name = attrs.get("name").and_then(Value::as_str).unwrap_or("");
        let r_artist = attrs.get("artistName").and_then(Value::as_str).unwrap_or("");
        let r_album = attrs
            .get("albumName")
            .or_else(|| attrs.get("collectionName"))
            .and_then(Value::as_str)
            .unwrap_or("");
        if is_blacklisted(r_name, r_album) {
            continue;
        }
        if !same_artist(r_artist, artist) || !same_song(r_name, title) {
            continue;
        }
        let result_secs = attrs
            .get("durationInMillis")
            .and_then(Value::as_f64)
            .map(|ms| ms / 1000.0);
        if !close_duration(result_secs, duration_sec) {
            continue;
        }
        let score = score_apple_candidate(r_name, r_artist, r_album, title, artist, album);
        if score < 12 {
            continue;
        }
        let direct = attrs.get("editorialVideo").and_then(extract_editorial_video);
        let album_id = extract_song_album_id(item, attrs).filter(|id| !id.starts_with("pl."));
        scored.push((score, direct, album_id));
    }
    scored.sort_by(|a, b| b.0.cmp(&a.0));

    for (_, direct, album_id) in scored {
        if let Some(url) = direct {
            return Some(url);
        }
        let Some(aid) = album_id else { continue };
        if !tried_albums.insert(aid.clone()) {
            continue;
        }
        if let Some(url) = fetch_apple_album_motion(http, &aid).await {
            return Some(url);
        }
    }
    None
}

async fn fetch_apple_album_motion(http: &reqwest::Client, album_id: &str) -> Option<String> {
    if album_id.starts_with("pl.") {
        return None;
    }
    let url = format!("https://amp-api.music.apple.com/v1/catalog/us/albums/{album_id}");
    let root = apple_get(http, &url, &[("extend", "editorialVideo"), ("include", "tracks")]).await?;
    let attrs = root.pointer("/data/0/attributes")?;
    let name = attrs.get("name").and_then(Value::as_str).unwrap_or("");
    if is_blacklisted(name, "") {
        return None;
    }
    attrs.get("editorialVideo").and_then(extract_editorial_video)
}

fn extract_editorial_video(ev: &Value) -> Option<String> {
    for key in [
        "motionDetailSquare",
        "motionSquareVideo1x1",
        "motionDetailRaw",
        "motionDetailTall",
        "motionTallVideo3x4",
        "motionDetailStatic",
    ] {
        let Some(asset) = ev.get(key) else { continue };
        for field in ["video", "videoUrl", "hlsUrl", "url"] {
            if let Some(u) = asset
                .get(field)
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
            {
                return Some(u.to_string());
            }
        }
    }
    let map = ev.as_object()?;
    for value in map.values() {
        for field in ["video", "videoUrl", "hlsUrl"] {
            if let Some(u) = value
                .get(field)
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
            {
                return Some(u.to_string());
            }
        }
    }
    None
}

fn extract_song_album_id(item: &Value, attrs: &Value) -> Option<String> {
    item.pointer("/relationships/albums/data/0/id")
        .and_then(Value::as_str)
        .or_else(|| attrs.get("collectionId").and_then(Value::as_str))
        .map(str::to_string)
        .or_else(|| {
            attrs
                .get("url")
                .and_then(Value::as_str)
                .and_then(|u| u.split("/album/").nth(1))
                .and_then(|rest| rest.split('?').next())
                .and_then(|rest| rest.rsplit('/').next())
                .filter(|id| !id.is_empty() && id.chars().all(|c| c.is_ascii_digit()))
                .map(str::to_string)
        })
}

async fn lookup_boidu_album(http: &reqwest::Client, query_name: &str, artist: &str) -> Option<String> {
    let resp = http
        .get(BOIDU_ALBUM_CANVAS)
        .query(&[("s", query_name), ("a", artist)])
        .timeout(Duration::from_secs(7))
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let body = resp.json::<Value>().await.ok()?;
    if let Some(r_artist) = body.get("artist").and_then(Value::as_str) {
        if !same_artist(r_artist, artist) {
            return None;
        }
    }
    if let Some(r_name) = body.get("name").and_then(Value::as_str) {
        if !same_album(r_name, query_name) && !same_song(r_name, query_name) {
            return None;
        }
    }
    // Prefer direct MP4 videoUrl when available, otherwise HLS animated URL
    body.get("videoUrl")
        .or_else(|| body.get("animated"))
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
}

async fn lookup_tidal(
    http: &reqwest::Client,
    title: &str,
    artist: &str,
    album: Option<&str>,
    duration_sec: Option<i64>,
) -> Option<String> {
    let query = match album.filter(|a| !a.trim().is_empty()) {
        Some(a) => format!("{artist} - {title} - {a}"),
        None => format!("{artist} - {title}"),
    };
    for base in TIDAL_INSTANCES {
        let Ok(resp) = http
            .get(format!("{base}search/"))
            .query(&[("s", query.as_str())])
            .timeout(Duration::from_secs(5))
            .send()
            .await
        else {
            continue;
        };
        if !resp.status().is_success() {
            continue;
        }
        let Ok(root) = resp.json::<Value>().await else { continue };
        let Some(items) = find_tracks_items(&root) else { continue };
        for track in items {
            let t_title = track.get("title").and_then(Value::as_str).unwrap_or("");
            if !same_song(t_title, title) {
                continue;
            }
            let artists_ok = track
                .get("artists")
                .and_then(Value::as_array)
                .is_some_and(|arr| {
                    arr.iter()
                        .filter_map(|a| a.get("name").and_then(Value::as_str))
                        .any(|n| same_artist(n, artist))
                });
            if !artists_ok {
                continue;
            }
            let track_secs = track.get("duration").and_then(Value::as_f64);
            if !close_duration(track_secs, duration_sec) {
                continue;
            }
            if let Some(vc) = track.pointer("/album/videoCover").and_then(Value::as_str) {
                let parts: Vec<&str> = vc.split('-').collect();
                if parts.len() == 5 {
                    return Some(format!(
                        "https://resources.tidal.com/videos/{}/{}/{}/{}/{}/1280x1280.mp4",
                        parts[0], parts[1], parts[2], parts[3], parts[4]
                    ));
                }
            }
        }
    }
    None
}

fn find_tracks_items(v: &Value) -> Option<&Vec<Value>> {
    if let Some(arr) = v.get("items").and_then(Value::as_array) {
        return Some(arr);
    }
    if let Some(sub) = v.get("tracks") {
        if let Some(found) = find_tracks_items(sub) {
            return Some(found);
        }
    }
    if let Some(obj) = v.as_object() {
        for val in obj.values() {
            if let Some(found) = find_tracks_items(val) {
                return Some(found);
            }
        }
    }
    None
}

// Downloads an HLS (.m3u8 fMP4) or direct .mp4 stream into a single cached local .mp4 file
async fn download_mp4(
    http: &reqwest::Client,
    url: &str,
    dest: &Path,
    target_side: u32,
    max_secs: f64,
) -> bool {
    let Some(dir) = dest.parent() else { return false };
    let _ = std::fs::create_dir_all(dir);
    let tmp = dest.with_extension("tmp.mp4");

    let mut media_url = url.to_string();
    let mut media_list: Option<String> = None;

    if media_url.contains(".m3u8") {
        let Some(text) = fetch_text(http, &media_url).await else { return false };
        if text.contains("#EXT-X-STREAM-INF:") {
            let Some(picked) = pick_variant(&media_url, &text, target_side) else { return false };
            media_url = picked;
            media_list = fetch_text(http, &media_url).await;
            if media_list.is_none() {
                return false;
            }
        } else {
            media_list = Some(text);
        }
    }

    let ok = match media_list {
        Some(playlist) => {
            download_hls_fmp4(http, &media_url, &playlist, &tmp, max_secs.min(MAX_PLAYLIST_SECS))
                .await
        }
        None => download_bytes_to_file(http, &media_url, None, &tmp).await,
    };

    if !ok {
        let _ = std::fs::remove_file(&tmp);
        return false;
    }
    if !tmp.metadata().is_ok_and(|m| m.len() > 8192) {
        let _ = std::fs::remove_file(&tmp);
        return false;
    }
    if std::fs::rename(&tmp, dest).is_err() {
        let _ = std::fs::remove_file(&tmp);
        return false;
    }
    true
}

#[derive(Clone, Debug)]
struct Segment {
    url: String,
    range: Option<(u64, u64)>,
}

async fn download_hls_fmp4(
    http: &reqwest::Client,
    base_url: &str,
    playlist: &str,
    dest: &Path,
    max_secs: f64,
) -> bool {
    let mut init: Option<Segment> = None;
    let mut segments: Vec<Segment> = Vec::new();
    let mut pending_range: Option<(u64, Option<u64>)> = None;
    let mut pending_dur = 0.0f64;
    let mut total_dur = 0.0f64;
    let mut last_end: Option<u64> = None;
    let mut full_playlist = true;

    for raw in playlist.lines() {
        let line = raw.trim();
        if line.is_empty() {
            continue;
        }
        if let Some(attrs) = line.strip_prefix("#EXT-X-MAP:") {
            if let Some(uri) = hls_attr(attrs, "URI") {
                let range = hls_attr(attrs, "BYTERANGE").and_then(|br| parse_byterange(br, None));
                if let Some((_, end)) = range {
                    last_end = Some(end);
                }
                init = Some(Segment {
                    url: resolve_link(base_url, uri),
                    range,
                });
            }
        } else if let Some(rest) = line.strip_prefix("#EXTINF:") {
            pending_dur = rest
                .split(',')
                .next()
                .and_then(|n| n.trim().parse::<f64>().ok())
                .unwrap_or(0.0);
        } else if let Some(rest) = line.strip_prefix("#EXT-X-BYTERANGE:") {
            pending_range = parse_raw_byterange(rest.trim());
        } else if !line.starts_with('#') {
            if !segments.is_empty() && total_dur >= max_secs {
                full_playlist = false;
                break;
            }
            let seg_url = resolve_link(base_url, line);
            let range = pending_range.take().map(|(len, explicit_off)| {
                let start = explicit_off.or(last_end).unwrap_or(0);
                let end = start + len;
                last_end = Some(end);
                (start, end)
            });
            segments.push(Segment { url: seg_url, range });
            total_dur += pending_dur;
            pending_dur = 0.0;
        }
    }

    if segments.is_empty() {
        return false;
    }
    if init.is_none()
        && segments[0]
            .url
            .split('?')
            .next()
            .is_some_and(|u| u.ends_with(".ts"))
    {
        return false;
    }

    let mut all: Vec<&Segment> = Vec::with_capacity(segments.len() + 1);
    if let Some(ref map) = init {
        all.push(map);
    }
    all.extend(segments.iter());

    let single_file = all.iter().all(|s| s.url == all[0].url);
    if single_file {
        let contiguous = all.iter().try_fold(0u64, |expected, s| {
            let (start, end) = s.range?;
            (start == expected && end > start).then_some(end)
        });
        if let Some(total_end) = contiguous {
            if (total_end as usize) <= MAX_CLIP_BYTES {
                let range = if full_playlist { None } else { Some((0, total_end)) };
                return download_bytes_to_file(http, &all[0].url, range, dest).await;
            }
        }
    }

    let Ok(mut file) = std::fs::File::create(dest) else { return false };
    let mut written = 0usize;
    for seg in all {
        let Some(chunk) = fetch_bytes(http, &seg.url, seg.range).await else { return false };
        if written + chunk.len() > MAX_CLIP_BYTES {
            break;
        }
        if file.write_all(&chunk).is_err() {
            return false;
        }
        written += chunk.len();
    }
    written > 4096
}

fn pick_variant(master: &str, list: &str, side: u32) -> Option<String> {
    let mut found: Vec<(bool, bool, u32, u64, String)> = Vec::new();
    let mut lines = list.lines().map(str::trim);
    while let Some(line) = lines.next() {
        let Some(attrs) = line.strip_prefix("#EXT-X-STREAM-INF:") else { continue };
        let Some(uri) = lines.by_ref().find(|l| !l.is_empty() && !l.starts_with('#')) else { break };
        let short = hls_attr(attrs, "RESOLUTION")
            .and_then(|r| r.split_once('x'))
            .and_then(|(w, h)| Some(w.parse::<u32>().ok()?.min(h.parse().ok()?)))
            .unwrap_or(0);
        let codecs = hls_attr(attrs, "CODECS").unwrap_or("");
        let avc = codecs.contains("avc1") || codecs.contains("avc3");
        let sdr = hls_attr(attrs, "VIDEO-RANGE").is_none_or(|v| v.eq_ignore_ascii_case("SDR"));
        let rate = hls_attr(attrs, "BANDWIDTH")
            .and_then(|b| b.parse().ok())
            .unwrap_or(u64::MAX);
        found.push((avc, sdr, short, rate, resolve_link(master, uri)));
    }
    let any_avc = found.iter().any(|v| v.0);
    let any_sdr_avc = found.iter().any(|v| v.0 && v.1);
    let pool: Vec<&(bool, bool, u32, u64, String)> = found
        .iter()
        .filter(|v| {
            if any_sdr_avc {
                v.0 && v.1
            } else if any_avc {
                v.0
            } else {
                true
            }
        })
        .collect();
    let min_side = side * 9 / 10;
    pool.iter()
        .filter(|v| v.2 >= min_side)
        .min_by_key(|v| (v.2, v.3))
        .or_else(|| pool.iter().max_by_key(|v| (v.2, std::cmp::Reverse(v.3))))
        .map(|v| v.4.clone())
}

fn hls_attr<'a>(attrs: &'a str, key: &str) -> Option<&'a str> {
    let mut rest = attrs;
    while !rest.is_empty() {
        let (name, after) = rest.split_once('=')?;
        let (value, next) = match after.strip_prefix('"') {
            Some(quoted) => {
                let end = quoted.find('"')?;
                (&quoted[..end], quoted[end + 1..].trim_start_matches(','))
            }
            None => after.split_once(',').unwrap_or((after, "")),
        };
        if name.trim() == key {
            return Some(value);
        }
        rest = next;
    }
    None
}

fn resolve_link(base: &str, link: &str) -> String {
    if link.starts_with("http://") || link.starts_with("https://") {
        return link.to_string();
    }
    let base = base.split(['?', '#']).next().unwrap_or(base);
    if let Some(path) = link.strip_prefix('/') {
        let origin_end = base.find("://").map_or(0, |i| i + 3);
        let host_end = base[origin_end..]
            .find('/')
            .map_or(base.len(), |i| origin_end + i);
        return format!("{}/{path}", &base[..host_end]);
    }
    match base.rfind('/') {
        Some(i) => format!("{}/{link}", &base[..i]),
        None => link.to_string(),
    }
}

fn parse_raw_byterange(spec: &str) -> Option<(u64, Option<u64>)> {
    match spec.split_once('@') {
        Some((len, off)) => Some((len.parse().ok()?, Some(off.parse().ok()?))),
        None => Some((spec.parse().ok()?, None)),
    }
}

fn parse_byterange(spec: &str, prev_end: Option<u64>) -> Option<(u64, u64)> {
    let (len, off) = parse_raw_byterange(spec)?;
    let start = off.or(prev_end).unwrap_or(0);
    Some((start, start + len))
}

async fn fetch_text(http: &reqwest::Client, url: &str) -> Option<String> {
    let resp = http
        .get(url)
        .timeout(Duration::from_secs(10))
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    resp.text().await.ok()
}

async fn fetch_bytes(
    http: &reqwest::Client,
    url: &str,
    range: Option<(u64, u64)>,
) -> Option<Vec<u8>> {
    let mut req = http.get(url).timeout(Duration::from_secs(30));
    if let Some((start, end)) = range {
        req = req.header("Range", format!("bytes={start}-{}", end.saturating_sub(1)));
    }
    let resp = req.send().await.ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let bytes = resp.bytes().await.ok()?;
    if bytes.len() > MAX_CLIP_BYTES {
        return None;
    }
    Some(bytes.to_vec())
}

async fn download_bytes_to_file(
    http: &reqwest::Client,
    url: &str,
    range: Option<(u64, u64)>,
    dest: &Path,
) -> bool {
    let Some(bytes) = fetch_bytes(http, url, range).await else { return false };
    std::fs::write(dest, &bytes).is_ok()
}

fn prune_cache(dir: &Path, keep: usize) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    let mut files: Vec<(std::time::SystemTime, PathBuf)> = entries
        .flatten()
        .filter_map(|e| {
            let p = e.path();
            let m = e.metadata().ok()?;
            if m.is_file() {
                Some((m.modified().ok()?, p))
            } else {
                None
            }
        })
        .collect();
    if files.len() <= keep {
        return;
    }
    files.sort_by_key(|(t, _)| *t);
    for (_, p) in files.iter().take(files.len() - keep) {
        let _ = std::fs::remove_file(p);
    }
}

fn unix_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}

fn base64url(text: &str) -> Option<String> {
    let mut bits = 0u32;
    let mut count = 0u32;
    let mut out = Vec::with_capacity(text.len() * 3 / 4);
    for c in text.bytes() {
        let v = match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'-' | b'+' => 62,
            b'_' | b'/' => 63,
            b'=' => break,
            _ => return None,
        };
        bits = (bits << 6) | v as u32;
        count += 6;
        if count >= 8 {
            count -= 8;
            out.push((bits >> count) as u8);
            bits &= (1 << count) - 1;
        }
    }
    String::from_utf8(out).ok()
}

fn cache_get<T: Clone>(
    cell: &OnceLock<Mutex<HashMap<String, (Option<T>, Instant)>>>,
    key: &str,
) -> Option<Option<T>> {
    let map = cell.get_or_init(|| Mutex::new(HashMap::new()));
    let guard = map.lock().ok()?;
    let (val, expires) = guard.get(key)?;
    (Instant::now() < *expires).then(|| val.clone())
}

fn cache_put<T: Clone>(
    cell: &OnceLock<Mutex<HashMap<String, (Option<T>, Instant)>>>,
    key: String,
    val: Option<T>,
) {
    let map = cell.get_or_init(|| Mutex::new(HashMap::new()));
    if let Ok(mut guard) = map.lock() {
        let now = Instant::now();
        if guard.len() >= MAX_CACHE_ENTRIES {
            guard.retain(|_, (_, exp)| *exp > now);
            if guard.len() >= MAX_CACHE_ENTRIES {
                guard.clear();
            }
        }
        let ttl = if val.is_some() { HIT_TTL } else { MISS_TTL };
        guard.insert(key, (val, now + ttl));
    }
}

fn score_apple_candidate(
    r_name: &str,
    r_artist: &str,
    r_album: &str,
    term: &str,
    artist: &str,
    album: Option<&str>,
) -> i32 {
    let mut score = 0;
    if !artist.is_empty() {
        if r_artist.eq_ignore_ascii_case(artist) {
            score += 10;
        } else {
            score += 5;
        }
    } else {
        score += 5;
    }
    let name_lower = r_name.to_lowercase();
    let term_lower = term.to_lowercase();
    if name_lower == term_lower {
        score += 15;
    } else if name_lower.contains(&term_lower) || term_lower.contains(&name_lower) {
        score += 7;
    } else {
        score -= 10;
    }
    for word in [
        "deluxe",
        "expanded",
        "remastered",
        "remix",
        "version",
        "edit",
        "mix",
        "bonus",
    ] {
        let in_term = term_lower.contains(word);
        let in_result = name_lower.contains(word);
        if in_term && in_result {
            score += 5;
        } else if !in_term && in_result {
            score -= 3;
        }
    }
    if let Some(alb) = album.filter(|a| !a.is_empty()) {
        if !r_album.is_empty() {
            let ra = r_album.to_lowercase();
            let wa = alb.to_lowercase();
            if ra == wa {
                score += 20;
            } else if ra.contains(&wa) || wa.contains(&ra) {
                score += 10;
            }
        }
    }
    score
}

fn is_blacklisted(name: &str, collection: &str) -> bool {
    let n = name.to_lowercase();
    let c = collection.to_lowercase();
    for bad in ["playlist", "set list", "essentials", "session"] {
        if n.contains(bad) || c.contains(bad) {
            return true;
        }
    }
    for bad in ["dj mix", "mixed", "apple music", "today's hits"] {
        if c.contains(bad) {
            return true;
        }
    }
    false
}

fn clean_song_title(raw: &str) -> String {
    let mut s = raw.trim().to_string();
    while let (Some(a), Some(b)) = (s.find('['), s.find(']')) {
        if b > a {
            s.replace_range(a..=b, " ");
        } else {
            break;
        }
    }
    let mut search_from = 0usize;
    while let Some(rel_a) = s[search_from..].find('(') {
        let a = search_from + rel_a;
        let Some(rel_b) = s[a + 1..].find(')') else { break };
        let b = a + 1 + rel_b;
        let inner = s[a + 1..b].trim().to_lowercase();
        let drop_it = inner.starts_with("feat")
            || inner.starts_with("ft.")
            || inner.starts_with("ft ")
            || inner.starts_with("with ")
            || [
                "official",
                "music video",
                "video",
                "mv",
                "lyric",
                "audio",
                "visualizer",
                "live",
                "remaster",
                "version",
                "edit",
                "mix",
                "remix",
            ]
            .iter()
            .any(|w| inner.contains(w));
        if drop_it {
            s.replace_range(a..=b, " ");
            search_from = a;
        } else {
            search_from = b + 1;
        }
    }
    for sep in [" - ", " – ", " — "] {
        if let Some(pos) = s.find(sep) {
            let tail = s[pos + sep.len()..].to_lowercase();
            if [
                "official",
                "music video",
                "video",
                "mv",
                "lyric",
                "audio",
                "visualizer",
                "live",
                "remaster",
                "version",
                "edit",
                "mix",
                "remix",
            ]
            .iter()
            .any(|w| tail.contains(w))
            {
                s.truncate(pos);
                break;
            }
        }
    }
    s.trim_matches('-')
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn clean_artist_name(raw: &str) -> String {
    let mut cut = raw.len();
    for sep in [
        ",",
        "&",
        "·",
        "×",
        " x ",
        " X ",
        " feat.",
        " feat ",
        " ft.",
        " ft ",
        " featuring ",
        " with ",
    ] {
        if let Some(pos) = raw.to_lowercase().find(&sep.to_lowercase()) {
            cut = cut.min(pos);
        }
    }
    raw[..cut].split_whitespace().collect::<Vec<_>>().join(" ")
}

fn fold(s: &str) -> String {
    s.nfkd()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

fn title_key(title: &str) -> String {
    let mut s = title.to_string();
    for (open, close) in [('(', ')'), ('[', ']')] {
        while let Some(a) = s.find(open) {
            let Some(rel_b) = s[a + 1..].find(close) else { break };
            s.replace_range(a..=a + 1 + rel_b, " ");
        }
    }
    for sep in [" - ", " – ", " — "] {
        if let Some(pos) = s.find(sep) {
            s.truncate(pos);
        }
    }
    fold(&s)
}

fn has_other_take(text: &str) -> bool {
    let lower = text.to_lowercase();
    if lower.contains("sped up") {
        return true;
    }
    lower.split(|c: char| !c.is_alphanumeric()).any(|w| {
        matches!(
            w,
            "live"
                | "remix"
                | "instrumental"
                | "acoustic"
                | "karaoke"
                | "slowed"
                | "nightcore"
                | "8d"
                | "demo"
                | "inst"
        )
    })
}

fn same_song(candidate: &str, wanted: &str) -> bool {
    let key = title_key(candidate);
    if key.is_empty() || key != title_key(wanted) {
        return false;
    }
    !has_other_take(candidate) || has_other_take(wanted)
}

fn same_album(candidate: &str, wanted: &str) -> bool {
    let (a, b) = (title_key(candidate), title_key(wanted));
    !a.is_empty() && !b.is_empty() && (a == b || a.contains(&b) || b.contains(&a))
}

fn same_artist(candidate: &str, wanted: &str) -> bool {
    let (a, b) = (fold(candidate), fold(wanted));
    !a.is_empty() && !b.is_empty() && (a.contains(&b) || b.contains(&a))
}

fn close_duration(candidate_secs: Option<f64>, wanted_secs: Option<i64>) -> bool {
    let (Some(c), Some(w)) = (candidate_secs, wanted_secs) else { return true };
    if c <= 0.0 || w <= 0 {
        return true;
    }
    (c - w as f64).abs() <= DURATION_TOLERANCE_SECS
}
