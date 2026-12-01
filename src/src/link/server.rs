use super::auth;
use super::http::{Request, Response};
use super::types::{
    base_url, local_address, now_ms, song_from_wire, song_to_wire, ArtLinks, PairedDevice,
};
use super::{LinkHub, KIND, PROTOCOL};
use crate::library::{AppSettings, IncomingChanges};
use crate::youtube::models::{ArtistRef, SongItem};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::atomic::Ordering;
use std::sync::Arc;

impl LinkHub {
    async fn now_json(&self, art: Option<&ArtLinks>) -> Value {
        let (mirror, read_at) = self.mirror.read().await.clone();
        let moved = if mirror.playing {
            (now_ms() - read_at) as f64 / 1000.0
        } else {
            0.0
        };
        let position = if mirror.duration > 0.0 {
            (mirror.position + moved).min(mirror.duration)
        } else {
            mirror.position + moved
        };
        let up_next: Vec<Value> = mirror
            .up_next
            .iter()
            .take(25)
            .enumerate()
            .map(|(i, s)| json!({ "index": mirror.index + 1 + i, "song": song_to_wire(s, art) }))
            .collect();
        let mut out = json!({
            "playing": mirror.playing,
            "position": (position.max(0.0) * 1000.0) as i64,
            "duration": (mirror.duration.max(0.0) * 1000.0) as i64,
            "index": mirror.index,
            "upNext": up_next,
            "liked": mirror.liked,
            "style": "FLAGSHIP",
            "styles": [],
        });
        if let Some(song) = &mirror.song {
            out["song"] = song_to_wire(song, art);
        }
        out
    }

    async fn device_for(&self, req: &Request) -> Option<PairedDevice> {
        let store = self.store.read().await;
        let key_of = |id: &str| store.devices.iter().find(|d| d.id == id).map(|d| d.key.clone());
        let id = self.verifier.lock().ok()?.verify(req, key_of)?;
        store.devices.iter().find(|d| d.id == id).cloned()
    }

    pub(super) async fn route(self: Arc<Self>, req: Request) -> Response {
        if req.header(auth::OLD_KEY_HEADER).is_some() {
            return Response::status(426, "update mochy on that device");
        }
        let Some(device) = self.device_for(&req).await else {
            return Response::status(401, "not paired");
        };
        self.seen(&device.id).await;
        let path = req.path.clone();
        match path.as_str() {
            "/hello" => self.on_hello(&req, &device).await,
            "/avatar" | "/library" => Response::status(404, "not here"),
            "/library.json" => {
                if !device.mirror_library {
                    return Response::status(403, "library sharing is off");
                }
                Response::json(&self.library.export().await)
            }
            "/files" => {
                if !device.stream_local || !self.library.get_settings().await.share_local_files {
                    return Response::json(&json!([]));
                }
                let list: Vec<Value> = self.local.all().await.iter().map(|t| t.wire()).collect();
                Response::json(&Value::Array(list))
            }
            p if p.starts_with("/file/") => {
                if !device.stream_local || !self.library.get_settings().await.share_local_files {
                    return Response::status(403, "streaming is off");
                }
                let id = &p["/file/".len()..];
                match self.local.get(id).await {
                    Some(track) => Response::ranged_file(
                        req.header("range"),
                        PathBuf::from(&track.path),
                        track.bytes,
                        &track.mime,
                    ),
                    None => Response::status(404, "no such file"),
                }
            }
            p if p.starts_with("/art/") => match self.local.art(&p["/art/".len()..]).await {
                Some((bytes, mime)) => {
                    Response::bytes(bytes, &mime).with_header("Cache-Control", "max-age=86400")
                }
                None => Response::status(404, ""),
            },
            "/changes" if req.method == "POST" => {
                if device.mirror_library {
                    self.apply_incoming(&req.json()).await;
                }
                Response::ok()
            }
            "/unlink" if req.method == "POST" => {
                self.forget(&device.id).await;
                Response::ok()
            }
            _ => self.clone().controlled(&req, &device).await,
        }
    }

    async fn on_hello(&self, req: &Request, device: &PairedDevice) -> Response {
        let port = req
            .query
            .get("port")
            .or_else(|| req.query.get("tvPort"))
            .and_then(|p| p.parse::<u16>().ok())
            .filter(|p| *p > 0);
        if let Some(port) = port {
            self.mark_live(&device.id, &req.remote_host(), port, None)
                .await;
        }
        let settings = self.library.get_settings().await;
        Response::json(&json!({
            "id": self.me,
            "name": self.name().await,
            "kind": KIND,
            "user": settings.profile_name,
            "protocol": PROTOCOL,
            "dbVersion": 0,
            "appVersion": env!("CARGO_PKG_VERSION"),
            "rev": self.revision.load(Ordering::Relaxed),
            "mirror": device.mirror_library,
            "stream": device.stream_local && settings.share_local_files,
            "port": self.port().await,
        }))
    }

