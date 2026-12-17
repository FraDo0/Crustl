use crate::error::{Error, Result};
use crate::platform::Platform;
use serde_json::Value;
use std::path::{Path, PathBuf};
use std::process::Command;

/// Locate the yt-dlp binary: env > bundled next to exe > ~/.local/bin > PATH.
pub fn ytdlp_path() -> PathBuf {
    if let Ok(p) = std::env::var("CRUSTL_YTDLP") {
        let pb = PathBuf::from(p);
        if pb.exists() {
            return pb;
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            for name in ["yt-dlp", "yt-dlp.exe"] {
                let p = dir.join(name);
                if p.exists() {
                    return p;
                }
            }
        }
    }
    if let Ok(home) = std::env::var("HOME").or_else(|_| std::env::var("USERPROFILE")) {
        let p = PathBuf::from(home).join(".local/bin/yt-dlp");
        if p.exists() {
            return p;
        }
    }
    PathBuf::from("yt-dlp")
}

/// --cookies args when the user dropped a <platform>.txt file in their cookies dir.
pub fn cookies_args(platform: Platform, cookies_dir: Option<&Path>) -> Vec<String> {
    let Some(dir) = cookies_dir else { return Vec::new() };
    let file = dir.join(format!("{}.txt", platform.as_str()));
    if file.exists() {
        vec!["--cookies".into(), file.to_string_lossy().into_owned()]
    } else {
        Vec::new()
    }
}

fn run_ytdlp(args: &[String]) -> Result<String> {
    let out = Command::new(ytdlp_path())
        .args(args)
        .output()
        .map_err(|e| Error::Scrape(format!("failed to spawn yt-dlp: {e}")))?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr);
        let first = stderr.lines().rev().find(|l| !l.trim().is_empty()).unwrap_or("unknown error");
        return Err(Error::Scrape(first.to_string()));
    }
    Ok(String::from_utf8_lossy(&out.stdout).to_string())
}

#[derive(Debug, Clone, Default)]
pub struct RawVideo {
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
}

fn opt_i64(v: &Value, key: &str) -> Option<i64> {
    v.get(key).and_then(|x| x.as_i64())
}

fn opt_str(v: &Value, key: &str) -> Option<String> {
    v.get(key).and_then(|x| x.as_str()).map(|s| s.to_string())
}

/// List a channel/profile: one `yt-dlp -J --flat-playlist` call.
pub fn list(platform: Platform, url: &str, cookies_dir: Option<&Path>) -> Result<Vec<RawVideo>> {
    // A bare @handle resolves to the channel's tab *list*, not its videos —
    // point at the Videos tab explicitly.
    let list_url = match platform {
        Platform::YouTube if !url.ends_with("/videos") && !url.ends_with("/shorts") => {
            format!("{url}/videos")
        }
        _ => url.to_string(),
    };
    let mut args: Vec<String> = vec![
        "-J".into(),
        "--flat-playlist".into(),
        "--playlist-items".into(),
        "1:300".into(),
        "--no-warnings".into(),
    ];
    args.extend(cookies_args(platform, cookies_dir));
    args.push(list_url);
    let json = run_ytdlp(&args)?;
    let root: Value = serde_json::from_str(&json)
        .map_err(|e| Error::Scrape(format!("yt-dlp returned invalid JSON: {e}")))?;
    let entries = root
        .get("entries")
        .and_then(|e| e.as_array())
        .cloned()
        .unwrap_or_default();
    let mut out = Vec::with_capacity(entries.len());
    for e in entries {
        let id = opt_str(&e, "id").unwrap_or_default();
        if id.is_empty() {
            continue;
        }
        let vid_url = opt_str(&e, "url").unwrap_or_else(|| match platform {
            Platform::YouTube => format!("https://www.youtube.com/watch?v={id}"),
            Platform::TikTok => format!("https://www.tiktok.com/@x/video/{id}"),
            Platform::Instagram => format!("https://www.instagram.com/p/{id}/"),
            Platform::Facebook => format!("https://www.facebook.com/watch/?v={id}"),
            Platform::X => format!("https://x.com/i/status/{id}"),
        });
        let thumbnail_url = e
            .get("thumbnails")
            .and_then(|t| t.as_array())
            .and_then(|a| a.last())
            .and_then(|t| t.get("url"))
            .and_then(|u| u.as_str())
            .map(|s| s.to_string())
            .or_else(|| opt_str(&e, "thumbnail"));
        // Upload date: flat entries often carry "timestamp" (unix) or "upload_date" (YYYYMMDD).
        let posted_at = e
            .get("timestamp")
            .and_then(|t| t.as_i64())
            .map(|ts| {
                use chrono::TimeZone;
                chrono::Utc.timestamp_opt(ts, 0).single().map(|d| d.to_rfc3339())
            })
            .unwrap_or(None)
            .or_else(|| opt_str(&e, "upload_date"))
            .map(|s| {
                // YYYYMMDD → ISO
                if s.len() == 8 {
                    format!("{}-{}-{}T00:00:00Z", &s[0..4], &s[4..6], &s[6..8])
                } else {
                    s
                }
            });
        out.push(RawVideo {
            platform_video_id: id,
            url: vid_url,
            title: opt_str(&e, "title"),
            thumbnail_url,
            posted_at,
            duration: opt_i64(&e, "duration"),
            views: opt_i64(&e, "view_count"),
            likes: None,
            comments: None,
            shares: None,
        });
    }
    Ok(out)
}

