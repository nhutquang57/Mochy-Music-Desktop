use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::io::Read;
use std::path::PathBuf;
use std::sync::Arc;
use tokio::sync::RwLock;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MochyModule {
    pub id: String,
    pub name: String,
    pub author: String,
    pub version: String,
    pub description: String,
    pub kind: String,
    pub built_in: bool,
    pub enabled: bool,
    #[serde(default)]
    pub css: Option<String>,
    #[serde(default)]
    pub css_vars: HashMap<String, String>,
    #[serde(default)]
    pub script: Option<String>,
    #[serde(default)]
    pub has_code: bool,
    #[serde(default)]
    pub permissions: Vec<String>,
    #[serde(default)]
    pub preview_colors: Vec<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModuleSecurityScan {
    pub module: MochyModule,
    pub has_code: bool,
    pub warnings: Vec<String>,
    pub risk_level: String,
}

pub struct ModuleRegistry {
    store_path: PathBuf,
    modules: RwLock<Vec<MochyModule>>,
}

fn is_legacy_builtin(m: &MochyModule) -> bool {
    m.built_in
        || m.id.starts_with("builtin-")
        || matches!(
            m.id.as_str(),
            "liquid-glass" | "oled-obsidian" | "sakura-mist" | "cyber-indigo"
        )
}

impl ModuleRegistry {
    pub fn new(data_dir: &PathBuf) -> Arc<Self> {
        let dir = data_dir.join("modules");
        let _ = fs::create_dir_all(&dir);
        let store_path = dir.join("registry.json");
        let saved: Vec<MochyModule> = fs::read_to_string(&store_path)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();

        let original_len = saved.len();
        let list: Vec<MochyModule> = saved
            .into_iter()
            .filter(|m| !is_legacy_builtin(m))
            .collect();

        if list.len() != original_len {
            if let Ok(json) = serde_json::to_string_pretty(&list) {
                let _ = fs::write(&store_path, json);
            }
        }

        Arc::new(Self {
            store_path,
            modules: RwLock::new(list),
        })
    }

    fn save(&self, list: &[MochyModule]) {
        if let Ok(json) = serde_json::to_string_pretty(list) {
            let _ = fs::write(&self.store_path, json);
        }
    }

    pub async fn list(&self) -> Vec<MochyModule> {
        self.modules.read().await.clone()
    }

    pub async fn toggle(&self, id: &str, enabled: bool) -> Vec<MochyModule> {
        let mut list = self.modules.write().await;
        if let Some(m) = list.iter_mut().find(|m| m.id == id) {
            m.enabled = enabled;
        }
        self.save(&list);
        list.clone()
    }

    pub async fn remove(&self, id: &str) -> Result<Vec<MochyModule>, String> {
        let mut list = self.modules.write().await;
        if let Some(pos) = list.iter().position(|m| m.id == id) {
            list.remove(pos);
            self.save(&list);
        }
        Ok(list.clone())
    }

    pub fn scan_module_file(path: &PathBuf) -> Result<ModuleSecurityScan, String> {
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_lowercase();

        let (manifest_str, css_extra, script_extra) = if ext == "zip" {
            let file = fs::File::open(path).map_err(|e| e.to_string())?;
            let mut archive =
                zip::ZipArchive::new(file).map_err(|e| format!("Invalid zip module: {}", e))?;
            let mut manifest = String::new();
            let mut css = None;
            let mut script = None;
            for i in 0..archive.len() {
                let mut f = archive.by_index(i).map_err(|e| e.to_string())?;
                let name = f.name().to_lowercase();
                if name.ends_with("manifest.json") {
                    let _ = f.read_to_string(&mut manifest);
                } else if name.ends_with(".css") {
                    let mut buf = String::new();
                    let _ = f.read_to_string(&mut buf);
                    css = Some(buf);
                } else if name.ends_with(".js") || name.ends_with(".eel") {
                    let mut buf = String::new();
                    let _ = f.read_to_string(&mut buf);
                    script = Some(buf);
                }
            }
            if manifest.is_empty() {
                return Err("Module zip is missing manifest.json".into());
            }
            (manifest, css, script)
        } else {
            let raw = fs::read_to_string(path).map_err(|e| e.to_string())?;
            (raw, None, None)
        };

        let val: serde_json::Value = serde_json::from_str(&manifest_str)
            .map_err(|e| format!("Invalid manifest JSON: {}", e))?;
        let id = val["id"]
            .as_str()
            .map(str::to_string)
            .unwrap_or_else(|| format!("mod-{}", &uuid::Uuid::new_v4().to_string()[..8]));
        let name = val["name"]
            .as_str()
            .unwrap_or("Custom Module")
            .to_string();
        let author = val["author"].as_str().unwrap_or("Unknown").to_string();
        let version = val["version"].as_str().unwrap_or("1.0.0").to_string();
        let description = val["description"]
            .as_str()
            .unwrap_or("User installed Mochy module")
            .to_string();
        let css = css_extra.or_else(|| val["css"].as_str().map(str::to_string));
        let script = script_extra.or_else(|| val["script"].as_str().map(str::to_string));
        let has_code = script.is_some();
        let kind = val["kind"]
            .as_str()
            .map(str::to_string)
            .unwrap_or_else(|| if has_code { "script".into() } else { "look".into() });

        let mut warnings = Vec::new();
        let mut permissions = Vec::new();
        if css.is_some() {
            permissions.push("Modifies UI appearance (CSS)".into());
        }
        if let Some(ref sc) = script {
            permissions.push("Executes custom JavaScript / DSP script".into());
            let lower = sc.to_lowercase();
            if lower.contains("fetch(")
                || lower.contains("xmlhttprequest")
                || lower.contains("websocket")
            {
                warnings.push(
                    "Contains network requests (fetch/WebSocket). Only install from trusted authors."
                        .into(),
                );
            }
            if lower.contains("localstorage") || lower.contains("__tauri__") {
                warnings.push(
                    "References local storage or runtime APIs. Verify source before enabling."
                        .into(),
                );
            }
            if lower.contains("eval(") || lower.contains("new function") {
                warnings.push(
                    "Uses dynamic code evaluation (eval / Function). High security risk.".into(),
                );
            }
        } else {
            permissions.push("Look-only module (no script execution)".into());
        }

        let risk_level = if warnings.len() >= 2 {
            "high"
        } else if has_code {
            "caution"
        } else {
            "safe"
        }
        .to_string();

        let module = MochyModule {
            id,
            name,
            author,
            version,
            description,
            kind,
            built_in: false,
            enabled: true,
            css,
            css_vars: HashMap::new(),
            script,
            has_code,
            permissions,
            preview_colors: vec!["#a855f7".into(), "#ec4899".into(), "#1e1b4b".into()],
        };

        Ok(ModuleSecurityScan {
            module,
            has_code,
            warnings,
            risk_level,
        })
    }

    pub async fn install(&self, module: MochyModule) -> Vec<MochyModule> {
        let mut list = self.modules.write().await;
        if let Some(pos) = list.iter().position(|m| m.id == module.id) {
            list[pos] = module;
        } else {
            list.push(module);
        }
        self.save(&list);
        list.clone()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn default_registry_has_no_leftover_builtin_modules() {
        let dir = std::env::temp_dir().join(format!("mochy-mod-test-{}", uuid::Uuid::new_v4()));
        let reg = ModuleRegistry::new(&dir);
        assert!(reg.list().await.is_empty());
        let _ = fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn legacy_liquid_glass_is_purged_on_load() {
        let dir = std::env::temp_dir().join(format!("mochy-mod-purge-{}", uuid::Uuid::new_v4()));
        let mod_dir = dir.join("modules");
        let _ = fs::create_dir_all(&mod_dir);
        let legacy = serde_json::json!([
            {
                "id": "builtin-liquid-glass",
                "name": "Liquid Glass",
                "author": "Mochy Team",
                "version": "26.0",
                "description": "legacy",
                "kind": "look",
                "builtIn": true,
                "enabled": true
            }
        ]);
        let _ = fs::write(mod_dir.join("registry.json"), legacy.to_string());
        let reg = ModuleRegistry::new(&dir);
        assert!(reg.list().await.is_empty());
        let _ = fs::remove_dir_all(&dir);
    }
}
