pub mod auth;
pub mod http;
pub mod mdns;
mod pairing;
mod remote;
mod server;
pub mod snapshot;
mod sync;
mod types;

pub use types::{
    DeviceView, LinkStateView, PairingView, PlayerMirror, RemoteFile, RemoteView,
};

use crate::library::Library;
use crate::local::LocalMusic;
use mdns::{Mdns, PAIR_SERVICE, PHONE_SERVICE};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicI32, AtomicI64, Ordering};
use std::sync::{Arc, OnceLock};
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tokio::sync::{Mutex, RwLock};
use types::{
    computer_name, host_label, local_address, now_ms, LinkStore, LiveDevice, SyncStatus,
};

pub const LINK_PORT: u16 = 47801;
pub const PAIR_PORT: u16 = 47802;
pub const PROTOCOL: i64 = 2;
pub const KIND: &str = "desktop";
pub(self) const MAX_DEVICES: usize = 10;
pub(self) const MAX_WRONG_TRIES: u32 = 5;
pub(self) const LIVE_FOR_MS: i64 = 70_000;
#[allow(dead_code)]
const HEARTBEAT: Duration = Duration::from_secs(20);
#[allow(dead_code)]
pub(self) const MIN_SYNC_GAP_MS: i64 = 90_000;
#[allow(dead_code)]
pub(self) const AUTO_SYNC_GAP_MS: i64 = 15 * 60_000;
const CONTROLLER_QUIET_MS: i64 = 12_000;

struct Pairing {
    code: String,
    wrong: u32,
    port: u16,
    _server: http::Server,
}

pub struct LinkHub {
    me: String,
    library: Arc<Library>,
    local: Arc<LocalMusic>,
    path: PathBuf,
    store: RwLock<LinkStore>,
    live: RwLock<HashMap<String, LiveDevice>>,
    server: Mutex<Option<http::Server>>,
    pairing: Mutex<Option<Pairing>>,
    mdns: Mdns,
    mirror: RwLock<(PlayerMirror, i64)>,
    window_open: AtomicBool,
    remote: RwLock<Option<RemoteView>>,
    watchers: AtomicI32,
    sync_status: RwLock<HashMap<String, SyncStatus>>,
    syncing: Mutex<HashSet<String>>,
    revision: AtomicI64,
    controller: RwLock<Option<(String, i64)>>,
    verifier: std::sync::Mutex<auth::Verifier>,
    synced_lib: RwLock<HashMap<String, String>>,
    client: reqwest::Client,
    slow: reqwest::Client,
    stream: reqwest::Client,
    app: OnceLock<AppHandle>,
    name_cache: std::sync::RwLock<String>,
}

