use regex::Regex;
use std::sync::OnceLock;

pub struct LyricsMatch;

impl LyricsMatch {
    pub fn clean_title(title: &str) -> String {
        static TITLE_PATTERNS: OnceLock<Vec<Regex>> = OnceLock::new();
        let regexes = TITLE_PATTERNS.get_or_init(|| {
            [
                r"(?i)\s*\(.*?(official|video|audio|lyrics|lyric|visualizer|hd|hq|4k|remaster|remix|live|acoustic|version|edit|extended|radio|clean|explicit).*?\)",
                r"(?i)\s*\[.*?(official|video|audio|lyrics|lyric|visualizer|hd|hq|4k|remaster|remix|live|acoustic|version|edit|extended|radio|clean|explicit).*?\]",
                r"\s*【.*?】",
                r"\s*\|.*$",
                r"(?i)\s*-\s*(official|video|audio|lyrics|lyric|visualizer).*$",
                r"(?i)\s*\(feat\..*?\)",
                r"(?i)\s*\(ft\..*?\)",
                r"(?i)\s*feat\..*$",
                r"(?i)\s*ft\..*$",
            ]
            .iter()
            .filter_map(|pat| Regex::new(pat).ok())
            .collect()
        });
        let mut cleaned = title.trim().to_string();
        for re in regexes {
            cleaned = re.replace_all(&cleaned, "").into_owned();
        }
        cleaned.trim().to_string()
    }

    /// Detects cover/utaite YouTube titles like:
    ///   "give it back (Cö shu Nie) / ダズビー COVER"
    ///   "アイドル / YOASOBI (Cover)"
    ///   "Song Name【歌ってみた】"
    /// and returns `(core_title, original_artist_hint)` so providers can find the original
    /// Japanese lyrics when searching the full YouTube cover title returns nothing.
    pub fn cover_fallback(title: &str, artist: &str) -> Option<(String, String)> {
        static COVER_MARKER_RE: OnceLock<Regex> = OnceLock::new();
        static SLASH_TAIL_RE: OnceLock<Regex> = OnceLock::new();
        static PAREN_ARTIST_RE: OnceLock<Regex> = OnceLock::new();
        static COVER_TAG_RE: OnceLock<Regex> = OnceLock::new();

        let cover_marker = COVER_MARKER_RE.get_or_init(|| {
            Regex::new(r"(?i)(cover|カバー|歌ってみた|utattemita|covered\s+by|翻唱|翻自)").unwrap()
        });
        let slash_tail = SLASH_TAIL_RE.get_or_init(|| Regex::new(r"\s*[/／]\s*.*$").unwrap());
        let paren_artist =
            PAREN_ARTIST_RE.get_or_init(|| Regex::new(r"[（(]([^()（）]{1,48})[)）]").unwrap());
        let cover_tag = COVER_TAG_RE.get_or_init(|| {
            Regex::new(r"(?i)\s*[(（\[【][^()（）\[\]【】]*(cover|カバー|歌ってみた|utattemita|ver\.?|version|covered\s+by|翻唱|翻自)[^()（）\[\]【】]*[)）\]】]").unwrap()
        });

        let cleaned = Self::clean_title(title);
        let is_cover = cover_marker.is_match(&cleaned)
            || cleaned.contains('/')
            || cleaned.contains('／');
        if !is_cover {
            return None;
        }

        // First strip explicit cover tags like "(Cover)", "【歌ってみた】"
        let without_tags = cover_tag.replace_all(&cleaned, "").into_owned();
        // Strip trailing "/ Artist COVER" or "／ ダズビー COVER"
        let before_slash = slash_tail.replace(&without_tags, "").trim().to_string();

        let mut orig_artist = String::new();
        let mut core_title = before_slash.clone();

        // Look for original artist inside parentheses like "give it back (Cö shu Nie)"
        if let Some(caps) = paren_artist.captures(&before_slash) {
            let inside = caps.get(1).map(|m| m.as_str().trim()).unwrap_or("");
            let stripped = paren_artist.replace(&before_slash, "").trim().to_string();
            if !stripped.is_empty() && !inside.is_empty() && !cover_marker.is_match(inside) {
                core_title = stripped;
                orig_artist = inside.to_string();
            }
        }

        // Clean stray trailing cover keywords if no slash was used (e.g., "give it back COVER")
        if let Ok(re) = Regex::new(r"(?i)\s+(cover|カバー|歌ってみた)\s*$") {
            core_title = re.replace(&core_title, "").trim().to_string();
        }

        let core_title = core_title.trim().to_string();
        if core_title.is_empty() {
            return None;
        }

        // Avoid redundant fallback if nothing actually changed
        if Self::normalize(&core_title) == Self::normalize(&cleaned)
            && (orig_artist.is_empty()
                || Self::normalize(&orig_artist) == Self::normalize(artist))
        {
            return None;
        }

        Some((core_title, orig_artist))
    }

