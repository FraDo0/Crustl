use anyhow::{bail, Context, Result};
use axum::extract::{Path, Query, State};
use axum::response::IntoResponse;
use clap::{Parser, Subcommand};
use crustl_core::models::{Account, Job, ScrapeEvent};
use crustl_core::rusqlite;
use crustl_core::{db, export, platform, store, store::Sort, store::SortKey};
use serde_json::json;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

type Jobs = Arc<Mutex<HashMap<String, Job>>>;

struct AppState {
    db_path: PathBuf,
    cookies_dir: PathBuf,
    jobs: Jobs,
    ui_dir: PathBuf,
}
type SharedState = Arc<AppState>;

#[derive(Parser)]
#[command(name = "crustl", version, about = "Local-first social metrics tracker — CLI + web UI in one binary")]
#[command(after_help = "Examples:
  crustl add https://www.youtube.com/@handle    track a channel
  crustl list                                   see everything you track
  crustl videos @handle --sort views            metrics table in the terminal
  crustl refresh --all                          scrape everything now
  crustl serve                                  open the dashboard in your browser")]
struct Cli {
    #[command(subcommand)]
    cmd: Cmd,
    /// Where crustl.db lives (default: next to the exe, else ~/.local/share/crustl)
    #[arg(long, global = true)]
    data_dir: Option<PathBuf>,
}

#[derive(Subcommand)]
enum Cmd {
    /// Launch the web UI (default when no subcommand is given)
    Serve {
        #[arg(long, default_value_t = 3000)]
        port: u16,
    },
    /// Track an account (YouTube or TikTok profile URL)
    Add {
        /// Profile URL — e.g. https://www.youtube.com/@handle or https://www.tiktok.com/@username
        url: String,
    },
    /// List tracked accounts with totals
    List,
    /// Scrape now
    Refresh {
        #[arg(default_value = "--all")]
        handle: String,
    },
    /// Show a handle's videos in the terminal
    Videos {
        /// Account handle, e.g. @couxshpin
        handle: String,
        /// Sort key: postedAt, views, likes, comments, shares, duration, title
        #[arg(long, default_value = "postedAt")]
        sort: String,
        #[arg(long, default_value_t = 30)]
        limit: i64,
        #[arg(long)]
        json: bool,
    },
    /// Export a handle's videos to CSV
    Export {
        handle: String,
        #[arg(short, long)]
        out: Option<PathBuf>,
    },
    /// Stop tracking an account
    Remove { handle: String },
    /// Update the bundled yt-dlp sidecar
    Update,
}

fn open_db(data_dir: &Option<PathBuf>) -> Result<(rusqlite::Connection, PathBuf)> {
    let path = match data_dir {
        Some(d) => d.join("crustl.db"),
        None => db::default_data_dir(),
    };
    let conn = db::open(&path).with_context(|| format!("opening database at {}", path.display()))?;
    Ok((conn, path))
}

fn cli_progress(ev: &ScrapeEvent) {
    match ev {
        ScrapeEvent::Listing => eprintln!("▸ listing …"),
        ScrapeEvent::Listed(n) => eprintln!("▸ {n} videos listed"),
        ScrapeEvent::Hydrating { done, total } => eprintln!("▸ hydrating {done}/{total}"),
        ScrapeEvent::Saving { done, total } => eprintln!("▸ saving {done}/{total}"),
    }
}