impl LinkHub {
    pub fn new(library: Arc<Library>, local: Arc<LocalMusic>) -> Arc<Self> {
        let path = library.data_dir().join("Link.json");
        let mut store: LinkStore = std::fs::read_to_string(&path)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();
        if store.device_id.is_empty() {
            store.device_id = uuid::Uuid::new_v4().to_string();
            if let Ok(json) = serde_json::to_string_pretty(&store) {
                let _ = std::fs::write(&path, json);
            }
        }
        let client = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(4))
            .timeout(Duration::from_secs(30))
            .no_proxy()
            .build()
            .unwrap_or_default();
        let slow = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(4))
            .timeout(Duration::from_secs(180))
            .no_proxy()
            .build()
            .unwrap_or_default();
        let stream = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(4))
            .read_timeout(Duration::from_secs(30))
            .no_proxy()
            .build()
            .unwrap_or_default();
        Arc::new(Self {
            me: store.device_id.clone(),
            library,
            local,
            path,
            store: RwLock::new(store),
            live: RwLock::new(HashMap::new()),
            server: Mutex::new(None),
            pairing: Mutex::new(None),
            mdns: Mdns::new(),
            mirror: RwLock::new((PlayerMirror::default(), 0)),
            window_open: AtomicBool::new(false),
            remote: RwLock::new(None),
            watchers: AtomicI32::new(0),
            sync_status: RwLock::new(HashMap::new()),
            syncing: Mutex::new(HashSet::new()),
            revision: AtomicI64::new(now_ms()),
            controller: RwLock::new(None),
            verifier: std::sync::Mutex::new(auth::Verifier::default()),
            synced_lib: RwLock::new(HashMap::new()),
            client,
            slow,
            stream,
            app: OnceLock::new(),
            name_cache: std::sync::RwLock::new(computer_name()),
        })
    }

    pub fn id(&self) -> &str {
        &self.me
    }

    pub async fn name(&self) -> String {
        let custom = self.library.get_settings().await.device_name;
        if !custom.trim().is_empty() {
            return custom.trim().to_string();
        }
        self.name_cache.read().unwrap().clone()
    }

    fn emit(&self, event: &str, payload: Value) {
        if let Some(app) = self.app.get() {
            let _ = app.emit(event, payload);
        }
    }

    fn changed(&self) {
        self.emit("link://changed", Value::Null);
    }

    #[allow(dead_code)]
    pub async fn start(self: &Arc<Self>, app: AppHandle) {
        let _ = self.app.set(app);
        let hub = self.clone();
        self.mdns.watch(PAIR_SERVICE, move || hub.changed());
        let hub = self.clone();
        self.mdns.watch(PHONE_SERVICE, move || hub.changed());
        self.ensure_server().await;
        self.refresh_advert().await;

        let hub = self.clone();
        tokio::spawn(async move {
            tokio::time::sleep(Duration::from_secs(2)).await;
            loop {
                hub.heartbeat().await;
                tokio::time::sleep(HEARTBEAT).await;
            }
        });
        let hub = self.clone();
        tokio::spawn(async move {
            loop {
                let fast = hub.watchers.load(Ordering::Relaxed) > 0;
                if hub.remote.read().await.is_some() {
                    hub.poll_remote().await;
                }
                tokio::time::sleep(Duration::from_millis(if fast { 1000 } else { 5000 })).await;
            }
        });
    }

    pub fn window_shown(&self) {
        self.window_open.store(true, Ordering::Relaxed);
    }

    async fn save(&self) {
        let store = self.store.read().await;
        if let Ok(json) = serde_json::to_string_pretty(&*store) {
            let path = self.path.clone();
            let _ = tokio::task::spawn_blocking(move || std::fs::write(&path, json)).await;
        }
    }

    async fn port(&self) -> u16 {
        self.server
            .lock()
            .await
            .as_ref()
            .map(|s| s.port)
            .unwrap_or(0)
    }

    async fn ensure_server(self: &Arc<Self>) -> u16 {
        let mut slot = self.server.lock().await;
        if let Some(server) = slot.as_ref() {
            return server.port;
        }
        let hub = self.clone();
        let handler: http::Handler = Arc::new(move |req| {
            let hub = hub.clone();
            Box::pin(async move { hub.route(req).await })
        });
        match http::Server::start(LINK_PORT, handler).await {
            Ok(server) => {
                let port = server.port;
                *slot = Some(server);
                port
            }
            Err(e) => {
                eprintln!("[link] couldn't start the link server: {e}");
                0
            }
        }
    }

    async fn refresh_advert(&self) {
        let any = !self.store.read().await.devices.is_empty();
        let port = self.port().await;
        if any && port > 0 {
            let name = self.name().await;
            self.mdns.advertise(
                PHONE_SERVICE,
                &format!("Mochy {}", name),
                &host_label(&self.me),
                port,
                &[
                    (mdns::ATTR_ID, &self.me),
                    (mdns::ATTR_NAME, &name),
                    (mdns::ATTR_KIND, KIND),
                ],
            );
        } else {
            self.mdns.withdraw(PHONE_SERVICE);
        }
    }

    pub async fn state(&self) -> LinkStateView {
        let now = now_ms();
        let store = self.store.read().await;
        let live = self.live.read().await;
        let sync = self.sync_status.read().await;
        let devices = store
            .devices
            .iter()
            .map(|d| {
                let l = live.get(&d.id).filter(|l| now - l.seen_at < LIVE_FOR_MS);
                DeviceView {
                    id: d.id.clone(),
                    name: d.name.clone(),
                    kind: d.kind.clone(),
                    paired_at: d.paired_at,
                    last_seen_at: d.last_seen_at,
                    last_sync_at: d.last_sync_at,
                    host: l.map(|l| l.host.clone()).or_else(|| d.host.clone()),
                    live: l.is_some(),
                    remote_control: d.remote_control,
                    auto_control: d.auto_control,
                    stream_local: d.stream_local,
                    mirror_library: d.mirror_library,
                    file_count: store.files.get(&d.id).map(|f| f.len()).unwrap_or(0),
                    sync: sync.get(&d.id).cloned(),
                    they_mirror: l.and_then(|l| l.mirror),
                    they_stream: l.and_then(|l| l.stream),
                }
            })
            .collect();
        let paired: HashSet<&str> = store.devices.iter().map(|d| d.id.as_str()).collect();
        let nearby = self
            .mdns
            .peers(PAIR_SERVICE)
            .into_iter()
            .filter(|p| p.id != self.me && !paired.contains(p.id.as_str()))
            .collect();
        let pairing = self
            .pairing
            .lock()
            .await
            .as_ref()
            .map(|p| (p.code.clone(), p.port));
        let name = self.name().await;
        let controller = self
            .controller
            .read()
            .await
            .as_ref()
            .filter(|(_, at)| now - at < CONTROLLER_QUIET_MS)
            .map(|(n, _)| n.clone());
        LinkStateView {
            id: self.me.clone(),
            name: name.clone(),
            kind: KIND.into(),
            port: self.port().await,
            address: local_address(),
            devices,
            nearby,
            pairing: pairing.map(|(code, port)| PairingView {
                code,
                name,
                address: local_address(),
                port,
            }),
            remote: self.remote.read().await.clone(),
            controller,
            shared_files: self.local.len().await,
        }
    }

    pub async fn files(&self, device_id: &str) -> Vec<RemoteFile> {
        self.store
            .read()
            .await
            .files
            .get(device_id)
            .cloned()
            .unwrap_or_default()
    }

    pub async fn all_files(&self) -> Vec<(String, String, Vec<RemoteFile>)> {
        let store = self.store.read().await;
        store
            .devices
            .iter()
            .filter_map(|d| {
                store
                    .files
                    .get(&d.id)
                    .map(|f| (d.id.clone(), d.name.clone(), f.clone()))
            })
            .filter(|(_, _, f)| !f.is_empty())
            .collect()
    }

    pub async fn update_player(&self, mirror: PlayerMirror) {
        self.window_shown();
        *self.mirror.write().await = (mirror, now_ms());
    }

    fn signed(
        &self,
        client: &reqwest::Client,
        url: String,
        key: &str,
        body: Option<&Value>,
    ) -> reqwest::RequestBuilder {
        let bytes = body.map(|b| serde_json::to_vec(b).unwrap_or_default());
        let method = if bytes.is_some() { "POST" } else { "GET" };
        let header = auth::header(
            &self.me,
            key,
            method,
            &url,
            bytes.as_deref().unwrap_or_default(),
        );
        let request = match bytes {
            Some(b) => client
                .post(url)
                .header("Content-Type", "application/json; charset=utf-8")
                .body(b),
            None => client.get(url),
        };
        request.header(auth::HEADER, header)
    }

    pub async fn update_device(&self, id: &str, patch: Value) -> bool {
        let mut store = self.store.write().await;
        let Some(d) = store.devices.iter_mut().find(|d| d.id == id) else {
            return false;
        };
        if let Some(v) = patch.get("remoteControl").and_then(|v| v.as_bool()) {
            d.remote_control = v;
            if !v {
                d.auto_control = false;
            }
        }
        if let Some(v) = patch.get("autoControl").and_then(|v| v.as_bool()) {
            d.auto_control = v && d.remote_control;
        }
        if let Some(v) = patch.get("streamLocal").and_then(|v| v.as_bool()) {
            d.stream_local = v;
        }
        if let Some(v) = patch.get("mirrorLibrary").and_then(|v| v.as_bool()) {
            d.mirror_library = v;
        }
        if let Some(v) = patch
            .get("name")
            .and_then(|v| v.as_str())
            .filter(|v| !v.trim().is_empty())
        {
            d.name = v.trim().to_string();
        }
        let steering_lost = !d.remote_control;
        let id = d.id.clone();
        drop(store);
        self.save().await;
        if steering_lost
            && self
                .remote
                .read()
                .await
                .as_ref()
                .map(|r| r.id == id)
                .unwrap_or(false)
        {
            self.remote_stop().await;
        }
        self.changed();
        true
    }

    pub async fn unlink(&self, id: &str) {
        if let Some(live) = self.live_device(id).await {
            let _ = self
                .signed(
                    &self.client,
                    format!("{}/unlink", live.base()),
                    &live.key,
                    Some(&json!({})),
                )
                .send()
                .await;
        }
        self.forget(id).await;
    }

    async fn forget(&self, id: &str) {
        self.live.write().await.remove(id);
        {
            let mut store = self.store.write().await;
            store.devices.retain(|d| d.id != id);
            store.files.remove(id);
        }
        self.save().await;
        self.library.forget_device(id).await;
        if self
            .remote
            .read()
            .await
            .as_ref()
            .map(|r| r.id == id)
            .unwrap_or(false)
        {
            self.remote_stop().await;
        }
        self.refresh_advert().await;
        self.changed();
        self.emit("library://changed", Value::Null);
    }
}

impl Drop for LinkHub {
    fn drop(&mut self) {
        self.mdns.withdraw(PHONE_SERVICE);
        self.mdns.withdraw(PAIR_SERVICE);
    }
}
