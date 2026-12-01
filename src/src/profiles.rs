use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::fmt::Write as _;
use std::fs;
use std::path::PathBuf;
use std::sync::Arc;
use tokio::sync::RwLock;
use uuid::Uuid;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserProfile {
    pub id: String,
    pub handle: String,
    pub name: String,
    #[serde(default)]
    pub avatar: Option<String>,
    pub joined_at: i64,
    #[serde(default)]
    pub accent_color: Option<String>,
    #[serde(default)]
    pub pin_hash: Option<String>,
    #[serde(default)]
    pub bio: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileView {
    pub id: String,
    pub handle: String,
    pub name: String,
    pub avatar: Option<String>,
    pub joined_at: i64,
    pub accent_color: Option<String>,
    pub has_pin: bool,
    pub bio: String,
    pub is_active: bool,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProfilesStore {
    active_id: String,
    profiles: Vec<UserProfile>,
}

pub struct ProfileManager {
    root_dir: PathBuf,
    store_path: PathBuf,
    store: RwLock<ProfilesStore>,
}

impl ProfileManager {
    pub fn new(root_dir: PathBuf) -> Arc<Self> {
        let _ = fs::create_dir_all(&root_dir);
        let store_path = root_dir.join("Profiles.json");
        let mut store: ProfilesStore = fs::read_to_string(&store_path)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();

        if store.profiles.is_empty() {
            let default_name = whoami::realname()
                .ok()
                .and_then(|n| n.split_whitespace().next().map(str::to_string))
                .filter(|n| !n.trim().is_empty())
                .unwrap_or_else(|| "Listener".to_string());
            let num = (Utc::now().timestamp_millis().unsigned_abs() % 899_999_999) + 100_000_000;
            let default_profile = UserProfile {
                id: "default".to_string(),
                handle: format!("USR#{}", num),
                name: default_name,
                avatar: None,
                joined_at: Utc::now().timestamp_millis(),
                accent_color: None,
                pin_hash: None,
                bio: "Mochy Desktop Listener".to_string(),
            };
            store.active_id = default_profile.id.clone();
            store.profiles.push(default_profile);
            let _ = Self::write_store(&store_path, &store);
        } else if !store.profiles.iter().any(|p| p.id == store.active_id) {
            store.active_id = store.profiles[0].id.clone();
        }

        Arc::new(Self {
            root_dir,
            store_path,
            store: RwLock::new(store),
        })
    }

    fn write_store(path: &PathBuf, store: &ProfilesStore) -> Result<(), String> {
        let json = serde_json::to_string_pretty(store).map_err(|e| e.to_string())?;
        let tmp = path.with_extension("json.tmp");
        fs::write(&tmp, &json).map_err(|e| e.to_string())?;
        if fs::rename(&tmp, path).is_err() {
            fs::write(path, &json).map_err(|e| e.to_string())?;
            let _ = fs::remove_file(&tmp);
        }
        Ok(())
    }

    fn hash_pin(pin: &str) -> String {
        let digest = ring::digest::digest(&ring::digest::SHA256, format!("mochy-pin:{}", pin).as_bytes());
        let mut out = String::with_capacity(64);
        for b in digest.as_ref() {
            let _ = write!(&mut out, "{:02x}", b);
        }
        out
    }

    pub async fn list(&self) -> Vec<ProfileView> {
        let s = self.store.read().await;
        s.profiles
            .iter()
            .map(|p| ProfileView {
                id: p.id.clone(),
                handle: p.handle.clone(),
                name: p.name.clone(),
                avatar: p.avatar.clone(),
                joined_at: p.joined_at,
                accent_color: p.accent_color.clone(),
                has_pin: p.pin_hash.is_some(),
                bio: p.bio.clone(),
                is_active: p.id == s.active_id,
            })
            .collect()
    }

    pub async fn active_id(&self) -> String {
        self.store.read().await.active_id.clone()
    }

    pub fn initial_active_library_path(&self) -> PathBuf {
        let active = self
            .store
            .try_read()
            .map(|s| s.active_id.clone())
            .unwrap_or_else(|_| "default".to_string());
        self.profile_library_path(&active)
    }

    pub fn profile_library_path(&self, profile_id: &str) -> PathBuf {
        if profile_id == "default" || profile_id.is_empty() {
            self.root_dir.join("Library.json")
        } else {
            let dir = self.root_dir.join("profiles").join(profile_id);
            let _ = fs::create_dir_all(&dir);
            dir.join("Library.json")
        }
    }

    pub async fn create(&self, name: String, avatar: Option<String>, pin: Option<String>) -> Result<Vec<ProfileView>, String> {
        let clean = name.trim().to_string();
        if clean.is_empty() {
            return Err("Profile name cannot be empty".into());
        }
        let id = format!("prof_{}", &Uuid::new_v4().to_string()[..8]);
        let num = (Utc::now().timestamp_nanos_opt().unwrap_or(123456789).unsigned_abs() % 899_999_999) + 100_000_000;
        let profile = UserProfile {
            id,
            handle: format!("USR#{}", num),
            name: clean,
            avatar,
            joined_at: Utc::now().timestamp_millis(),
            accent_color: None,
            pin_hash: pin.filter(|p| !p.trim().is_empty()).map(|p| Self::hash_pin(p.trim())),
            bio: "Mochy Desktop Listener".to_string(),
        };
        {
            let mut s = self.store.write().await;
            s.profiles.push(profile);
            Self::write_store(&self.store_path, &s)?;
        }
        Ok(self.list().await)
    }

    pub async fn update(
        &self,
        id: &str,
        name: Option<String>,
        avatar: Option<Option<String>>,
        bio: Option<String>,
        accent_color: Option<Option<String>>,
        pin: Option<Option<String>>,
    ) -> Result<Vec<ProfileView>, String> {
        {
            let mut s = self.store.write().await;
            let Some(p) = s.profiles.iter_mut().find(|p| p.id == id) else {
                return Err("Profile not found".into());
            };
            if let Some(n) = name {
                let clean = n.trim().to_string();
                if !clean.is_empty() {
                    p.name = clean;
                }
            }
            if let Some(av) = avatar {
                p.avatar = av;
            }
            if let Some(b) = bio {
                p.bio = b.trim().to_string();
            }
            if let Some(ac) = accent_color {
                p.accent_color = ac;
            }
            if let Some(pin_opt) = pin {
                p.pin_hash = pin_opt
                    .filter(|v| !v.trim().is_empty())
                    .map(|v| Self::hash_pin(v.trim()));
            }
            Self::write_store(&self.store_path, &s)?;
        }
        Ok(self.list().await)
    }

    pub async fn switch(&self, id: &str, pin: Option<String>) -> Result<PathBuf, String> {
        let mut s = self.store.write().await;
        let Some(target) = s.profiles.iter().find(|p| p.id == id) else {
            return Err("Profile not found".into());
        };
        if let Some(ref expected) = target.pin_hash {
            let provided = pin.unwrap_or_default();
            if Self::hash_pin(provided.trim()) != *expected {
                return Err("Incorrect profile PIN".into());
            }
        }
        s.active_id = id.to_string();
        Self::write_store(&self.store_path, &s)?;
        Ok(self.profile_library_path(id))
    }

    pub async fn delete(&self, id: &str) -> Result<Vec<ProfileView>, String> {
        if id == "default" {
            return Err("Cannot delete the primary profile".into());
        }
        {
            let mut s = self.store.write().await;
            if s.profiles.len() <= 1 {
                return Err("Cannot delete the last profile".into());
            }
            s.profiles.retain(|p| p.id != id);
            if s.active_id == id {
                s.active_id = s.profiles[0].id.clone();
            }
            Self::write_store(&self.store_path, &s)?;
        }
        let dir = self.root_dir.join("profiles").join(id);
        let _ = fs::remove_dir_all(dir);
        Ok(self.list().await)
    }
}
