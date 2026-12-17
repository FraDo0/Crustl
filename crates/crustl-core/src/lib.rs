//! crustl-core — all Crustl logic: models, SQLite store, yt-dlp scraper, CSV export.
//! The CLI and the web server are thin shells over this crate.

pub mod db;
pub mod error;
pub mod export;
pub mod models;
pub mod platform;
pub mod scraper;
pub mod store;

/// Re-export so binaries share the exact rusqlite version core is built against.
pub use rusqlite;
