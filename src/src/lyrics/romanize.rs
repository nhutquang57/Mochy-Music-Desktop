use crate::lyrics::models::{Lyrics, Ruby};
use lindera::dictionary::load_dictionary;
use lindera::mode::Mode;
use lindera::segmenter::Segmenter;
use std::borrow::Cow;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum RomanScript {
    Latin,
    Japanese,
    Korean,
    Chinese,
    Cyrillic,
}

pub fn detect_script(lines: &[String]) -> RomanScript {
    let (mut kana, mut hangul, mut han, mut cyrillic) = (0usize, 0usize, 0usize, 0usize);
    for line in lines {
        for c in line.chars() {
            let u = c as u32;
            if (0x3040..=0x30FF).contains(&u) {
                kana += 1;
            } else if (0xAC00..=0xD7A3).contains(&u) {
                hangul += 1;
            } else if (0x4E00..=0x9FFF).contains(&u) || (0x3400..=0x4DBF).contains(&u) {
                han += 1;
            } else if (0x0400..=0x04FF).contains(&u) {
                cyrillic += 1;
            }
        }
    }
    if kana >= 3 {
        RomanScript::Japanese
    } else if hangul >= 3 {
        RomanScript::Korean
    } else if han >= 3 {
        RomanScript::Chinese
    } else if cyrillic >= 3 {
        RomanScript::Cyrillic
    } else {
        RomanScript::Latin
    }
}

fn is_kana(c: char) -> bool {
    matches!(c as u32, 0x3040..=0x30FF | 0x31F0..=0x31FF)
}

fn is_han(c: char) -> bool {
    matches!(c as u32, 0x4E00..=0x9FFF | 0x3400..=0x4DBF | 0xF900..=0xFAFF)
}

