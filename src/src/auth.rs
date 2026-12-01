use crate::youtube::innertube::InnerTube;
use ring::digest;
use serde::{Deserialize, Serialize};
use std::fmt::Write as _;
use std::fs;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};
use tokio::sync::RwLock;

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YouTubeAuthSession {
    pub cookie: String,
    pub name: String,
    pub email: String,
    pub channel_handle: String,
    pub avatar: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YouTubeAuthStatus {
    pub signed_in: bool,
    pub name: String,
    pub email: String,
    pub channel_handle: String,
    pub avatar: Option<String>,
}

pub struct YouTubeAuth {
    store_path: PathBuf,
    session: RwLock<Option<YouTubeAuthSession>>,
}

impl YouTubeAuth {
    pub fn new(data_dir: &PathBuf) -> Arc<Self> {
        let store_path = data_dir.join("yt_auth.json");
        let saved: Option<YouTubeAuthSession> = fs::read_to_string(&store_path)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .filter(|s: &YouTubeAuthSession| !s.cookie.trim().is_empty());

        Arc::new(Self {
            store_path,
            session: RwLock::new(saved),
        })
    }

    pub fn initial_cookie(&self) -> Option<String> {
        self.session
            .try_read()
            .ok()
            .and_then(|s| s.as_ref().map(|sess| sess.cookie.clone()))
    }

    pub async fn status(&self) -> YouTubeAuthStatus {
        match self.session.read().await.as_ref() {
            Some(s) => YouTubeAuthStatus {
                signed_in: true,
                name: s.name.clone(),
                email: s.email.clone(),
                channel_handle: s.channel_handle.clone(),
                avatar: s.avatar.clone(),
            },
            None => YouTubeAuthStatus {
                signed_in: false,
                name: String::new(),
                email: String::new(),
                channel_handle: String::new(),
                avatar: None,
            },
        }
    }

    pub async fn apply_cookie_and_save(
        &self,
        innertube: &InnerTube,
        raw_cookie: String,
    ) -> Result<YouTubeAuthStatus, String> {
        let cookie = raw_cookie.trim().to_string();
        if extract_sapisid(&cookie).is_none() {
            return Err("Missing SAPISID cookie — sign in to YouTube Music completely first.".into());
        }
        innertube.set_cookie(Some(cookie.clone())).await;
        let info = innertube.account_info().await.unwrap_or_default();

        let sess = YouTubeAuthSession {
            cookie,
            name: if info.name.is_empty() {
                "YouTube Music User".to_string()
            } else {
                info.name
            },
            email: info.email,
            channel_handle: info.channel_handle,
            avatar: info.avatar,
        };
        if let Ok(json) = serde_json::to_string_pretty(&sess) {
            let tmp = self.store_path.with_extension("json.tmp");
            if fs::write(&tmp, &json).is_ok() {
                if fs::rename(&tmp, &self.store_path).is_err() {
                    let _ = fs::write(&self.store_path, &json);
                    let _ = fs::remove_file(&tmp);
                }
            }
        }
        *self.session.write().await = Some(sess);
        Ok(self.status().await)
    }

    pub async fn sign_out(&self, innertube: &InnerTube) -> YouTubeAuthStatus {
        innertube.set_cookie(None).await;
        *self.session.write().await = None;
        let _ = fs::remove_file(&self.store_path);
        self.status().await
    }
}

pub fn extract_sapisid(cookie: &str) -> Option<String> {
    let mut fallback = None;
    for part in cookie.split(';') {
        let Some((k, v)) = part.trim().split_once('=') else {
            continue;
        };
        let key = k.trim();
        let val = v.trim();
        if val.is_empty() {
            continue;
        }
        if key == "SAPISID" {
            return Some(val.to_string());
        }
        if key == "__Secure-3PAPISID" || key == "__Secure-1PAPISID" {
            fallback = Some(val.to_string());
        }
    }
    fallback
}

pub fn build_sapisidhash(cookie: &str, origin: &str) -> Option<String> {
    let sapisid = extract_sapisid(cookie)?;
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let input = format!("{} {} {}", ts, sapisid, origin);
    let d = digest::digest(&digest::SHA1_FOR_LEGACY_USE_ONLY, input.as_bytes());
    let mut hex = String::with_capacity(40);
    for b in d.as_ref() {
        let _ = write!(&mut hex, "{:02x}", b);
    }
    Some(format!("SAPISIDHASH {}_{}", ts, hex))
}