    pub fn clean_artist(artist: &str) -> String {
        let trimmed = artist.trim();
        let lower = trimmed.to_lowercase();
        let separators = [
            " & ",
            " and ",
            ", ",
            " x ",
            " feat. ",
            " feat ",
            " ft. ",
            " ft ",
            " featuring ",
            " with ",
        ];
        for sep in separators {
            if let Some(idx) = lower.find(sep) {
                return trimmed[..idx].trim().to_string();
            }
        }
        trimmed.to_string()
    }

    pub fn normalize(text: &str) -> String {
        static NORM_RE: OnceLock<Regex> = OnceLock::new();
        let re = NORM_RE.get_or_init(|| Regex::new(r"\s*[(（\[【「『《].*?[)）\]】」』》]").unwrap());
        let stripped = re.replace_all(text, "");
        stripped
            .to_lowercase()
            .chars()
            .filter(|c| c.is_alphanumeric())
            .collect()
    }

    pub fn similarity(first: &str, second: &str) -> f64 {
        let a = first.trim().to_lowercase();
        let b = second.trim().to_lowercase();
        if a == b {
            return 1.0;
        }
        if a.is_empty() || b.is_empty() {
            return 0.0;
        }
        let contains: f64 = if a.contains(&b) || b.contains(&a) {
            0.8
        } else {
            0.0
        };
        let ac: Vec<char> = a.chars().collect();
        let bc: Vec<char> = b.chars().collect();
        let dist = Self::levenshtein(&ac, &bc);
        let max_len = ac.len().max(bc.len()) as f64;
        contains.max(1.0 - (dist as f64) / max_len)
    }

    fn levenshtein(a: &[char], b: &[char]) -> usize {
        if a.is_empty() {
            return b.len();
        }
        if b.is_empty() {
            return a.len();
        }
        let mut prev: Vec<usize> = (0..=b.len()).collect();
        let mut curr = vec![0; b.len() + 1];
        for i in 1..=a.len() {
            curr[0] = i;
            for j in 1..=b.len() {
                let cost = if a[i - 1] == b[j - 1] { 0 } else { 1 };
                curr[j] = (prev[j] + 1).min(curr[j - 1] + 1).min(prev[j - 1] + cost);
            }
            std::mem::swap(&mut prev, &mut curr);
        }
        prev[b.len()]
    }
}

pub struct TrackCandidate<Ref> {
    pub titles: Vec<String>,
    pub artists: Vec<String>,
    pub duration_sec: i64,
    pub r#ref: Ref,
}

pub fn best_match<Ref: Clone>(
    candidates: &[TrackCandidate<Ref>],
    title: &str,
    artist: &str,
    duration_sec: i64,
) -> Option<Ref> {
    best_match_tol(candidates, title, artist, duration_sec, 8)
}

