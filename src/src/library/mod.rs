mod models;
mod stats;
mod sync;

pub use models::{
    AppSettings, IncomingChanges, JournalEntry, LibrarySnapshot, LocalPlaylist, PlayerSession,
    ProviderMeta, RemoteLibrary, SongEdit, StatsReport,
};

use crate::youtube::models::{ArtistRef, SongItem};
use chrono::Utc;
use models::{LibrarySong, PlayEvent, StoreData};
use std::fs;
use std::path::PathBuf;
use std::sync::Arc;
use tokio::sync::RwLock;
use uuid::Uuid;

pub struct Library {
    root_dir: PathBuf,
    path: RwLock<PathBuf>,
    data: RwLock<StoreData>,
}

impl Library {
    pub fn new() -> Arc<Self> {
        let folder_name = if std::env::var("MOCHY_TOUR_DIR").is_ok() {
            "Mochy-tour"
        } else {
            "Mochy"
        };
        let base = dirs::data_dir().unwrap_or_else(|| PathBuf::from("."));
        let dir = base.join(folder_name);
        let _ = fs::create_dir_all(&dir);
        let path = dir.join("Library.json");

        let data: StoreData = fs::read_to_string(&path)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();

        Arc::new(Self {
            root_dir: dir,
            path: RwLock::new(path),
            data: RwLock::new(data),
        })
    }

    pub fn switch_path_sync(&self, next_path: PathBuf) {
        if let Some(parent) = next_path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        let next_data: StoreData = fs::read_to_string(&next_path)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();
        if let Ok(mut path) = self.path.try_write() {
            *path = next_path;
        }
        if let Ok(mut data) = self.data.try_write() {
            *data = next_data;
        }
    }

    pub async fn switch_path(&self, next_path: PathBuf) {
        if let Some(parent) = next_path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        let next_data: StoreData = fs::read_to_string(&next_path)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();
        *self.path.write().await = next_path;
        *self.data.write().await = next_data;
    }

    pub(super) fn now_ms() -> i64 {
        Utc::now().timestamp_millis()
    }

    pub fn data_dir(&self) -> PathBuf {
        self.root_dir.clone()
    }

    async fn save(&self, store: &StoreData) {
        let p = self.path.read().await.clone();
        if let Ok(json) = serde_json::to_string_pretty(store) {
            let _ = tokio::task::spawn_blocking(move || {
                let tmp = p.with_extension("json.tmp");
                if fs::write(&tmp, &json).is_ok() && fs::rename(&tmp, &p).is_err() {
                    let _ = fs::write(&p, &json);
                    let _ = fs::remove_file(&tmp);
                }
            })
            .await;
        }
    }

