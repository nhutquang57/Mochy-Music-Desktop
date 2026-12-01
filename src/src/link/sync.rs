use super::mdns::PHONE_SERVICE;
use super::snapshot;
use super::types::{base_url, now_ms, LiveDevice, PairedDevice, RemoteFile, SyncStatus};
use super::{LinkHub, AUTO_SYNC_GAP_MS, KIND, LINK_PORT, LIVE_FOR_MS, MIN_SYNC_GAP_MS};
use crate::youtube::models::{AlbumRef, ArtistRef, SongItem};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;

impl LinkHub {
    pub(super) async fn seen(&self, id: &str) {
        let now = now_ms();
        let mut store = self.store.write().await;
        if let Some(d) = store.devices.iter_mut().find(|d| d.id == id) {
            if now - d.last_seen_at < 60_000 {
                return;
            }
            d.last_seen_at = now;
        }
        drop(store);
        self.save().await;
    }

    pub(super) async fn mark_live(&self, id: &str, host: &str, port: u16, hello: Option<&Value>) {
        let key = match self.store.read().await.devices.iter().find(|d| d.id == id) {
            Some(d) => d.key.clone(),
            None => return,
        };
        let was_around = self
            .live
            .read()
            .await
            .get(id)
            .map(|l| now_ms() - l.seen_at < LIVE_FOR_MS)
            .unwrap_or(false);
        let previous = self.live.read().await.get(id).cloned();
        let live = LiveDevice {
            id: id.to_string(),
            host: host.to_string(),
            port,
            key,
            seen_at: now_ms(),
            mirror: hello
                .and_then(|h| h.get("mirror"))
                .and_then(|v| v.as_bool())
                .or(previous.as_ref().and_then(|p| p.mirror)),
            stream: hello
                .and_then(|h| h.get("stream"))
                .and_then(|v| v.as_bool())
                .or(previous.as_ref().and_then(|p| p.stream)),
            rev: hello
                .and_then(|h| h.get("rev"))
                .and_then(|v| v.as_i64())
                .or(previous.as_ref().and_then(|p| p.rev)),
            lib: hello
                .and_then(|h| h.get("lib"))
                .and_then(|v| v.as_str())
                .map(str::to_string)
                .or(previous.and_then(|p| p.lib)),
        };
        self.live.write().await.insert(id.to_string(), live);
        let mut moved = false;
        {
            let mut store = self.store.write().await;
            if let Some(d) = store.devices.iter_mut().find(|d| d.id == id) {
                if d.host.as_deref() != Some(host) || d.port != port {
                    d.host = Some(host.to_string());
                    d.port = port;
                    moved = true;
                }
            }
        }
        if moved {
            self.save().await;
        }
        if !was_around {
            self.changed();
            self.on_arrival(id).await;
        }
    }

    async fn on_arrival(&self, id: &str) {
        if self.remote.read().await.is_some() {
            return;
        }
        let device = self
            .store
            .read()
            .await
            .devices
            .iter()
            .find(|d| d.id == id)
            .cloned();
        if let Some(d) = device.filter(|d| d.auto_control && d.remote_control) {
            let _ = self.remote_start(&d.id).await;
            self.emit(
                "link://toast",
                json!({ "message": format!("Controlling {}", d.name) }),
            );
        }
    }

    pub async fn live_device(&self, id: &str) -> Option<LiveDevice> {
        self.live
            .read()
            .await
            .get(id)
            .filter(|l| now_ms() - l.seen_at < LIVE_FOR_MS)
            .cloned()
    }

    #[allow(dead_code)]
    pub(super) async fn heartbeat(self: &Arc<Self>) {
        let ids: Vec<(String, String)> = self
            .store
            .read()
            .await
            .devices
            .iter()
            .map(|d| (d.id.clone(), d.kind.clone()))
            .collect();
        for (id, kind) in ids {
            if kind == "tv" {
                continue;
            }
            let hub = self.clone();
            tokio::spawn(async move {
                if let Some(hello) = hub.hello(&id).await {
                    hub.maybe_sync(&id, &hello).await;
                }
            });
        }
    }

    pub(super) async fn hello(&self, id: &str) -> Option<Value> {
        let device = self
            .store
            .read()
            .await
            .devices
            .iter()
            .find(|d| d.id == id)
            .cloned()?;
        let my_port = self.port().await;
        let mut targets: Vec<(String, u16)> = Vec::new();
        if let Some(host) = &device.host {
            targets.push((
                host.clone(),
                if device.port > 0 {
                    device.port
                } else {
                    LINK_PORT
                },
            ));
        }
        if let Some(found) = self.mdns.find(PHONE_SERVICE, id) {
            if !targets
                .iter()
                .any(|(h, p)| *h == found.host && *p == found.port)
            {
                targets.push((found.host, found.port));
            }
        }
        for (host, port) in targets {
            let url = format!("{}/hello?port={}&kind={}", base_url(&host, port), my_port, KIND);
            match self
                .signed(&self.client, url, &device.key, None)
                .timeout(Duration::from_secs(6))
                .send()
                .await
            {
                Ok(r) if r.status().as_u16() == 200 => {
                    let hello: Value = r.json().await.unwrap_or(Value::Null);
                    self.mark_live(id, &host, port, Some(&hello)).await;
                    return Some(hello);
                }
                Ok(r) if r.status().as_u16() == 401 => {
                    self.forget(id).await;
                    self.emit(
                        "link://toast",
                        json!({ "message": format!("{} unlinked this computer", device.name) }),
                    );
                    return None;
                }
                _ => continue,
            }
        }
        let was = self.live_device(id).await.is_some();
        if !was {
            return None;
        }
        self.changed();
        None
    }