#[tokio::main]
async fn main() -> Result<()> {
    let _ = dotenvy::dotenv();
    let mut args: Vec<String> = std::env::args().collect();
    if args.len() == 1 {
        args.push("serve".into());
    }
    let cli = Cli::parse_from(args);
    let (mut conn, db_path) = open_db(&cli.data_dir)?;
    let cookies_dir = db::cookies_dir(&db_path);

    match cli.cmd {
        Cmd::Add { url } => {
            let (plat, canonical, handle) = platform::detect(&url).map_err(|e| anyhow::anyhow!("{e}"))?;
            eprintln!("▸ detected {} {handle}", plat.as_str());
            let account = store::add_account(&conn, plat, &handle, &canonical)?;
            eprintln!("▸ tracking {}", account.handle);
            match store::scrape_account(&mut conn, &account, Some(&cookies_dir), &mut |ev: ScrapeEvent| cli_progress(&ev)) {
                Ok(o) => println!(
                    "✓ {} {}: {} videos ({} hydrated, {} details failed)",
                    account.platform, account.handle, o.videos, o.hydrated, o.failed_details
                ),
                Err(e) => {
                    let _ = store::mark_failed(&conn, &account.id, &e.to_string());
                    bail!("scrape failed: {e}");
                }
            }
        }
        Cmd::List => {
            let accounts = store::list_accounts(&conn)?;
            if accounts.is_empty() {
                println!("Nothing tracked yet. Try: crustl add https://www.youtube.com/@handle");
                return Ok(());
            }
            println!(
                "{:<8} {:<16} {:>7} {:>12} {:>8}  {}",
                "PLATFORM", "HANDLE", "VIDEOS", "VIEWS", "STATUS", "LAST SCRAPE"
            );
            for a in &accounts {
                println!(
                    "{:<8} {:<16} {:>7} {:>12} {:>8}  {}",
                    a.platform,
                    a.handle,
                    a.video_count,
                    a.totals.views,
                    a.status,
                    a.last_scraped_at.as_deref().unwrap_or("never"),
                );
            }
        }
        Cmd::Refresh { handle } => {
            let accounts = if handle == "--all" {
                store::list_accounts(&conn)?
            } else {
                vec![store::find_by_handle(&conn, &handle)?
                    .ok_or_else(|| anyhow::anyhow!("account not found: {handle}"))?]
            };
            if accounts.is_empty() {
                bail!("no accounts to refresh");
            }
            for a in accounts {
                eprintln!("▸ refreshing {} {}", a.platform, a.handle);
                match store::scrape_account(&mut conn, &a, Some(&cookies_dir), &mut |ev: ScrapeEvent| cli_progress(&ev)) {
                    Ok(o) => println!("✓ {} {}: {} videos, {} hydrated", a.platform, a.handle, o.videos, o.hydrated),
                    Err(e) => {
                        let _ = store::mark_failed(&conn, &a.id, &e.to_string());
                        eprintln!("✗ {} {}: {e}", a.platform, a.handle);
                    }
                }
            }
        }
        Cmd::Videos { handle, sort, limit, json } => {
            let account = store::find_by_handle(&conn, &handle)?
                .ok_or_else(|| anyhow::anyhow!("account not found: {handle}"))?;
            let key = SortKey::parse(&sort).unwrap_or(SortKey::PostedAt);
            let videos = store::list_videos(&conn, &account.id, Sort { key, desc: true }, "", limit)?;
            if json {
                println!("{}", serde_json::to_string_pretty(&videos)?);
                return Ok(());
            }
            println!("{:<44} {:>10} {:>9} {:>9}", "TITLE", "VIEWS", "LIKES", "COMMENTS");
            for v in &videos {
                let title = v.title.as_deref().unwrap_or("").chars().take(42).collect::<String>();
                println!(
                    "{:<44} {:>10} {:>9} {:>9}",
                    title,
                    v.views.unwrap_or(0),
                    v.likes.unwrap_or(0),
                    v.comments.unwrap_or(0),
                );
            }
        }
        Cmd::Export { handle, out } => {
            let account = store::find_by_handle(&conn, &handle)?
                .ok_or_else(|| anyhow::anyhow!("account not found: {handle}"))?;
            let videos = store::list_videos(
                &conn,
                &account.id,
                Sort { key: SortKey::PostedAt, desc: true },
                "",
                100_000,
            )?;
            let path = out.unwrap_or_else(|| {
                PathBuf::from(format!("{}.csv", account.handle.trim_start_matches('@')))
            });
            export::write_csv(&path, &videos)?;
            println!("✓ wrote {} ({} videos)", path.display(), videos.len());
        }
        Cmd::Remove { handle } => {
            let account = store::find_by_handle(&conn, &handle)?
                .ok_or_else(|| anyhow::anyhow!("account not found: {handle}"))?;
            store::remove_account(&conn, &account.id)?;
            println!("✓ removed {} {}", account.platform, account.handle);
        }
        Cmd::Update => {
            eprintln!("▸ downloading latest yt-dlp_linux from GitHub releases …");
            let url = "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux";
            let dir = PathBuf::from(std::env::var("HOME").unwrap_or_else(|_| ".".into())).join(".local/bin");
            std::fs::create_dir_all(&dir)?;
            let path = dir.join("yt-dlp");
            let resp = ureq::get(url)
                .timeout(std::time::Duration::from_secs(300))
                .call()
                .context("download failed")?;
            {
                let mut reader = resp.into_reader();
                let mut file = std::fs::File::create(&path)?;
                std::io::copy(&mut reader, &mut file)?;
                #[cfg(unix)]
                {
                    use std::os::unix::fs::PermissionsExt;
                    std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755))?;
                }
            } // drop the write handle BEFORE exec-ing — otherwise ETXTBSY
            match std::process::Command::new(&path).arg("--version").output() {
                Ok(o) => println!(
                    "✓ yt-dlp updated at {} ({})",
                    path.display(),
                    String::from_utf8_lossy(&o.stdout).trim()
                ),
                Err(e) => println!("✓ yt-dlp updated at {} (version check failed: {e})", path.display()),
            }
        }
        Cmd::Serve { port } => serve(db_path, port).await?,
    }
    Ok(())
}