    async fn controlled(self: Arc<Self>, req: &Request, device: &PairedDevice) -> Response {
        if device.kind == "tv" {
            return Response::status(404, "");
        }
        if !device.remote_control {
            return Response::status(403, "remote control is off on this computer");
        }
        if !self.window_open.load(Ordering::Relaxed) {
            return Response::status(409, "mochy isn't open on this computer");
        }
        self.note_controller(&device.name).await;
        let body = req.json();
        let art = self.art_links(device).await;
        match req.path.as_str() {
            "/now" => Response::json(&self.now_json(art.as_ref()).await),
            "/play" => {
                let songs = self.songs_for(device, body.get("songs")).await;
                if songs.is_empty() {
                    return Response::status(400, "no songs");
                }
                let index = body
                    .get("index")
                    .and_then(|v| v.as_u64())
                    .unwrap_or(0)
                    .min(songs.len() as u64 - 1);
                self.emit(
                    "link://command",
                    json!({
                        "type": "play",
                        "songs": songs,
                        "index": index,
                        "position": body.get("position").and_then(|v| v.as_f64()).unwrap_or(0.0) / 1000.0,
                        "title": body.get("title"),
                        "from": device.name,
                    }),
                );
                Response::ok()
            }
            "/next" | "/queue" => {
                let songs = self.songs_for(device, body.get("songs")).await;
                self.emit(
                    "link://command",
                    json!({ "type": &req.path[1..], "songs": songs, "from": device.name }),
                );
                Response::ok()
            }
            "/jump" | "/remove" => {
                self.emit(
                    "link://command",
                    json!({
                        "type": &req.path[1..],
                        "index": body.get("index").and_then(|v| v.as_i64()).unwrap_or(-1)
                    }),
                );
                Response::ok()
            }
            "/control" => {
                let action = body
                    .get("action")
                    .and_then(|v| v.as_str())
                    .unwrap_or_default()
                    .to_string();
                if action == "sync" {
                    let hub = self.clone();
                    let id = device.id.clone();
                    tokio::spawn(async move {
                        let _ = hub.sync(&id).await;
                    });
                } else {
                    let position = body
                        .get("position")
                        .and_then(|v| v.as_f64())
                        .map(|ms| ms / 1000.0);
                    self.emit(
                        "link://command",
                        json!({ "type": "control", "action": action, "position": position }),
                    );
                }
                Response::ok()
            }
            "/style" => Response::ok(),
            "/settings" => {
                if req.method == "POST" {
                    let key = body
                        .get("key")
                        .and_then(|v| v.as_str())
                        .unwrap_or_default();
                    if !self
                        .write_setting(key, body.get("value").cloned().unwrap_or(Value::Null))
                        .await
                    {
                        return Response::status(400, "unknown setting");
                    }
                }
                Response::json(&json!({ "settings": self.settings_json().await }))
            }
            _ => Response::status(404, ""),
        }
    }

    async fn art_links(&self, device: &PairedDevice) -> Option<ArtLinks> {
        let address = local_address()?;
        let port = self.port().await;
        Some(ArtLinks {
            base: base_url(&address, port),
            device: device.id.clone(),
            key: device.key.clone(),
        })
    }

    async fn songs_for(&self, device: &PairedDevice, list: Option<&Value>) -> Vec<SongItem> {
        let files: HashSet<String> = self
            .files(&device.id)
            .await
            .into_iter()
            .map(|f| f.song.id)
            .collect();
        list.and_then(|l| l.as_array())
            .map(|a| a.iter().filter_map(song_from_wire).collect::<Vec<_>>())
            .unwrap_or_default()
            .into_iter()
            .map(|mut s| {
                if s.id.starts_with("LOCAL_") || (files.contains(&s.id) && s.id.len() != 11) {
                    s.source = Some(format!("link:{}", device.id));
                } else if s.id.starts_with("pc") && s.id.len() == 18 {
                    s.source = Some("local".into());
                    s.thumbnail = format!("local-art:{}", s.id);
                }
                s
            })
            .collect()
    }

    async fn note_controller(&self, name: &str) {
        let now = now_ms();
        let mut slot = self.controller.write().await;
        let fresh = slot
            .as_ref()
            .map(|(n, at)| n != name || now - at > 5_000)
            .unwrap_or(true);
        *slot = Some((name.to_string(), now));
        drop(slot);
        if fresh {
            self.emit("link://controller", json!({ "name": name }));
        }
    }

