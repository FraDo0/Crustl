use crate::error::Result;
use rusqlite::Connection;
use std::path::{Path, PathBuf};

const SCHEMA: &str = r#"
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS accounts (
  id              TEXT PRIMARY KEY,
  platform        TEXT NOT NULL,
  handle          TEXT NOT NULL,
  url             TEXT NOT NULL UNIQUE,
  display_name    TEXT,
  avatar_url      TEXT,
  status          TEXT NOT NULL DEFAULT 'ok',
  last_error      TEXT,
  last_scraped_at TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS videos (
  id                TEXT PRIMARY KEY,
  account_id        TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  platform          TEXT NOT NULL,
  platform_video_id TEXT NOT NULL,
  url               TEXT NOT NULL,
  title             TEXT,
  thumbnail_url     TEXT,
  posted_at         TEXT,
  duration          INTEGER,
  views             INTEGER, likes INTEGER, comments INTEGER, shares INTEGER,
  fetched_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(account_id, platform_video_id)
);
CREATE TABLE IF NOT EXISTS snapshots (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  video_id   TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  views INTEGER, likes INTEGER, comments INTEGER, shares INTEGER,
  fetched_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_videos_account ON videos(account_id);
CREATE INDEX IF NOT EXISTS idx_snapshots_video ON snapshots(video_id, fetched_at);
"#;

/// Resolve the database path: CRUSTL_DATA_DIR > exe dir when writable (portable) > ~/.local/share/crustl.
pub fn default_data_dir() -> PathBuf {
    if let Ok(d) = std::env::var("CRUSTL_DATA_DIR") {
        return PathBuf::from(d).join("crustl.db");
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            if dir_writable(dir) {
                return dir.join("crustl.db");
            }
        }
    }
    let home = std::env::var("HOME")
        .or_else(|_| std::env::var("USERPROFILE"))
        .unwrap_or_else(|_| ".".into());
    PathBuf::from(home).join(".local/share/crustl/crustl.db")
}

fn dir_writable(dir: &Path) -> bool {
    let probe = dir.join(".crustl-write-test");
    match std::fs::File::create(&probe) {
        Ok(_) => {
            let _ = std::fs::remove_file(&probe);
            true
        }
        Err(_) => false,
    }
}

/// The path `open()` would use right now (for UI/status hints).
pub fn current_path_hint() -> PathBuf {
    default_data_dir()
}

/// Where user-provided cookies.txt files live: next to the database.
/// Override with CRUSTL_COOKIES_DIR. File names: <platform>.txt (Netscape format).
pub fn cookies_dir(db_path: &Path) -> PathBuf {
    if let Ok(d) = std::env::var("CRUSTL_COOKIES_DIR") {
        return PathBuf::from(d);
    }
    db_path
        .parent()
        .unwrap_or_else(|| Path::new("."))
        .join("storage/cookies")
}

pub fn open(path: &Path) -> Result<Connection> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let conn = Connection::open(path)?;
    conn.execute_batch(SCHEMA)?;
    Ok(conn)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn schema_applies() {
        let conn = open(Path::new(":memory:")).unwrap();
        let n: i64 = conn
            .query_row("SELECT count(*) FROM sqlite_master WHERE type='table'", [], |r| r.get(0))
            .unwrap();
        assert!(n >= 3);
    }
}
