#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod animated_art;
mod auth;
mod commands;
mod downloads;
mod importer;
mod integrations;
mod library;
mod link;
mod local;
mod lyrics;
#[cfg(target_os = "macos")]
mod menu;
mod modules;
mod palette;
mod profiles;
mod state;
mod tray;
mod youtube;

use crate::auth::YouTubeAuth;
use crate::downloads::DownloadManager;
use crate::integrations::Integrations;
use crate::library::Library;
use crate::link::LinkHub;
use crate::local::LocalMusic;
use crate::lyrics::service::LyricsService;
use crate::modules::ModuleRegistry;
use crate::palette::PaletteCache;
use crate::profiles::ProfileManager;
use crate::state::AppState;
use crate::tray::setup_tray;
use crate::youtube::innertube::InnerTube;
use std::collections::HashMap;
use std::sync::Arc;
use tauri::Emitter;
use tokio::sync::RwLock;

fn main() {
    let innertube = InnerTube::new();
    let lyrics = LyricsService::new(innertube.clone());
    let library = Library::new();
    let data_dir = library.data_dir();
    let profiles = ProfileManager::new(data_dir.clone());
    let downloads = DownloadManager::new(&data_dir);
    let integrations = Integrations::new();
    let modules = ModuleRegistry::new(&data_dir);
    let yt_auth = YouTubeAuth::new(&data_dir);
    let local = LocalMusic::new(&data_dir);

    if let Some(cookie) = yt_auth.initial_cookie() {
        innertube.set_cookie_sync(Some(cookie));
    }
    let initial_lib_path = profiles.initial_active_library_path();
    if initial_lib_path != data_dir.join("Library.json") {
        library.switch_path_sync(initial_lib_path);
    }

    let link = LinkHub::new(library.clone(), local.clone());

    let proxy = youtube::proxy::ProxyContext {
        innertube: innertube.clone(),
        local: local.clone(),
        link: link.clone(),
        downloads: downloads.clone(),
        data_dir: data_dir.clone(),
    };
    let local_for_setup = local.clone();
    let library_for_setup = library.clone();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState {
            innertube,
            lyrics,
            library,
            local,
            link,
            palettes: PaletteCache::default(),
            profiles,
            downloads,
            integrations,
            modules,
            yt_auth,
            artist_thumbs: Arc::new(RwLock::new(HashMap::new())),
        })
        .setup(move |app| {
            #[cfg(target_os = "macos")]
            menu::install(app.handle());
            let _ = setup_tray(app.handle());
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                youtube::proxy::start_proxy(proxy).await;
            });
            tauri::async_runtime::spawn(async move {
                let folders = library_for_setup.get_settings().await.shared_folders;
                let count = local_for_setup.rescan(folders).await;
                let _ = handle.emit("local://changed", count);
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app::app_init,
            commands::app::storage_stats,
            commands::app::clear_app_caches,
            commands::app::pick_local_folder,
            commands::app::export_user_data,
            commands::app::import_user_data,
            commands::app::cover_palette,
            commands::app::animated_cover,
            commands::app::save_png_data_url,
            commands::youtube::yt_home,
            commands::youtube::yt_home_continuation,
            commands::youtube::yt_discover,
            commands::youtube::yt_search_suggestions,
            commands::youtube::yt_search_summary,
            commands::youtube::yt_search,
            commands::youtube::yt_search_continuation,
            commands::youtube::yt_album,
            commands::youtube::yt_artist,
            commands::youtube::yt_playlist,
            commands::youtube::yt_playlist_continuation,
            commands::youtube::yt_browse_section,
            commands::youtube::yt_moods,
            commands::youtube::yt_next,
            commands::youtube::yt_stream,
            commands::lyrics::lyrics_get,
            commands::lyrics::lyrics_all_candidates,
            commands::lyrics::lyrics_choose,
            commands::lyrics::lyrics_forget,
            commands::lyrics::lyrics_get_offset,
            commands::lyrics::lyrics_set_offset,
            commands::lyrics::lyrics_translate,
            commands::library::lib_snapshot,
            commands::library::lib_toggle_like,
            commands::library::lib_record_play,
            commands::library::lib_create_playlist,
            commands::library::lib_rename_playlist,
            commands::library::lib_toggle_pin,
            commands::library::lib_delete_playlist,
            commands::library::lib_add_to_playlist,
            commands::library::lib_add_songs_to_playlist,
            commands::library::lib_remove_from_playlist,
            commands::library::lib_clear_history,
            commands::library::lib_songs_by_ids,
            commands::library::lib_save_session,
            commands::library::settings_update,
            commands::library::song_get_edit,
            commands::library::song_save_edit,
            commands::library::song_about,
            commands::library::stats_report,
            commands::link::link_state,
            commands::link::link_pairing_open,
            commands::link::link_pairing_close,
            commands::link::link_pair,
            commands::link::link_unlink,
            commands::link::link_update_device,
            commands::link::link_sync,
            commands::link::link_files,
            commands::link::link_player_update,
            commands::link::link_remote_start,
            commands::link::link_remote_stop,
            commands::link::link_remote_watch,
            commands::link::link_remote_command,
            commands::link::link_remote_play,
            commands::link::link_remote_queue,
            commands::link::link_remote_settings,
            commands::local::local_tracks,
            commands::local::local_rescan,
            commands::local::downloads_list,
            commands::local::download_song,
            commands::local::download_remove,
            commands::local::download_bytes,
            commands::profiles::profiles_list,
            commands::profiles::profile_create,
            commands::profiles::profile_update,
            commands::profiles::profile_switch,
            commands::profiles::profile_delete,
            commands::importer::import_playlist_url,
            commands::importer::import_playlist_text,
            commands::importer::import_playlist_file,
            commands::modules::modules_list,
            commands::modules::module_toggle,
            commands::modules::module_remove,
            commands::modules::module_pick_and_scan,
            commands::modules::module_install,
            commands::integrations::discord_update,
            commands::integrations::discord_connect_profile,
            commands::integrations::discord_clear,
            commands::integrations::listenbrainz_validate,
            commands::integrations::listenbrainz_scrobble,
            commands::integrations::yt_auth_status,
            commands::integrations::yt_auth_open_login,
            commands::integrations::yt_auth_save_cookie,
            commands::integrations::yt_auth_sign_out,
            commands::integrations::yt_auth_sync_liked,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Mochy");
}