    #[allow(dead_code)]
    async fn maybe_sync(&self, id: &str, hello: &Value) {
        let Some(device) = self
            .store
            .read()
            .await
            .devices
            .iter()
            .find(|d| d.id == id)
            .cloned()
        else {
            return;
        };
        if !device.mirror_library || hello.get("mirror").and_then(|v| v.as_bool()) == Some(false) {
            return;
        }
        let since = now_ms() - device.last_sync_at;
        let head = self.library.journal_head().await;
        let lib_changed = {
            let marks = self.synced_lib.read().await;
            let mark = marks.get(id).cloned();
            hello
                .get("lib")
                .and_then(|v| v.as_str())
                .map(|l| Some(l.to_string()) != mark)
                .unwrap_or(false)
        };
        let ours = head > device.pushed_seq;
        if device.last_sync_at == 0
            || since > AUTO_SYNC_GAP_MS
            || ((lib_changed || ours) && since > MIN_SYNC_GAP_MS)
        {
            let _ = self.sync(id).await;
        }
    }

    async fn set_status(&self, id: &str, phase: &str, message: Option<String>) {
        self.sync_status.write().await.insert(
            id.to_string(),
            SyncStatus {
                phase: phase.into(),
                at: now_ms(),
                message,
            },
        );
        self.changed();
    }

    pub async fn sync(&self, id: &str) -> Result<String, String> {
        {
            let mut busy = self.syncing.lock().await;
            if !busy.insert(id.to_string()) {
                return Err("Already syncing".into());
            }
        }
        let result = self.sync_inner(id).await;
        self.syncing.lock().await.remove(id);
        match &result {
            Ok(summary) => {
                if let Some(lib) = self.live_device(id).await.and_then(|l| l.lib) {
                    self.synced_lib.write().await.insert(id.to_string(), lib);
                }
                self.set_status(id, "synced", (!summary.is_empty()).then(|| summary.clone()))
                    .await;
                self.emit("library://changed", Value::Null);
            }
            Err(e) => self.set_status(id, "failed", Some(e.clone())).await,
        }
        result
    }

    async fn sync_inner(&self, id: &str) -> Result<String, String> {
        let device = self
            .store
            .read()
            .await
            .devices
            .iter()
            .find(|d| d.id == id)
            .cloned()
            .ok_or("Not paired")?;
        let live = match self.live_device(id).await {
            Some(l) => l,
            None => {
                self.hello(id).await;
                self.live_device(id)
                    .await
                    .ok_or_else(|| format!("{} isn't around", device.name))?
            }
        };
        self.set_status(id, "syncing", None).await;
        let base = live.base();
        let mut summary = Vec::new();

        if device.mirror_library {
            let (entries, songs, head) = self.library.journal_since(device.pushed_seq).await;
            let first = device.last_sync_at == 0;
            let extra = if first {
                self.library.all_liked().await
            } else {
                Vec::new()
            };
            if !entries.is_empty() || !extra.is_empty() {
                let body = snapshot::changes_body(&entries, &songs, &extra);
                let sent = self
                    .signed(
                        &self.client,
                        format!("{}/changes", base),
                        &live.key,
                        Some(&body),
                    )
                    .send()
                    .await;
                match sent {
                    Ok(r) if r.status().is_success() => {
                        summary.push(format!("sent {} changes", entries.len() + extra.len()));
                    }
                    Ok(r) if r.status().as_u16() == 403 => {}
                    _ => return Err(format!("Couldn't send changes to {}", device.name)),
                }
            }
            self.with_device(id, |d| d.pushed_seq = head).await;

            let events_since = device.events_mark.max(now_ms() - 120 * 86_400_000);
            let remote = if device.kind == KIND {
                let r = self
                    .signed(
                        &self.slow,
                        format!("{}/library.json", base),
                        &live.key,
                        None,
                    )
                    .send()
                    .await
                    .map_err(|e| e.to_string())?;
                if r.status().as_u16() == 403 {
                    None
                } else {
                    let v: Value = r.json().await.map_err(|e| e.to_string())?;
                    Some(snapshot::read_json(&v, id))
                }
            } else {
                let r = self
                    .signed(&self.slow, format!("{}/library", base), &live.key, None)
                    .send()
                    .await
                    .map_err(|e| e.to_string())?;
                if r.status().as_u16() == 403 {
                    None
                } else if !r.status().is_success() {
                    return Err(format!(
                        "{} didn't send its library ({})",
                        device.name,
                        r.status().as_u16()
                    ));
                } else {
                    let gz = r.bytes().await.map_err(|e| e.to_string())?;
                    let temp = self.library.data_dir().join(format!("link-{}.db", now_ms()));
                    let device_id = id.to_string();
                    let read = tokio::task::spawn_blocking(move || {
                        let raw = snapshot::gunzip(&gz).map_err(|e| e.to_string())?;
                        std::fs::write(&temp, raw).map_err(|e| e.to_string())?;
                        let out = snapshot::read(&temp, &device_id, events_since)
                            .map_err(|e| e.to_string());
                        let _ = std::fs::remove_file(&temp);
                        out
                    })
                    .await
                    .map_err(|e| e.to_string())??;
                    Some(read)
                }
            };
            if let Some(remote) = remote {
                let newest = remote
                    .events
                    .iter()
                    .map(|(_, at)| *at)
                    .max()
                    .unwrap_or(device.events_mark);
                let songs = remote.songs.clone();
                let liked = remote.liked.len();
                let lists = remote.playlists.len();
                self.library
                    .apply_remote(id, &device.name, remote, device.last_sync_at)
                    .await;
                self.with_device(id, |d| d.events_mark = d.events_mark.max(newest))
                    .await;
                summary.push(format!("{} likes, {} playlists", liked, lists));
                self.pull_files(id, &base, &live.key, Some(&songs)).await;
            } else {
                self.pull_files(id, &base, &live.key, None).await;
            }
        } else {
            self.pull_files(id, &base, &live.key, None).await;
        }

        self.with_device(id, |d| d.last_sync_at = now_ms()).await;
        self.prune_journal().await;
        Ok(summary.join(", "))
    }

