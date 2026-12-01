use super::Integrations;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScrobblePayload {
    pub title: String,
    pub artist: String,
    pub album: Option<String>,
    pub duration_sec: Option<i64>,
    pub playing_now: bool,
}

impl Integrations {
    pub async fn scrobble_listenbrainz(
        &self,
        token: &str,
        payload: ScrobblePayload,
    ) -> Result<String, String> {
        let tok = token.trim();
        if tok.is_empty() {
            return Err("ListenBrainz token is empty".into());
        }
        let listen_type = if payload.playing_now {
            "playing_now"
        } else {
            "single"
        };
        let mut track_meta = json!({
            "artist_name": payload.artist,
            "track_name": payload.title,
            "additional_info": {
                "media_player": "Mochy Music Desktop",
                "media_player_version": "8.5.1",
                "submission_client": "Mochy Desktop",
                "submission_client_version": "8.5.1"
            }
        });
        if let Some(ref album) = payload.album {
            if !album.is_empty() {
                track_meta["release_name"] = json!(album);
            }
        }
        if let Some(dur) = payload.duration_sec {
            if dur > 0 {
                track_meta["additional_info"]["duration"] = json!(dur);
            }
        }

        let listen_obj = if payload.playing_now {
            json!({ "track_metadata": track_meta })
        } else {
            json!({
                "listened_at": chrono::Utc::now().timestamp(),
                "track_metadata": track_meta
            })
        };

        let body = json!({
            "listen_type": listen_type,
            "payload": [listen_obj]
        });

        let resp = self
            .http
            .post("https://api.listenbrainz.org/1/submit-listens")
            .header("Authorization", format!("Token {}", tok))
            .json(&body)
            .send()
            .await
            .map_err(|e| e.to_string())?;

        if resp.status().is_success() {
            Ok(format!("ListenBrainz {} sent", listen_type))
        } else {
            let txt = resp.text().await.unwrap_or_default();
            Err(format!("ListenBrainz error: {}", txt))
        }
    }

    pub async fn validate_listenbrainz_token(&self, token: &str) -> Result<String, String> {
        let tok = token.trim();
        if tok.is_empty() {
            return Err("Please enter your ListenBrainz user token".into());
        }
        let resp = self
            .http
            .get("https://api.listenbrainz.org/1/validate-token")
            .header("Authorization", format!("Token {}", tok))
            .send()
            .await
            .map_err(|e| e.to_string())?;
        let val: Value = resp.json().await.map_err(|e| e.to_string())?;
        if val.get("valid").and_then(|v| v.as_bool()) == Some(true) {
            let user = val
                .get("user_name")
                .and_then(|v| v.as_str())
                .unwrap_or("Connected");
            Ok(user.to_string())
        } else {
            Err("Invalid ListenBrainz token".into())
        }
    }
}
