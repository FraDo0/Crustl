use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Totals {
    pub views: i64,
    pub likes: i64,
    pub comments: i64,
    pub shares: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    pub id: String,
    pub platform: String,
    pub handle: String,
    pub url: String,
    pub display_name: Option<String>,
    pub avatar_url: Option<String>,
    pub status: String,
    pub last_error: Option<String>,
    pub last_scraped_at: Option<String>,
    pub created_at: String,
    pub video_count: i64,
    pub totals: Totals,
}

/// Metrics as of the previous scrape — null until a video has 2 snapshots.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PrevMetrics {
    pub views: Option<i64>,
    pub likes: Option<i64>,
    pub comments: Option<i64>,
    pub shares: Option<i64>,
    pub fetched_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Video {
    pub id: String,
    pub account_id: String,
    pub platform: String,
    pub platform_video_id: String,
    pub url: String,
    pub title: Option<String>,
    pub thumbnail_url: Option<String>,
    pub posted_at: Option<String>,
    pub duration: Option<i64>,
    pub views: Option<i64>,
    pub likes: Option<i64>,
    pub comments: Option<i64>,
    pub shares: Option<i64>,
    pub fetched_at: String,
    pub prev: Option<PrevMetrics>,
}

/// Live scrape job — mirrors the JS app's ScrapeJobDTO exactly.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Job {
    pub account_id: String,
    pub state: String, // queued | running | done | error
    pub phase: Option<String>, // listing | hydrating | saving
    pub videos_found: i64,
    pub videos_done: i64,
    pub started_at: Option<String>,
    pub finished_at: Option<String>,
    pub message: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ScrapeOutcome {
    pub account_id: String,
    pub videos: usize,
    pub hydrated: usize,
    pub failed_details: usize,
}

/// Progress events emitted during a scrape — CLI prints them, serve maps to Job.
#[derive(Debug, Clone)]
pub enum ScrapeEvent {
    Listing,
    Listed(usize),
    Hydrating { done: usize, total: usize },
    Saving { done: usize, total: usize },
}
