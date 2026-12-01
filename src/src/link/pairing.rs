use super::auth;
use super::http::{self, Request, Response};
use super::mdns::{self, Peer, PAIR_SERVICE};
use super::types::{
    base_url, host_label, local_address, new_code, now_ms, DeviceView, PairedDevice, PairingView,
};
use super::{LinkHub, Pairing, KIND, LINK_PORT, MAX_DEVICES, MAX_WRONG_TRIES, PAIR_PORT, PROTOCOL};
use serde_json::{json, Value};
use std::sync::Arc;
use std::time::Duration;

impl LinkHub {
    pub async fn open_pairing(self: &Arc<Self>) -> Result<PairingView, String> {
        let _link_port = self.ensure_server().await;
        let mut slot = self.pairing.lock().await;
        if slot.is_none() {
            let hub = self.clone();
            let handler: http::Handler = Arc::new(move |req| {
                let hub = hub.clone();
                Box::pin(async move { hub.door(req).await })
            });
            let server = http::Server::start(PAIR_PORT, handler)
                .await
                .map_err(|e| e.to_string())?;
            let port = server.port;
            let name = self.name().await;
            self.mdns.advertise(
                PAIR_SERVICE,
                &format!("Mochy {}", name),
                &format!("{}-pair", host_label(&self.me)),
                port,
                &[
                    (mdns::ATTR_ID, &self.me),
                    (mdns::ATTR_NAME, &name),
                    (mdns::ATTR_KIND, KIND),
                ],
            );
            *slot = Some(Pairing {
                code: new_code(),
                wrong: 0,
                port,
                _server: server,
            });
        }
        let pairing = slot.as_ref().unwrap();
        let view = PairingView {
            code: pairing.code.clone(),
            name: self.name().await,
            address: local_address(),
            port: pairing.port,
        };
        drop(slot);
        self.changed();
        Ok(view)
    }

    pub async fn close_pairing(&self) {
        let had = self.pairing.lock().await.take().is_some();
        self.mdns.withdraw(PAIR_SERVICE);
        if had {
            self.changed();
        }
    }

    async fn door(self: Arc<Self>, req: Request) -> Response {
        match (req.method.as_str(), req.path.as_str()) {
            (_, "/pair/hello") => Response::json(&json!({
                "id": self.me,
                "name": self.name().await,
                "kind": KIND,
                "protocol": PROTOCOL,
            })),
            ("POST", "/pair") => self.on_pair(&req).await,
            _ => Response::status(404, ""),
        }
    }

    async fn on_pair(self: &Arc<Self>, req: &Request) -> Response {
        let body = req.json();
        let given = body
            .get("code")
            .and_then(|v| v.as_str())
            .unwrap_or_default()
            .trim()
            .to_string();
        let code = {
            let mut slot = self.pairing.lock().await;
            let Some(pairing) = slot.as_mut() else {
                return Response::status(409, "not pairing");
            };
            if !http::equal_secret(&given, &pairing.code) {
                pairing.wrong += 1;
                if pairing.wrong >= MAX_WRONG_TRIES {
                    pairing.code = new_code();
                    pairing.wrong = 0;
                    drop(slot);
                    self.changed();
                }
                return Response::status(403, "wrong code");
            }
            pairing.code.clone()
        };
        let Some(id) = body
            .get("phoneId")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .map(str::to_string)
        else {
            return Response::status(400, "");
        };
        let Some(other_public) = body
            .get("pub")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
        else {
            return Response::status(426, "update mochy on the other device");
        };
        {
            let store = self.store.read().await;
            if store.devices.len() >= MAX_DEVICES && !store.devices.iter().any(|d| d.id == id) {
                return Response::status(409, "full");
            }
        }
        let Some((private, public)) = auth::new_key_pair() else {
            return Response::status(500, "");
        };
        let Some(key) = auth::shared_key(private, other_public, &code, &[&id, &self.me]) else {
            return Response::status(400, "");
        };
        let now = now_ms();
        let host = req.remote_host();
        let port = body
            .get("port")
            .and_then(|v| v.as_u64())
            .map(|p| p as u16)
            .filter(|p| *p > 0)
            .unwrap_or(LINK_PORT);
        let kind = body
            .get("kind")
            .and_then(|v| v.as_str())
            .filter(|k| !k.is_empty())
            .unwrap_or("phone")
            .to_string();
        let name = body
            .get("phoneName")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .unwrap_or("Phone")
            .to_string();
        self.save_paired(PairedDevice {
            id: id.clone(),
            name: name.clone(),
            key,
            kind,
            paired_at: now,
            last_seen_at: now,
            last_sync_at: 0,
            host: Some(host.clone()),
            port,
            remote_control: true,
            auto_control: false,
            stream_local: true,
            mirror_library: true,
            pushed_seq: 0,
            events_mark: 0,
        })
        .await;
        self.mark_live(&id, &host, port, None).await;
        if let Some(p) = self.pairing.lock().await.as_mut() {
            p.code = new_code();
            p.wrong = 0;
        }
        self.emit("link://paired", json!({ "id": id, "name": name }));
        let hub = self.clone();
        tokio::spawn(async move {
            tokio::time::sleep(Duration::from_secs(2)).await;
            let _ = hub.sync(&id).await;
        });
        Response::json(&json!({
            "tvId": self.me,
            "tvName": self.name().await,
            "kind": KIND,
            "port": self.port().await,
            "pub": public,
        }))
    }

