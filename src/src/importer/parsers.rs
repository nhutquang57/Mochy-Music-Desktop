use regex::Regex;
use serde_json::Value;
use std::sync::OnceLock;

pub(super) fn parse_spotify_embed(html: &str) -> (String, Vec<String>) {
    static NEXT_DATA_RE: OnceLock<Regex> = OnceLock::new();
    let re = NEXT_DATA_RE.get_or_init(|| {
        Regex::new(r#"<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)</script>"#).unwrap()
    });
    let mut title = "Spotify Import".to_string();
    let mut queries = Vec::new();

    if let Some(caps) = re.captures(html) {
        if let Ok(val) = serde_json::from_str::<Value>(&caps[1]) {
            let entity = &val["props"]["pageProps"]["state"]["data"]["entity"];
            if let Some(name) = entity["name"].as_str() {
                title = name.to_string();
            } else if let Some(name) = entity["title"].as_str() {
                title = name.to_string();
            }
            if let Some(list) = entity["trackList"].as_array() {
                for tr in list {
                    let t = tr["title"].as_str().unwrap_or("");
                    let sub = tr["subtitle"].as_str().unwrap_or("");
                    if !t.is_empty() {
                        queries.push(if sub.is_empty() {
                            t.to_string()
                        } else {
                            format!("{} {}", sub.replace('\u{a0}', " "), t)
                        });
                    }
                }
            } else if let Some(t) = entity["name"].as_str().or_else(|| entity["title"].as_str()) {
                let artists: Vec<&str> = entity["artists"]
                    .as_array()
                    .map(|arr| arr.iter().filter_map(|a| a["name"].as_str()).collect())
                    .unwrap_or_default();
                let a = artists.join(" ");
                queries.push(if a.is_empty() {
                    t.to_string()
                } else {
                    format!("{} {}", a, t)
                });
            }
        }
    }
    (title, queries)
}

pub(super) fn parse_apple_music_html(html: &str) -> (String, Vec<String>) {
    static LD_JSON_RE: OnceLock<Regex> = OnceLock::new();
    let mut title = "Apple Music Import".to_string();
    let mut queries = Vec::new();
    let re = LD_JSON_RE.get_or_init(|| {
        Regex::new(r#"<script[^>]*type="application/ld\+json"[^>]*>([\s\S]*?)</script>"#).unwrap()
    });
    for caps in re.captures_iter(html) {
        if let Ok(val) = serde_json::from_str::<Value>(&caps[1]) {
            if let Some(n) = val["name"].as_str() {
                title = n.to_string();
            }
            if let Some(tracks) = val["track"].as_array() {
                for tr in tracks {
                    let name = tr["name"].as_str().unwrap_or("");
                    let artist = tr["byArtist"]
                        .as_array()
                        .and_then(|a| a.first())
                        .and_then(|a| a["name"].as_str())
                        .or_else(|| tr["byArtist"]["name"].as_str())
                        .unwrap_or("");
                    if !name.is_empty() {
                        queries.push(if artist.is_empty() {
                            name.to_string()
                        } else {
                            format!("{} {}", artist, name)
                        });
                    }
                }
            }
        }
    }
    (title, queries)
}

pub(super) fn parse_csv_row(line: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut in_quotes = false;
    let mut chars = line.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '"' => {
                if in_quotes && chars.peek() == Some(&'"') {
                    chars.next();
                    cur.push('"');
                } else {
                    in_quotes = !in_quotes;
                }
            }
            ',' if !in_quotes => {
                out.push(cur.trim().to_string());
                cur.clear();
            }
            _ => cur.push(c),
        }
    }
    out.push(cur.trim().to_string());
    out
}