pub fn romanize_offline(text: &str, script: RomanScript) -> Option<String> {
    let out = match script {
        RomanScript::Korean => romanize_hangul(text),
        RomanScript::Japanese => romanize_kana(text),
        RomanScript::Cyrillic => romanize_cyrillic(text),
        _ => return None,
    };
    let trimmed = out.trim();
    if trimmed.is_empty() || trimmed == text.trim() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

fn utf8_range_to_utf16(text: &str, start: usize, end: usize) -> Option<(usize, usize)> {
    let s = start.min(text.len());
    let e = end.min(text.len());
    if s >= e || !text.is_char_boundary(s) || !text.is_char_boundary(e) {
        return None;
    }
    let u16_start = text[..s].encode_utf16().count();
    let u16_len = text[s..e].encode_utf16().count();
    Some((u16_start, u16_start + u16_len))
}

pub async fn populate_romanisation(lyrics: &mut Lyrics) {
    if lyrics.lines.iter().any(|l| !l.ruby.is_empty()) {
        return;
    }
    let texts: Vec<String> = lyrics.lines.iter().map(|l| l.text.clone()).collect();
    let script = detect_script(&texts);
    match script {
        RomanScript::Latin => {}
        RomanScript::Japanese | RomanScript::Chinese => {
            let rubies = tokio::task::spawn_blocking(move || {
                texts.iter().map(|t| ruby_for(t, script)).collect::<Vec<_>>()
            })
            .await
            .unwrap_or_default();
            for (line, ruby) in lyrics.lines.iter_mut().zip(rubies) {
                if ruby.is_empty() {
                    continue;
                }
                line.ruby = ruby
                    .into_iter()
                    .filter_map(|r| {
                        let (start, end) = utf8_range_to_utf16(&line.text, r.start, r.end)?;
                        Some(Ruby {
                            start,
                            end,
                            text: r.text,
                        })
                    })
                    .collect();
            }
        }
        _ => {
            for line in lyrics
                .lines
                .iter_mut()
                .filter(|l| l.sub_line.as_deref().is_none_or(|s| s.trim().is_empty()))
            {
                line.sub_line = romanize_offline(&line.text, script);
            }
        }
    }
}

pub fn ruby_for(text: &str, script: RomanScript) -> Vec<Ruby> {
    match script {
        RomanScript::Japanese => japanese_ruby(text),
        RomanScript::Chinese => {
            use pinyin::ToPinyin;
            text.char_indices()
                .filter(|(_, c)| is_han(*c))
                .filter_map(|(at, c)| {
                    c.to_pinyin().map(|p| Ruby {
                        start: at,
                        end: at + c.len_utf8(),
                        text: p.plain().to_string(),
                    })
                })
                .collect()
        }
        _ => Vec::new(),
    }
}

#[allow(dead_code)]
pub fn reading_line(text: &str, ruby: &[Ruby]) -> String {
    let mut out = String::new();
    let mut at = 0;
    for token in ruby {
        if token.start > at {
            out.push_str(&text[at..token.start.min(text.len())]);
        }
        if !out.is_empty() && !out.ends_with(char::is_whitespace) {
            out.push(' ');
        }
        out.push_str(&token.text);
        at = at.max(token.end);
    }
    if at < text.len() {
        out.push_str(&text[at..]);
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

const DICT_IDLE_TTL: Duration = Duration::from_secs(60);
static SEGMENTER: Mutex<Option<(Arc<Segmenter>, Instant)>> = Mutex::new(None);
static SEGMENTER_FAILED: AtomicBool = AtomicBool::new(false);

fn segmenter() -> Option<Arc<Segmenter>> {
    if SEGMENTER_FAILED.load(Ordering::Relaxed) {
        return None;
    }
    let now = Instant::now();
    let mut slot = SEGMENTER.lock().ok()?;
    if let Some((seg, last_used)) = slot.as_mut() {
        *last_used = now;
        return Some(seg.clone());
    }
    match load_dictionary("embedded://ipadic")
        .ok()
        .map(|d| Arc::new(Segmenter::new(Mode::Normal, d, None)))
    {
        Some(seg) => {
            *slot = Some((seg.clone(), now));
            Some(seg)
        }
        None => {
            SEGMENTER_FAILED.store(true, Ordering::Relaxed);
            None
        }
    }
}

#[allow(dead_code)]
pub fn sweep_idle() -> bool {
    let Ok(mut slot) = SEGMENTER.lock() else {
        return false;
    };
    let expired = slot
        .as_ref()
        .is_some_and(|(_, last_used)| last_used.elapsed() >= DICT_IDLE_TTL);
    if expired {
        *slot = None;
        return true;
    }
    false
}

fn reading_of(seg: &Segmenter, surface: &str, reading: Option<&str>) -> Option<String> {
    if let Some(r) = reading.filter(|r| !r.is_empty() && *r != "*") {
        return Some(r.to_string());
    }
    if !surface.chars().any(is_han) {
        return surface.chars().any(is_kana).then(|| surface.to_string());
    }
    let mut out = String::new();
    for c in surface.chars() {
        let alone = if is_han(c) {
            let one = c.to_string();
            seg.segment(Cow::Owned(one)).ok().and_then(|mut t| {
                t.first_mut().and_then(|t| {
                    t.get_detail(7)
                        .filter(|r| *r != "*")
                        .map(str::to_string)
                })
            })
        } else {
            None
        };
        match alone {
            Some(r) => out.push_str(&r),
            None => out.push(c),
        }
    }
    Some(out)
}

fn readable(text: &str) -> (String, Vec<(usize, usize, usize)>) {
    use unicode_normalization::UnicodeNormalization;
    let chars: Vec<(usize, char)> = text.char_indices().collect();
    let japanese = |c: char| is_kana(c) || is_han(c) || matches!(c as u32, 0x2E80..=0x2FDF);
    let mut clean = String::with_capacity(text.len());
    let mut origin = Vec::with_capacity(chars.len());
    for (i, &(at, c)) in chars.iter().enumerate() {
        if c.is_whitespace() {
            let before = chars[..i]
                .iter()
                .rev()
                .find(|(_, x)| !x.is_whitespace())
                .map(|(_, x)| *x);
            let after = chars[i + 1..]
                .iter()
                .find(|(_, x)| !x.is_whitespace())
                .map(|(_, x)| *x);
            if before.is_some_and(japanese) && after.is_some_and(japanese) {
                continue;
            }
        }
        origin.push((clean.len(), at, at + c.len_utf8()));
        clean.extend(std::iter::once(c).nfkc());
    }
    (clean, origin)
}

fn japanese_ruby(text: &str) -> Vec<Ruby> {
    let Some(seg) = segmenter() else {
        return Vec::new();
    };
    let (clean, origin) = readable(text);
    let back = |start: usize, end: usize| -> Option<(usize, usize)> {
        let first = origin.iter().rev().find(|(c, _, _)| *c <= start)?;
        let last = origin.iter().rev().find(|(c, _, _)| *c < end)?;
        Some((first.1, last.2))
    };
    let Ok(mut tokens) = seg.segment(Cow::Borrowed(clean.as_str())) else {
        return Vec::new();
    };
    let readings: Vec<Option<String>> = tokens
        .iter_mut()
        .map(|t| {
            let surface = t.surface.to_string();
            let reading = t.get_detail(7).map(str::to_string);
            reading_of(&seg, &surface, reading.as_deref())
        })
        .collect();
    tokens
        .iter()
        .enumerate()
        .filter_map(|(i, t)| {
            let surface = clean.get(t.byte_start..t.byte_end)?;
            if !surface.chars().any(|c| is_kana(c) || is_han(c)) {
                return None;
            }
            let reading = readings[i].as_deref()?;
            let next = readings.get(i + 1).and_then(|r| r.as_deref());
            let roman = kana_romaji(reading, next);
            let (start, end) = back(t.byte_start, t.byte_end)?;
            (!roman.trim().is_empty() && roman.is_ascii()).then(|| Ruby {
                start,
                end,
                text: roman,
            })
        })
        .collect()
}

fn kana_romaji(reading: &str, next: Option<&str>) -> String {
    let trimmed = reading.trim_end_matches(['ッ', 'っ']);
    let mut roman = romanize_kana(trimmed);
    if trimmed.len() < reading.len() {
        let after = next.map(romanize_kana).unwrap_or_default();
        match after.chars().next() {
            Some(c) if after.starts_with("ch") => roman.push(if c == 'c' { 't' } else { c }),
            Some(c) if c.is_ascii_alphabetic() && !"aiueon".contains(c) => roman.push(c),
            _ => {}
        }
    }
    roman.to_lowercase()
}

fn romanize_hangul(text: &str) -> String {
    const INITIAL: [&str; 19] = [
        "g", "kk", "n", "d", "tt", "r", "m", "b", "pp", "s", "ss", "", "j", "jj", "ch", "k", "t",
        "p", "h",
    ];
    const MEDIAL: [&str; 21] = [
        "a", "ae", "ya", "yae", "eo", "e", "yeo", "ye", "o", "wa", "wae", "oe", "yo", "u", "wo",
        "we", "wi", "yu", "eu", "ui", "i",
    ];
    const FINAL: [&str; 28] = [
        "", "k", "k", "k", "n", "n", "n", "t", "l", "k", "m", "p", "l", "l", "p", "l", "m", "p",
        "p", "t", "t", "ng", "t", "t", "k", "t", "p", "t",
    ];

    let mut out = String::with_capacity(text.len() * 2);
    for ch in text.chars() {
        let u = ch as u32;
        if (0xAC00..=0xD7A3).contains(&u) {
            let idx = (u - 0xAC00) as usize;
            let ini = idx / (21 * 28);
            let med = (idx / 28) % 21;
            let fin = idx % 28;
            out.push_str(INITIAL[ini]);
            out.push_str(MEDIAL[med]);
            out.push_str(FINAL[fin]);
        } else {
            out.push(ch);
        }
    }
    out
}

fn romanize_kana(text: &str) -> String {
    let chars: Vec<char> = text
        .chars()
        .map(|c| {
            let u = c as u32;
            if (0x30A1..=0x30F6).contains(&u) {
                char::from_u32(u - 0x60).unwrap_or(c)
            } else {
                c
            }
        })
        .collect();

    let mut out = String::with_capacity(text.len() * 2);
    let mut i = 0;
    let mut geminate = false;
    while i < chars.len() {
        let c = chars[i];
        if c == 'っ' {
            geminate = true;
            i += 1;
            continue;
        }
        if c == 'ー' {
            if let Some(last) = out.chars().last() {
                if matches!(last, 'a' | 'i' | 'u' | 'e' | 'o') {
                    out.push(last);
                }
            }
            i += 1;
            continue;
        }
        let next = chars.get(i + 1).copied();
        let pair = next.and_then(|n| kana_digraph(c, n));
        let rom = if let Some(p) = pair {
            i += 2;
            Some(p)
        } else {
            i += 1;
            kana_single(c)
        };
        if let Some(s) = rom {
            if geminate {
                if let Some(first) = s.chars().next() {
                    if first.is_ascii_alphabetic() {
                        out.push(if s.starts_with("ch") { 't' } else { first });
                    }
                }
                geminate = false;
            }
            out.push_str(s);
        } else {
            geminate = false;
            out.push(c);
        }
    }
    out
}

fn kana_digraph(a: char, b: char) -> Option<&'static str> {
    Some(match (a, b) {
        ('き', 'ゃ') => "kya", ('き', 'ゅ') => "kyu", ('き', 'ょ') => "kyo",
        ('し', 'ゃ') => "sha", ('し', 'ゅ') => "shu", ('し', 'ょ') => "sho",
        ('ち', 'ゃ') => "cha", ('ち', 'ゅ') => "chu", ('ち', 'ょ') => "cho",
        ('に', 'ゃ') => "nya", ('に', 'ゅ') => "nyu", ('に', 'ょ') => "nyo",
        ('ひ', 'ゃ') => "hya", ('ひ', 'ゅ') => "hyu", ('ひ', 'ょ') => "hyo",
        ('み', 'ゃ') => "mya", ('み', 'ゅ') => "myu", ('み', 'ょ') => "myo",
        ('り', 'ゃ') => "rya", ('り', 'ゅ') => "ryu", ('り', 'ょ') => "ryo",
        ('ぎ', 'ゃ') => "gya", ('ぎ', 'ゅ') => "gyu", ('ぎ', 'ょ') => "gyo",
        ('じ', 'ゃ') => "ja",  ('じ', 'ゅ') => "ju",  ('じ', 'ょ') => "jo",
        ('び', 'ゃ') => "bya", ('び', 'ゅ') => "byu", ('び', 'ょ') => "byo",
        ('ぴ', 'ゃ') => "pya", ('ぴ', 'ゅ') => "pyu", ('ぴ', 'ょ') => "pyo",
        ('ふ', 'ぁ') => "fa",  ('ふ', 'ぃ') => "fi",  ('ふ', 'ぇ') => "fe", ('ふ', 'ぉ') => "fo",
        ('て', 'ぃ') => "ti",  ('で', 'ぃ') => "di",  ('ゔ', 'ぁ') => "va", ('ゔ', 'ぃ') => "vi",
        _ => return None,
    })
}

fn kana_single(c: char) -> Option<&'static str> {
    Some(match c {
        'あ' | 'ぁ' => "a",  'い' | 'ぃ' => "i",  'う' | 'ぅ' => "u",  'え' | 'ぇ' => "e",  'お' | 'ぉ' => "o",
        'か' => "ka", 'き' => "ki", 'く' => "ku", 'け' => "ke", 'こ' => "ko",
        'さ' => "sa", 'し' => "shi",'す' => "su", 'せ' => "se", 'そ' => "so",
        'た' => "ta", 'ち' => "chi",'つ' => "tsu",'て' => "te", 'と' => "to",
        'な' => "na", 'に' => "ni", 'ぬ' => "nu", 'ね' => "ne", 'の' => "no",
        'は' => "ha", 'ひ' => "hi", 'ふ' => "fu", 'へ' => "he", 'ほ' => "ho",
        'ま' => "ma", 'み' => "mi", 'む' => "mu", 'め' => "me", 'も' => "mo",
        'や' | 'ゃ' => "ya", 'ゆ' | 'ゅ' => "yu", 'よ' | 'ょ' => "yo",
        'ら' => "ra", 'り' => "ri", 'る' => "ru", 'れ' => "re", 'ろ' => "ro",
        'わ' | 'ゎ' => "wa", 'ゐ' => "wi", 'ゑ' => "we", 'を' => "wo", 'ん' => "n",
        'が' => "ga", 'ぎ' => "gi", 'ぐ' => "gu", 'げ' => "ge", 'ご' => "go",
        'ざ' => "za", 'じ' => "ji", 'ず' => "zu", 'ぜ' => "ze", 'ぞ' => "zo",
        'だ' => "da", 'ぢ' => "ji", 'づ' => "zu", 'で' => "de", 'ど' => "do",
        'ば' => "ba", 'び' => "bi", 'ぶ' => "bu", 'べ' => "be", 'ぼ' => "bo",
        'ぱ' => "pa", 'ぴ' => "pi", 'ぷ' => "pu", 'ぺ' => "pe", 'ぽ' => "po",
        'ゔ' => "vu",
        _ => return None,
    })
}

fn romanize_cyrillic(text: &str) -> String {
    let mut out = String::with_capacity(text.len() * 2);
    for c in text.chars() {
        let lower = c.to_lowercase().next().unwrap_or(c);
        let upper = c.is_uppercase();
        let mapped = match lower {
            'а' => Some("a"),  'б' => Some("b"),  'в' => Some("v"),  'г' => Some("g"),  'д' => Some("d"),
            'е' => Some("e"),  'ё' => Some("yo"), 'ж' => Some("zh"), 'з' => Some("z"),  'и' => Some("i"),
            'й' => Some("y"),  'к' => Some("k"),  'л' => Some("l"),  'м' => Some("m"),  'н' => Some("n"),
            'о' => Some("o"),  'п' => Some("p"),  'р' => Some("r"),  'с' => Some("s"),  'т' => Some("t"),
            'у' => Some("u"),  'ф' => Some("f"),  'х' => Some("kh"), 'ц' => Some("ts"), 'ч' => Some("ch"),
            'ш' => Some("sh"), 'щ' => Some("shch"), 'ъ' => Some(""), 'ы' => Some("y"),  'ь' => Some(""),
            'э' => Some("e"),  'ю' => Some("yu"), 'я' => Some("ya"), 'і' => Some("i"),  'ї' => Some("yi"),
            'є' => Some("ye"), 'ґ' => Some("g"),
            _ => None,
        };
        match mapped {
            Some(s) if upper && !s.is_empty() => {
                let mut chs = s.chars();
                if let Some(first) = chs.next() {
                    out.push(first.to_ascii_uppercase());
                    out.push_str(chs.as_str());
                }
            }
            Some(s) => out.push_str(s),
            None => out.push(c),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::lyrics::models::{LyricLine, LyricsProvider, LyricsSync};

    #[test]
    fn japanese_ruby_and_reading_line() {
        let line = "いつになれば楽になれる";
        let rubies = ruby_for(line, RomanScript::Japanese);
        assert!(!rubies.is_empty(), "expected IPADIC ruby tokens");
        let reading = reading_line(line, &rubies);
        assert!(reading.contains("itsu"), "reading was: {reading}");
        assert!(reading.contains("raku"), "reading was: {reading}");
        assert!(reading.contains("nareru"), "reading was: {reading}");
    }

    #[tokio::test]
    async fn populate_romanisation_emits_utf16_ranges() {
        let text = "いつになれば楽になれる";
        let mut lyr = Lyrics::new(
            vec![LyricLine::new(
                0,
                49.0,
                text.to_string(),
                Vec::new(),
                None,
                None,
                None,
                None,
            )],
            LyricsSync::Line,
            LyricsProvider::NetEase,
        );
        populate_romanisation(&mut lyr).await;
        let ruby = &lyr.lines[0].ruby;
        assert!(!ruby.is_empty());
        let u16_units: Vec<u16> = text.encode_utf16().collect();
        for r in ruby {
            assert!(r.start < r.end && r.end <= u16_units.len());
            let surface = String::from_utf16(&u16_units[r.start..r.end]).unwrap();
            assert!(!surface.is_empty());
            assert!(r.text.is_ascii() && !r.text.is_empty());
        }
        // Should not duplicate romaji into sub_line when word-aligned ruby is populated
        assert!(lyr.lines[0].sub_line.is_none());
    }
}
