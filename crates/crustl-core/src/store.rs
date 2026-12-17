use crate::error::{Error, Result};
use crate::models::{Account, PrevMetrics, ScrapeEvent, ScrapeOutcome, Totals, Video};
use crate::platform::Platform;
use crate::scraper::{self, RawVideo};
use rusqlite::{params, Connection, OptionalExtension};
use std::collections::HashMap;
use uuid::Uuid;

fn now() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

pub fn add_account(conn: &Connection, platform: Platform, handle: &str, url: &str) -> Result<Account> {
    let existing = conn
        .query_row("SELECT id FROM accounts WHERE url = ?1", params![url], |r| {
            r.get::<_, String>(0)
        })
        .optional()?;
    if existing.is_some() {
        return get_account(conn, &existing.unwrap());
    }
    let id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO accounts (id, platform, handle, url) VALUES (?1, ?2, ?3, ?4)",
        params![id, platform.as_str(), handle, url],
    )?;
    get_account(conn, &id)
}

const ACCOUNT_COLS: &str = "a.id, a.platform, a.handle, a.url, a.display_name, a.avatar_url, a.status, a.last_error, a.last_scraped_at, a.created_at,
    COALESCE(v.cnt, 0), v.views, v.likes, v.comments, v.shares";

fn row_to_account(r: &rusqlite::Row<'_>) -> rusqlite::Result<Account> {
    Ok(Account {
        id: r.get(0)?,
        platform: r.get(1)?,
        handle: r.get(2)?,
        url: r.get(3)?,
        display_name: r.get(4)?,
        avatar_url: r.get(5)?,
        status: r.get(6)?,
        last_error: r.get(7)?,
        last_scraped_at: r.get(8)?,
        created_at: r.get(9)?,
        video_count: r.get(10)?,
        totals: Totals {
            views: r.get::<_, Option<i64>>(11)?.unwrap_or(0),
            likes: r.get::<_, Option<i64>>(12)?.unwrap_or(0),
            comments: r.get::<_, Option<i64>>(13)?.unwrap_or(0),
            shares: r.get::<_, Option<i64>>(14)?.unwrap_or(0),
        },
    })
}

pub fn list_accounts(conn: &Connection) -> Result<Vec<Account>> {
    let sql = format!(
        "SELECT {ACCOUNT_COLS} FROM accounts a
         LEFT JOIN (SELECT account_id, COUNT(*) cnt, SUM(views) views, SUM(likes) likes,
                           SUM(comments) comments, SUM(shares) shares
                    FROM videos GROUP BY account_id) v ON v.account_id = a.id
         ORDER BY a.created_at DESC"
    );
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map([], row_to_account)?;
    Ok(rows.collect::<std::result::Result<Vec<_>, _>>()?)
}

pub fn get_account(conn: &Connection, id: &str) -> Result<Account> {
    let sql = format!(
        "SELECT {ACCOUNT_COLS} FROM accounts a
         LEFT JOIN (SELECT account_id, COUNT(*) cnt, SUM(views) views, SUM(likes) likes,
                           SUM(comments) comments, SUM(shares) shares
                    FROM videos GROUP BY account_id) v ON v.account_id = a.id
         WHERE a.id = ?1"
    );
    conn.query_row(&sql, params![id], row_to_account)
        .optional()?
        .ok_or_else(|| Error::NotFound(id.to_string()))
}

pub fn find_by_handle(conn: &Connection, handle: &str) -> Result<Option<Account>> {
    let h = handle.trim_start_matches('@');
    let mut found = conn
        .query_row("SELECT id FROM accounts WHERE handle = ?1 OR handle = ?2", params![handle, format!("@{h}")], |r| {
            r.get::<_, String>(0)
        })
        .optional()?;
    if found.is_none() {
        found = conn
            .query_row("SELECT id FROM accounts WHERE url LIKE ?1", params![format!("%/{h}")], |r| {
                r.get::<_, String>(0)
            })
            .optional()?;
    }
    match found {
        Some(id) => Ok(Some(get_account(conn, &id)?)),
        None => Ok(None),
    }
}

pub fn remove_account(conn: &Connection, id: &str) -> Result<bool> {
    Ok(conn.execute("DELETE FROM accounts WHERE id = ?1", params![id])? > 0)
}

