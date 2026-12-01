use super::models::{
    GenreStat, LibrarySnapshot, LibrarySong, MonthRecap, PlaylistSummary, StatsReport,
    TopAlbumEntry, TopArtistEntry, TopSongEntry,
};
use super::Library;
use crate::youtube::models::SongItem;
use chrono::{Datelike, Local, TimeZone, Timelike};
use std::collections::{HashMap, HashSet};

impl Library {
    pub async fn stats_report(
        &self,
        mode: &str,
        year: Option<i32>,
        month: Option<u32>,
    ) -> StatsReport {
        let store = self.data.read().await;
        let local_now = Local::now();
        let target_year = year.unwrap_or_else(|| local_now.year());
        let target_month = month.unwrap_or_else(|| local_now.month()).clamp(1, 12);
        let is_year = mode.eq_ignore_ascii_case("year");

        let month_names = [
            "January",
            "February",
            "March",
            "April",
            "May",
            "June",
            "July",
            "August",
            "September",
            "October",
            "November",
            "December",
        ];
        let label = if is_year {
            format!("{} Rewrap", target_year)
        } else {
            format!(
                "{} {}",
                month_names[(target_month - 1) as usize],
                target_year
            )
        };

        let mut song_counts: HashMap<String, usize> = HashMap::new();
        let mut hourly_plays = vec![0usize; 24];
        let mut monthly_minutes = vec![0usize; 12];
        let mut total_plays = 0usize;
        let mut total_seconds = 0usize;
        let mut all_time_seconds = 0usize;

        for ev in &store.events {
            let dur = store
                .songs
                .get(&ev.song_id)
                .and_then(|s| s.item.duration)
                .unwrap_or(210)
                .max(30) as usize;
            all_time_seconds += dur;

            if let Some(dt) = Local.timestamp_millis_opt(ev.played_at).single() {
                if dt.year() == target_year {
                    let m_idx = (dt.month0() as usize).min(11);
                    monthly_minutes[m_idx] += dur / 60;
                    if is_year || dt.month() == target_month {
                        *song_counts.entry(ev.song_id.clone()).or_insert(0) += 1;
                        hourly_plays[(dt.hour() as usize).min(23)] += 1;
                        total_plays += 1;
                        total_seconds += dur;
                    }
                }
            }
        }

        let mut top_songs: Vec<TopSongEntry> = song_counts
            .iter()
            .filter_map(|(id, &plays)| {
                store.songs.get(id).map(|s| TopSongEntry {
                    song: s.item.clone(),
                    plays,
                })
            })
            .collect();
        top_songs.sort_by(|a, b| b.plays.cmp(&a.plays));

        let mut artist_plays: HashMap<String, (Option<String>, usize, Option<String>)> =
            HashMap::new();
        let mut album_plays: HashMap<String, (String, String, usize)> = HashMap::new();
        let mut genre_counts: HashMap<&'static str, usize> = HashMap::new();

        for (id, &plays) in &song_counts {
            if let Some(s) = store.songs.get(id) {
                let song_thumb = if s.item.thumbnail.is_empty() {
                    None
                } else {
                    Some(s.item.thumbnail.clone())
                };
                for artist in s.item.artists.iter().take(2) {
                    let entry = artist_plays
                        .entry(artist.name.clone())
                        .or_insert((artist.id.clone(), 0, song_thumb.clone()));
                    if entry.0.is_none() && artist.id.is_some() {
                        entry.0 = artist.id.clone();
                    }
                    if entry.2.is_none() && song_thumb.is_some() {
                        entry.2 = song_thumb.clone();
                    }
                    entry.1 += plays;
                }
                if let Some(ref alb) = s.item.album {
                    let entry = album_plays
                        .entry(alb.name.clone())
                        .or_insert((s.item.artist_names(), s.item.thumbnail.clone(), 0));
                    entry.2 += plays;
                }
                let g = infer_genre(&s.item.title, &s.item.artist_names());
                *genre_counts.entry(g).or_insert(0) += plays;
            }
        }

        let unique_songs = song_counts.len();
        let unique_artists = artist_plays.len();
        let unique_albums = album_plays.len();

        let mut top_artists: Vec<TopArtistEntry> = artist_plays
            .into_iter()
            .map(|(name, (id, plays, thumbnail))| TopArtistEntry {
                name,
                id,
                plays,
                thumbnail,
            })
            .collect();
        top_artists.sort_by(|a, b| b.plays.cmp(&a.plays));

        let mut top_albums: Vec<TopAlbumEntry> = album_plays
            .into_iter()
            .map(|(name, (artist, thumbnail, plays))| TopAlbumEntry {
                name,
                artist,
                thumbnail,
                plays,
            })
            .collect();
        top_albums.sort_by(|a, b| b.plays.cmp(&a.plays));

        let palette = [
            "#3b82f6", "#f97316", "#10b981", "#a855f7", "#ec4899", "#eab308",
        ];
        let mut g_vec: Vec<(&'static str, usize)> = genre_counts.into_iter().collect();
        g_vec.sort_by(|a, b| b.1.cmp(&a.1));
        let g_total: usize = g_vec.iter().map(|(_, c)| *c).sum::<usize>().max(1);
        let genres: Vec<GenreStat> = g_vec
            .into_iter()
            .take(6)
            .enumerate()
            .map(|(i, (name, count))| GenreStat {
                name: name.to_string(),
                count,
                percent: ((count * 100) + g_total / 2) / g_total,
                color: palette[i % palette.len()].to_string(),
            })
            .collect();

        top_songs.truncate(20);
        top_artists.truncate(12);
        top_albums.truncate(10);

        let total_minutes = total_seconds / 60;
        StatsReport {
            mode: if is_year {
                "year".into()
            } else {
                "month".into()
            },
            year: target_year,
            month: target_month,
            label,
            total_plays,
            total_minutes,
            total_hours: total_minutes / 60,
            rem_minutes: total_minutes % 60,
            unique_songs,
            unique_artists,
            unique_albums,
            top_songs,
            top_artists,
            top_albums,
            genres,
            hourly_plays,
            monthly_minutes,
            all_time_minutes: all_time_seconds / 60,
            all_time_plays: store.events.len(),
        }
    }

    pub async fn snapshot(&self) -> LibrarySnapshot {
        let store = self.data.read().await;
        let now = Self::now_ms();

        let mut liked_entries: Vec<&LibrarySong> = store
            .songs
            .values()
            .filter(|s| s.liked_at.is_some())
            .collect();
        liked_entries.sort_by(|a, b| b.liked_at.cmp(&a.liked_at));
        let liked_songs: Vec<SongItem> = liked_entries
            .into_iter()
            .take(2000)
            .map(|s| s.item.clone())
            .collect();
        let liked_ids: Vec<String> = liked_songs.iter().map(|s| s.id.clone()).collect();

        let mut recent_entries: Vec<&LibrarySong> = store
            .songs
            .values()
            .filter(|s| s.last_played_at.is_some())
            .collect();
        recent_entries.sort_by(|a, b| b.last_played_at.cmp(&a.last_played_at));
        let recent_songs: Vec<SongItem> = recent_entries
            .into_iter()
            .take(300)
            .map(|s| s.item.clone())
            .collect();

        let playlists: Vec<PlaylistSummary> = store
            .playlists
            .iter()
            .map(|p| {
                let covers: Vec<String> = p
                    .song_ids
                    .iter()
                    .take(4)
                    .filter_map(|id| store.songs.get(id).map(|s| s.item.thumbnail.clone()))
                    .filter(|t| !t.is_empty())
                    .collect();
                PlaylistSummary {
                    id: p.id.clone(),
                    name: p.name.clone(),
                    created_at: p.created_at,
                    song_ids: p.song_ids.clone(),
                    is_pinned: p.is_pinned,
                    covers,
                    device_name: None,
                    device_id: None,
                }
            })
            .collect();

        let device_playlists: Vec<PlaylistSummary> = store
            .mirrored
            .iter()
            .map(|p| PlaylistSummary {
                id: p.id.clone(),
                name: p.name.clone(),
                created_at: 0,
                song_ids: p.song_ids.clone(),
                is_pinned: false,
                covers: p
                    .song_ids
                    .iter()
                    .filter_map(|id| store.songs.get(id).map(|s| s.item.thumbnail.clone()))
                    .filter(|t| !t.is_empty())
                    .take(4)
                    .collect(),
                device_name: Some(p.device_name.clone()),
                device_id: Some(p.device_id.clone()),
            })
            .collect();

        let since_14d = now - 14 * 86_400_000;
        let mut counts_14d: HashMap<&str, usize> = HashMap::new();
        for ev in &store.events {
            if ev.played_at >= since_14d {
                *counts_14d.entry(&ev.song_id).or_insert(0) += 1;
            }
        }
        let on_repeat = counts_14d
            .into_iter()
            .filter(|(_, c)| *c >= 3)
            .max_by_key(|(_, c)| *c)
            .and_then(|(id, _)| store.songs.get(id).map(|s| s.item.clone()));

        let cutoff_21d = now - 21 * 86_400_000;
        let mut forgotten: Vec<&LibrarySong> = store
            .songs
            .values()
            .filter(|s| {
                s.play_count >= 3
                    && s.last_played_at
                        .map(|t| t < cutoff_21d)
                        .unwrap_or(false)
            })
            .collect();
        forgotten.sort_by(|a, b| b.play_count.cmp(&a.play_count));
        let forgotten_favorites: Vec<SongItem> = forgotten
            .into_iter()
            .take(5)
            .map(|s| s.item.clone())
            .collect();

        let mut seen = HashSet::new();
        let mut gacha_pool = Vec::new();
        for s in recent_songs.iter().take(80).chain(liked_songs.iter().take(80)) {
            if seen.insert(s.id.clone()) {
                gacha_pool.push(s.clone());
            }
        }

        let local_now = Local::now();
        let start_of_month = Local
            .with_ymd_and_hms(local_now.year(), local_now.month(), 1, 0, 0, 0)
            .single()
            .map(|dt| dt.timestamp_millis())
            .unwrap_or(0);
        let month_names = [
            "JANUARY",
            "FEBRUARY",
            "MARCH",
            "APRIL",
            "MAY",
            "JUNE",
            "JULY",
            "AUGUST",
            "SEPTEMBER",
            "OCTOBER",
            "NOVEMBER",
            "DECEMBER",
        ];
        let month_idx = (local_now.month0() as usize).min(11);
        let month_label = format!("{} {}", month_names[month_idx], local_now.year());

        let mut month_counts: HashMap<String, usize> = HashMap::new();
        let mut total_plays = 0usize;
        for ev in &store.events {
            if ev.played_at >= start_of_month {
                *month_counts.entry(ev.song_id.clone()).or_insert(0) += 1;
                total_plays += 1;
            }
        }

        let mut top_songs: Vec<TopSongEntry> = month_counts
            .iter()
            .filter_map(|(id, &plays)| {
                store.songs.get(id).map(|s| TopSongEntry {
                    song: s.item.clone(),
                    plays,
                })
            })
            .collect();
        top_songs.sort_by(|a, b| b.plays.cmp(&a.plays));

        let mut artist_plays: HashMap<String, (Option<String>, usize, Option<String>)> =
            HashMap::new();
        let mut total_seconds = 0usize;
        for (id, &plays) in &month_counts {
            if let Some(s) = store.songs.get(id) {
                let dur = s.item.duration.unwrap_or(200).max(0) as usize;
                total_seconds += dur * plays;
                let song_thumb = if s.item.thumbnail.is_empty() {
                    None
                } else {
                    Some(s.item.thumbnail.clone())
                };
                for artist in s.item.artists.iter().take(2) {
                    let entry = artist_plays
                        .entry(artist.name.clone())
                        .or_insert((artist.id.clone(), 0, song_thumb.clone()));
                    if entry.0.is_none() && artist.id.is_some() {
                        entry.0 = artist.id.clone();
                    }
                    if entry.2.is_none() && song_thumb.is_some() {
                        entry.2 = song_thumb.clone();
                    }
                    entry.1 += plays;
                }
            }
        }

        let mut top_artists: Vec<TopArtistEntry> = artist_plays
            .into_iter()
            .map(|(name, (id, plays, thumbnail))| TopArtistEntry {
                name,
                id,
                plays,
                thumbnail,
            })
            .collect();
        top_artists.sort_by(|a, b| b.plays.cmp(&a.plays));
        top_songs.truncate(20);
        top_artists.truncate(10);

        let recap = MonthRecap {
            month_label,
            plays: total_plays,
            minutes: total_seconds / 60,
            top_songs,
            top_artists,
        };

        LibrarySnapshot {
            liked_ids,
            liked_songs,
            recent_songs,
            playlists,
            on_repeat,
            forgotten_favorites,
            gacha_pool,
            recap,
            device_playlists,
        }
    }
}

fn infer_genre(title: &str, artist: &str) -> &'static str {
    let s = format!("{} {}", title, artist).to_lowercase();
    if s.contains("remix")
        || s.contains("edm")
        || s.contains("ncs")
        || s.contains("marshmello")
        || s.contains("alan walker")
        || s.contains("yellow claw")
        || s.contains("egzod")
        || s.contains("phonk")
        || s.contains("house")
        || s.contains("dubstep")
        || s.contains("techno")
    {
        "Electronic"
    } else if s.contains("rap")
        || s.contains("hip")
        || s.contains("lil ")
        || s.contains("travis")
        || s.contains("kendrick")
        || s.contains("drake")
        || s.contains("eminem")
        || s.contains("metro boomin")
        || s.contains("den vau")
        || s.contains("hieuthuhai")
    {
        "Hip-Hop"
    } else if s.contains("lofi")
        || s.contains("lo-fi")
        || s.contains("chill")
        || s.contains("ambient")
        || s.contains("study")
        || s.contains("piano")
    {
        "Chill & Lo-Fi"
    } else if s.contains("rock")
        || s.contains("metal")
        || s.contains("linkin")
        || s.contains("nirvana")
        || s.contains("queen")
        || s.contains("guitar")
        || s.contains("band")
    {
        "Rock"
    } else if s.contains("k-pop")
        || s.contains("bts")
        || s.contains("blackpink")
        || s.contains("newjeans")
        || s.contains("aespa")
        || s.contains("twice")
        || s.contains("ive")
        || s.contains("yoasobi")
        || s.contains("ado")
        || s.contains("kenshi")
        || s.contains("anime")
    {
        "J-Pop / K-Pop"
    } else if s.contains("r&b")
        || s.contains("weeknd")
        || s.contains("sza")
        || s.contains("frank ocean")
        || s.contains("bruno mars")
        || s.contains("soul")
    {
        "R&B"
    } else if s.contains("acoustic")
        || s.contains("ballad")
        || s.contains("indie")
        || s.contains("son tung")
        || s.contains("vu.")
        || s.contains("bui anh tuan")
        || s.contains("my tam")
        || s.contains("den")
    {
        "Indie & Ballad"
    } else {
        "Pop"
    }
}
