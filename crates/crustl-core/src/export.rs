use crate::error::Result;
use crate::models::Video;
use std::io::Write;
use std::path::Path;

/// CSV export matching the JS app's per-account export.
pub fn csv(videos: &[Video]) -> String {
    let mut out = String::from(
        "title,url,posted_at,duration_seconds,views,likes,comments,shares,fetched_at\n",
    );
    for v in videos {
        let esc = |s: &str| {
            if s.contains(',') || s.contains('"') || s.contains('\n') {
                format!("\"{}\"", s.replace('"', "\"\""))
            } else {
                s.to_string()
            }
        };
        out.push_str(&format!(
            "{},{},{},{},{},{},{},{},{}\n",
            esc(v.title.as_deref().unwrap_or("")),
            esc(&v.url),
            v.posted_at.as_deref().unwrap_or(""),
            v.duration.map(|d| d.to_string()).unwrap_or_default(),
            v.views.map(|d| d.to_string()).unwrap_or_default(),
            v.likes.map(|d| d.to_string()).unwrap_or_default(),
            v.comments.map(|d| d.to_string()).unwrap_or_default(),
            v.shares.map(|d| d.to_string()).unwrap_or_default(),
            v.fetched_at,
        ));
    }
    out
}

pub fn write_csv(path: &Path, videos: &[Video]) -> Result<()> {
    let mut f = std::fs::File::create(path)?;
    f.write_all(csv(videos).as_bytes())?;
    Ok(())
}
