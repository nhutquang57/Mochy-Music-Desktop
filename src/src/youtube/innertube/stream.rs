use super::InnerTube;
use crate::youtube::client::YouTubeClient;
use crate::youtube::json::Json;
use crate::youtube::models::StreamInfo;
use crate::youtube::proxy;
use serde_json::json;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

impl InnerTube {
    pub async fn stream(
        &self,
        video_id: &str,
        prefer_high_quality: bool,
    ) -> Result<StreamInfo, String> {
        self.stream_with_quality(video_id, prefer_high_quality, None)
            .await
    }

    pub async fn stream_with_quality(
        &self,
        video_id: &str,
        prefer_high_quality: bool,
        quality: Option<&str>,
    ) -> Result<StreamInfo, String> {
        let now_unix = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs() as i64;
        if let Some(cached) = self.stream_cache.read().await.get(video_id).cloned() {
            if cached.expires_at_unix > now_unix {
                return Ok(cached);
            }
        }

        self.ensure_visitor_data().await;
        let mut reasons = Vec::new();
        let clients = [YouTubeClient::VISION_OS, YouTubeClient::IPAD_OS];
        let port = self.get_proxy_port().await;

        for client in &clients {
            let mut answer = self.player(client, video_id).await;
            if matches!(&answer, Err(reason) if reason.contains("not a bot")) {
                self.reset_visitor_data().await;
                self.ensure_visitor_data().await;
                answer = self.player(client, video_id).await;
            }
            let response = match answer {
                Ok(r) => r,
                Err(reason) => {
                    reasons.push(format!("{}: {}", client.name, reason));
                    continue;
                }
            };

            let Some((mut info, size, init_end)) =
                self.pick_stream(&response, client, prefer_high_quality, quality, video_id, port)
            else {
                reasons.push(format!("{}: no playable stream found", client.name));
                continue;
            };
            let (whole, patched_init) = tokio::join!(
                self.serves_whole_song(&info, size),
                self.fetch_patched_init(&info, init_end)
            );
            if !whole {
                reasons.push(format!(
                    "{}: only serves the start of the song",
                    client.name
                ));
                continue;
            }
            info.patched_init = patched_init;
            {
                let mut cache = self.stream_cache.write().await;
                if cache.len() >= 128 {
                    let now_unix = SystemTime::now()
                        .duration_since(UNIX_EPOCH)
                        .unwrap_or_default()
                        .as_secs() as i64;
                    cache.retain(|_, v| v.expires_at_unix > now_unix);
                    if cache.len() >= 128 {
                        cache.clear();
                    }
                }
                cache.insert(video_id.to_string(), info.clone());
            }
            return Ok(info);
        }

        self.reset_visitor_data().await;
        Err(reasons
            .into_iter()
            .next()
            .unwrap_or_else(|| "Couldn't play this song.".to_string()))
    }

    pub async fn cached_stream(&self, video_id: &str) -> Option<StreamInfo> {
        self.stream_cache.read().await.get(video_id).cloned()
    }

    pub async fn invalidate_stream(&self, video_id: &str) {
        self.stream_cache.write().await.remove(video_id);
    }

    pub async fn stream_cache_len(&self) -> usize {
        self.stream_cache.read().await.len()
    }

    pub async fn clear_stream_cache(&self) -> usize {
        let mut guard = self.stream_cache.write().await;
        let n = guard.len();
        guard.clear();
        n
    }

    async fn player(&self, client: &YouTubeClient, video_id: &str) -> Result<Json, String> {
        let response = self
            .post(
                "player",
                client,
                json!({
                    "videoId": video_id,
                    "contentCheckOk": true,
                    "racyCheckOk": true,
                }),
                &[],
            )
            .await?;
        let playability = response.get("playabilityStatus");
        let status = playability
            .get("status")
            .string()
            .unwrap_or_else(|| "UNKNOWN".to_string());
        if status != "OK" {
            return Err(playability.get("reason").string().unwrap_or(status));
        }
        Ok(response)
    }

    async fn serves_whole_song(&self, info: &StreamInfo, size: Option<u64>) -> bool {
        let (byte, size_known) = match size {
            Some(s) if s > 1 => (s - 1, true),
            _ => (2 * 1024 * 1024, false),
        };
        let mut req = self
            .http
            .get(&info.url)
            .header("Range", format!("bytes={}-{}", byte, byte))
            .timeout(Duration::from_secs(8));
        for (k, v) in &info.headers {
            req = req.header(k, v);
        }
        match req.send().await {
            Ok(resp) => {
                resp.status().is_success() || (!size_known && resp.status().as_u16() == 416)
            }
            Err(_) => false,
        }
    }

