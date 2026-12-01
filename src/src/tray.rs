use crate::state::AppState;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager};

pub fn setup_tray(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let show_i = MenuItem::with_id(app, "tray-show", "Show Mochy Music", true, None::<&str>)?;
    let play_i = MenuItem::with_id(app, "tray-play", "Play / Pause", true, None::<&str>)?;
    let next_i = MenuItem::with_id(app, "tray-next", "Next Track", true, None::<&str>)?;
    let prev_i = MenuItem::with_id(app, "tray-prev", "Previous Track", true, None::<&str>)?;
    let quit_i = MenuItem::with_id(app, "tray-quit", "Quit Mochy", true, None::<&str>)?;

    let menu = Menu::with_items(app, &[&show_i, &play_i, &next_i, &prev_i, &quit_i])?;
    let mut builder = TrayIconBuilder::new().menu(&menu).tooltip("Mochy Music 8.5.1");
    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }
    builder
        .on_menu_event(|app, event| match event.id.as_ref() {
            "tray-show" => {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.show();
                    let _ = w.unminimize();
                    let _ = w.set_focus();
                }
            }
            "tray-play" => {
                let _ = app.emit("menu", "play-pause");
            }
            "tray-next" => {
                let _ = app.emit("menu", "next");
            }
            "tray-prev" => {
                let _ = app.emit("menu", "previous");
            }
            "tray-quit" => {
                let st = app.state::<AppState>();
                let integ = st.integrations.clone();
                let handle = app.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = integ.clear_discord_presence().await;
                    handle.exit(0);
                });
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.show();
                    let _ = w.unminimize();
                    let _ = w.set_focus();
                }
            }
        })
        .build(app)?;
    Ok(())
}