pub fn best_match_tol<Ref: Clone>(
    candidates: &[TrackCandidate<Ref>],
    title: &str,
    artist: &str,
    duration_sec: i64,
    max_duration_diff: i64,
) -> Option<Ref> {
    let wanted_title = LyricsMatch::normalize(title);
    let wanted_artist = LyricsMatch::normalize(artist);
    if wanted_title.is_empty() {
        return None;
    }
    let mut best: Option<(Ref, i32)> = None;
    for candidate in candidates {
        if duration_sec > 0 && (candidate.duration_sec - duration_sec).abs() > max_duration_diff {
            continue;
        }
        let title_score = candidate
            .titles
            .iter()
            .map(|t| LyricsMatch::normalize(t))
            .filter(|n| !n.is_empty())
            .map(|name| {
                if name == wanted_title {
                    2
                } else if name.contains(&wanted_title) || wanted_title.contains(&name) {
                    1
                } else {
                    0
                }
            })
            .max()
            .unwrap_or(0);
        if title_score == 0 {
            continue;
        }
        let artist_score = if !wanted_artist.is_empty()
            && candidate
                .artists
                .iter()
                .map(|a| LyricsMatch::normalize(a))
                .any(|name| {
                    !name.is_empty()
                        && (wanted_artist.contains(&name) || name.contains(&wanted_artist))
                }) {
            2
        } else {
            0
        };
        let score = title_score + artist_score;
        if best.as_ref().map(|(_, s)| score > *s).unwrap_or(true) {
            best = Some((candidate.r#ref.clone(), score));
        }
    }
    best.map(|(r, _)| r)
}

#[derive(Clone, Debug)]
pub struct TimedLine {
    pub start_ms: i64,
    pub text: String,
    pub words: Vec<(String, i64, i64)>,
}

impl TimedLine {
    pub fn stamp(ms: i64) -> String {
        format!(
            "[{:02}:{:02}.{:03}]",
            ms / 60_000,
            (ms / 1000) % 60,
            ms % 1000
        )
    }

    pub fn to_lrc(lines: &[TimedLine]) -> String {
        let mut out = String::new();
        for line in lines {
            out.push_str(&Self::stamp(line.start_ms));
            out.push_str(&line.text);
            out.push('\n');
            let words: Vec<(String, i64, i64)> = line
                .words
                .iter()
                .map(|(t, s, e)| {
                    let clean: String = t.trim().chars().filter(|c| !":|<>".contains(*c)).collect();
                    (clean, *s, *e)
                })
                .filter(|(t, _, _)| !t.is_empty())
                .collect();
            if !words.is_empty() {
                let joined: String = words
                    .into_iter()
                    .map(|(t, s, e)| {
                        format!("{}:{}:{}", t, (s as f64) / 1000.0, (e as f64) / 1000.0)
                    })
                    .collect::<Vec<_>>()
                    .join("|");
                out.push('<');
                out.push_str(&joined);
                out.push_str(">\n");
            }
        }
        out.trim().to_string()
    }

    pub fn without_credits(lines: &[TimedLine]) -> Vec<TimedLine> {
        static CREDIT_RE: OnceLock<Regex> = OnceLock::new();
        let re = CREDIT_RE.get_or_init(|| Regex::new(r"^[^:：]{1,32}[:：].+$").unwrap());
        let is_credit = |line: &TimedLine| -> bool {
            if !re.is_match(&line.text) {
                return false;
            }
            let label = line
                .text
                .split(|c| c == ':' || c == '：')
                .next()
                .unwrap_or("");
            label.split_whitespace().count() <= 4
        };
        let head_cut = lines
            .iter()
            .take(15)
            .rposition(is_credit)
            .map(|i| i + 1)
            .unwrap_or(0);
        let body = &lines[head_cut..];
        let tail_start = body.len().saturating_sub(6);
        if let Some(rel) = body[tail_start..].iter().position(is_credit) {
            return body[..tail_start + rel].to_vec();
        }
        body.to_vec()
    }

    pub fn has_lyrics(lines: &[TimedLine]) -> bool {
        let sung: Vec<&TimedLine> = lines.iter().filter(|l| !l.text.trim().is_empty()).collect();
        !sung.is_empty() && !sung.iter().any(|l| l.text.contains("纯音乐"))
    }
}

pub fn parse_lrc_lines(lrc: &str) -> Vec<TimedLine> {
    static LRC_LINE_RE: OnceLock<Regex> = OnceLock::new();
    let re = LRC_LINE_RE
        .get_or_init(|| Regex::new(r"^\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\](.*)$").unwrap());
    lrc.lines()
        .filter_map(|raw| {
            let row = raw.trim();
            let caps = re.captures(row)?;
            let minutes = caps.get(1)?.as_str().parse::<i64>().unwrap_or(0);
            let seconds = caps.get(2)?.as_str().parse::<i64>().unwrap_or(0);
            let frac = caps.get(3).map(|m| m.as_str()).unwrap_or("0");
            let padded = format!("{}000", frac);
            let millis = padded[..3].parse::<i64>().unwrap_or(0);
            let text = caps.get(4)?.as_str().trim().to_string();
            Some(TimedLine {
                start_ms: minutes * 60_000 + seconds * 1000 + millis,
                text,
                words: Vec::new(),
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cover_fallback_extracts_original_title_and_artist() {
        let res = LyricsMatch::cover_fallback("give it back (Cö shu Nie) / ダズビー COVER", "DAZBEE");
        assert_eq!(
            res,
            Some(("give it back".to_string(), "Cö shu Nie".to_string()))
        );
    }

    #[test]
    fn cover_fallback_returns_none_for_regular_track() {
        let res = LyricsMatch::cover_fallback("give it back", "Cö shu Nie");
        assert_eq!(res, None);
    }
}
