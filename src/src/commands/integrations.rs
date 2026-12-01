use crate::auth::YouTubeAuthStatus;
use crate::integrations::{DiscordPresencePayload, DiscordUserProfile, ScrobblePayload};
use crate::library::LibrarySnapshot;
use crate::state::AppState;
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder};

#[tauri::command]
pub async fn discord_update(
    state: State<'_, AppState>,
    payload: DiscordPresencePayload,
) -> Result<String, String> {
    state.integrations.update_discord_presence(payload).await
}

#[tauri::command]
pub async fn discord_connect_profile(
    state: State<'_, AppState>,
    client_id: Option<String>,
) -> Result<DiscordUserProfile, String> {
    state.integrations.connect_discord_profile(client_id).await
}

#[tauri::command]
pub async fn discord_clear(state: State<'_, AppState>) -> Result<(), String> {
    state.integrations.clear_discord_presence().await
}

#[tauri::command]
pub async fn listenbrainz_validate(
    state: State<'_, AppState>,
    token: String,
) -> Result<String, String> {
    state.integrations.validate_listenbrainz_token(&token).await
}

#[tauri::command]
pub async fn listenbrainz_scrobble(
    state: State<'_, AppState>,
    token: String,
    payload: ScrobblePayload,
) -> Result<String, String> {
    state.integrations.scrobble_listenbrainz(&token, payload).await
}

#[tauri::command]
pub async fn yt_auth_status(state: State<'_, AppState>) -> Result<YouTubeAuthStatus, String> {
    Ok(state.yt_auth.status().await)
}

#[tauri::command]
pub async fn yt_auth_save_cookie(
    app: AppHandle,
    state: State<'_, AppState>,
    cookie: String,
) -> Result<YouTubeAuthStatus, String> {
    let status = state
        .yt_auth
        .apply_cookie_and_save(&state.innertube, cookie)
        .await?;
    if !status.name.is_empty() {
        let active_id = state.profiles.active_id().await;
        let _ = state
            .profiles
            .update(
                &active_id,
                Some(status.name.clone()),
                Some(status.avatar.clone()),
                None,
                None,
                None,
            )
            .await;
    }
    let _ = app.emit("yt-auth://changed", status.clone());
    Ok(status)
}

#[tauri::command]
pub async fn yt_auth_sign_out(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<YouTubeAuthStatus, String> {
    let status = state.yt_auth.sign_out(&state.innertube).await;
    let _ = app.emit("yt-auth://changed", status.clone());
    Ok(status)
}

#[tauri::command]
pub async fn yt_auth_sync_liked(
    state: State<'_, AppState>,
) -> Result<(usize, LibrarySnapshot), String> {
    let page = state.innertube.playlist("LM").await?;
    let added = state.library.like_songs(page.songs).await;
    Ok((added, state.library.snapshot().await))
}

#[tauri::command]
pub async fn yt_auth_open_login(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    if let Some(existing) = app.get_webview_window("yt-login") {
        let _ = existing.show();
        let _ = existing.set_focus();
        return Ok(());
    }

    let login_url: url::Url =
        "https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fmusic.youtube.com"
            .parse()
            .map_err(|e: url::ParseError| e.to_string())?;

    let win = WebviewWindowBuilder::new(&app, "yt-login", WebviewUrl::External(login_url))
        .title("Sign in to YouTube Music — Mochy")
        .inner_size(520.0, 720.0)
        .min_inner_size(420.0, 560.0)
        .resizable(true)
        .decorations(true)
        .center()
        .build()
        .map_err(|e| e.to_string())?;

    let app_handle = app.clone();
    let yt_auth = state.yt_auth.clone();
    let innertube = state.innertube.clone();
    let profiles = state.profiles.clone();

    tauri::async_runtime::spawn(async move {
        let ytm_url: url::Url = "https://music.youtube.com".parse().unwrap();
        for _ in 0..600 {
            tokio::time::sleep(std::time::Duration::from_millis(600)).await;
            let Some(w) = app_handle.get_webview_window("yt-login") else {
                break;
            };
            let on_ytm = w
                .url()
                .ok()
                .and_then(|u| {
                    u.host_str()
                        .map(|h| h.eq_ignore_ascii_case("music.youtube.com"))
                })
                .unwrap_or(false);
            if !on_ytm {
                continue;
            }
            if let Ok(cookies) = w.cookies_for_url(ytm_url.clone()) {
                let raw = cookies
                    .iter()
                    .map(|c| format!("{}={}", c.name(), c.value()))
                    .collect::<Vec<_>>()
                    .join("; ");
                if crate::auth::extract_sapisid(&raw).is_some() {
                    if let Ok(status) = yt_auth.apply_cookie_and_save(&innertube, raw).await {
                        if !status.name.is_empty() {
                            let active_id = profiles.active_id().await;
                            let _ = profiles
                                .update(
                                    &active_id,
                                    Some(status.name.clone()),
                                    Some(status.avatar.clone()),
                                    None,
                                    None,
                                    None,
                                )
                                .await;
                        }
                        let _ = app_handle.emit("yt-auth://changed", status);
                        let _ = w.close();
                        break;
                    }
                }
            }
        }
        let _ = win;
    });

    Ok(())
}