    async fn with_device(&self, id: &str, change: impl FnOnce(&mut PairedDevice)) {
        {
            let mut store = self.store.write().await;
            if let Some(d) = store.devices.iter_mut().find(|d| d.id == id) {
                change(d);
            }
        }
        self.save().await;
    }

    async fn prune_journal(&self) {
        let store = self.store.read().await;
        let lowest = store
            .devices
            .iter()
            .filter(|d| d.mirror_library && d.kind != "tv")
            .map(|d| d.pushed_seq)
            .min();
        drop(store);
        if let Some(lowest) = lowest {
            self.library.prune_journal(lowest).await;
        }
    }

    async fn pull_files(
        &self,
        id: &str,
        base: &str,
        key: &str,
        songs: Option<&HashMap<String, SongItem>>,
    ) {
        let Ok(r) = self
            .signed(&self.client, format!("{}/files", base), key, None)
            .send()
            .await
        else {
            return;
        };
        let Ok(list) = r.json::<Vec<Value>>().await else {
            return;
        };
        let known: HashMap<String, SongItem> = match songs {
            Some(s) => s.clone(),
            None => self
                .files(id)
                .await
                .into_iter()
                .map(|f| (f.song.id.clone(), f.song))
                .collect(),
        };
        let mut files = Vec::new();
        for f in list {
            let Some(fid) = f.get("id").and_then(|v| v.as_str()).map(str::to_string) else {
                continue;
            };
            let mut song = known.get(&fid).cloned().unwrap_or_else(|| SongItem {
                id: fid.clone(),
                title: f
                    .get("title")
                    .and_then(|v| v.as_str())
                    .unwrap_or(&fid)
                    .to_string(),
                artists: f
                    .get("artist")
                    .and_then(|v| v.as_str())
                    .filter(|s| !s.is_empty())
                    .map(|a| {
                        vec![ArtistRef {
                            name: a.to_string(),
                            id: None,
                        }]
                    })
                    .unwrap_or_default(),
                album: f
                    .get("album")
                    .and_then(|v| v.as_str())
                    .filter(|s| !s.is_empty())
                    .map(|a| AlbumRef {
                        name: a.into(),
                        id: String::new(),
                    }),
                duration: f
                    .get("duration")
                    .and_then(|v| v.as_i64())
                    .filter(|d| *d > 0),
                thumbnail: if f.get("art").and_then(|v| v.as_bool()).unwrap_or(false) {
                    format!("link-art:{}:{}", id, fid)
                } else {
                    String::new()
                },
                explicit: false,
                music_video_type: None,
                source: None,
            });
            song.source = Some(format!("link:{}", id));
            files.push(RemoteFile {
                song,
                bytes: f.get("bytes").and_then(|v| v.as_u64()).unwrap_or(0),
                mime: f
                    .get("mime")
                    .and_then(|v| v.as_str())
                    .unwrap_or("audio/mp4")
                    .to_string(),
                local: f.get("local").and_then(|v| v.as_bool()).unwrap_or(false),
            });
        }
        self.store.write().await.files.insert(id.to_string(), files);
        self.save().await;
        self.changed();
    }
}
