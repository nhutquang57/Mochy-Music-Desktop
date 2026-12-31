use super::Integrations;
#[cfg(windows)]
use base64::Engine as _;
use serde::{Deserialize, Serialize};
#[cfg(windows)]
use serde_json::{json, Value};
#[cfg(windows)]
use std::io::{Read, Write};

pub const MOCHY_DISCORD_CLIENT_ID: &str = "1562099676591947876";
#[cfg(windows)]
const MOCHY_APP_ICON_URL: &str =
    "https://raw.githubusercontent.com/ryukeicii/Mochy-Desktop/v1.0.1/native/assets/app-icons/128x128@2x.png";

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscordUserProfile {
    pub id: String,
    pub username: String,
    pub display_name: String,
    pub avatar_url: String,
    pub avatar_data_url: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscordPresencePayload {
    pub title: String,
    pub artist: String,
    pub album: Option<String>,
    pub thumbnail: Option<String>,
    pub video_id: Option<String>,
    pub duration_sec: Option<f64>,
    pub position_sec: Option<f64>,
    pub is_playing: bool,
    pub client_id: Option<String>,
    pub quality_text: Option<String>,
}

#[cfg(windows)]
pub(super) struct DiscordConn {
    client_id: String,
    file: std::fs::File,
}

#[cfg(windows)]
fn compute_discord_timestamps_ms(
    now_ms: i64,
    pos_sec: Option<f64>,
    dur_sec: Option<f64>,
) -> (i64, Option<i64>) {
    let dur = dur_sec.unwrap_or(0.0).max(0.0);
    let pos = pos_sec.unwrap_or(0.0).max(0.0);
    let pos_clamped = if dur > 0.0 { pos.min(dur) } else { pos };
    let start_ms = now_ms - (pos_clamped * 1000.0).round() as i64;
    let end_ms = if dur > 0.0 {
        Some(start_ms + (dur * 1000.0).round() as i64)
    } else {
        None
    };
    (start_ms, end_ms)
}

impl Integrations {
    #[cfg(windows)]
    fn parse_ready_user(raw: &[u8]) -> Option<DiscordUserProfile> {
        let v: Value = serde_json::from_slice(raw).ok()?;
        let user = v.get("data")?.get("user")?;
        let id = user.get("id")?.as_str()?.trim().to_string();
        if id.is_empty() {
            return None;
        }
        let username = user
            .get("username")
            .and_then(|s| s.as_str())
            .unwrap_or(&id)
            .trim()
            .to_string();
        let display_name = user
            .get("global_name")
            .and_then(|s| s.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(&username)
            .to_string();
        let avatar_hash = user
            .get("avatar")
            .and_then(|s| s.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty());
        let avatar_url = if let Some(hash) = avatar_hash {
            let ext = if hash.starts_with("a_") { "gif" } else { "png" };
            format!(
                "https://cdn.discordapp.com/avatars/{}/{}.{}?size=256",
                id, hash, ext
            )
        } else {
            let idx = (id.parse::<u64>().unwrap_or(0) >> 22) % 6;
            format!("https://cdn.discordapp.com/embed/avatars/{}.png", idx)
        };
        Some(DiscordUserProfile {
            id,
            username,
            display_name,
            avatar_url,
            avatar_data_url: None,
        })
    }

    #[cfg(windows)]
    fn write_frame(file: &mut std::fs::File, opcode: u32, payload: &Value) -> std::io::Result<()> {
        let bytes = serde_json::to_vec(payload).unwrap_or_default();
        let mut header = [0u8; 8];
        header[0..4].copy_from_slice(&opcode.to_le_bytes());
        header[4..8].copy_from_slice(&(bytes.len() as u32).to_le_bytes());
        file.write_all(&header)?;
        file.write_all(&bytes)?;
        file.flush()
    }

    #[cfg(windows)]
    fn read_frame(file: &mut std::fs::File) -> std::io::Result<(u32, Vec<u8>)> {
        let mut header = [0u8; 8];
        file.read_exact(&mut header)?;
        let op = u32::from_le_bytes([header[0], header[1], header[2], header[3]]);
        let len = u32::from_le_bytes([header[4], header[5], header[6], header[7]]) as usize;
        let mut body = vec![0u8; len.min(65536)];
        if !body.is_empty() {
            file.read_exact(&mut body)?;
        }
        Ok((op, body))
    }

    #[cfg(windows)]
    fn open_discord_pipe(
        client_id: &str,
    ) -> Result<(DiscordConn, Option<DiscordUserProfile>), String> {
        use std::fs::OpenOptions;
        for i in 0..10 {
            let path = format!(r"\\.\pipe\discord-ipc-{}", i);
            if let Ok(mut file) = OpenOptions::new().read(true).write(true).open(&path) {
                let hs = json!({ "v": 1, "client_id": client_id });
                if Self::write_frame(&mut file, 0, &hs).is_ok() {
                    let user = Self::read_frame(&mut file)
                        .ok()
                        .and_then(|(_, body)| Self::parse_ready_user(&body));
                    return Ok((
                        DiscordConn {
                            client_id: client_id.to_string(),
                            file,
                        },
                        user,
                    ));
                }
            }
        }
        Err("Discord desktop app is not running".into())
    }

    pub async fn connect_discord_profile(
        &self,
        client_id: Option<String>,
    ) -> Result<DiscordUserProfile, String> {
        #[cfg(not(windows))]
        {
            let _ = client_id;
            return Err("Discord desktop IPC is supported on Windows".into());
        }

        #[cfg(windows)]
        {
            let cid = client_id
                .filter(|s| !s.trim().is_empty())
                .unwrap_or_else(|| MOCHY_DISCORD_CLIENT_ID.to_string());

            let mut profile_opt = {
                let mut guard = self.discord_pipe.lock().await;
                let (conn, user) = Self::open_discord_pipe(&cid)?;
                *guard = Some(conn);
                user
            };

            if profile_opt.is_none() {
                profile_opt = self.discord_user.lock().await.clone();
            }

            let mut profile = profile_opt.ok_or_else(|| {
                "Connected to Discord, but could not read profile details".to_string()
            })?;

            if let Ok(resp) = self.http.get(&profile.avatar_url).send().await {
                if resp.status().is_success() {
                    let mime = resp
                        .headers()
                        .get(reqwest::header::CONTENT_TYPE)
                        .and_then(|v| v.to_str().ok())
                        .map(|s| s.split(';').next().unwrap_or("image/png").trim().to_string())
                        .unwrap_or_else(|| "image/png".to_string());
                    if let Ok(bytes) = resp.bytes().await {
                        if !bytes.is_empty() && bytes.len() <= 2_500_000 {
                            let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
                            profile.avatar_data_url =
                                Some(format!("data:{};base64,{}", mime, b64));
                        }
                    }
                }
            }

            *self.discord_user.lock().await = Some(profile.clone());
            Ok(profile)
        }
    }

    pub async fn update_discord_presence(
        &self,
        payload: DiscordPresencePayload,
    ) -> Result<String, String> {
        #[cfg(not(windows))]
        {
            let _ = payload;
            return Ok("Discord IPC supported on Windows".into());
        }

        #[cfg(windows)]
        {
            let cid = payload
                .client_id
                .clone()
                .filter(|s| !s.trim().is_empty())
                .unwrap_or_else(|| MOCHY_DISCORD_CLIENT_ID.to_string());

            let pad2 = |s: String| -> String {
                let t = s.trim();
                if t.len() >= 2 {
                    t.chars().take(128).collect()
                } else if t.is_empty() {
                    "Mochy Music".to_string()
                } else {
                    format!("{}⠀", t)
                }
            };

            let details = pad2(payload.title.clone());
            let artist_clean = pad2(payload.artist.clone());
            let header_name = pad2(format!("{} on Mochy", payload.artist.trim()));
            let large_img = payload
                .thumbnail
                .clone()
                .filter(|u| u.starts_with("http://") || u.starts_with("https://"))
                .unwrap_or_else(|| MOCHY_APP_ICON_URL.to_string());

            let yt_url = payload
                .video_id
                .as_ref()
                .map(|v| v.trim())
                .filter(|v| !v.is_empty() && !v.starts_with("local:"))
                .map(|v| format!("https://music.youtube.com/watch?v={}", v));

            let mut activity = json!({
                "type": 2,
                "instance": false,
                "name": header_name,
                "status_display_type": 0,
                "details": details,
                "state": artist_clean,
                "assets": {
                    "large_image": large_img,
                    "large_text": payload
                        .album
                        .as_deref()
                        .map(str::trim)
                        .filter(|s| !s.is_empty())
                        .map(|s| pad2(s.to_string()))
                        .unwrap_or_else(|| details.clone()),
                    "small_image": MOCHY_APP_ICON_URL,
                    "small_text": "Mochy Music"
                }
            });

            if let Some(ref u) = yt_url {
                activity["details_url"] = json!(u);
            }

            if payload.is_playing {
                let now_ms = chrono::Utc::now().timestamp_millis();
                let (start_ms, end_ms) =
                    compute_discord_timestamps_ms(now_ms, payload.position_sec, payload.duration_sec);
                if let Some(end_ms) = end_ms {
                    activity["timestamps"] = json!({
                        "start": start_ms,
                        "end": end_ms
                    });
                } else {
                    activity["timestamps"] = json!({ "start": start_ms });
                }
            }

            let ytm_button_url = yt_url.unwrap_or_else(|| {
                let q = url::form_urlencoded::byte_serialize(
                    format!("{} {}", payload.title, payload.artist).as_bytes(),
                )
                .collect::<String>();
                format!("https://music.youtube.com/search?q={}", q)
            });

            activity["buttons"] = json!([
                {
                    "label": "See on YouTube Music",
                    "url": ytm_button_url
                },
                {
                    "label": "Open Mochy",
                    "url": "https://github.com/realidkroo/Mochy-Music"
                }
            ]);

            let frame = json!({
                "cmd": "SET_ACTIVITY",
                "args": {
                    "pid": std::process::id(),
                    "activity": activity
                },
                "nonce": uuid::Uuid::new_v4().to_string()
            });

            let mut guard = self.discord_pipe.lock().await;
            for attempt in 0..2 {
                let need_connect = match guard.as_ref() {
                    Some(c) => c.client_id != cid,
                    None => true,
                };
                if need_connect {
                    let (conn, user) = Self::open_discord_pipe(&cid)?;
                    if let Some(u) = user {
                        *self.discord_user.lock().await = Some(u);
                    }
                    *guard = Some(conn);
                }
                if let Some(conn) = guard.as_mut() {
                    if Self::write_frame(&mut conn.file, 1, &frame).is_ok() {
                        let _ = Self::read_frame(&mut conn.file);
                        return Ok("Discord Rich Presence active".into());
                    }
                }
                *guard = None;
                if attempt == 1 {
                    return Err("Discord connection dropped".into());
                }
            }
            Ok("Discord Rich Presence active".into())
        }
    }

    pub async fn clear_discord_presence(&self) -> Result<(), String> {
        #[cfg(windows)]
        {
            let mut guard = self.discord_pipe.lock().await;
            if let Some(conn) = guard.as_mut() {
                let frame = json!({
                    "cmd": "SET_ACTIVITY",
                    "args": { "pid": std::process::id() },
                    "nonce": uuid::Uuid::new_v4().to_string()
                });
                let _ = Self::write_frame(&mut conn.file, 1, &frame);
            }
            *guard = None;
        }
        Ok(())
    }
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    #[test]
    fn discord_timestamps_include_start_and_end_ms() {
        let now_ms = 1_750_000_000_000i64;
        let (start, end) = compute_discord_timestamps_ms(now_ms, Some(55.0), Some(221.0));
        assert_eq!(start, now_ms - 55_000);
        assert_eq!(end, Some(start + 221_000));
    }

    #[test]
    fn discord_timestamps_clamp_position_to_duration() {
        let now_ms = 1_750_000_000_000i64;
        let (start, end) = compute_discord_timestamps_ms(now_ms, Some(250.0), Some(221.0));
        assert_eq!(start, now_ms - 221_000);
        assert_eq!(end, Some(now_ms));
    }
}
