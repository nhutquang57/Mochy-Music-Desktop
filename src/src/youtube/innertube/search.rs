use super::InnerTube;
use crate::youtube::client::YouTubeClient;
use crate::youtube::json::Json;
use crate::youtube::models::*;
use crate::youtube::renderers;
use serde_json::json;

impl InnerTube {
    pub async fn search_suggestions(&self, input: &str) -> Result<SearchSuggestions, String> {
        let response = self
            .post(
                "music/get_search_suggestions",
                &YouTubeClient::WEB_REMIX,
                json!({ "input": input }),
                &[],
            )
            .await?;
        let groups: Vec<Json> = response
            .get("contents")
            .array()
            .into_iter()
            .map(|g| g.get("searchSuggestionsSectionRenderer").get("contents"))
            .collect();
        let queries = groups
            .iter()
            .flat_map(|g| g.children("searchSuggestionRenderer"))
            .filter_map(|r| r.get("suggestion").text())
            .collect();
        let items = groups
            .iter()
            .flat_map(|g| g.children("musicResponsiveListItemRenderer"))
            .filter_map(|r| renderers::list_item(&r, None))
            .collect();
        Ok(SearchSuggestions { queries, items })
    }

    pub async fn search_summary(&self, query: &str) -> Result<SearchSummary, String> {
        let response = self
            .post(
                "search",
                &YouTubeClient::WEB_REMIX,
                json!({ "query": query }),
                &[],
            )
            .await?;
        let contents = response
            .get("contents")
            .get("tabbedSearchResultsRenderer")
            .get("tabs")
            .at(0)
            .get("tabRenderer")
            .get("content")
            .get("sectionListRenderer")
            .get("contents");

        let mut summary = SearchSummary {
            top: None,
            sections: Vec::new(),
        };
        let mut loose: Vec<YTItem> = Vec::new();

        for content in contents.array() {
            let card = content.get("musicCardShelfRenderer");
            if card.exists() {
                summary.top = Self::top_result(&card);
                for item in card
                    .get("contents")
                    .children("musicResponsiveListItemRenderer")
                {
                    if let Some(parsed) = renderers::list_item(&item, None) {
                        loose.push(parsed);
                    }
                }
            } else if content.get("itemSectionRenderer").exists() {
                for item in content
                    .get("itemSectionRenderer")
                    .get("contents")
                    .children("musicResponsiveListItemRenderer")
                {
                    if let Some(parsed) = renderers::list_item(&item, None) {
                        loose.push(parsed);
                    }
                }
            } else if let Some(sec) = renderers::section(&content) {
                summary.sections.push(sec);
            }
        }

        let top_id = summary.top.as_ref().map(|t| t.id());
        let filtered_loose: Vec<YTItem> = loose
            .into_iter()
            .filter(|i| Some(i.id()) != top_id)
            .collect();
        summary
            .sections
            .extend(Self::grouped_by_kind(&filtered_loose));

        Ok(summary)
    }

    fn grouped_by_kind(items: &[YTItem]) -> Vec<FeedSection> {
        let mut songs = Vec::new();
        let mut videos = Vec::new();
        let mut albums = Vec::new();
        let mut artists = Vec::new();
        let mut playlists = Vec::new();

        for item in items {
            match item {
                YTItem::Song(s) if s.is_video() => videos.push(item.clone()),
                YTItem::Song(_) => songs.push(item.clone()),
                YTItem::Album(_) => albums.push(item.clone()),
                YTItem::Artist(_) => artists.push(item.clone()),
                YTItem::Playlist(_) => playlists.push(item.clone()),
            }
        }

        let mut sections = Vec::new();
        for (title, bucket) in [
            ("Songs", songs),
            ("Videos", videos),
            ("Albums", albums),
            ("Artists", artists),
            ("Playlists", playlists),
        ] {
            if !bucket.is_empty() {
                sections.push(FeedSection {
                    title: title.to_string(),
                    label: None,
                    thumbnail: None,
                    more_browse_id: None,
                    more_params: None,
                    items: bucket,
                });
            }
        }
        sections
    }

    pub async fn search(&self, query: &str, filter: &str) -> Result<SearchResult, String> {
        let params: Option<String> = match filter.trim() {
            "" | "all" => None,
            "songs" => Some("EgWKAQIIAWoKEAkQBRAKEAMQBA==".to_string()),
            "videos" => Some("EgWKAQIQAWoKEAkQChAFEAMQBA==".to_string()),
            "albums" => Some("EgWKAQIYAWoKEAkQChAFEAMQBA==".to_string()),
            "artists" => Some("EgWKAQIgAWoKEAkQChAFEAMQBA==".to_string()),
            "playlists" => Some("EgeKAQQoAEABagoQAxAEEAoQCRAF".to_string()),
            raw => Some(raw.replace("%3D", "=").replace("%3d", "=")),
        };
        let mut body = json!({ "query": query });
        if let Some(p) = params {
            body["params"] = json!(p);
        }
        let response = self
            .post("search", &YouTubeClient::WEB_REMIX, body, &[])
            .await?;
        let shelf = response
            .get("contents")
            .get("tabbedSearchResultsRenderer")
            .get("tabs")
            .at(0)
            .get("tabRenderer")
            .get("content")
            .get("sectionListRenderer")
            .get("contents")
            .first_child("musicShelfRenderer");
        let items = shelf
            .get("contents")
            .children("musicResponsiveListItemRenderer")
            .into_iter()
            .filter_map(|r| renderers::list_item(&r, None))
            .collect();
        Ok(SearchResult {
            items,
            continuation: shelf.continuation(),
        })
    }

