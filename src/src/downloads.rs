use crate::youtube::innertube::InnerTube;
use crate::youtube::models::SongItem;
use chrono::Utc;
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::Arc;
use tauri::{AppHandle, Emitter};
use tokio::io::AsyncWriteExt;
use tokio::sync::RwLock;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadedSong {
    pub song: SongItem,
    pub file_path: String,
    pub art_path: Option<String>,
    pub mime: String,
    pub bytes: u64,
    pub codec: String,
    pub format_label: String,
    pub downloaded_at: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadProgressEvent {
    pub song_id: String,
    pub progress: f64,
    pub status: String,
    pub error: Option<String>,
}

pub struct DownloadManager {
    dir: PathBuf,
    index_path: PathBuf,
    entries: RwLock<HashMap<String, DownloadedSong>>,
}

impl DownloadManager {
    pub fn new(data_dir: &PathBuf) -> Arc<Self> {
        let dir = data_dir.join("downloads");
        let _ = fs::create_dir_all(&dir);
        let index_path = dir.join("index.json");
        let list: Vec<DownloadedSong> = fs::read_to_string(&index_path)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();
        let mut map = HashMap::new();
        for item in list {
            if std::path::Path::new(&item.file_path).is_file() {
                map.insert(item.song.id.clone(), item);
            }
        }
        Arc::new(Self {
            dir,
            index_path,
            entries: RwLock::new(map),
        })
    }

    fn save_index(&self, map: &HashMap<String, DownloadedSong>) {
        let list: Vec<&DownloadedSong> = map.values().collect();
        if let Ok(json) = serde_json::to_string_pretty(&list) {
            let tmp = self.index_path.with_extension("json.tmp");
            if fs::write(&tmp, &json).is_ok() {
                if fs::rename(&tmp, &self.index_path).is_err() {
                    let _ = fs::write(&self.index_path, &json);
                    let _ = fs::remove_file(&tmp);
                }
            }
        }
    }

    pub async fn list(&self) -> Vec<DownloadedSong> {
        let map = self.entries.read().await;
        let mut out: Vec<DownloadedSong> = map.values().cloned().collect();
        out.sort_by(|a, b| b.downloaded_at.cmp(&a.downloaded_at));
        out
    }

    pub async fn get(&self, song_id: &str) -> Option<DownloadedSong> {
        self.entries.read().await.get(song_id).cloned()
    }

    pub async fn art(&self, song_id: &str) -> Option<(Vec<u8>, String)> {
        let item = self.entries.read().await.get(song_id).cloned()?;
        let path = item.art_path?;
        let mime = if path.ends_with(".png") {
            "image/png"
        } else if path.ends_with(".webp") {
            "image/webp"
        } else {
            "image/jpeg"
        };
        let bytes = tokio::task::spawn_blocking(move || fs::read(&path).ok())
            .await
            .ok()
            .flatten()?;
        Some((bytes, mime.to_string()))
    }

    pub async fn total_bytes(&self) -> u64 {
        self.entries.read().await.values().map(|e| e.bytes).sum()
    }

    pub async fn remove(&self, song_id: &str) -> bool {
        let removed = {
            let mut map = self.entries.write().await;
            let r = map.remove(song_id);
            if r.is_some() {
                self.save_index(&map);
            }
            r
        };
        if let Some(entry) = removed {
            let _ = fs::remove_file(&entry.file_path);
            if let Some(art) = entry.art_path {
                let _ = fs::remove_file(art);
            }
            true
        } else {
            false
        }
    }

    pub async fn download(
        &self,
        app: &AppHandle,
        innertube: &InnerTube,
        song: SongItem,
        quality: Option<&str>,
    ) -> Result<DownloadedSong, String> {
        let song_id = song.id.clone();
        let _ = app.emit(
            "download://progress",
            DownloadProgressEvent {
                song_id: song_id.clone(),
                progress: 0.02,
                status: "downloading".into(),
                error: None,
            },
        );

        let emit_err = |msg: String| -> String {
            let _ = app.emit(
                "download://progress",
                DownloadProgressEvent {
                    song_id: song_id.clone(),
                    progress: 0.0,
                    status: "error".into(),
                    error: Some(msg.clone()),
                },
            );
            msg
        };

        let stream_info = innertube
            .stream_with_quality(&song_id, true, quality)
            .await
            .map_err(|e| emit_err(e))?;

        let mut req = innertube.stream_http.get(&stream_info.url);
        for (k, v) in &stream_info.headers {
            req = req.header(k, v);
        }
        let resp = req.send().await.map_err(|e| emit_err(e.to_string()))?;
        if !resp.status().is_success() {
            return Err(emit_err(format!("Download HTTP {}", resp.status())));
        }

        let mime = resp
            .headers()
            .get("content-type")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("audio/mp4")
            .to_string();
        let ext = if mime.contains("webm") || mime.contains("opus") {
            "webm"
        } else if mime.contains("mpeg") || mime.contains("mp3") {
            "mp3"
        } else if mime.contains("flac") {
            "flac"
        } else {
            "m4a"
        };
        let total = resp.content_length().unwrap_or(0);
        let safe_id: String = song_id
            .chars()
            .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
            .collect();
        let file_path = self.dir.join(format!("{}.{}", safe_id, ext));
        let tmp_path = self.dir.join(format!("{}.{}.part", safe_id, ext));

        let mut file = tokio::fs::File::create(&tmp_path)
            .await
            .map_err(|e| emit_err(e.to_string()))?;
        let mut received: u64 = 0;
        let mut last_emit: u64 = 0;
        let mut body = resp.bytes_stream();
        while let Some(chunk) = body.next().await {
            let bytes = match chunk {
                Ok(b) => b,
                Err(e) => {
                    drop(file);
                    let _ = fs::remove_file(&tmp_path);
                    return Err(emit_err(e.to_string()));
                }
            };
            if let Err(e) = file.write_all(&bytes).await {
                drop(file);
                let _ = fs::remove_file(&tmp_path);
                return Err(emit_err(e.to_string()));
            }
            received += bytes.len() as u64;
            if total > 0 && received.saturating_sub(last_emit) > 65_536 {
                last_emit = received;
                let _ = app.emit(
                    "download://progress",
                    DownloadProgressEvent {
                        song_id: song_id.clone(),
                        progress: (received as f64 / total as f64).min(0.95),
                        status: "downloading".into(),
                        error: None,
                    },
                );
            }
        }
        if let Err(e) = file.flush().await {
            drop(file);
            let _ = fs::remove_file(&tmp_path);
            return Err(emit_err(e.to_string()));
        }
        drop(file);

        if let Some(patch) = stream_info.patched_init {
            let p = tmp_path.clone();
            let _ = tokio::task::spawn_blocking(move || {
                use std::io::{Seek, SeekFrom, Write};
                if let Ok(mut f) = fs::OpenOptions::new().write(true).open(&p) {
                    if let Ok(meta) = f.metadata() {
                        let n = (meta.len() as usize).min(patch.len());
                        if f.seek(SeekFrom::Start(0)).is_ok() {
                            let _ = f.write_all(&patch[..n]);
                        }
                    }
                }
            })
            .await;
        }
        if fs::rename(&tmp_path, &file_path).is_err() {
            let _ = fs::remove_file(&file_path);
            fs::rename(&tmp_path, &file_path).map_err(|e| {
                let _ = fs::remove_file(&tmp_path);
                emit_err(e.to_string())
            })?;
        }

        let mut art_path: Option<String> = None;
        if !song.thumbnail.is_empty() && song.thumbnail.starts_with("http") {
            if let Ok(img_resp) = innertube.http.get(&song.thumbnail).send().await {
                if img_resp.status().is_success() {
                    let art_ext = img_resp
                        .headers()
                        .get("content-type")
                        .and_then(|v| v.to_str().ok())
                        .map(|ct| {
                            if ct.contains("png") {
                                "png"
                            } else if ct.contains("webp") {
                                "webp"
                            } else {
                                "jpg"
                            }
                        })
                        .unwrap_or("jpg");
                    if let Ok(img_bytes) = img_resp.bytes().await {
                        if !img_bytes.is_empty() {
                            let p = self.dir.join(format!("{}.{}", safe_id, art_ext));
                            if fs::write(&p, &img_bytes).is_ok() {
                                art_path = Some(p.to_string_lossy().into_owned());
                            }
                        }
                    }
                }
            }
        }

        let mut offline_song = song.clone();
        offline_song.source = Some("download".to_string());
        let entry = DownloadedSong {
            song: offline_song,
            file_path: file_path.to_string_lossy().into_owned(),
            art_path,
            mime,
            bytes: received,
            codec: stream_info.codec,
            format_label: stream_info.format_label,
            downloaded_at: Utc::now().timestamp_millis(),
        };

        {
            let mut map = self.entries.write().await;
            map.insert(song_id.clone(), entry.clone());
            self.save_index(&map);
        }

        let _ = app.emit(
            "download://progress",
            DownloadProgressEvent {
                song_id,
                progress: 1.0,
                status: "done".into(),
                error: None,
            },
        );

        Ok(entry)
    }
}
