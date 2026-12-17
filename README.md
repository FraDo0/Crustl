# Crustl (Rust)

**Local-first social account metrics tracker — one binary, zero credentials.**

Paste a profile URL (YouTube, TikTok — Instagram/Facebook/X best-effort), scrape its public
videos with their metrics, keep every number in a local SQLite database, and watch what changed
since the last scrape.

The Rust rewrite of [Crustl](../Crustl): a single portable binary (CLI + web UI), no Node,
no Prisma, no server. See [PLAN.md](PLAN.md) for the architecture and roadmap.

## Showcase

![Crustl dashboard](docs/crustl-sample.png)
*The tracker — account cards, live delta chips, and the metrics table. Also available in light mode.*

## Quick start

```bash
# build
cargo build --release

# run — CLI or web UI, your choice
./target/release/crustl list
./target/release/crustl add https://www.youtube.com/@handle
./target/release/crustl serve            # web UI on http://localhost:3000
```

Requires [yt-dlp](https://github.com/yt-dlp/yt-dlp) (`~/.local/bin/yt-dlp`, `PATH`, or
`CRUSTL_YTDLP` env). `crustl update` downloads the latest one for you.

## CLI

Every command documents itself — the binary teaches you as you go:

```bash
crustl --help         # full command map + examples
crustl help videos    # deep-dive on any command
crustl add --help     # flags and argument details
```

**The 5-command life cycle:**

```bash
crustl add https://www.youtube.com/@handle    # 1. track a channel
crustl list                                   # 2. see everything you track
crustl refresh --all                          # 3. scrape everything now
crustl videos @handle --sort views            # 4. metrics table in the terminal
crustl export @handle -o out.csv              # 5. take your data with you
```

**All commands:**

| Command | What it does |
|---|---|
| `crustl serve [--port N]` | web UI on localhost:3000 — **default when you type just `crustl`** (opens your browser) |
| `crustl add <url>` | track an account — the first scrape runs immediately |
| `crustl list` | tracked accounts with totals + status |
| `crustl refresh (--all \| <handle>)` | scrape now |
| `crustl videos <handle> [--sort views] [--json]` | metrics table in the terminal |
| `crustl export <handle> [-o file.csv]` | CSV export |
| `crustl remove <handle>` | stop tracking an account |
| `crustl update` | update the bundled yt-dlp sidecar |

## Instagram, Facebook & X (optional, cookies)

These platforms block anonymous access — there is no way around a login session. Crustl
never asks for your password and has no server; if **you** decide you want these platforms,
you provide your own session file:

1. Log in to `instagram.com` / `facebook.com` / `x.com` in your browser.
2. Export cookies in **Netscape format** — Chrome: "Get cookies.txt LOCALLY"; Firefox:
   "cookies.txt" add-on.
3. Save it as `storage/cookies/instagram.txt` (or `facebook.txt` / `x.txt`) **next to
   `crustl.db`** — the web UI shows the exact folder in the Meta guide.
4. Hit Refresh. The scraper picks it up automatically, per platform.

That file is a live login session: it stays on this machine, is gitignored, and deleting it
revokes Crustl's access. Sessions expire — re-export when it stops working. Don't spam
refreshes; heavy scraping with your own session can get it rate-limited by the platform.

## Where my data lives

Everything next to the binary (or `~/.local/share/crustl`, or `CRUSTL_DATA_DIR`):
`crustl.db` (all metrics + history), `storage/cookies/` (only if you opt in). Delete the
folder and Crustl, its data, and every trace are gone.