    pub async fn search_continuation(&self, token: &str) -> Result<SearchResult, String> {
        let response = self
            .post(
                "search",
                &YouTubeClient::WEB_REMIX,
                json!({}),
                &[("continuation", token), ("ctoken", token)],
            )
            .await?;
        let shelf = response
            .get("continuationContents")
            .get("musicShelfContinuation");
        let items: Vec<YTItem> = shelf
            .get("contents")
            .children("musicResponsiveListItemRenderer")
            .into_iter()
            .filter_map(|r| renderers::list_item(&r, None))
            .collect();
        let continuation = if items.is_empty() {
            None
        } else {
            shelf.continuation()
        };
        Ok(SearchResult {
            items,
            continuation,
        })
    }

    fn top_result(card: &Json) -> Option<YTItem> {
        let endpoint = card
            .get("title")
            .runs()
            .first()
            .map(|r| r.endpoint.clone())
            .unwrap_or_else(Json::null);
        let title = card.get("title").text().unwrap_or_default();
        let subtitle = card.get("subtitle").runs();
        let thumbnail = card.get("thumbnail").thumbnail_url();

        if let Some(video_id) = endpoint.get("watchEndpoint").get("videoId").string() {
            let mut artists: Vec<ArtistRef> = subtitle
                .iter()
                .filter(|r| {
                    r.browse_id()
                        .as_deref()
                        .map(|id| id.starts_with("UC"))
                        .unwrap_or(false)
                })
                .map(|r| ArtistRef {
                    name: r.text.clone(),
                    id: r.browse_id(),
                })
                .collect();
            if artists.is_empty() {
                artists = renderers::split_by_separator(&subtitle)
                    .get(1)
                    .map(|p| renderers::as_artists(&renderers::names_only(p)))
                    .unwrap_or_default();
            }
            let album = subtitle
                .iter()
                .find(|r| {
                    r.browse_id()
                        .as_deref()
                        .map(|id| id.starts_with("MPREb_"))
                        .unwrap_or(false)
                })
                .and_then(|r| {
                    r.browse_id().map(|id| AlbumRef {
                        name: r.text.clone(),
                        id,
                    })
                });
            return Some(YTItem::Song(SongItem {
                id: video_id,
                title,
                artists,
                album,
                duration: subtitle
                    .last()
                    .and_then(|r| renderers::parsed_duration(&r.text)),
                thumbnail: thumbnail.unwrap_or_default(),
                explicit: false,
                music_video_type: endpoint
                    .get("watchEndpoint")
                    .get("watchEndpointMusicSupportedConfigs")
                    .get("watchEndpointMusicConfig")
                    .get("musicVideoType")
                    .string(),
                source: None,
            }));
        }

        let browse_id = endpoint.get("browseEndpoint").get("browseId").string()?;
        match endpoint.page_type().as_deref() {
            Some("MUSIC_PAGE_TYPE_ARTIST") => Some(YTItem::Artist(ArtistItem {
                id: browse_id,
                title,
                thumbnail,
                subtitle: card.get("subtitle").text(),
            })),
            Some("MUSIC_PAGE_TYPE_ALBUM") | Some("MUSIC_PAGE_TYPE_AUDIOBOOK") => {
                Some(YTItem::Album(AlbumItem {
                    browse_id,
                    playlist_id: None,
                    title,
                    artists: subtitle
                        .iter()
                        .filter(|r| r.browse_id().is_some())
                        .map(|r| ArtistRef {
                            name: r.text.clone(),
                            id: r.browse_id(),
                        })
                        .collect(),
                    year: None,
                    thumbnail: thumbnail.unwrap_or_default(),
                    explicit: false,
                }))
            }
            Some("MUSIC_PAGE_TYPE_PLAYLIST") => Some(YTItem::Playlist(PlaylistItem {
                id: browse_id
                    .strip_prefix("VL")
                    .unwrap_or(&browse_id)
                    .to_string(),
                title,
                author: subtitle.last().map(|r| r.text.clone()),
                song_count_text: None,
                thumbnail,
            })),
            _ => None,
        }
    }
}
