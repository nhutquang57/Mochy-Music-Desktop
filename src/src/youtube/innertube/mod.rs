mod browse;
mod captions;
mod search;
mod stream;

use crate::youtube::client::YouTubeClient;
use crate::youtube::json::Json;
use crate::youtube::models::StreamInfo;
use reqwest::Client;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::RwLock;

#[derive(Clone, Debug, Default)]
pub struct AccountInfo {
    pub name: String,
    pub email: String,
    pub channel_handle: String,
    pub avatar: Option<String>,
}

pub struct InnerTube {
    pub http: Client,
    pub stream_http: Client,
    visitor_data: RwLock<Option<String>>,
    auth_cookie: RwLock<Option<String>>,
    stream_cache: RwLock<HashMap<String, StreamInfo>>,
    proxy_port: RwLock<u16>,
}

impl InnerTube {
    pub fn new() -> Arc<Self> {
        let http = Client::builder()
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(30))
            .build()
            .expect("Failed to create HTTP client");
        let stream_http = Client::builder()
            .connect_timeout(Duration::from_secs(10))
            .read_timeout(Duration::from_secs(30))
            .build()
            .expect("Failed to create stream HTTP client");
        Arc::new(Self {
            http,
            stream_http,
            visitor_data: RwLock::new(None),
            auth_cookie: RwLock::new(None),
            stream_cache: RwLock::new(HashMap::new()),
            proxy_port: RwLock::new(0),
        })
    }

    pub fn set_cookie_sync(&self, cookie: Option<String>) {
        if let Ok(mut auth) = self.auth_cookie.try_write() {
            *auth = cookie.filter(|s| !s.trim().is_empty());
        }
        if let Ok(mut visitor) = self.visitor_data.try_write() {
            *visitor = None;
        }
    }

    pub async fn set_cookie(&self, cookie: Option<String>) {
        *self.auth_cookie.write().await = cookie.filter(|s| !s.trim().is_empty());
        *self.visitor_data.write().await = None;
    }

    pub async fn account_info(&self) -> Result<AccountInfo, String> {
        let resp = self
            .post("account/account_menu", &YouTubeClient::WEB_REMIX, json!({}), &[])
            .await?;
        let header = resp
            .get("actions")
            .at(0)
            .get("openPopupAction")
            .get("popup")
            .get("multiPageMenuRenderer")
            .get("header")
            .get("activeAccountHeaderRenderer");
        let name = header.get("accountName").text().unwrap_or_default();
        let email = header.get("email").text().unwrap_or_default();
        let channel_handle = header.get("channelHandle").text().unwrap_or_default();
        let avatar = header.get("accountPhoto").thumbnail_url();
        Ok(AccountInfo {
            name,
            email,
            channel_handle,
            avatar,
        })
    }

    pub async fn set_proxy_port(&self, port: u16) {
        *self.proxy_port.write().await = port;
    }

    pub async fn get_proxy_port(&self) -> u16 {
        *self.proxy_port.read().await
    }

    pub async fn ensure_visitor_data(&self) -> Option<String> {
        if let Some(existing) = self.visitor_data.read().await.clone() {
            return Some(existing);
        }
        let fetched = self.fetch_visitor_data().await;
        if let Some(ref val) = fetched {
            *self.visitor_data.write().await = Some(val.clone());
        }
        fetched
    }

    pub async fn reset_visitor_data(&self) {
        *self.visitor_data.write().await = None;
    }

    async fn fetch_visitor_data(&self) -> Option<String> {
        let resp = self
            .http
            .get("https://music.youtube.com/sw.js_data")
            .header("User-Agent", YouTubeClient::WEB_USER_AGENT)
            .send()
            .await
            .ok()?;
        let text = resp.text().await.ok()?;
        if text.len() <= 5 {
            return None;
        }
        let json = Json::from_str(&text[5..]).ok()?;
        json.at(0)
            .at(2)
            .array()
            .into_iter()
            .filter_map(|v| v.string())
            .find(|s| s.starts_with("Cgt") || s.starts_with("Cgs"))
    }

    pub async fn post(
        &self,
        endpoint: &str,
        client: &YouTubeClient,
        mut body: Value,
        query: &[(&str, &str)],
    ) -> Result<Json, String> {
        let mut url = format!(
            "https://music.youtube.com/youtubei/v1/{}?prettyPrint=false",
            endpoint
        );
        for (k, v) in query {
            let encoded_v: String = url::form_urlencoded::byte_serialize(v.as_bytes()).collect();
            url.push_str(&format!("&{}={}", k, encoded_v));
        }

        let visitor = self.visitor_data.read().await.clone();
        if let Some(obj) = body.as_object_mut() {
            obj.insert("context".to_string(), client.context(visitor.as_deref()));
        }

        let mut req = self
            .http
            .post(&url)
            .header("Content-Type", "application/json")
            .header("User-Agent", client.user_agent)
            .header("Accept-Language", "vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7")
            .header("X-Goog-Api-Format-Version", "1")
            .header("X-YouTube-Client-Name", client.id)
            .header("X-YouTube-Client-Version", client.version)
            .header("X-Origin", "https://music.youtube.com")
            .header("Referer", "https://music.youtube.com/");

        if let Some(ref v) = visitor {
            req = req.header("X-Goog-Visitor-Id", v);
        }

        if let Some(ref cookie) = *self.auth_cookie.read().await {
            req = req
                .header("Cookie", cookie)
                .header("Origin", "https://music.youtube.com")
                .header("X-Goog-AuthUser", "0");
            if let Some(auth_hdr) =
                crate::auth::build_sapisidhash(cookie, "https://music.youtube.com")
            {
                req = req.header("Authorization", auth_hdr);
            }
        }

        let resp = req
            .json(&body)
            .send()
            .await
            .map_err(|e| format!("Network error: {}", e))?;

        let status = resp.status();
        if !status.is_success() {
            return Err(format!(
                "YouTube answered with an error ({}).",
                status.as_u16()
            ));
        }

        let bytes = resp.bytes().await.map_err(|e| e.to_string())?;
        Json::from_slice(&bytes)
    }
}