fn upsert_video(conn: &Connection, account_id: &str, platform: &str, rv: &RawVideo) -> Result<String> {
    let existing: Option<String> = conn
        .query_row(
            "SELECT id FROM videos WHERE account_id = ?1 AND platform_video_id = ?2",
            params![account_id, rv.platform_video_id],
            |r| r.get(0),
        )
        .optional()?;
    let fetched = now();
    if let Some(id) = existing {
        conn.execute(
            "UPDATE videos SET title=?1, thumbnail_url=?2, posted_at=?3, duration=?4,
             views=COALESCE(?5, views), likes=COALESCE(?6, likes), comments=COALESCE(?7, comments),
             shares=COALESCE(?8, shares), url=?9, fetched_at=?10 WHERE id=?11",
            params![
                rv.title, rv.thumbnail_url, rv.posted_at, rv.duration,
                rv.views, rv.likes, rv.comments, rv.shares,
                rv.url, fetched, id
            ],
        )?;
        Ok(id)
    } else {
        let id = Uuid::new_v4().to_string();
        conn.execute(
            "INSERT INTO videos (id, account_id, platform, platform_video_id, url, title, thumbnail_url,
             posted_at, duration, views, likes, comments, shares, fetched_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14)",
            params![
                id, account_id, platform, rv.platform_video_id, rv.url, rv.title, rv.thumbnail_url,
                rv.posted_at, rv.duration, rv.views, rv.likes, rv.comments, rv.shares, fetched
            ],
        )?;
        Ok(id)
    }
}

fn insert_snapshot(conn: &Connection, video_id: &str, rv: &RawVideo) -> Result<()> {
    conn.execute(
        "INSERT INTO snapshots (video_id, views, likes, comments, shares) VALUES (?1,?2,?3,?4,?5)",
        params![video_id, rv.views, rv.likes, rv.comments, rv.shares],
    )?;
    Ok(())
}

/// Full scrape: list → hydrate first N → upsert → snapshot → touch account.
/// `cookies_dir` enables user-provided <platform>.txt sessions (Meta platforms).
pub fn scrape_account(
    conn: &mut Connection,
    account: &Account,
    cookies_dir: Option<&std::path::Path>,
    notify: &mut dyn FnMut(ScrapeEvent),
) -> Result<ScrapeOutcome> {
    let platform = Platform::from_str(&account.platform)
        .ok_or_else(|| Error::Scrape(format!("unknown platform '{}'", account.platform)))?;
    notify(ScrapeEvent::Listing);
    let listed = scraper::list(platform, &account.url, cookies_dir)?;
    notify(ScrapeEvent::Listed(listed.len()));

    let tx = conn.transaction()?;

    // Two-tier hydration: newest HYDRATE_LIMIT get full metrics, fetched in
    // batched chunks (one yt-dlp process per chunk) with a pause between
    // chunks — fast for the user, gentle for the platform.
    let hydrate_n = listed.len().min(scraper::HYDRATE_LIMIT);
    let mut details: HashMap<String, RawVideo> = HashMap::new();
    let mut failed_details = 0usize;
    let mut done = 0usize;
    for chunk in listed.iter().take(hydrate_n).map(|rv| rv.url.clone()).collect::<Vec<_>>().chunks(25) {
        notify(ScrapeEvent::Hydrating { done, total: hydrate_n });
        let (mut vids, fails) = scraper::hydrate_batch(platform, chunk, cookies_dir);
        failed_details += fails;
        // Keep list-level thumbnail/date when the detail fetch lacks them.
        for v in vids.iter_mut() {
            if let Some(orig) = listed.iter().find(|l| l.platform_video_id == v.platform_video_id) {
                if v.thumbnail_url.is_none() {
                    v.thumbnail_url = orig.thumbnail_url.clone();
                }
                if v.posted_at.is_none() {
                    v.posted_at = orig.posted_at.clone();
                }
                if v.url.is_empty() {
                    v.url = orig.url.clone();
                }
            }
        }
        for v in vids {
            details.insert(v.platform_video_id.clone(), v);
        }
        done += chunk.len();
        notify(ScrapeEvent::Hydrating { done, total: hydrate_n });
        if done < hydrate_n {
            std::thread::sleep(std::time::Duration::from_millis(1200));
        }
    }

    let mut hydrated = 0usize;
    for (i, rv) in listed.iter().enumerate() {
        let mut rv = rv.clone();
        if i < hydrate_n {
            if let Some(d) = details.get(&rv.platform_video_id) {
                if d.thumbnail_url.is_none() {
                    let mut merged = d.clone();
                    merged.thumbnail_url = rv.thumbnail_url.clone();
                    rv = merged;
                } else {
                    rv = d.clone();
                }
                hydrated += 1;
            }
        }
        let vid = upsert_video(&tx, &account.id, account.platform.as_str(), &rv)?;
        insert_snapshot(&tx, &vid, &rv)?;
        if (i + 1) % 10 == 0 {
            notify(ScrapeEvent::Saving { done: i + 1, total: listed.len() });
        }
    }
    notify(ScrapeEvent::Saving { done: listed.len(), total: listed.len() });
    tx.commit()?;

    conn.execute(
        "UPDATE accounts SET status='ok', last_error=?2, last_scraped_at=?3 WHERE id=?1",
        params![
            account.id,
            if failed_details > 0 {
                Some(format!("Scraped {} videos, {} failed detail fetch.", listed.len(), failed_details))
            } else {
                Option::<String>::None
            },
            now()
        ],
    )?;
    Ok(ScrapeOutcome { account_id: account.id.clone(), videos: listed.len(), hydrated, failed_details })
}

