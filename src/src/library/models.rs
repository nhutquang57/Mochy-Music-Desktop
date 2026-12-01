use crate::lyrics::models::LyricsProvider;
use crate::youtube::models::SongItem;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SongEdit {
    pub song_id: String,
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub thumbnail: Option<String>,
    pub custom_lyrics: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GenreStat {
    pub name: String,
    pub count: usize,
    pub percent: usize,
    pub color: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TopAlbumEntry {
    pub name: String,
    pub artist: String,
    pub thumbnail: String,
    pub plays: usize,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StatsReport {
    pub mode: String,
    pub year: i32,
    pub month: u32,
    pub label: String,
    pub total_plays: usize,
    pub total_minutes: usize,
    pub total_hours: usize,
    pub rem_minutes: usize,
    pub unique_songs: usize,
    pub unique_artists: usize,
    pub unique_albums: usize,
    pub top_songs: Vec<TopSongEntry>,
    pub top_artists: Vec<TopArtistEntry>,
    pub top_albums: Vec<TopAlbumEntry>,
    pub genres: Vec<GenreStat>,
    pub hourly_plays: Vec<usize>,
    pub monthly_minutes: Vec<usize>,
    pub all_time_minutes: usize,
    pub all_time_plays: usize,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LibrarySong {
    pub id: String,
    pub item: SongItem,
    pub liked_at: Option<i64>,
    pub last_played_at: Option<i64>,
    pub play_count: usize,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalPlaylist {
    pub id: String,
    pub name: String,
    pub created_at: i64,
    pub song_ids: Vec<String>,
    pub is_pinned: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayEvent {
    pub song_id: String,
    pub played_at: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JournalEntry {
    pub seq: u64,
    pub kind: String,
    pub song_id: String,
    pub at: i64,
    #[serde(default)]
    pub play_time: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MirroredPlaylist {
    pub id: String,
    pub device_id: String,
    pub device_name: String,
    pub name: String,
    pub song_ids: Vec<String>,
}

#[derive(Clone, Debug, Default)]
pub struct RemoteLibrary {
    pub songs: HashMap<String, SongItem>,
    pub liked: Vec<(String, i64)>,
    pub known: HashSet<String>,
    pub playlists: Vec<(String, String, Vec<String>)>,
    pub events: Vec<(String, i64)>,
}

#[derive(Clone, Debug, Default)]
pub struct IncomingChanges {
    pub songs: Vec<SongItem>,
    pub plays: Vec<(String, i64)>,
    pub liked: Vec<String>,
    pub unliked: Vec<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TopSongEntry {
    pub song: SongItem,
    pub plays: usize,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TopArtistEntry {
    pub name: String,
    pub id: Option<String>,
    pub plays: usize,
    #[serde(default)]
    pub thumbnail: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MonthRecap {
    pub month_label: String,
    pub plays: usize,
    pub minutes: usize,
    pub top_songs: Vec<TopSongEntry>,
    pub top_artists: Vec<TopArtistEntry>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerSession {
    pub queue: Vec<SongItem>,
    pub index: usize,
    pub position: f64,
    pub title: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderMeta {
    pub id: String,
    pub display_name: String,
    pub detail: String,
    pub enabled: bool,
}

fn default_player_bar_style() -> String {
    "auto".to_string()
}

fn default_true() -> bool {
    true
}

fn default_audio_quality() -> String {
    "auto".to_string()
}

fn default_extra_prefs() -> serde_json::Value {
    serde_json::json!({})
}

fn default_shared_folders() -> Vec<String> {
    dirs::audio_dir()
        .filter(|d| d.is_dir())
        .map(|d| vec![d.to_string_lossy().into_owned()])
        .unwrap_or_default()
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    #[serde(default = "default_player_bar_style")]
    pub player_bar_style: String,
    pub high_quality_audio: bool,
    pub normalize_volume: bool,
    pub hide_explicit: bool,
    pub lyrics_blur: bool,
    pub lyrics_glow: bool,
    pub animated_backgrounds: bool,
    pub lyrics_size: f64,
    pub lyrics_position: String,
    pub lyrics_open: bool,
    pub player_volume: f64,
    pub profile_name: String,
    pub recent_searches: Vec<String>,
    pub lyrics_provider_order: Vec<String>,
    pub lyrics_providers_disabled: Vec<String>,
    #[serde(default = "default_shared_folders")]
    pub shared_folders: Vec<String>,
    #[serde(default = "default_true")]
    pub share_local_files: bool,
    #[serde(default)]
    pub device_name: String,
    #[serde(default = "default_true")]
    pub hero_auto_turn: bool,
    #[serde(default = "default_audio_quality")]
    pub audio_quality: String,
    #[serde(default = "default_extra_prefs")]
    pub prefs: serde_json::Value,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            player_bar_style: default_player_bar_style(),
            high_quality_audio: true,
            normalize_volume: true,
            hide_explicit: false,
            lyrics_blur: true,
            lyrics_glow: true,
            animated_backgrounds: true,
            lyrics_size: 1.0,
            lyrics_position: "left".to_string(),
            lyrics_open: false,
            player_volume: 1.0,
            profile_name: String::new(),
            recent_searches: Vec::new(),
            lyrics_provider_order: LyricsProvider::DEFAULT_ORDER
                .iter()
                .map(|p| p.as_str().to_string())
                .collect(),
            lyrics_providers_disabled: Vec::new(),
            shared_folders: default_shared_folders(),
            share_local_files: true,
            device_name: String::new(),
            hero_auto_turn: true,
            audio_quality: default_audio_quality(),
            prefs: default_extra_prefs(),
        }
    }
}

impl AppSettings {
    pub fn ordered_providers(&self) -> Vec<LyricsProvider> {
        let mut seen = HashSet::new();
        let mut order = Vec::new();
        for s in &self.lyrics_provider_order {
            if let Some(p) = LyricsProvider::from_str(s) {
                if seen.insert(p) {
                    order.push(p);
                }
            }
        }
        for p in LyricsProvider::DEFAULT_ORDER {
            if seen.insert(p) {
                order.push(p);
            }
        }
        order
    }

    pub fn ordered_enabled_providers(&self) -> Vec<LyricsProvider> {
        let disabled: HashSet<LyricsProvider> = self
            .lyrics_providers_disabled
            .iter()
            .filter_map(|s| LyricsProvider::from_str(s))
            .collect();
        self.ordered_providers()
            .into_iter()
            .filter(|p| !disabled.contains(p))
            .collect()
    }

    pub fn provider_metas(&self) -> Vec<ProviderMeta> {
        let disabled: HashSet<LyricsProvider> = self
            .lyrics_providers_disabled
            .iter()
            .filter_map(|s| LyricsProvider::from_str(s))
            .collect();
        self.ordered_providers()
            .into_iter()
            .map(|p| ProviderMeta {
                id: p.as_str().to_string(),
                display_name: p.display_name().to_string(),
                detail: p.detail().to_string(),
                enabled: !disabled.contains(&p),
            })
            .collect()
    }
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct StoreData {
    #[serde(default)]
    pub(super) songs: HashMap<String, LibrarySong>,
    #[serde(default)]
    pub(super) playlists: Vec<LocalPlaylist>,
    #[serde(default)]
    pub(super) events: Vec<PlayEvent>,
    #[serde(default)]
    pub(super) session: Option<PlayerSession>,
    #[serde(default)]
    pub(super) settings: AppSettings,
    #[serde(default)]
    pub(super) journal: Vec<JournalEntry>,
    #[serde(default)]
    pub(super) journal_seq: u64,
    #[serde(default)]
    pub(super) mirrored: Vec<MirroredPlaylist>,
    #[serde(default)]
    pub(super) lyrics_offsets: HashMap<String, i64>,
    #[serde(default)]
    pub(super) song_edits: HashMap<String, SongEdit>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistSummary {
    pub id: String,
    pub name: String,
    pub created_at: i64,
    pub song_ids: Vec<String>,
    pub is_pinned: bool,
    pub covers: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub device_name: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub device_id: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LibrarySnapshot {
    pub liked_ids: Vec<String>,
    pub liked_songs: Vec<SongItem>,
    pub recent_songs: Vec<SongItem>,
    pub playlists: Vec<PlaylistSummary>,
    pub on_repeat: Option<SongItem>,
    pub forgotten_favorites: Vec<SongItem>,
    pub gacha_pool: Vec<SongItem>,
    pub recap: MonthRecap,
    pub device_playlists: Vec<PlaylistSummary>,
}