    async fn settings_json(&self) -> Value {
        let s = self.library.get_settings().await;
        json!([
            { "key": "normalize", "section": "Playback", "title": "Even out loudness", "type": "switch", "value": s.normalize_volume },
            { "key": "audioQuality", "section": "YouTube", "title": "Audio quality", "type": "choice",
              "value": if s.high_quality_audio { "HIGH" } else { "LOW" },
              "options": [{ "value": "HIGH", "label": "High" }, { "value": "LOW", "label": "Data saver" }] },
            { "key": "lyricsBlur", "section": "Lyrics", "title": "Blur the far lines", "type": "switch", "value": s.lyrics_blur },
            { "key": "lyricsGlow", "section": "Lyrics", "title": "Glow on held notes", "type": "switch", "value": s.lyrics_glow },
            { "key": "animatedBackgrounds", "section": "Player", "title": "Moving backgrounds", "type": "switch", "value": s.animated_backgrounds },
            { "key": "playerBarStyle", "section": "Player", "title": "Player bar", "type": "choice", "value": s.player_bar_style,
              "options": [
                { "value": "auto", "label": "Fit the window" },
                { "value": "classic", "label": "Classic" },
                { "value": "compact", "label": "Compact" },
                { "value": "classicWithNav", "label": "Classic with tabs" },
                { "value": "compactWithNav", "label": "Compact with tabs" }
              ] },
        ])
    }

    async fn write_setting(&self, key: &str, value: Value) -> bool {
        let mut s: AppSettings = self.library.get_settings().await;
        let flag = value.as_bool();
        let text = value.as_str().map(str::to_string);
        match (key, flag, text) {
            ("normalize", Some(v), _) => s.normalize_volume = v,
            ("lyricsBlur", Some(v), _) => s.lyrics_blur = v,
            ("lyricsGlow", Some(v), _) => s.lyrics_glow = v,
            ("animatedBackgrounds", Some(v), _) => s.animated_backgrounds = v,
            ("audioQuality", _, Some(v)) if v == "HIGH" || v == "LOW" => {
                s.high_quality_audio = v == "HIGH"
            }
            ("playerBarStyle", _, Some(v))
                if [
                    "auto",
                    "classic",
                    "compact",
                    "classicWithNav",
                    "compactWithNav",
                ]
                .contains(&v.as_str()) =>
            {
                s.player_bar_style = v
            }
            _ => return false,
        }
        let saved = self.library.update_settings(s).await;
        self.emit(
            "settings://changed",
            serde_json::to_value(saved).unwrap_or(Value::Null),
        );
        true
    }

    async fn apply_incoming(&self, body: &Value) {
        let rows = body
            .get("rows")
            .and_then(|r| r.get("song"))
            .and_then(|s| s.as_array())
            .cloned()
            .unwrap_or_default();
        let mut artists: HashMap<String, String> = HashMap::new();
        for a in body
            .get("rows")
            .and_then(|r| r.get("artist"))
            .and_then(|s| s.as_array())
            .into_iter()
            .flatten()
        {
            if let (Some(id), Some(name)) = (
                a.get("id").and_then(|v| v.as_str()),
                a.get("name").and_then(|v| v.as_str()),
            ) {
                artists.insert(id.into(), name.into());
            }
        }
        let mut song_artists: HashMap<String, Vec<ArtistRef>> = HashMap::new();
        for m in body
            .get("rows")
            .and_then(|r| r.get("song_artist_map"))
            .and_then(|s| s.as_array())
            .into_iter()
            .flatten()
        {
            if let (Some(sid), Some(aid)) = (
                m.get("songId").and_then(|v| v.as_str()),
                m.get("artistId").and_then(|v| v.as_str()),
            ) {
                if let Some(name) = artists.get(aid) {
                    song_artists.entry(sid.into()).or_default().push(ArtistRef {
                        name: name.clone(),
                        id: (aid.starts_with("UC")).then(|| aid.to_string()),
                    });
                }
            }
        }
        let songs = rows
            .iter()
            .filter_map(|r| {
                let mut wire = json!({
                    "id": r.get("id"),
                    "title": r.get("title"),
                    "duration": r.get("duration"),
                    "thumbnailUrl": r.get("thumbnailUrl"),
                    "explicit": r.get("explicit").and_then(|e| e.as_i64()).map(|e| e != 0),
                });
                if let (Some(aid), Some(name)) = (
                    r.get("albumId").and_then(|v| v.as_str()),
                    r.get("albumName").and_then(|v| v.as_str()),
                ) {
                    wire["album"] = json!({ "id": aid, "title": name });
                }
                let mut song = song_from_wire(&wire)?;
                song.artists = song_artists.remove(&song.id).unwrap_or_default();
                Some(song)
            })
            .collect();
        let ids = |key: &str| -> Vec<String> {
            body.get(key)
                .and_then(|v| v.as_array())
                .map(|a| {
                    a.iter()
                        .filter_map(|x| x.as_str().map(str::to_string))
                        .collect()
                })
                .unwrap_or_default()
        };
        let plays = body
            .get("plays")
            .and_then(|v| v.as_array())
            .map(|a| {
                a.iter()
                    .filter_map(|p| {
                        Some((
                            p.get("songId")?.as_str()?.to_string(),
                            p.get("timestamp")?.as_i64()?,
                        ))
                    })
                    .collect()
            })
            .unwrap_or_default();
        self.library
            .apply_changes(IncomingChanges {
                songs,
                plays,
                liked: ids("liked"),
                unliked: ids("unliked"),
            })
            .await;
        self.revision.fetch_add(1, Ordering::Relaxed);
        self.emit("library://changed", Value::Null);
    }
}
