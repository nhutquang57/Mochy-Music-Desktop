use super::auth;
use super::mdns::Peer;
use crate::youtube::models::{AlbumRef, ArtistRef, SongItem};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;

pub(super) fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

fn yes() -> bool {
    true
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairedDevice {
    pub id: String,
    pub name: String,
    pub key: String,
    pub kind: String,
    pub paired_at: i64,
    pub last_seen_at: i64,
    #[serde(default)]
    pub last_sync_at: i64,
    #[serde(default)]
    pub host: Option<String>,
    #[serde(default)]
    pub port: u16,
    #[serde(default = "yes")]
    pub remote_control: bool,
    #[serde(default)]
    pub auto_control: bool,
    #[serde(default = "yes")]
    pub stream_local: bool,
    #[serde(default = "yes")]
    pub mirror_library: bool,
    #[serde(default)]
    pub pushed_seq: u64,
    #[serde(default)]
    pub events_mark: i64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceView {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub paired_at: i64,
    pub last_seen_at: i64,
    pub last_sync_at: i64,
    pub host: Option<String>,
    pub live: bool,
    pub remote_control: bool,
    pub auto_control: bool,
    pub stream_local: bool,
    pub mirror_library: bool,
    pub file_count: usize,
    pub sync: Option<SyncStatus>,
    pub they_mirror: Option<bool>,
    pub they_stream: Option<bool>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteFile {
    pub song: SongItem,
    pub bytes: u64,
    pub mime: String,
    pub local: bool,
}

#[derive(Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct LinkStore {
    #[serde(default)]
    pub(super) device_id: String,
    #[serde(default)]
    pub(super) devices: Vec<PairedDevice>,
    #[serde(default)]
    pub(super) files: HashMap<String, Vec<RemoteFile>>,
}

#[derive(Clone, Debug)]
pub struct LiveDevice {
    #[allow(dead_code)]
    pub id: String,
    pub host: String,
    pub port: u16,
    pub key: String,
    pub seen_at: i64,
    pub mirror: Option<bool>,
    pub stream: Option<bool>,
    pub rev: Option<i64>,
    pub lib: Option<String>,
}

impl LiveDevice {
    pub(super) fn base(&self) -> String {
        base_url(&self.host, self.port)
    }
}

pub fn base_url(host: &str, port: u16) -> String {
    if host.contains(':') {
        format!("http://[{}]:{}", host, port)
    } else {
        format!("http://{}:{}", host, port)
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncStatus {
    pub phase: String,
    pub at: i64,
    pub message: Option<String>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerMirror {
    pub song: Option<SongItem>,
    pub playing: bool,
    pub position: f64,
    pub duration: f64,
    pub index: usize,
    #[serde(default)]
    pub up_next: Vec<SongItem>,
    #[serde(default)]
    pub liked: bool,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteView {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub reachable: bool,
    pub song: Option<SongItem>,
    pub playing: bool,
    pub position: f64,
    pub duration: f64,
    pub liked: bool,
    pub up_next: Vec<(i64, SongItem)>,
    pub read_at: i64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PairingView {
    pub code: String,
    pub name: String,
    pub address: Option<String>,
    pub port: u16,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkStateView {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub port: u16,
    pub address: Option<String>,
    pub devices: Vec<DeviceView>,
    pub nearby: Vec<Peer>,
    pub pairing: Option<PairingView>,
    pub remote: Option<RemoteView>,
    pub controller: Option<String>,
    pub shared_files: usize,
}

pub(super) fn random_hex(bytes: usize) -> String {
    let mut out = String::new();
    while out.len() < bytes * 2 {
        out.push_str(&uuid::Uuid::new_v4().simple().to_string());
    }
    out.truncate(bytes * 2);
    out
}

pub(super) fn new_code() -> String {
    let raw = u32::from_str_radix(&random_hex(4), 16).unwrap_or(0);
    (raw % 900_000 + 100_000).to_string()
}

pub fn local_address() -> Option<String> {
    const VIRTUAL: &[&str] = &[
        "utun", "tun", "tap", "ppp", "wg", "docker", "veth", "br-", "vmnet", "vboxnet", "bridge",
        "awdl", "llw", "anpi", "zt",
    ];
    let mut found: Vec<(u8, std::net::Ipv4Addr)> = if_addrs::get_if_addrs()
        .ok()?
        .into_iter()
        .filter(|i| !i.is_loopback() && !VIRTUAL.iter().any(|v| i.name.starts_with(v)))
        .filter_map(|i| match i.ip() {
            std::net::IpAddr::V4(v4) if !v4.is_link_local() => {
                let rank = if v4.octets()[0] == 192 && v4.octets()[1] == 168 {
                    0
                } else if v4.is_private() {
                    1
                } else {
                    2
                };
                Some((rank, v4))
            }
            _ => None,
        })
        .collect();
    found.sort();
    found.first().map(|(_, ip)| ip.to_string())
}

pub(super) fn computer_name() -> String {
    #[cfg(target_os = "macos")]
    {
        if let Ok(out) = std::process::Command::new("scutil")
            .args(["--get", "ComputerName"])
            .output()
        {
            let name = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if out.status.success() && !name.is_empty() {
                return name;
            }
        }
    }
    whoami::devicename()
        .ok()
        .filter(|n| !n.trim().is_empty())
        .or_else(|| whoami::hostname().ok())
        .unwrap_or_else(|| "Computer".into())
}

pub(super) fn host_label(id: &str) -> String {
    format!(
        "mochy-{}",
        id.chars()
            .filter(|c| c.is_ascii_alphanumeric())
            .take(8)
            .collect::<String>()
    )
}

pub struct ArtLinks {
    pub(super) base: String,
    pub(super) device: String,
    pub(super) key: String,
}

impl ArtLinks {
    fn link(&self, art_id: &str) -> String {
        let path = format!("/art/{}", art_id);
        let signed = auth::signed_query(
            &self.device,
            &self.key,
            &path,
            now_ms() + auth::LINK_GOOD_FOR_MS,
        );
        format!("{}{}?{}", self.base, path, signed)
    }
}

pub fn song_to_wire(song: &SongItem, art: Option<&ArtLinks>) -> Value {
    let thumbnail = if let Some(id) = song.thumbnail.strip_prefix("local-art:") {
        art.map(|a| Value::String(a.link(id))).unwrap_or(Value::Null)
    } else if song.thumbnail.is_empty() {
        Value::Null
    } else {
        Value::String(song.thumbnail.clone())
    };
    json!({
        "id": song.id,
        "title": song.title,
        "duration": song.duration.unwrap_or(-1),
        "thumbnailUrl": thumbnail,
        "explicit": song.explicit,
        "artists": song.artists.iter().map(|a| json!({ "id": a.id, "name": a.name })).collect::<Vec<_>>(),
        "album": song.album.as_ref().map(|a| json!({ "id": a.id, "title": a.name })),
    })
}

pub fn song_from_wire(value: &Value) -> Option<SongItem> {
    let id = value.get("id")?.as_str()?.to_string();
    if id.is_empty() {
        return None;
    }
    let text = |v: Option<&Value>| {
        v.and_then(|v| v.as_str())
            .filter(|s| !s.is_empty() && *s != "null")
            .map(str::to_string)
    };
    Some(SongItem {
        title: text(value.get("title")).unwrap_or_default(),
        artists: value
            .get("artists")
            .and_then(|a| a.as_array())
            .map(|list| {
                list.iter()
                    .map(|a| ArtistRef {
                        name: text(a.get("name")).unwrap_or_default(),
                        id: text(a.get("id")),
                    })
                    .collect()
            })
            .unwrap_or_default(),
        album: value.get("album").and_then(|a| {
            Some(AlbumRef {
                name: text(a.get("title"))?,
                id: text(a.get("id")).unwrap_or_default(),
            })
        }),
        duration: value
            .get("duration")
            .and_then(|d| d.as_i64())
            .filter(|d| *d > 0),
        thumbnail: text(value.get("thumbnailUrl"))
            .filter(|u| u.starts_with("http"))
            .unwrap_or_default(),
        explicit: value
            .get("explicit")
            .and_then(|e| e.as_bool())
            .unwrap_or(false),
        music_video_type: None,
        source: None,
        id,
    })
}