    async fn save_paired(&self, fresh: PairedDevice) {
        {
            let mut store = self.store.write().await;
            let merged = match store.devices.iter().find(|d| d.id == fresh.id) {
                Some(old) => PairedDevice {
                    remote_control: old.remote_control,
                    auto_control: old.auto_control,
                    stream_local: old.stream_local,
                    mirror_library: old.mirror_library,
                    pushed_seq: 0,
                    events_mark: old.events_mark,
                    last_sync_at: 0,
                    ..fresh
                },
                None => fresh,
            };
            store.devices.retain(|d| d.id != merged.id);
            store.devices.push(merged);
        }
        self.save().await;
        self.refresh_advert().await;
        self.changed();
    }

    pub async fn pair(
        self: &Arc<Self>,
        peer_id: Option<String>,
        address: Option<String>,
        code: String,
    ) -> Result<DeviceView, String> {
        let peer = match (peer_id, address) {
            (Some(id), _) => self
                .mdns
                .find(PAIR_SERVICE, &id)
                .ok_or("That device stopped pairing. Open its pairing screen again.")?,
            (None, Some(address)) => self.peer_at(&address).await?,
            _ => return Err("Pick a device or type its address".into()),
        };
        if peer.kind == "tv" {
            return Err(
                "A TV pairs with a phone. Pair this computer with your phone instead.".into(),
            );
        }
        let link_port = self.ensure_server().await;
        {
            let store = self.store.read().await;
            if store.devices.len() >= MAX_DEVICES && !store.devices.iter().any(|d| d.id == peer.id)
            {
                return Err("This computer already has 10 devices".into());
            }
        }
        let (private, public) =
            auth::new_key_pair().ok_or("Couldn't get ready to pair. Try again.")?;
        let name = self.name().await;
        let user = self.library.get_settings().await.profile_name;
        let response = self
            .client
            .post(format!("{}/pair", base_url(&peer.host, peer.port)))
            .json(&json!({
                "code": code.trim(),
                "phoneId": self.me,
                "phoneName": name,
                "kind": KIND,
                "userName": user,
                "hasAvatar": false,
                "port": link_port,
                "pub": public,
                "protocol": PROTOCOL,
            }))
            .send()
            .await
            .map_err(|_| format!("Couldn't reach {}", peer.name))?;
        let status = response.status().as_u16();
        let text = response.text().await.unwrap_or_default();
        match status {
            200 => {}
            403 => {
                return Err(
                    "That code didn't match. Check the other screen and try again.".into(),
                )
            }
            426 => {
                return Err(format!(
                    "{} runs an older Mochy. Update it, then try the code again.",
                    peer.name
                ))
            }
            409 if text == "full" => {
                return Err(format!("{} already has all the devices it takes", peer.name))
            }
            _ => return Err(format!("Couldn't pair with {}", peer.name)),
        }
        let reply: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
        let now = now_ms();
        let id = reply
            .get("tvId")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .unwrap_or(&peer.id)
            .to_string();
        let kind = reply
            .get("kind")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .unwrap_or(&peer.kind)
            .to_string();
        let port = reply
            .get("port")
            .and_then(|v| v.as_u64())
            .map(|p| p as u16)
            .filter(|p| *p > 0)
            .unwrap_or(LINK_PORT);
        let other_public = reply
            .get("pub")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .ok_or_else(|| {
                format!(
                    "{} runs an older Mochy. Update it, then try the code again.",
                    peer.name
                )
            })?;
        let key = auth::shared_key(private, other_public, &code, &[&self.me, &id])
            .ok_or_else(|| format!("Couldn't pair with {}", peer.name))?;
        let device = PairedDevice {
            id: id.clone(),
            name: reply
                .get("tvName")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
                .unwrap_or(&peer.name)
                .to_string(),
            key,
            kind,
            paired_at: now,
            last_seen_at: now,
            last_sync_at: 0,
            host: Some(peer.host.clone()),
            port,
            remote_control: true,
            auto_control: false,
            stream_local: true,
            mirror_library: true,
            pushed_seq: 0,
            events_mark: 0,
        };
        self.save_paired(device).await;
        self.mark_live(&id, &peer.host, port, None).await;
        let hub = self.clone();
        let sync_id = id.clone();
        tokio::spawn(async move {
            hub.hello(&sync_id).await;
            let _ = hub.sync(&sync_id).await;
        });
        self.state()
            .await
            .devices
            .into_iter()
            .find(|d| d.id == id)
            .ok_or_else(|| "Paired, but lost track of it".to_string())
    }

    async fn peer_at(&self, address: &str) -> Result<Peer, String> {
        let address = address
            .trim()
            .trim_start_matches("http://")
            .trim_end_matches('/');
        let (host, port) = match address.rsplit_once(':') {
            Some((h, p)) if !h.contains(':') => (
                h.to_string(),
                p.parse::<u16>()
                    .map_err(|_| "That address doesn't look right")?,
            ),
            _ => (address.to_string(), PAIR_PORT),
        };
        let hello: Value = self
            .client
            .get(format!("{}/pair/hello", base_url(&host, port)))
            .send()
            .await
            .map_err(|_| format!("Nothing answered at {}", address))?
            .json()
            .await
            .map_err(|_| "That isn't a Mochy pairing screen".to_string())?;
        Ok(Peer {
            id: hello
                .get("id")
                .and_then(|v| v.as_str())
                .unwrap_or_default()
                .to_string(),
            name: hello
                .get("name")
                .and_then(|v| v.as_str())
                .unwrap_or("Device")
                .to_string(),
            host,
            port,
            kind: hello
                .get("kind")
                .and_then(|v| v.as_str())
                .unwrap_or("phone")
                .to_string(),
        })
    }
}
