# Crustl — Rust (PLAN.md)

Single portable binary replacing the Next.js/Prisma backend with Rust.
Same feature set, same JSON contracts the existing frontend already speaks.

## Architecture

```
crustl.exe / crustl (single binary)
├── crustl-core (lib)  → models, rusqlite, scraper, youtube-api, csv export
├── clap subcommands   → add | list | refresh | videos | export | remove | update
├── `crustl serve`     → axum on 127.0.0.1:3000 + embedded static UI (Next export)
└── yt-dlp sidecar     → bundled/downloaded binary, `crustl update` keeps it fresh
```

- One database (`crustl.db`) shared by CLI and web UI.
- All logic lives in `crustl-core`; both interfaces are thin shells.
- v1 platforms: **YouTube + TikTok**. IG/FB/X follow (cookies flow carried over).

## SQLite schema (mapped from Prisma)

```sql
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
  id               TEXT PRIMARY KEY,
  account_id       TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  platform         TEXT NOT NULL,
  platform_video_id TEXT NOT NULL,
  url              TEXT NOT NULL,
  title            TEXT,
  thumbnail_url    TEXT,
  posted_at        TEXT,
  duration         INTEGER,
  views            INTEGER, likes INTEGER, comments INTEGER, shares INTEGER,
  fetched_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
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
```

## CLI contract

```
crustl serve [--port N]            web UI (default when no args)
crustl add <url>                   validate platform + first scrape (progress → stderr)
crustl list                        accounts: platform, handle, videos, views, Δ
crustl refresh (--all | <handle>)  scrape now
crustl videos <handle> [--sort key] [--limit N] [--json]
crustl export <handle> [-o file.csv]
crustl remove <handle>
crustl update                      self-update yt-dlp sidecar
```

## HTTP contract (must match the existing frontend — src/lib/api-hooks.ts)

```
GET    /api/tracker/accounts                     → { accounts: [...], youtubeApi: bool }
GET    /api/tracker/videos?accountId&sort&dir&q  → { videos: [...] }
POST   /api/tracker/accounts                     { url } → account
DELETE /api/tracker/accounts/:id
POST   /api/tracker/accounts/:id/refresh
GET    /api/tracker/accounts/:id/export          → text/csv
```

## Build order

> **Product decision (2026-12-17):** Crustl is local-first and privately operated by users, by design.
> **Zero credentials by default** — YouTube/TikTok need nothing from anyone. The YouTube Data API
> engine existed briefly (commit f69cfed1) and was removed: no API keys, ever. **Cookies are an
> optional, user-chosen escape hatch** for Instagram/Facebook/X (added later same day, user decision):
> the user provides their own session file, it never leaves their machine, and core functionality
> works without it. Private by default, opt-in by choice.

1. [x] Workspace scaffold, schema + migrations, platform detection
2. [x] CLI: add / list / refresh / videos / remove / export (YouTube + TikTok via yt-dlp -J)
3. [x] Snapshots on every scrape (delta chips data)
4. [x] `crustl serve`: axum + same JSON shapes + static-export UI from ui/out (ServeDir fallback → index.html); jobs registry mirrors ScrapeJobDTO; POST /accounts + /refresh spawn background threads
5. [x] ~~YouTube Data API engine~~ — **removed by product decision** (no credentials)
6. [x] IG / FB / X — detection + graceful degradation + **opt-in cookies support** (storage/cookies/<platform>.txt next to crustl.db; UI Meta guide shows the exact folder). **Reality check (2026-12-17):** all three block anonymous access today (IG extractor marked broken in yt-dlp, FB redirects to unsupported URLs, X requires login) — without cookies they fail with clear account-level errors; with the user's own session file they work. Self-heals via `crustl update` when yt-dlp regains anonymous support.
7. [ ] Packaging: Windows exe, musl-static Linux binary
8. [x] Two-tier hydration parity + rate-limit hygiene — **batched hydration**: newest 60 videos fetched in chunks of 25 within ONE yt-dlp process per chunk (`-j` JSONL), 1.2s pause between chunks, partial-failure counting. Same account (56 videos): ~2 min of per-video spawns → **56s**, and 3 TLS sessions instead of 56.
9. [x] `crustl update` — yt-dlp sidecar self-updater (done early, step 5)

## Data dir

- CLI/serve default: `<exe_dir>/crustl.db` when writable, else `~/.local/share/crustl/crustl.db`
- Override: `--data-dir` flag or `CRUSTL_DATA_DIR` env
