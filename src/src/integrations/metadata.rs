use super::Integrations;
use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SongAboutInfo {
    pub title: String,
    pub summary: String,
    pub artist_bio: Option<String>,
    pub wikipedia_url: Option<String>,
    pub thumbnail: Option<String>,
    pub source: String,
}

impl Integrations {
    async fn wiki_search_summary(
        &self,
        query: &str,
    ) -> Option<(String, String, Option<String>, Option<String>)> {
        let search_url = format!(
            "https://en.wikipedia.org/w/api.php?action=opensearch&search={}&limit=1&namespace=0&format=json",
            url::form_urlencoded::byte_serialize(query.as_bytes()).collect::<String>()
        );
        let resp = self.http.get(&search_url).send().await.ok()?;
        let val: Value = resp.json().await.ok()?;
        let title = val.get(1)?.get(0)?.as_str()?.to_string();
        let slug = url::form_urlencoded::byte_serialize(title.replace(' ', "_").as_bytes())
            .collect::<String>();
        let sum_url = format!("https://en.wikipedia.org/api/rest_v1/page/summary/{}", slug);
        let sresp = self.http.get(&sum_url).send().await.ok()?;
        let sval: Value = sresp.json().await.ok()?;
        let extract = sval.get("extract")?.as_str()?.trim().to_string();
        if extract.is_empty() {
            return None;
        }
        let page_url = sval
            .get("content_urls")
            .and_then(|c| c.get("desktop"))
            .and_then(|d| d.get("page"))
            .and_then(|p| p.as_str())
            .map(str::to_string);
        let thumb = sval
            .get("thumbnail")
            .and_then(|t| t.get("source"))
            .and_then(|s| s.as_str())
            .map(str::to_string);
        Some((title, extract, page_url, thumb))
    }

    pub async fn fetch_song_about(
        &self,
        title: &str,
        artist: &str,
    ) -> Result<SongAboutInfo, String> {
        let song_q = format!("{} {} song", title, artist);
        let artist_q = format!("{} musician", artist);

        let (song_res, artist_res) = tokio::join!(
            self.wiki_search_summary(&song_q),
            self.wiki_search_summary(&artist_q)
        );

        let fallback_artist = if artist_res.is_none() && !artist.is_empty() {
            self.wiki_search_summary(artist).await
        } else {
            artist_res
        };

        if let Some((w_title, summary, url, thumb)) = song_res {
            return Ok(SongAboutInfo {
                title: w_title,
                summary,
                artist_bio: fallback_artist.map(|(_, bio, _, _)| bio),
                wikipedia_url: url,
                thumbnail: thumb,
                source: "Wikipedia".to_string(),
            });
        }

        if let Some((w_title, bio, url, thumb)) = fallback_artist {
            return Ok(SongAboutInfo {
                title: w_title,
                summary: bio.clone(),
                artist_bio: Some(bio),
                wikipedia_url: url,
                thumbnail: thumb,
                source: "Wikipedia (Artist)".to_string(),
            });
        }

        Ok(SongAboutInfo {
            title: title.to_string(),
            summary: format!(
                "{} by {}. No external encyclopedia article was found for this track yet.",
                title, artist
            ),
            artist_bio: None,
            wikipedia_url: None,
            thumbnail: None,
            source: "Mochy Metadata".to_string(),
        })
    }

    pub async fn translate_lyrics_lines(
        &self,
        song_id: &str,
        lines: Vec<String>,
        target_lang: &str,
    ) -> Result<Vec<String>, String> {
        if lines.is_empty() {
            return Ok(Vec::new());
        }
        let cache_key = format!("{}:{}", song_id, target_lang);
        if let Some(hit) = self.translation_cache.lock().await.get(&cache_key).cloned() {
            if hit.len() == lines.len() {
                return Ok(hit);
            }
        }

        let mut translated_all = vec![String::new(); lines.len()];
        let chunk_size = 24;
        for (chunk_idx, chunk) in lines.chunks(chunk_size).enumerate() {
            let joined = chunk.join("\n");
            let encoded: String =
                url::form_urlencoded::byte_serialize(joined.as_bytes()).collect();
            let req_url = format!(
                "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl={}&dt=t&q={}",
                target_lang, encoded
            );
            let resp = self
                .http
                .get(&req_url)
                .send()
                .await
                .map_err(|e| e.to_string())?;
            let val: Value = resp.json().await.map_err(|e| e.to_string())?;
            let mut combined = String::new();
            if let Some(arr) = val.get(0).and_then(|v| v.as_array()) {
                for seg in arr {
                    if let Some(s) = seg.get(0).and_then(|v| v.as_str()) {
                        combined.push_str(s);
                    }
                }
            }
            let split_lines: Vec<&str> = combined.split('\n').collect();
            for (i, orig) in chunk.iter().enumerate() {
                let global_i = chunk_idx * chunk_size + i;
                if let Some(tr) = split_lines.get(i) {
                    translated_all[global_i] = tr.trim().to_string();
                } else {
                    translated_all[global_i] = orig.clone();
                }
            }
        }

        {
            let mut cache = self.translation_cache.lock().await;
            if cache.len() >= 128 {
                cache.clear();
            }
            cache.insert(cache_key, translated_all.clone());
        }
        Ok(translated_all)
    }
}