pub fn mark_failed(conn: &Connection, id: &str, err: &str) -> Result<()> {
    conn.execute(
        "UPDATE accounts SET status='error', last_error=?2 WHERE id=?1",
        params![id, err],
    )?;
    Ok(())
}

#[derive(Debug, Clone, Copy)]
pub struct Sort {
    pub key: SortKey,
    pub desc: bool,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum SortKey {
    PostedAt,
    Views,
    Likes,
    Comments,
    Shares,
    Duration,
    Title,
}

impl SortKey {
    pub fn parse(s: &str) -> Option<SortKey> {
        Some(match s {
            "postedAt" | "posted_at" => SortKey::PostedAt,
            "views" => SortKey::Views,
            "likes" => SortKey::Likes,
            "comments" => SortKey::Comments,
            "shares" => SortKey::Shares,
            "duration" => SortKey::Duration,
            "title" => SortKey::Title,
            _ => return None,
        })
    }
    fn col(self) -> &'static str {
        match self {
            SortKey::PostedAt => "posted_at",
            SortKey::Views => "views",
            SortKey::Likes => "likes",
            SortKey::Comments => "comments",
            SortKey::Shares => "shares",
            SortKey::Duration => "duration",
            SortKey::Title => "title",
        }
    }
}

const VIDEO_COLS: &str = "v.id, v.account_id, v.platform, v.platform_video_id, v.url, v.title, v.thumbnail_url,
    v.posted_at, v.duration, v.views, v.likes, v.comments, v.shares, v.fetched_at,
    prev.views, prev.likes, prev.comments, prev.shares, prev.fetched_at";

fn row_to_video(r: &rusqlite::Row<'_>) -> rusqlite::Result<Video> {
    let prev_fetched: Option<String> = r.get(18)?;
    Ok(Video {
        id: r.get(0)?,
        account_id: r.get(1)?,
        platform: r.get(2)?,
        platform_video_id: r.get(3)?,
        url: r.get(4)?,
        title: r.get(5)?,
        thumbnail_url: r.get(6)?,
        posted_at: r.get(7)?,
        duration: r.get(8)?,
        views: r.get(9)?,
        likes: r.get(10)?,
        comments: r.get(11)?,
        shares: r.get(12)?,
        fetched_at: r.get(13)?,
        prev: if prev_fetched.is_some() {
            Some(PrevMetrics {
                views: r.get(14)?,
                likes: r.get(15)?,
                comments: r.get(16)?,
                shares: r.get(17)?,
                fetched_at: prev_fetched.unwrap(),
            })
        } else {
            None
        },
    })
}

/// Videos with deltas: current values minus the second-newest snapshot.
pub fn list_videos(
    conn: &Connection,
    account_id: &str,
    sort: Sort,
    q: &str,
    limit: i64,
) -> Result<Vec<Video>> {
    let dir = if sort.desc { "DESC" } else { "ASC" };
    let col = format!("v.{}", sort.key.col());
    let sql = format!(
        "SELECT {VIDEO_COLS} FROM videos v
         LEFT JOIN snapshots prev ON prev.id = (
           SELECT s2.id FROM snapshots s2
           WHERE s2.video_id = v.id ORDER BY s2.fetched_at DESC, s2.id DESC LIMIT 1 OFFSET 1)
         WHERE v.account_id = ?1 AND COALESCE(v.title,'') LIKE '%' || ?2 || '%'
         ORDER BY ({col} IS NULL), {col} {dir}
         LIMIT ?3"
    );
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map(params![account_id, q, limit], row_to_video)?;
    Ok(rows.collect::<std::result::Result<Vec<_>, _>>()?)
}
