use thiserror::Error;

#[derive(Error, Debug)]
pub enum Error {
    #[error("unsupported or invalid account URL: {0}")]
    BadUrl(String),
    #[error("account not found: {0}")]
    NotFound(String),
    #[error("scrape failed: {0}")]
    Scrape(String),
    #[error(transparent)]
    Db(#[from] rusqlite::Error),
    #[error(transparent)]
    Io(#[from] std::io::Error),
    #[error(transparent)]
    Json(#[from] serde_json::Error),
    #[error(transparent)]
    Other(#[from] anyhow::Error),
}

pub type Result<T> = std::result::Result<T, Error>;
