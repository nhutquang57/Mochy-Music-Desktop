mod discord;
mod listenbrainz;
mod metadata;

pub use discord::{DiscordPresencePayload, DiscordUserProfile};
pub use listenbrainz::ScrobblePayload;
pub use metadata::SongAboutInfo;

use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::Mutex;

pub struct Integrations {
    http: reqwest::Client,
    #[cfg(windows)]
    discord_pipe: Mutex<Option<discord::DiscordConn>>,
    #[cfg(windows)]
    discord_user: Mutex<Option<DiscordUserProfile>>,
    translation_cache: Mutex<HashMap<String, Vec<String>>>,
}

impl Integrations {
    pub fn new() -> Arc<Self> {
        let http = reqwest::Client::builder()
            .user_agent("MochyMusicDesktop/8.5.1 (https://github.com/realidkroo/Mochy-Music)")
            .timeout(std::time::Duration::from_secs(12))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());

        Arc::new(Self {
            http,
            #[cfg(windows)]
            discord_pipe: Mutex::new(None),
            #[cfg(windows)]
            discord_user: Mutex::new(None),
            translation_cache: Mutex::new(HashMap::new()),
        })
    }
}