    async fn fetch_patched_init(&self, info: &StreamInfo, init_end: Option<u64>) -> Option<Vec<u8>> {
        if info.codec != "AAC" {
            return None;
        }
        let end = init_end
            .filter(|&e| (32..=65_535).contains(&e))
            .unwrap_or(4095);
        let mut req = self
            .http
            .get(&info.url)
            .header("Range", format!("bytes=0-{}", end))
            .timeout(Duration::from_secs(8));
        for (k, v) in &info.headers {
            req = req.header(k, v);
        }
        let resp = req.send().await.ok()?;
        let status = resp.status().as_u16();
        if status != 200 && status != 206 {
            return None;
        }
        if status == 206 {
            let cr = resp.headers().get("content-range")?.to_str().ok()?;
            if !cr.trim().starts_with("bytes 0-") {
                return None;
            }
        }
        let mut buf = resp.bytes().await.ok()?.to_vec();
        let moov_end = proxy::patch_fmp4_init(&mut buf)?;
        buf.truncate(moov_end);
        Some(buf)
    }

    fn pick_stream(
        &self,
        response: &Json,
        client: &YouTubeClient,
        prefer_high_quality: bool,
        quality: Option<&str>,
        video_id: &str,
        proxy_port: u16,
    ) -> Option<(StreamInfo, Option<u64>, Option<u64>)> {
        let streaming = response.get("streamingData");
        let lifetime = streaming.get("expiresInSeconds").int().unwrap_or(21_540);
        let now_unix = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs() as i64;
        let expires_at_unix = now_unix + lifetime - 60;
        let loudness = response
            .get("playerConfig")
            .get("audioConfig")
            .get("loudnessDb")
            .double();

        let mut audio: Vec<Json> = streaming
            .get("adaptiveFormats")
            .array()
            .into_iter()
            .filter(|f| {
                let mime = f.get("mimeType").string().unwrap_or_default();
                (mime.starts_with("audio/mp4") || mime.starts_with("audio/webm"))
                    && f.get("url").string().is_some()
            })
            .collect();

        audio.sort_by_key(|f| {
            let is_mp4 = f
                .get("mimeType")
                .string()
                .unwrap_or_default()
                .starts_with("audio/mp4");
            let bitrate = f.get("bitrate").int().unwrap_or(0);
            (if is_mp4 { 1 } else { 0 }, bitrate)
        });

        let tier = quality.unwrap_or(if prefer_high_quality { "high" } else { "low" });
        let format = match tier {
            "low" => audio
                .iter()
                .filter(|f| {
                    f.get("mimeType")
                        .string()
                        .unwrap_or_default()
                        .starts_with("audio/mp4")
                })
                .min_by_key(|f| f.get("bitrate").int().unwrap_or(i64::MAX))
                .or_else(|| audio.first()),
            "medium" => {
                let mp4s: Vec<&Json> = audio
                    .iter()
                    .filter(|f| {
                        f.get("mimeType")
                            .string()
                            .unwrap_or_default()
                            .starts_with("audio/mp4")
                    })
                    .collect();
                mp4s.iter()
                    .rev()
                    .find(|f| f.get("bitrate").int().unwrap_or(0) <= 145_000)
                    .copied()
                    .or_else(|| mp4s.first().copied())
                    .or_else(|| audio.first())
            }
            _ => {
                if prefer_high_quality || tier == "high" || tier == "auto" {
                    audio.last()
                } else {
                    audio
                        .iter()
                        .find(|f| {
                            f.get("mimeType")
                                .string()
                                .unwrap_or_default()
                                .starts_with("audio/mp4")
                        })
                        .or_else(|| audio.first())
                }
            }
        }?;

        let url = format.get("url").string()?;
        let mime = format.get("mimeType").string().unwrap_or_default();
        let codec = if mime.starts_with("audio/mp4") {
            "AAC".to_string()
        } else {
            "Opus".to_string()
        };
        let sample_rate = format.get("audioSampleRate").int();
        let format_label = match sample_rate {
            Some(sr) => format!("{} · {:.1} kHz", codec, (sr as f64) / 1000.0),
            None => codec.clone(),
        };
        let proxy_url = format!("http://127.0.0.1:{}/stream/{}", proxy_port, video_id);

        let info = StreamInfo {
            url,
            proxy_url,
            headers: client.stream_headers(),
            codec,
            sample_rate,
            bitrate: format.get("bitrate").int(),
            loudness_db: format.get("loudnessDb").double().or(loudness),
            expires_at_unix,
            is_hls: false,
            approx_duration: format.get("approxDurationMs").double().map(|ms| ms / 1000.0),
            format_label,
            patched_init: None,
        };
        let size = format
            .get("contentLength")
            .int()
            .and_then(|n| u64::try_from(n).ok());
        let init_end = format
            .get("initRange")
            .get("end")
            .int()
            .and_then(|n| u64::try_from(n).ok());
        Some((info, size, init_end))
    }
}