/* ───────────────────────── Web UI (axum) ───────────────────────── */

fn now() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

fn ui_dir() -> PathBuf {
    if let Ok(d) = std::env::var("CRUSTL_UI_DIR") {
        return PathBuf::from(d);
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let p = dir.join("ui");
            if p.join("index.html").exists() {
                return p;
            }
        }
    }
    PathBuf::from("ui/out")
}

fn job_update(jobs: &Jobs, id: &str, f: impl FnOnce(&mut Job)) {
    if let Some(j) = jobs.lock().unwrap().get_mut(id) {
        f(j);
    }
}

fn spawn_scrape(state: &SharedState, account: Account) -> Job {
    let job = Job {
        account_id: account.id.clone(),
        state: "queued".into(),
        phase: None,
        videos_found: 0,
        videos_done: 0,
        started_at: Some(now()),
        finished_at: None,
        message: None,
    };
    state.jobs.lock().unwrap().insert(account.id.clone(), job.clone());
    let st = state.clone();
    let account_id = account.id.clone();
    std::thread::spawn(move || {
        job_update(&st.jobs, &account.id, |j| {
            j.state = "running".into();
            j.phase = Some("listing".into());
        });
        let mut conn = match db::open(&st.db_path) {
            Ok(c) => c,
            Err(e) => {
                job_update(&st.jobs, &account.id, |j| {
                    j.state = "error".into();
                    j.message = Some(e.to_string());
                    j.finished_at = Some(now());
                });
                return;
            }
        };
        let jobs = st.jobs.clone();
        let mut notify = |ev: ScrapeEvent| {
            let mut m = jobs.lock().unwrap();
            if let Some(j) = m.get_mut(&account.id) {
                match ev {
                    ScrapeEvent::Listing => {
                        j.state = "running".into();
                        j.phase = Some("listing".into());
                    }
                    ScrapeEvent::Listed(n) => {
                        j.videos_found = n as i64;
                        j.message = Some(format!("{n} videos found"));
                    }
                    ScrapeEvent::Hydrating { done, total: _ } => {
                        j.phase = Some("hydrating".into());
                        j.videos_done = done as i64;
                    }
                    ScrapeEvent::Saving { done, total } => {
                        j.phase = Some("saving".into());
                        j.videos_done = done as i64;
                        let _ = total;
                    }
                }
            }
        };
        match store::scrape_account(&mut conn, &account, Some(&st.cookies_dir), &mut notify) {
            Ok(o) => job_update(&st.jobs, &account.id, |j| {
                j.state = "done".into();
                j.phase = None;
                j.videos_found = o.videos as i64;
                j.videos_done = o.videos as i64;
                j.finished_at = Some(now());
                j.message = Some(format!(
                    "{} videos, {} hydrated, {} details failed",
                    o.videos, o.hydrated, o.failed_details
                ));
            }),
            Err(e) => {
                let _ = store::mark_failed(&conn, &account.id, &e.to_string());
                job_update(&st.jobs, &account.id, |j| {
                    j.state = "error".into();
                    j.message = Some(e.to_string());
                    j.finished_at = Some(now());
                });
            }
        }
    });
    state.jobs.lock().unwrap().get(&account_id).cloned().unwrap()
}

