mod cjk;
mod global;
mod http;
mod matching;

pub use cjk::{kugou_lyrics, netease_lyrics, qqmusic_lyrics};
pub use global::{
    better_lyrics, deezer_lyrics, lrclib_lyrics, lrcred_lyrics, simpmusic_lyrics, unison_lyrics,
    youlyplus_lyrics,
};
pub use http::LyricsHTTP;
