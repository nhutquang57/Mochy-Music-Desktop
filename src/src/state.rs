use crate::auth::YouTubeAuth;
use crate::downloads::DownloadManager;
use crate::integrations::Integrations;
use crate::library::{AppSettings, Library, LibrarySnapshot, PlayerSession, ProviderMeta};
use crate::link::{LinkHub, RemoteFile};
use crate::local::LocalMusic;
use crate::lyrics::service::LyricsService;
use crate::modules::ModuleRegistry;
use crate::palette::PaletteCache;
use crate::profiles::ProfileManager;
use crate::youtube::innertube::InnerTube;
use crate::youtube::models::SongItem;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::RwLock;

pub struct AppState {
    pub innertube: Arc<InnerTube>,
    pub lyrics: Arc<LyricsService>,
    pub library: Arc<Library>,
    pub local: Arc<LocalMusic>,
    pub link: Arc<LinkHub>,
    pub palettes: PaletteCache,
    pub profiles: Arc<ProfileManager>,
    pub downloads: Arc<DownloadManager>,
    pub integrations: Arc<Integrations>,
    pub modules: Arc<ModuleRegistry>,
    pub yt_auth: Arc<YouTubeAuth>,
    pub artist_thumbs: Arc<RwLock<HashMap<String, (Option<String>, String)>>>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoverPick {
    pub seed: SongItem,
    pub seed_liked: bool,
    pub recommendation: SongItem,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InitData {
    pub proxy_port: u16,
    pub platform: String,
    pub settings: AppSettings,
    pub providers: Vec<ProviderMeta>,
    pub library: LibrarySnapshot,
    pub session: Option<PlayerSession>,
    pub device_id: String,
    pub device_name: String,
    pub user_name: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceFiles {
    pub id: String,
    pub name: String,
    pub files: Vec<RemoteFile>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalTrackView {
    pub song: SongItem,
    pub quality: String,
    pub bytes: u64,
    pub path: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageStatsView {
    pub data_dir: String,
    pub library_bytes: u64,
    pub local_track_count: usize,
    pub local_audio_bytes: u64,
    pub stream_cache_count: usize,
    pub lyrics_cache_count: usize,
    pub palette_cache_count: usize,
}