async fn accounts_get(State(state): State<SharedState>) -> axum::Json<serde_json::Value> {
    let accounts = match db::open(&state.db_path) {
        Ok(c) => store::list_accounts(&c).unwrap_or_default(),
        Err(_) => Vec::new(),
    };
    let jobs: HashMap<String, Job> = state.jobs.lock().unwrap().clone();
    axum::Json(json!({
        "accounts": accounts,
        "jobs": jobs,
        "cookiesDir": state.cookies_dir.display().to_string(),
        "hydrateLimit": 60,
        "listLimit": 300,
        "supports": {
            "youtube":   { "views": true,  "likes": true,  "comments": false, "shares": false },
            "tiktok":    { "views": true,  "likes": true,  "comments": true,  "shares": true },
            "instagram": { "views": true,  "likes": true,  "comments": true,  "shares": false },
            "facebook":  { "views": true,  "likes": false, "comments": false, "shares": false },
            "x":         { "views": true,  "likes": true,  "comments": true,  "shares": true }
        },
        "youtubeApi": false
    }))
}

async fn accounts_post(
    State(state): State<SharedState>,
    body: axum::Json<serde_json::Value>,
) -> axum::response::Response {
    use axum::http::StatusCode;
    let url = body.0.get("url").and_then(|u| u.as_str()).unwrap_or("").to_string();
    if url.trim().is_empty() {
        return (StatusCode::BAD_REQUEST, axum::Json(json!({"error": "Paste an account URL."}))).into_response();
    }
    let (plat, canonical, handle) = match platform::detect(&url) {
        Ok(v) => v,
        Err(e) => {
            return (StatusCode::BAD_REQUEST, axum::Json(json!({"error": e.to_string()}))).into_response()
        }
    };
    let conn = match db::open(&state.db_path) {
        Ok(c) => c,
        Err(e) => {
            return (StatusCode::INTERNAL_SERVER_ERROR, axum::Json(json!({"error": e.to_string()})))
                .into_response()
        }
    };
    let existing = store::find_by_handle(&conn, &handle).ok().flatten();
    let account = match store::add_account(&conn, plat, &handle, &canonical) {
        Ok(a) => a,
        Err(e) => {
            return (StatusCode::INTERNAL_SERVER_ERROR, axum::Json(json!({"error": e.to_string()})))
                .into_response()
        }
    };
    let readded = existing.as_ref().map(|e| e.id == account.id).unwrap_or(false) && existing.is_some();
    let job = spawn_scrape(&state, account.clone());
    let code = if readded { StatusCode::OK } else { StatusCode::CREATED };
    let mut payload = json!({ "account": account, "job": job });
    if readded {
        payload["readded"] = json!(true);
    }
    (code, axum::Json(payload)).into_response()
}

async fn account_delete(
    State(state): State<SharedState>,
    Path(id): Path<String>,
) -> axum::response::Response {
    use axum::http::StatusCode;
    let conn = db::open(&state.db_path);
    match conn.and_then(|c| store::remove_account(&c, &id)) {
        Ok(true) => (StatusCode::OK, axum::Json(json!({"ok": true}))).into_response(),
        Ok(false) => (StatusCode::NOT_FOUND, axum::Json(json!({"error": "Account not found."}))).into_response(),
        Err(e) => (StatusCode::INTERNAL_SERVER_ERROR, axum::Json(json!({"error": e.to_string()}))).into_response(),
    }
}

async fn refresh_post(
    State(state): State<SharedState>,
    Path(id): Path<String>,
) -> axum::response::Response {
    use axum::http::StatusCode;
    let conn = db::open(&state.db_path);
    let account = conn
        .ok()
        .and_then(|c| store::get_account(&c, &id).ok());
    match account {
        Some(a) => {
            let job = spawn_scrape(&state, a);
            axum::Json(json!({ "job": job })).into_response()
        }
        None => (StatusCode::NOT_FOUND, axum::Json(json!({"error": "Account not found."}))).into_response(),
    }
}

async fn refresh_get(
    State(state): State<SharedState>,
    Path(id): Path<String>,
) -> axum::Json<serde_json::Value> {
    let job = state.jobs.lock().unwrap().get(&id).cloned();
    axum::Json(json!({ "job": job }))
}