    fn upsert_song<'a>(store: &'a mut StoreData, song: &SongItem) -> &'a mut LibrarySong {
        let entry = store
            .songs
            .entry(song.id.clone())
            .or_insert_with(|| LibrarySong {
                id: song.id.clone(),
                item: song.clone(),
                liked_at: None,
                last_played_at: None,
                play_count: 0,
            });
        entry.item.title = song.title.clone();
        if !song.artists.is_empty() {
            entry.item.artists = song.artists.clone();
        }
        if song.album.is_some() {
            entry.item.album = song.album.clone();
        }
        if !song.thumbnail.is_empty() {
            entry.item.thumbnail = song.thumbnail.clone();
        }
        if song.duration.is_some() {
            entry.item.duration = song.duration;
        }
        entry
    }

    pub(super) fn journaled(song: &SongItem) -> bool {
        song.source.as_deref() != Some("local")
    }

    fn journal(store: &mut StoreData, kind: &str, song_id: &str, at: i64, play_time: i64) {
        store.journal_seq += 1;
        let seq = store.journal_seq;
        store.journal.push(JournalEntry {
            seq,
            kind: kind.to_string(),
            song_id: song_id.to_string(),
            at,
            play_time,
        });
        if store.journal.len() > 20_000 {
            let drop = store.journal.len() - 20_000;
            store.journal.drain(..drop);
        }
    }

    pub async fn toggle_like(&self, song: SongItem) -> bool {
        let mut store = self.data.write().await;
        let now = Self::now_ms();
        let entry = Self::upsert_song(&mut store, &song);
        let is_liked = if entry.liked_at.is_some() {
            entry.liked_at = None;
            false
        } else {
            entry.liked_at = Some(now);
            true
        };
        if Self::journaled(&song) {
            Self::journal(
                &mut store,
                if is_liked { "like" } else { "unlike" },
                &song.id,
                now,
                0,
            );
        }
        self.save(&store).await;
        is_liked
    }

    pub async fn like_songs(&self, songs: Vec<SongItem>) -> usize {
        if songs.is_empty() {
            return 0;
        }
        let mut store = self.data.write().await;
        let now = Self::now_ms();
        let mut newly_liked = 0usize;
        for song in songs {
            let entry = Self::upsert_song(&mut store, &song);
            if entry.liked_at.is_none() {
                entry.liked_at = Some(now);
                if Self::journaled(&song) {
                    Self::journal(&mut store, "like", &song.id, now, 0);
                }
                newly_liked += 1;
            }
        }
        self.save(&store).await;
        newly_liked
    }

    pub async fn record_play(&self, song: SongItem) {
        let mut store = self.data.write().await;
        let now = Self::now_ms();
        let entry = Self::upsert_song(&mut store, &song);
        entry.last_played_at = Some(now);
        entry.play_count += 1;
        if Self::journaled(&song) {
            let play_time = song.duration.unwrap_or(0).max(0) * 1000;
            Self::journal(&mut store, "play", &song.id, now, play_time);
        }
        store.events.push(PlayEvent {
            song_id: song.id,
            played_at: now,
        });
        self.save(&store).await;
    }

    pub async fn create_playlist(&self, name: String) -> LocalPlaylist {
        let mut store = self.data.write().await;
        let playlist = LocalPlaylist {
            id: Uuid::new_v4().to_string(),
            name,
            created_at: Self::now_ms(),
            song_ids: Vec::new(),
            is_pinned: true,
        };
        store.playlists.push(playlist.clone());
        self.save(&store).await;
        playlist
    }

    pub async fn rename_playlist(&self, id: &str, name: String) {
        let mut store = self.data.write().await;
        if let Some(p) = store.playlists.iter_mut().find(|p| p.id == id) {
            p.name = name;
            self.save(&store).await;
        }
    }

    pub async fn toggle_pin(&self, id: &str) {
        let mut store = self.data.write().await;
        if let Some(p) = store.playlists.iter_mut().find(|p| p.id == id) {
            p.is_pinned = !p.is_pinned;
            self.save(&store).await;
        }
    }

    pub async fn delete_playlist(&self, id: &str) {
        let mut store = self.data.write().await;
        store.playlists.retain(|p| p.id != id);
        self.save(&store).await;
    }

    pub async fn add_to_playlist(&self, song: SongItem, playlist_id: &str) {
        let mut store = self.data.write().await;
        Self::upsert_song(&mut store, &song);
        if let Some(p) = store.playlists.iter_mut().find(|p| p.id == playlist_id) {
            if !p.song_ids.contains(&song.id) {
                p.song_ids.push(song.id);
            }
        }
        self.save(&store).await;
    }

    pub async fn add_songs_to_playlist(&self, songs: Vec<SongItem>, playlist_id: &str) {
        let mut store = self.data.write().await;
        let mut ids_to_add = Vec::new();
        for song in songs {
            ids_to_add.push(song.id.clone());
            Self::upsert_song(&mut store, &song);
        }
        if let Some(p) = store.playlists.iter_mut().find(|p| p.id == playlist_id) {
            for id in ids_to_add {
                if !p.song_ids.contains(&id) {
                    p.song_ids.push(id);
                }
            }
        }
        self.save(&store).await;
    }

    pub async fn remove_from_playlist(&self, song_id: &str, playlist_id: &str) {
        let mut store = self.data.write().await;
        if let Some(p) = store.playlists.iter_mut().find(|p| p.id == playlist_id) {
            p.song_ids.retain(|id| id != song_id);
        }
        self.save(&store).await;
    }

    pub async fn clear_history(&self) {
        let mut store = self.data.write().await;
        store.events.clear();
        for song in store.songs.values_mut() {
            song.last_played_at = None;
            song.play_count = 0;
        }
        self.save(&store).await;
    }

    pub async fn save_session(&self, session: PlayerSession) {
        let mut store = self.data.write().await;
        store.session = Some(session);
        self.save(&store).await;
    }

    pub async fn get_session(&self) -> Option<PlayerSession> {
        self.data.read().await.session.clone()
    }

    pub async fn get_settings(&self) -> AppSettings {
        self.data.read().await.settings.clone()
    }

    pub async fn update_settings(&self, settings: AppSettings) -> AppSettings {
        let mut store = self.data.write().await;
        store.settings = settings.clone();
        self.save(&store).await;
        settings
    }

    pub async fn store_size_bytes(&self) -> u64 {
        let p = self.path.read().await.clone();
        fs::metadata(&p).map(|m| m.len()).unwrap_or(0)
    }

    pub async fn get_lyrics_offset(&self, song_id: &str) -> i64 {
        self.data
            .read()
            .await
            .lyrics_offsets
            .get(song_id)
            .copied()
            .unwrap_or(0)
    }

    pub async fn set_lyrics_offset(&self, song_id: String, offset_ms: i64) -> i64 {
        let clamped = offset_ms.clamp(-15_000, 15_000);
        let mut store = self.data.write().await;
        if clamped == 0 {
            store.lyrics_offsets.remove(&song_id);
        } else {
            store.lyrics_offsets.insert(song_id, clamped);
        }
        self.save(&store).await;
        clamped
    }

    pub async fn get_song_edit(&self, song_id: &str) -> Option<SongEdit> {
        self.data.read().await.song_edits.get(song_id).cloned()
    }

    pub async fn save_song_edit(&self, edit: SongEdit) {
        let mut store = self.data.write().await;
        if let Some(song) = store.songs.get_mut(&edit.song_id) {
            if let Some(ref t) = edit.title {
                if !t.trim().is_empty() {
                    song.item.title = t.trim().to_string();
                }
            }
            if let Some(ref a) = edit.artist {
                if !a.trim().is_empty() {
                    song.item.artists = a
                        .split(',')
                        .map(|n| ArtistRef {
                            name: n.trim().to_string(),
                            id: None,
                        })
                        .filter(|x| !x.name.is_empty())
                        .collect();
                }
            }
            if let Some(ref th) = edit.thumbnail {
                if !th.trim().is_empty() {
                    song.item.thumbnail = th.trim().to_string();
                }
            }
        }
        store.song_edits.insert(edit.song_id.clone(), edit);
        self.save(&store).await;
    }

    pub async fn export_json(&self) -> Result<String, String> {
        let store = self.data.read().await;
        serde_json::to_string_pretty(&*store).map_err(|e| e.to_string())
    }

    pub async fn import_json(&self, raw: &str) -> Result<LibrarySnapshot, String> {
        let parsed: StoreData =
            serde_json::from_str(raw).map_err(|e| format!("Invalid backup file: {}", e))?;
        {
            let mut store = self.data.write().await;
            *store = parsed;
            self.save(&store).await;
        }
        Ok(self.snapshot().await)
    }

    pub async fn songs_by_ids(&self, ids: &[String]) -> Vec<SongItem> {
        let store = self.data.read().await;
        ids.iter()
            .filter_map(|id| store.songs.get(id).map(|s| s.item.clone()))
            .collect()
    }
}
