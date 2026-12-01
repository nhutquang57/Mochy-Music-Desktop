use crate::link::{DeviceView, LinkStateView, PairingView, PlayerMirror, RemoteView};
use crate::state::{AppState, DeviceFiles};
use crate::youtube::models::SongItem;
use serde_json::Value;
use tauri::State;

#[tauri::command]
pub async fn link_state(state: State<'_, AppState>) -> Result<LinkStateView, String> {
    Ok(state.link.state().await)
}

#[tauri::command]
pub async fn link_pairing_open(state: State<'_, AppState>) -> Result<PairingView, String> {
    state.link.open_pairing().await
}

#[tauri::command]
pub async fn link_pairing_close(state: State<'_, AppState>) -> Result<(), String> {
    state.link.close_pairing().await;
    Ok(())
}

#[tauri::command]
pub async fn link_pair(
    state: State<'_, AppState>,
    peer_id: Option<String>,
    address: Option<String>,
    code: String,
) -> Result<DeviceView, String> {
    state.link.pair(peer_id, address, code).await
}

#[tauri::command]
pub async fn link_unlink(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.link.unlink(&id).await;
    Ok(())
}

#[tauri::command]
pub async fn link_update_device(
    state: State<'_, AppState>,
    id: String,
    patch: Value,
) -> Result<bool, String> {
    Ok(state.link.update_device(&id, patch).await)
}

#[tauri::command]
pub async fn link_sync(state: State<'_, AppState>, id: Option<String>) -> Result<String, String> {
    match id {
        Some(id) => state.link.sync(&id).await,
        None => {
            let view = state.link.state().await;
            let mut done = Vec::new();
            for d in view.devices.into_iter().filter(|d| d.live && d.kind != "tv") {
                if state.link.sync(&d.id).await.is_ok() {
                    done.push(d.name);
                }
            }
            if done.is_empty() {
                Err("No device is around to sync with".into())
            } else {
                Ok(format!("Synced with {}", done.join(", ")))
            }
        }
    }
}

#[tauri::command]
pub async fn link_files(
    state: State<'_, AppState>,
    id: Option<String>,
) -> Result<Vec<DeviceFiles>, String> {
    let all = state.link.all_files().await;
    Ok(all
        .into_iter()
        .filter(|(d, _, _)| id.as_ref().map(|i| i == d).unwrap_or(true))
        .map(|(id, name, files)| DeviceFiles { id, name, files })
        .collect())
}

#[tauri::command]
pub async fn link_player_update(
    state: State<'_, AppState>,
    mirror: PlayerMirror,
) -> Result<(), String> {
    state.link.update_player(mirror).await;
    Ok(())
}

#[tauri::command]
pub async fn link_remote_start(
    state: State<'_, AppState>,
    id: String,
) -> Result<RemoteView, String> {
    state.link.remote_start(&id).await
}

#[tauri::command]
pub async fn link_remote_stop(state: State<'_, AppState>) -> Result<(), String> {
    state.link.remote_stop().await;
    Ok(())
}

#[tauri::command]
pub async fn link_remote_watch(state: State<'_, AppState>, open: bool) -> Result<(), String> {
    state.link.remote_watch(open);
    if open {
        state.link.poll_remote().await;
    }
    Ok(())
}

#[tauri::command]
pub async fn link_remote_command(
    state: State<'_, AppState>,
    action: String,
    position: Option<f64>,
) -> Result<(), String> {
    let mut body = serde_json::json!({ "action": action });
    if let Some(p) = position {
        body["position"] = serde_json::json!((p * 1000.0) as i64);
    }
    state.link.remote_call("/control", Some(body)).await?;
    state.link.poll_remote().await;
    Ok(())
}

#[tauri::command]
pub async fn link_remote_play(
    state: State<'_, AppState>,
    songs: Vec<SongItem>,
    index: usize,
    position: Option<f64>,
    mode: Option<String>,
    title: Option<String>,
) -> Result<(), String> {
    state
        .link
        .remote_play(
            songs,
            index,
            position.unwrap_or(0.0),
            mode.as_deref().unwrap_or("play"),
            title,
        )
        .await
}

#[tauri::command]
pub async fn link_remote_queue(
    state: State<'_, AppState>,
    action: String,
    index: i64,
) -> Result<(), String> {
    let path = if action == "remove" { "/remove" } else { "/jump" };
    state
        .link
        .remote_call(path, Some(serde_json::json!({ "index": index })))
        .await?;
    state.link.poll_remote().await;
    Ok(())
}

#[tauri::command]
pub async fn link_remote_settings(
    state: State<'_, AppState>,
    key: Option<String>,
    value: Option<Value>,
) -> Result<Value, String> {
    let body = key.map(|k| serde_json::json!({ "key": k, "value": value.unwrap_or(Value::Null) }));
    state.link.remote_call("/settings", body).await
}