async fn videos_get(
    State(state): State<SharedState>,
    Query(q): Query<HashMap<String, String>>,
) -> axum::response::Response {
    use axum::http::StatusCode;
    let Some(account_id) = q.get("accountId").cloned() else {
        return (StatusCode::BAD_REQUEST, axum::Json(json!({"error": "accountId required"})))
            .into_response();
    };
    let conn = db::open(&state.db_path);
    let Ok(conn) = conn else {
        return (StatusCode::INTERNAL_SERVER_ERROR, axum::Json(json!({"error": "db"}))).into_response();
    };
    let Ok(account) = store::get_account(&conn, &account_id) else {
        return (StatusCode::NOT_FOUND, axum::Json(json!({"error": "Account not found."}))).into_response();
    };
    let key = q
        .get("sort")
        .and_then(|s| SortKey::parse(s))
        .unwrap_or(SortKey::PostedAt);
    let desc = q.get("dir").map(|d| d != "asc").unwrap_or(true);
    let query = q.get("q").cloned().unwrap_or_default();
    let videos = store::list_videos(&conn, &account_id, Sort { key, desc }, &query, 300)
        .unwrap_or_default();
    axum::Json(json!({
        "account": { "id": account.id, "handle": account.handle, "platform": account.platform },
        "videos": videos
    }))
    .into_response()
}

async fn export_csv(
    State(state): State<SharedState>,
    Query(q): Query<HashMap<String, String>>,
) -> axum::response::Response {
    use axum::http::StatusCode;
    let Some(account_id) = q.get("accountId").cloned() else {
        return (StatusCode::BAD_REQUEST, axum::Json(json!({"error": "accountId required"})))
            .into_response();
    };
    let conn = db::open(&state.db_path);
    let Ok(conn) = conn else {
        return (StatusCode::INTERNAL_SERVER_ERROR, axum::Json(json!({"error": "db"}))).into_response();
    };
    let Ok(account) = store::get_account(&conn, &account_id) else {
        return (StatusCode::NOT_FOUND, axum::Json(json!({"error": "Account not found."}))).into_response();
    };
    let videos = store::list_videos(
        &conn,
        &account.id,
        Sort { key: SortKey::PostedAt, desc: true },
        "",
        100_000,
    )
    .unwrap_or_default();
    let filename = format!("{}-metrics.csv", account.handle.trim_start_matches('@'));
    (
        [
            ("content-type", "text/csv; charset=utf-8"),
            ("content-disposition", &format!("attachment; filename=\"{filename}\"")),
        ],
        export::csv(&videos),
    )
        .into_response()
}

async fn serve(db_path: PathBuf, port: u16) -> Result<()> {
    use axum::routing::{get, post};
    use axum::Router;
    use tower_http::services::{ServeDir, ServeFile};

    let ui = ui_dir();
    let state = Arc::new(AppState {
        cookies_dir: db::cookies_dir(&db_path),
        db_path,
        jobs: Arc::new(Mutex::new(HashMap::new())),
        ui_dir: ui.clone(),
    });

    let static_files = ServeDir::new(&ui)
        .append_index_html_on_directories(true)
        .not_found_service(ServeFile::new(ui.join("index.html")));

    let app = Router::new()
        .route("/api/tracker/accounts", get(accounts_get).post(accounts_post))
        .route("/api/tracker/accounts/{id}", axum::routing::delete(account_delete))
        .route("/api/tracker/accounts/{id}/refresh", post(refresh_post).get(refresh_get))
        .route("/api/tracker/videos", get(videos_get))
        .route("/api/tracker/export", get(export_csv))
        .fallback_service(static_files)
        .with_state(state);

    let addr = format!("127.0.0.1:{port}");
    let url = format!("http://{addr}");
    println!("▸ Crustl serving on {url}");

    // One-tap launch: open the browser (best-effort, never fatal).
    #[cfg(target_os = "linux")]
    let _ = std::process::Command::new("xdg-open").arg(&url).spawn();
    #[cfg(target_os = "windows")]
    let _ = std::process::Command::new("cmd").args(["/C", "start", "", &url]).spawn();
    #[cfg(target_os = "macos")]
    let _ = std::process::Command::new("open").arg(&url).spawn();
    if !ui.join("index.html").exists() {
        eprintln!("⚠ UI not found at {} — API-only mode (see PLAN.md step 4)", ui.display());
    }
    let listener = tokio::net::TcpListener::bind(&addr).await?;
    axum::serve(listener, app).await?;
    bail!("server exited")
}
