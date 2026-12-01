use crate::modules::{MochyModule, ModuleRegistry, ModuleSecurityScan};
use crate::state::AppState;
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

#[tauri::command]
pub async fn modules_list(state: State<'_, AppState>) -> Result<Vec<MochyModule>, String> {
    Ok(state.modules.list().await)
}

#[tauri::command]
pub async fn module_toggle(
    state: State<'_, AppState>,
    id: String,
    enabled: bool,
) -> Result<Vec<MochyModule>, String> {
    Ok(state.modules.toggle(&id, enabled).await)
}

#[tauri::command]
pub async fn module_remove(
    state: State<'_, AppState>,
    id: String,
) -> Result<Vec<MochyModule>, String> {
    state.modules.remove(&id).await
}

#[tauri::command]
pub async fn module_pick_and_scan(app: AppHandle) -> Result<Option<ModuleSecurityScan>, String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .add_filter("Mochy Modules", &["zip", "json"])
        .pick_file(move |file| {
            let _ = tx.send(file.and_then(|f| f.into_path().ok()));
        });
    let Some(path) = rx.await.ok().flatten() else {
        return Ok(None);
    };
    let scan = tokio::task::spawn_blocking(move || ModuleRegistry::scan_module_file(&path))
        .await
        .map_err(|e| e.to_string())??;
    Ok(Some(scan))
}

#[tauri::command]
pub async fn module_install(
    state: State<'_, AppState>,
    module: MochyModule,
) -> Result<Vec<MochyModule>, String> {
    Ok(state.modules.install(module).await)
}
