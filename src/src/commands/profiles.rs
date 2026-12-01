use crate::library::{AppSettings, LibrarySnapshot, PlayerSession};
use crate::profiles::ProfileView;
use crate::state::AppState;
use tauri::State;

#[tauri::command]
pub async fn profiles_list(state: State<'_, AppState>) -> Result<Vec<ProfileView>, String> {
    Ok(state.profiles.list().await)
}

#[tauri::command]
pub async fn profile_create(
    state: State<'_, AppState>,
    name: String,
    avatar: Option<String>,
    pin: Option<String>,
) -> Result<Vec<ProfileView>, String> {
    state.profiles.create(name, avatar, pin).await
}

#[tauri::command]
pub async fn profile_update(
    state: State<'_, AppState>,
    id: String,
    name: Option<String>,
    avatar: Option<Option<String>>,
    bio: Option<String>,
    accent_color: Option<Option<String>>,
    pin: Option<Option<String>>,
) -> Result<Vec<ProfileView>, String> {
    state
        .profiles
        .update(&id, name, avatar, bio, accent_color, pin)
        .await
}

#[tauri::command]
pub async fn profile_switch(
    state: State<'_, AppState>,
    id: String,
    pin: Option<String>,
) -> Result<(Vec<ProfileView>, LibrarySnapshot, AppSettings, Option<PlayerSession>), String> {
    let lib_path = state.profiles.switch(&id, pin).await?;
    state.library.switch_path(lib_path).await;
    let profiles = state.profiles.list().await;
    let snap = state.library.snapshot().await;
    let settings = state.library.get_settings().await;
    let session = state.library.get_session().await;
    Ok((profiles, snap, settings, session))
}

#[tauri::command]
pub async fn profile_delete(
    state: State<'_, AppState>,
    id: String,
) -> Result<Vec<ProfileView>, String> {
    state.profiles.delete(&id).await
}
