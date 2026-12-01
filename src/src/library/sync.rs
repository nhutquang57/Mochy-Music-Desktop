use super::models::{IncomingChanges, JournalEntry, MirroredPlaylist, PlayEvent, RemoteLibrary};
use super::Library;
use crate::youtube::models::SongItem;
use std::collections::HashSet;

impl Library {
    pub async fn journal_since(
        &self,
        seq: u64,
    ) -> (Vec<JournalEntry>, Vec<(SongItem, Option<i64>)>, u64) {
        let store = self.data.read().await;
        let entries: Vec<JournalEntry> = store
            .journal
            .iter()
            .filter(|e| e.seq > seq)
            .cloned()
            .collect();
        let mut seen = HashSet::new();
        let songs = entries
            .iter()
            .filter(|e| seen.insert(e.song_id.clone()))
            .filter_map(|e| {
                store
                    .songs
                    .get(&e.song_id)
                    .map(|s| (s.item.clone(), s.liked_at))
            })
            .collect();
        (entries, songs, store.journal_seq)
    }

    pub async fn all_liked(&self) -> Vec<(SongItem, i64)> {
        let store = self.data.read().await;
        store
            .songs
            .values()
            .filter(|s| Self::journaled(&s.item))
            .filter_map(|s| s.liked_at.map(|at| (s.item.clone(), at)))
            .collect()
    }

    #[allow(dead_code)]
    pub async fn journal_head(&self) -> u64 {
        self.data.read().await.journal_seq
    }

    pub async fn prune_journal(&self, delivered_to_all: u64) {
        let mut store = self.data.write().await;
        let before = store.journal.len();
        store.journal.retain(|e| e.seq > delivered_to_all);
        if store.journal.len() != before {
            self.save(&store).await;
        }
    }

    pub async fn apply_remote(
        &self,
        device_id: &str,
        device_name: &str,
        remote: RemoteLibrary,
        last_sync_at: i64,
    ) -> usize {
        let mut store = self.data.write().await;
        let now = Self::now_ms();
        let mut referenced: HashSet<String> = HashSet::new();
        referenced.extend(remote.liked.iter().map(|(id, _)| id.clone()));
        for (_, _, ids) in &remote.playlists {
            referenced.extend(ids.iter().cloned());
        }
        referenced.extend(remote.events.iter().map(|(id, _)| id.clone()));
        for id in &referenced {
            if let Some(song) = remote.songs.get(id) {
                Self::upsert_song(&mut store, song);
            }
        }

        let liked_there: HashSet<&str> = remote.liked.iter().map(|(id, _)| id.as_str()).collect();
        let mut changed = 0usize;
        for (id, at) in &remote.liked {
            if let Some(entry) = store.songs.get_mut(id) {
                if entry.liked_at.is_none() {
                    entry.liked_at = Some(if *at > 0 { *at } else { now });
                    changed += 1;
                }
            }
        }
        if last_sync_at > 0 {
            for entry in store.songs.values_mut() {
                if let Some(at) = entry.liked_at {
                    if at < last_sync_at
                        && remote.known.contains(&entry.id)
                        && !liked_there.contains(entry.id.as_str())
                    {
                        entry.liked_at = None;
                        changed += 1;
                    }
                }
            }
        }

        store.mirrored.retain(|p| p.device_id != device_id);
        for (pid, name, ids) in remote.playlists {
            let ids: Vec<String> = ids
                .into_iter()
                .filter(|id| store.songs.contains_key(id))
                .collect();
            if ids.is_empty() {
                continue;
            }
            store.mirrored.push(MirroredPlaylist {
                id: format!("link:{}:{}", device_id, pid),
                device_id: device_id.to_string(),
                device_name: device_name.to_string(),
                name,
                song_ids: ids,
            });
        }

        let mut have: HashSet<(String, i64)> = store
            .events
            .iter()
            .map(|e| (e.song_id.clone(), e.played_at))
            .collect();
        let mut added = Vec::new();
        for (id, at) in remote.events {
            if store.songs.contains_key(&id) && have.insert((id.clone(), at)) {
                added.push(PlayEvent {
                    song_id: id,
                    played_at: at,
                });
            }
        }
        for ev in &added {
            if let Some(entry) = store.songs.get_mut(&ev.song_id) {
                entry.play_count += 1;
                if entry
                    .last_played_at
                    .map(|t| t < ev.played_at)
                    .unwrap_or(true)
                {
                    entry.last_played_at = Some(ev.played_at);
                }
            }
        }
        changed += added.len();
        store.events.extend(added);
        store.events.sort_by_key(|e| e.played_at);
        self.save(&store).await;
        changed
    }

    pub async fn apply_changes(&self, changes: IncomingChanges) {
        let mut store = self.data.write().await;
        let now = Self::now_ms();
        for song in &changes.songs {
            Self::upsert_song(&mut store, song);
        }
        for id in &changes.liked {
            if let Some(entry) = store.songs.get_mut(id) {
                if entry.liked_at.is_none() {
                    entry.liked_at = Some(now);
                }
            }
        }
        for id in &changes.unliked {
            if let Some(entry) = store.songs.get_mut(id) {
                entry.liked_at = None;
            }
        }
        let mut have: HashSet<(String, i64)> = store
            .events
            .iter()
            .map(|e| (e.song_id.clone(), e.played_at))
            .collect();
        for (id, at) in changes.plays {
            if !store.songs.contains_key(&id) || !have.insert((id.clone(), at)) {
                continue;
            }
            if let Some(entry) = store.songs.get_mut(&id) {
                entry.play_count += 1;
                if entry.last_played_at.map(|t| t < at).unwrap_or(true) {
                    entry.last_played_at = Some(at);
                }
            }
            store.events.push(PlayEvent {
                song_id: id,
                played_at: at,
            });
        }
        self.save(&store).await;
    }

    pub async fn export(&self) -> serde_json::Value {
        let store = self.data.read().await;
        let since = Self::now_ms() - 120 * 86_400_000;
        let mut ids: HashSet<&str> = HashSet::new();
        let liked: Vec<serde_json::Value> = store
            .songs
            .values()
            .filter(|s| Self::journaled(&s.item))
            .filter_map(|s| s.liked_at.map(|at| (s, at)))
            .map(|(s, at)| {
                ids.insert(s.id.as_str());
                serde_json::json!({ "id": s.id, "at": at })
            })
            .collect();
        let playlists: Vec<serde_json::Value> = store
            .playlists
            .iter()
            .map(|p| {
                ids.extend(p.song_ids.iter().map(|s| s.as_str()));
                serde_json::json!({ "id": p.id, "name": p.name, "songIds": p.song_ids })
            })
            .collect();
        let events: Vec<serde_json::Value> = store
            .events
            .iter()
            .filter(|e| e.played_at >= since)
            .map(|e| {
                ids.insert(e.song_id.as_str());
                serde_json::json!({ "songId": e.song_id, "at": e.played_at })
            })
            .collect();
        let songs: Vec<&SongItem> = ids
            .iter()
            .filter_map(|id| store.songs.get(*id))
            .map(|s| &s.item)
            .filter(|s| Self::journaled(s))
            .collect();
        serde_json::json!({ "songs": songs, "liked": liked, "playlists": playlists, "events": events })
    }

    pub async fn forget_device(&self, device_id: &str) {
        let mut store = self.data.write().await;
        store.mirrored.retain(|p| p.device_id != device_id);
        self.save(&store).await;
    }
}