/// Hydrate a batch of videos in ONE yt-dlp process (`-j` prints one JSON object
/// per line). Massively fewer spawns/TLS handshakes than per-video calls —
/// that's the rate-limit hygiene. Partial failures are counted, not fatal.
pub fn hydrate_batch(
    _platform: Platform,
    urls: &[String],
    cookies_dir: Option<&Path>,
) -> (Vec<RawVideo>, usize) {
    if urls.is_empty() {
        return (Vec::new(), 0);
    }
    let mut args: Vec<String> = vec!["-j".into(), "--no-warnings".into()];
    args.extend(cookies_args(_platform, cookies_dir));
    args.extend(urls.iter().cloned());

    // Keep stdout even on non-zero exit — yt-dlp prints every video it
    // extracted before the failure.
    let out = Command::new(ytdlp_path()).args(&args).output();
    let Ok(out) = out else {
        return (Vec::new(), urls.len());
    };
    let stdout = String::from_utf8_lossy(&out.stdout).to_string();

    let mut videos = Vec::new();
    for line in stdout.lines() {
        let line = line.trim();
        if line.is_empty() || !line.starts_with('{') {
            continue;
        }
        let Ok(v) = serde_json::from_str::<Value>(line) else {
            continue;
        };
        let Some(id) = opt_str(&v, "id") else { continue };
        videos.push(RawVideo {
            platform_video_id: id,
            url: opt_str(&v, "webpage_url").unwrap_or_default(),
            title: opt_str(&v, "title"),
            thumbnail_url: opt_str(&v, "thumbnail"),
            posted_at: opt_str(&v, "upload_date").map(|s| {
                if s.len() == 8 {
                    format!("{}-{}-{}T00:00:00Z", &s[0..4], &s[4..6], &s[6..8])
                } else {
                    s
                }
            }),
            duration: opt_i64(&v, "duration"),
            views: opt_i64(&v, "view_count"),
            likes: opt_i64(&v, "like_count"),
            comments: opt_i64(&v, "comment_count"),
            shares: opt_i64(&v, "share_count"),
        });
    }
    let failed = urls.len().saturating_sub(videos.len());
    (videos, failed)
}

/// Hydration cap for detail fetches (mirrors the JS app's two-tier scrape).
pub const HYDRATE_LIMIT: usize = 60;

pub fn engine_label(platform: Platform) -> &'static str {
    let _ = platform;
    "yt-dlp"
}
