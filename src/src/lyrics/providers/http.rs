use crate::youtube::json::Json;
use base64::Engine;
use reqwest::Client;
use serde_json::Value;
use std::fmt::Write as _;
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tokio::sync::RwLock;

pub const USER_AGENT: &str = "Mochy (+https://github.com/realidkroo/Mochy-Music)";

pub struct LyricsHTTP {
    pub client: Client,
    deezer_token: RwLock<Option<(String, i64)>>,
}

impl LyricsHTTP {
    pub fn new() -> Arc<Self> {
        let client = Client::builder()
            .timeout(Duration::from_secs(12))
            .user_agent(USER_AGENT)
            .build()
            .expect("Failed to build LyricsHTTP client");
        Arc::new(Self {
            client,
            deezer_token: RwLock::new(None),
        })
    }

    pub fn encode_unreserved(text: &str) -> String {
        let mut out = String::with_capacity(text.len());
        for b in text.as_bytes() {
            let c = *b as char;
            if c.is_ascii_alphanumeric() || matches!(c, '-' | '.' | '_' | '~') {
                out.push(c);
            } else {
                let _ = write!(&mut out, "%{:02X}", b);
            }
        }
        out
    }

    pub async fn get_json(
        &self,
        base: &str,
        query: &[(&str, Option<&str>)],
        headers: &[(&str, &str)],
        timeout_secs: u64,
    ) -> Result<Json, String> {
        let mut pairs: Vec<(&str, &str)> = query
            .iter()
            .filter_map(|(k, v)| v.map(|val| (*k, val)))
            .collect();
        pairs.sort_by_key(|(k, _)| *k);

        let url = if pairs.is_empty() {
            base.to_string()
        } else {
            let qs: String = pairs
                .into_iter()
                .map(|(k, v)| {
                    format!(
                        "{}={}",
                        Self::encode_unreserved(k),
                        Self::encode_unreserved(v)
                    )
                })
                .collect::<Vec<_>>()
                .join("&");
            if base.contains('?') {
                format!("{}&{}", base, qs)
            } else {
                format!("{}?{}", base, qs)
            }
        };

        let mut req = self
            .client
            .get(&url)
            .header("Accept", "application/json, text/plain, */*")
            .timeout(Duration::from_secs(timeout_secs));
        for (k, v) in headers {
            req = req.header(*k, *v);
        }
        let resp = req.send().await.map_err(|e| e.to_string())?;
        if !resp.status().is_success() {
            return Err(format!("HTTP {}", resp.status().as_u16()));
        }
        let bytes = resp.bytes().await.map_err(|e| e.to_string())?;
        Json::from_slice(&bytes)
    }

    pub async fn post_json(
        &self,
        url: &str,
        body: &Value,
        headers: &[(&str, &str)],
    ) -> Result<Json, String> {
        let mut req = self
            .client
            .post(url)
            .header("Content-Type", "application/json")
            .header("Accept", "application/json, text/plain, */*")
            .timeout(Duration::from_secs(10));
        for (k, v) in headers {
            req = req.header(*k, *v);
        }
        let resp = req.json(body).send().await.map_err(|e| e.to_string())?;
        if !resp.status().is_success() {
            return Err(format!("HTTP {}", resp.status().as_u16()));
        }
        let bytes = resp.bytes().await.map_err(|e| e.to_string())?;
        Json::from_slice(&bytes)
    }

    pub async fn deezer_jwt(&self) -> Result<String, String> {
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs() as i64;
        if let Some((ref jwt, exp)) = *self.deezer_token.read().await {
            if now < exp {
                return Ok(jwt.clone());
            }
        }
        let json = self
            .get_json(
                "https://auth.deezer.com/login/anonymous",
                &[("jo", Some("p")), ("rto", Some("c"))],
                &[],
                10,
            )
            .await?;
        let jwt = json
            .get("jwt")
            .string()
            .ok_or_else(|| "Missing Deezer JWT".to_string())?;
        let exp = Self::jwt_expiry(&jwt).unwrap_or(now + 300) - 30;
        *self.deezer_token.write().await = Some((jwt.clone(), exp));
        Ok(jwt)
    }

    pub async fn forget_deezer_jwt(&self) {
        *self.deezer_token.write().await = None;
    }

    fn jwt_expiry(jwt: &str) -> Option<i64> {
        let part = jwt.split('.').nth(1)?;
        let mut payload = part.replace('-', "+").replace('_', "/");
        while payload.len() % 4 != 0 {
            payload.push('=');
        }
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(&payload)
            .ok()?;
        let json = Json::from_slice(&bytes).ok()?;
        json.get("exp").int()
    }
}
