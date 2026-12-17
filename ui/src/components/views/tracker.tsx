"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useApi, apiPost, apiDelete, formatRelative } from "@/lib/api-hooks";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Icons } from "@/components/icons";
import { cn } from "@/lib/utils";
import {
  TRACKER_PLATFORMS,
  detectPlatform,
  type TrackerPlatform,
} from "@/lib/tracker/platforms";
import type {
  TrackerAccountsResponse,
  TrackedAccountDTO,
  TrackedVideoDTO,
  TrackerVideosResponse,
  ScrapeJobDTO,
} from "@/lib/tracker/types";

/* ────────────────────────────────────────────────────────────────────────────
   Signal console — precision-instrument styling for the Tracker.
   CSS-only motion, scoped class names (tk-*), token-friendly colors.
   ──────────────────────────────────────────────────────────────────────── */

const TK_CSS = `
@keyframes tk-rise { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
@keyframes tk-breathe { 0%,100% { opacity: 1; transform: scale(1); } 50% { opacity: .45; transform: scale(.82); } }
@keyframes tk-shimmer { from { background-position: -200% 0; } to { background-position: 200% 0; } }
@keyframes tk-sweep { from { transform: translateX(-110%); } to { transform: translateX(320%); } }

.tk-rise { animation: tk-rise .5s cubic-bezier(.22,.8,.36,1) both; }

.tk-dotgrid {
  background-image: radial-gradient(circle at 1px 1px, rgba(255,255,255,.055) 1px, transparent 1.4px);
  background-size: 26px 26px;
  mask-image: linear-gradient(to bottom, rgba(0,0,0,.9), rgba(0,0,0,.25) 55%, transparent);
}

.tk-live-dot { animation: tk-breathe 1.6s ease-in-out infinite; }

.tk-kpi {
  position: relative; overflow: hidden; border-radius: .75rem;
  border: 1px solid rgba(255,255,255,.07);
  background: linear-gradient(180deg, rgba(255,255,255,.035), rgba(255,255,255,.012));
  padding: .875rem .95rem;
}
.tk-kpi::before {
  content: ""; position: absolute; top: 0; left: 0; right: 0; height: 1px;
  background: linear-gradient(90deg, transparent, var(--pc, #8B5CF6), transparent);
  opacity: .8;
}
.tk-kpi-glow {
  position: absolute; top: -46px; right: -34px; width: 120px; height: 120px; border-radius: 9999px;
  background: var(--pc, #8B5CF6); filter: blur(52px); opacity: .14; pointer-events: none;
}
.tk-label {
  font-size: 10px; letter-spacing: .14em; text-transform: uppercase;
  color: var(--muted-foreground);
  font-weight: 500;
}
.tk-num { font-family: var(--font-geist-mono), ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; }

.tk-delta {
  display: inline-flex; align-items: center; gap: 3px;
  font-family: var(--font-geist-mono), ui-monospace, monospace;
  font-size: 10.5px; font-variant-numeric: tabular-nums;
  padding: 1px 6px; border-radius: 9999px; line-height: 1.5;
}
.tk-delta.up { color: #6EE7A0; background: rgba(52,211,153,.09); }
.tk-delta.down { color: #FCA5A5; background: rgba(248,113,113,.09); }

.tk-card { position: relative; transition: border-color .25s ease, box-shadow .25s ease, background .25s ease, transform .25s ease; }
.tk-card:hover {
  border-color: color-mix(in oklab, var(--pc, #8B5CF6) 42%, transparent);
  box-shadow: 0 0 0 1px color-mix(in oklab, var(--pc, #8B5CF6) 18%, transparent), 0 14px 42px -18px color-mix(in oklab, var(--pc, #8B5CF6) 55%, transparent);
  transform: translateY(-1px);
}
.tk-card-sel {
  border-color: color-mix(in oklab, var(--pc, #8B5CF6) 55%, transparent) !important;
  background: color-mix(in oklab, var(--pc, #8B5CF6) 5%, transparent);
}

.tk-avatar-ring { box-shadow: 0 0 0 1.5px color-mix(in oklab, var(--pc, #8B5CF6) 55%, transparent), 0 0 18px -4px color-mix(in oklab, var(--pc, #8B5CF6) 60%, transparent); }

.tk-badge {
  display: inline-flex; align-items: center; gap: 5px;
  font-size: 10.5px; letter-spacing: .08em; text-transform: uppercase; font-weight: 600;
  padding: 3px 9px; border-radius: 9999px;
  border: 1px solid rgba(255,255,255,.09);
  background: rgba(255,255,255,.035);
  color: var(--muted-foreground);
}
.tk-badge .dot { width: 5px; height: 5px; border-radius: 9999px; }

.tk-shimmer-bar {
  height: 3px; border-radius: 9999px; overflow: hidden; position: relative;
  background: rgba(255,255,255,.06);
}
.tk-shimmer-bar::after {
  content: ""; position: absolute; inset: 0; width: 40%;
  background: linear-gradient(90deg, transparent, var(--pc, #8B5CF6), transparent);
  animation: tk-sweep 1.3s ease-in-out infinite;
  border-radius: 9999px;
}
.tk-fill-bar {
  height: 3px; border-radius: 9999px;
  background: linear-gradient(90deg, color-mix(in oklab, var(--pc, #FBBF24) 65%, transparent), var(--pc, #FBBF24));
  box-shadow: 0 0 12px -2px var(--pc, #FBBF24);
  transition: width .5s cubic-bezier(.22,.8,.36,1);
}

.tk-thumb { transition: transform .35s cubic-bezier(.22,.8,.36,1), box-shadow .35s ease; border-radius: .5rem; overflow: hidden; position: relative; }
.tk-row:hover .tk-thumb { transform: scale(1.045) rotate(-.4deg); box-shadow: 0 10px 28px -12px rgba(0,0,0,.85); }

.tk-table thead th { position: sticky; top: -1px; background: color-mix(in oklab, var(--card, #13131A) 86%, transparent); backdrop-filter: blur(8px); z-index: 1; }

.tk-row { transition: background .18s ease; }
.tk-row:hover { background: rgba(255,255,255,.028); }

.tk-input:focus { outline: none; border-color: color-mix(in oklab, var(--primary) 55%, transparent); box-shadow: 0 0 0 3px color-mix(in oklab, var(--primary) 18%, transparent); }

.tk-primary-btn {
  background: linear-gradient(180deg, color-mix(in oklab, var(--primary) 92%, white), var(--primary));
  box-shadow: 0 1px 0 rgba(255,255,255,.18) inset, 0 10px 28px -12px color-mix(in oklab, var(--primary) 80%, transparent);
  transition: filter .2s ease, transform .2s ease;
}
.tk-primary-btn:hover { filter: brightness(1.08); }
.tk-primary-btn:active { transform: translateY(1px); }

.tk-ghost-btn { transition: background .18s ease, color .18s ease, border-color .18s ease; }
.tk-ghost-btn:hover { background: rgba(255,255,255,.05); color: var(--foreground); }

.tk-modal-overlay {
  position: fixed; inset: 0; z-index: 50;
  background: rgba(0,0,0,.62); backdrop-filter: blur(6px);
  display: flex; align-items: center; justify-content: center; padding: 1rem;
}
.tk-modal {
  width: 100%; max-width: 34rem;
  border-radius: 1rem; border: 1px solid rgba(255,255,255,.09);
  background: color-mix(in oklab, var(--card, #13131A) 93%, transparent);
  box-shadow: 0 24px 80px -24px rgba(0,0,0,.8);
  padding: 1.25rem 1.35rem;
  color: var(--foreground, #EDEDF2);
}
.tk-code {
  font-family: var(--font-geist-mono), ui-monospace, monospace;
  font-size: 11.5px; padding: 1px 5px; border-radius: 5px;
  background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.08);
  color: var(--foreground, #EDEDF2);
  white-space: nowrap;
}

/* Light theme overrides — the console chrome is dark-tuned; flip the glass layers. */
html.light .tk-dotgrid {
  background-image: radial-gradient(circle at 1px 1px, rgba(15,10,35,.07) 1px, transparent 1.4px);
}
html.light .tk-kpi {
  border-color: rgba(20,10,40,.1);
  background: linear-gradient(180deg, rgba(255,255,255,.65), rgba(255,255,255,.35));
  box-shadow: 0 1px 2px rgba(20,10,40,.05);
}
html.light .tk-badge {
  border-color: rgba(20,10,40,.12);
  background: rgba(20,10,40,.035);
}
html.light .tk-shimmer-bar { background: rgba(20,10,40,.08); }
html.light .tk-row:hover { background: rgba(20,10,40,.035); }
html.light .tk-ghost-btn:hover { background: rgba(20,10,40,.05); }
html.light .tk-code {
  background: rgba(20,10,40,.045);
  border-color: rgba(20,10,40,.1);
}
html.light .tk-card:hover {
  box-shadow: 0 0 0 1px color-mix(in oklab, var(--pc, #8B5CF6) 30%, transparent),
    0 14px 42px -18px color-mix(in oklab, var(--pc, #8B5CF6) 30%, transparent);
}
html.light .tk-modal {
  background: color-mix(in oklab, var(--card) 97%, transparent);
  box-shadow: 0 24px 70px -30px rgba(20,10,40,.35);
}
html.light .tk-table thead th {
  background: color-mix(in oklab, var(--card) 88%, transparent);
}

.tk-step { display: flex; gap: .8rem; align-items: flex-start; }
.tk-step-badge {
  width: 26px; height: 26px; border-radius: .6rem; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center;
  font-family: var(--font-geist-mono), ui-monospace, monospace;
  font-size: 12px; font-weight: 600;
  border: 1px solid color-mix(in oklab, var(--primary) 45%, transparent);
  background: color-mix(in oklab, var(--primary) 12%, transparent);
  color: var(--primary);
}
.tk-file-chip {
  display: inline-flex; align-items: center; gap: 6px;
  font-family: var(--font-geist-mono), ui-monospace, monospace;
  font-size: 11.5px; padding: 4px 9px; border-radius: 7px;
  border: 1px solid rgba(255,255,255,.09); background: rgba(255,255,255,.045);
  color: var(--foreground, #EDEDF2);
}
.tk-file-chip .dot { width: 6px; height: 6px; border-radius: 9999px; }
html.light .tk-file-chip {
  border-color: rgba(20,10,40,.12);
  background: rgba(20,10,40,.035);
}
`;

type SortKey = "views" | "likes" | "comments" | "shares" | "postedAt" | "duration" | "title";

// Dropdown choices — value is "<SortKey>:<dir>", kept in sync with table header clicks.
const SORT_OPTIONS: { value: string; label: string }[] = [
  { value: "postedAt:desc", label: "Newest first" },
  { value: "postedAt:asc", label: "Oldest first" },
  { value: "views:desc", label: "Most viewed" },
  { value: "views:asc", label: "Least viewed" },
  { value: "likes:desc", label: "Most liked" },
  { value: "likes:asc", label: "Least liked" },
  { value: "comments:desc", label: "Most commented" },
  { value: "comments:asc", label: "Least commented" },
  { value: "shares:desc", label: "Most shared" },
  { value: "shares:asc", label: "Least shared" },
];

const EXAMPLES: { platform: TrackerPlatform; url: string }[] = [
  { platform: "youtube", url: "https://www.youtube.com/@handle" },
  { platform: "tiktok", url: "https://www.tiktok.com/@handle" },
];

const METRIC_COLORS = {
  views: "#8B5CF6",
  likes: "#F472B6",
  comments: "#60A5FA",
  shares: "#34D399",
} as const;

function fmtCompact(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

function fmtDuration(s: number | null | undefined): string {
  if (!s || s <= 0) return "—";
  const m = Math.floor(s / 60);
  const sec = Math.round(s % 60);
  return `${m}:${sec.toString().padStart(2, "0")}`;
}

/** Animated numeral — eases from the previous value (or 0 on mount) to target. */
function CountUp({ target, className }: { target: number; className?: string }) {
  const [val, setVal] = useState(0);
  const fromRef = useRef(0);

  useEffect(() => {
    const from = fromRef.current;
    const to = target;
    if (from === to) {
      setVal(to);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const D = 750;
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / D);
      const eased = 1 - Math.pow(1 - p, 3);
      setVal(Math.round(from + (to - from) * eased));
      if (p < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        fromRef.current = to;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);

  return <span className={className}>{fmtCompact(val)}</span>;
}

/** Growth chip: current vs previous scrape. Renders nothing until both exist. */
function Delta({ curr, prev }: { curr: number | null; prev: number | null | undefined }) {
  if (curr === null || prev === null || prev === undefined) return null;
  const d = curr - prev;
  if (d === 0) return null;
  const up = d > 0;
  return (
    <span className={cn("tk-delta", up ? "up" : "down")} title="Change since previous scrape">
      {up ? "▲" : "▼"} {fmtCompact(Math.abs(d))}
    </span>
  );
}

function sumDelta(videos: TrackedVideoDTO[], key: "views" | "likes" | "comments" | "shares"): number | null {
  let total = 0;
  let any = false;
  for (const v of videos) {
    if (!v.prev) continue;
    const c = v[key];
    const p = v.prev[key];
    if (c === null || p === null) continue;
    total += c - p;
    any = true;
  }
  return any ? total : null;
}

// Small colored square badge with the platform's 2-letter mark.
function TrackerPlatformIcon({ platform, size = 22 }: { platform: string; size?: number }) {
  const info = TRACKER_PLATFORMS[platform as TrackerPlatform];
  if (!info) return null;
  return (
    <span
      className="inline-flex items-center justify-center rounded-[5px] font-bold text-white shrink-0"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.42,
        background: `linear-gradient(160deg, ${info.color}, color-mix(in oklab, ${info.color} 62%, black))`,
        boxShadow: `0 0 14px -6px ${info.color}`,
      }}
      title={info.label}
      aria-label={info.label}
    >
      {info.icon}
    </span>
  );
}

function Avatar({ url, name, platform, size = 40 }: { url: string | null; name: string; platform: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  const initial = name.replace(/^@/, "").charAt(0).toUpperCase() || "?";
  const pc = TRACKER_PLATFORMS[platform as TrackerPlatform]?.color ?? "#8B5CF6";
  return (
    <div
      className="rounded-full bg-muted flex items-center justify-center overflow-hidden shrink-0 text-sm font-semibold text-foreground/70 tk-avatar-ring"
      style={{ width: size, height: size, ["--pc" as string]: pc }}
    >
      {url && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt=""
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="tk-num">{initial}</span>
      )}
    </div>
  );
}

function Thumb({ url, alt, duration }: { url: string | null; alt: string; duration: number | null }) {
  return (
    <div className="tk-thumb w-28 aspect-video bg-muted shrink-0">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={alt}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center">
          <Icons.Video className="w-4 h-4 text-muted-foreground/40" />
        </div>
      )}
      {duration !== null && duration > 0 && (
        <span className="tk-num absolute bottom-1 right-1 text-[10px] leading-none px-1.5 py-0.5 rounded bg-black/75 text-white/90 pointer-events-none">
          {fmtDuration(duration)}
        </span>
      )}
    </div>
  );
}

function AccountStatusDot({ account, job }: { account: TrackedAccountDTO; job: ScrapeJobDTO | null }) {
  const active = job && (job.state === "queued" || job.state === "running");
  if (active) {
    const pct = job.videosFound > 0 ? Math.round((job.videosDone / job.videosFound) * 100) : null;
    const label =
      job.state === "queued"
        ? "Queued"
        : job.phase === "listing"
          ? "Fetching video list…"
          : pct !== null
            ? `Scraping ${job.videosDone}/${job.videosFound}`
            : "Scraping…";
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-amber-300">
        <span className="tk-live-dot w-1.5 h-1.5 rounded-full bg-amber-400" />
        <span className="tk-num">{label}</span>
      </span>
    );
  }
  if (account.status === "error") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-red-300" title={account.lastError ?? ""}>
        <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
        Error
      </span>
    );
  }
  if (account.status === "ok") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400/90" />
        synced {formatRelative(account.lastScrapedAt)}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <span className="w-1.5 h-1.5 rounded-full bg-zinc-600" />
      waiting for first scrape
    </span>
  );
}

export function TrackerView() {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [metaGuideOpen, setMetaGuideOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!metaGuideOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMetaGuideOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [metaGuideOpen]);
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "postedAt", dir: "desc" });

  useEffect(() => {
    const t = setTimeout(() => setQ(qInput.trim()), 300);
    return () => clearTimeout(t);
  }, [qInput]);

  const accountsUrl = "/api/tracker/accounts";
  const { data: accountsData, loading, error, refetch } = useApi<TrackerAccountsResponse>(accountsUrl);
  const accounts = accountsData?.accounts ?? [];
  const jobs = accountsData?.jobs ?? {};
  const cookiesPath = (accountsData?.cookiesDir || "storage/cookies").replace(/\/+$/, "");

  const copyPath = async () => {
    try {
      await navigator.clipboard.writeText(cookiesPath);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable — path is visible in the chip anyway */
    }
  };

  const anyActive = useMemo(
    () =>
      accounts.some((a) => a.status === "scraping") ||
      Object.values(jobs).some((j) => j.state === "queued" || j.state === "running"),
    [accounts, jobs]
  );

  // Poll faster while a scrape is in flight.
  useEffect(() => {
    if (!anyActive) return;
    const id = setInterval(() => void refetch(), 2500);
    return () => clearInterval(id);
  }, [anyActive, refetch]);

  const selected = accounts.find((a) => a.id === selectedId) ?? null;

  // Auto-open the first account once on load so the view lands on real data.
  const autoSelRef = useRef(false);
  useEffect(() => {
    if (!autoSelRef.current && accounts.length > 0) {
      autoSelRef.current = true;
      setSelectedId((cur) => cur ?? accounts[0].id);
    }
  }, [accounts]);
  const selectedJob: ScrapeJobDTO | null = selected ? (jobs[selected.id] ?? null) : null;
  const selectedScraping = !!(selectedJob && (selectedJob.state === "queued" || selectedJob.state === "running"));

  const videosUrl = selected
    ? `/api/tracker/videos?accountId=${encodeURIComponent(selected.id)}&sort=${sort.key}&dir=${sort.dir}&q=${encodeURIComponent(q)}`
    : null;
  const {
    data: videosData,
    loading: videosLoading,
    refetch: refetchVideos,
  } = useApi<TrackerVideosResponse>(videosUrl ?? "", { skip: !videosUrl });
  const videos = videosData?.videos ?? [];

  // Poll the video list too while the selected account is being scraped.
  useEffect(() => {
    if (!selectedScraping) return;
    const id = setInterval(() => void refetchVideos(), 3000);
    return () => clearInterval(id);
  }, [selectedScraping, refetchVideos]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!urlInput.trim() || adding) return;
    setAdding(true);
    setAddError(null);
    try {
      const res = await apiPost<{ account: { id: string } }>("/api/tracker/accounts", { url: urlInput.trim() });
      setUrlInput("");
      await refetch();
      setSelectedId(res.account.id);
    } catch (err: unknown) {
      setAddError(err instanceof Error ? err.message : "Failed to add account.");
    } finally {
      setAdding(false);
    }
  }

  async function handleRefresh(id: string) {
    try {
      await apiPost(`/api/tracker/accounts/${id}/refresh`);
      await refetch();
    } catch (err: unknown) {
      setAddError(err instanceof Error ? err.message : "Failed to start scrape.");
    }
  }

  async function handleRefreshAll() {
    const targets = accounts.filter((a) => {
      const j = jobs[a.id];
      return !j || (j.state !== "running" && j.state !== "queued");
    });
    await Promise.allSettled(targets.map((a) => apiPost(`/api/tracker/accounts/${a.id}/refresh`)));
    await refetch();
  }

  async function handleDelete(id: string) {
    if (confirmDelete !== id) {
      setConfirmDelete(id);
      setTimeout(() => setConfirmDelete((c) => (c === id ? null : c)), 4000);
      return;
    }
    setConfirmDelete(null);
    try {
      await apiDelete(`/api/tracker/accounts/${id}`);
      if (selectedId === id) setSelectedId(null);
      await refetch();
    } catch {}
  }

  function toggleSort(key: SortKey) {
    setSort((s) => (s.key === key ? { key, dir: s.dir === "desc" ? "asc" : "desc" } : { key, dir: "desc" }));
  }

  const detected = urlInput.trim() ? detectPlatform(urlInput) : null;
  const selectedSupport = selected ? accountsData?.supports?.[selected.platform] : null;
  const totalVideos = accounts.reduce((n, a) => n + a.videoCount, 0);
  // Re-mount tbody on selection/sort/search change so row stagger replays,
  // but not on background refetches (same key → no replay).
  const tbodyKey = `${selected?.id ?? "none"}-${sort.key}-${sort.dir}-${q}`;

  return (
    <div className="relative">
      <style>{TK_CSS}</style>

      {/* Atmosphere: dot grid + single violet glow bleeding from the top */}
      <div className="pointer-events-none absolute inset-x-0 -top-6 h-64 tk-dotgrid" aria-hidden />
      <div
        className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[560px] h-[280px] rounded-full opacity-[0.13]"
        style={{ background: "radial-gradient(ellipse, #8B5CF6 0%, transparent 65%)", filter: "blur(40px)" }}
        aria-hidden
      />

      <div className="relative space-y-5">
        {/* Masthead */}
        <div className="flex flex-wrap items-end gap-3 tk-rise">
          <div>
            <h2 className="text-lg font-semibold tracking-tight flex items-center gap-2">
              Tracker
              <span className="tk-num text-[10px] uppercase tracking-[0.18em] text-muted-foreground/70 border border-border rounded px-1.5 py-0.5">
                live
              </span>
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Paste a profile URL — public videos get scraped, metrics land here and grow over time.
            </p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <span className="tk-badge tk-num">
              <span className="dot" style={{ backgroundColor: "#8B5CF6" }} />
              {accounts.length} account{accounts.length === 1 ? "" : "s"}
            </span>
            <span className="tk-badge tk-num">
              <span className="dot" style={{ backgroundColor: "#60A5FA" }} />
              {totalVideos} videos
            </span>
            {accountsData && (
              <span className="tk-badge" title="Scrape engine used for YouTube">
                <span
                  className="dot"
                  style={{ backgroundColor: accountsData.youtubeApi ? "#34D399" : "#71717A" }}
                />
                {accountsData.youtubeApi ? "YT API" : "yt-dlp"}
              </span>
            )}
          </div>
        </div>

        {/* Add account */}
        <Card className="p-4 tk-rise" style={{ animationDelay: "60ms" }}>
          <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Icons.Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground/50" />
              <input
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://www.youtube.com/@handle"
                className="tk-input w-full h-10 rounded-lg bg-muted/40 border border-border pl-9 pr-28 text-sm placeholder:text-muted-foreground/50 transition-shadow"
                aria-label="Account URL"
                spellCheck={false}
              />
              {detected && (
                <span className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <TrackerPlatformIcon platform={detected} size={18} />
                  {TRACKER_PLATFORMS[detected].label}
                </span>
              )}
            </div>
            <button
              type="submit"
              disabled={adding || !urlInput.trim()}
              className="tk-primary-btn h-10 px-5 rounded-lg text-primary-foreground text-sm font-medium disabled:opacity-40 disabled:saturate-50 inline-flex items-center gap-2 justify-center"
            >
              {adding ? <Icons.Loader2 className="w-4 h-4 animate-spin" /> : <Icons.Plus className="w-4 h-4" />}
              Track
            </button>
            {accounts.length > 0 && (
              <button
                type="button"
                onClick={handleRefreshAll}
                disabled={anyActive}
                className="tk-ghost-btn h-10 px-3.5 rounded-lg border border-border text-sm inline-flex items-center gap-2 justify-center disabled:opacity-40 text-muted-foreground"
                title="Re-scrape every tracked account"
              >
                <Icons.RefreshCw className={cn("w-4 h-4", anyActive && "animate-spin")} />
                Refresh all
              </button>
            )}
            <button
              type="button"
              onClick={() => setMetaGuideOpen(true)}
              className="tk-ghost-btn h-10 px-3.5 rounded-lg border border-border text-sm inline-flex items-center gap-2 justify-center text-muted-foreground"
              title="Optional: track Instagram, Facebook or X with your own login session"
            >
              <Icons.Globe className="w-4 h-4" />
              Meta guide
            </button>
          </form>
          {addError && (
            <p className="mt-2 text-xs text-red-300 flex items-center gap-1.5">
              <Icons.AlertCircle className="w-3.5 h-3.5" /> {addError}
            </p>
          )}
          {(detected === "instagram" || detected === "facebook" || detected === "x") && (
            <p className="mt-2 text-xs text-muted-foreground flex items-center gap-1.5">
              <Icons.AlertCircle className="w-3.5 h-3.5 opacity-60" />
              <span>
                These platforms block anonymous access. Optional:{" "}
                <button
                  type="button"
                  onClick={() => setMetaGuideOpen(true)}
                  className="underline underline-offset-2 hover:text-foreground"
                >
                  use your own login session
                </button>{" "}
                — your choice, your file, stays on this machine.
              </span>
            </p>
          )}
          {accounts.length === 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {EXAMPLES.map((ex) => (
                <button
                  key={ex.platform}
                  type="button"
                  onClick={() => setUrlInput(ex.url)}
                  className="tk-ghost-btn inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-border text-xs text-muted-foreground"
                >
                  <TrackerPlatformIcon platform={ex.platform} size={16} />
                  {TRACKER_PLATFORMS[ex.platform].label}
                </button>
              ))}
            </div>
          )}
        </Card>

        {loading && accounts.length === 0 && <div className="h-40 rounded-xl bg-muted animate-pulse" />}
        {error && accounts.length === 0 && (
          <Card className="p-8 text-center text-muted-foreground">Failed to load tracker: {error}</Card>
        )}

        {/* Account cards */}
        {accounts.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {accounts.map((a, idx) => {
              const pc = TRACKER_PLATFORMS[a.platform as TrackerPlatform]?.color ?? "#8B5CF6";
              const active = selectedId === a.id;
              const job = jobs[a.id] ?? null;
              return (
                <Card
                  key={a.id}
                  className={cn(
                    "tk-card tk-rise p-4 cursor-pointer",
                    active && "tk-card-sel"
                  )}
                  style={{ ["--pc" as string]: pc, animationDelay: `${Math.min(idx, 8) * 50 + 100}ms` }}
                  onClick={() => setSelectedId(a.id)}
                >
                  <div className="flex items-start gap-3">
                    <Avatar url={a.avatarUrl} name={a.handle} platform={a.platform} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-sm truncate">{a.displayName ?? a.handle}</span>
                        <TrackerPlatformIcon platform={a.platform} size={17} />
                      </div>
                      <p className="text-xs text-muted-foreground truncate tk-num">{a.handle}</p>
                    </div>
                    <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => handleRefresh(a.id)}
                        className="tk-ghost-btn p-1.5 rounded-md text-muted-foreground"
                        title="Re-scrape now"
                        aria-label="Re-scrape now"
                      >
                        <Icons.RefreshCw className={cn("w-4 h-4", (a.status === "scraping" || (job && (job.state === "running" || job.state === "queued"))) && "animate-spin")} />
                      </button>
                      <a
                        href={`/api/tracker/export?accountId=${a.id}`}
                        className="tk-ghost-btn p-1.5 rounded-md text-muted-foreground"
                        title="Export CSV"
                        aria-label="Export CSV"
                      >
                        <Icons.Download className="w-4 h-4" />
                      </a>
                      <button
                        onClick={() => handleDelete(a.id)}
                        className={cn(
                          "tk-ghost-btn p-1.5 rounded-md text-muted-foreground",
                          confirmDelete === a.id && "text-red-300 bg-red-500/10"
                        )}
                        title={confirmDelete === a.id ? "Click again to confirm" : "Stop tracking"}
                        aria-label="Stop tracking"
                      >
                        <Icons.Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-3.5 grid grid-cols-4 gap-1.5">
                    {(
                      [
                        ["Videos", a.videoCount, null],
                        ["Views", a.totals.views, METRIC_COLORS.views],
                        ["Likes", a.totals.likes, METRIC_COLORS.likes],
                        ["Shares", a.totals.shares, METRIC_COLORS.shares],
                      ] as const
                    ).map(([label, v, color]) => (
                      <div key={label} className="rounded-lg bg-muted/40 border border-border px-2 py-1.5 text-center">
                        <p className="tk-label">{label}</p>
                        <p className="tk-num text-sm font-semibold mt-0.5" style={color ? { color } : undefined}>
                          {fmtCompact(v)}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2" onClick={(e) => e.stopPropagation()}>
                    <AccountStatusDot account={a} job={job} />
                  </div>

                  {/* Scrubbing progress under the card */}
                  {job && job.state === "running" && job.phase !== "listing" && job.videosFound > 0 && (
                    <div className="mt-2.5 tk-shimmer-bar" style={{ ["--pc" as string]: "#FBBF24" }} aria-hidden />
                  )}

                  {a.status === "error" && a.lastError && (
                    <p className="mt-1.5 text-[11px] text-red-300/80 line-clamp-2" onClick={(e) => e.stopPropagation()}>
                      {a.lastError}
                    </p>
                  )}
                </Card>
              );
            })}
          </div>
        )}

        {/* Selected account detail */}
        {selected && (
          <Card
            className="p-5 tk-rise"
            style={{ animationDelay: "40ms" }}
          >
            <div className="flex flex-wrap items-center gap-3 mb-4">
              <Avatar url={selected.avatarUrl} name={selected.handle} platform={selected.platform} size={36} />
              <div className="min-w-0">
                <h2 className="font-semibold truncate flex items-center gap-2">
                  {selected.displayName ?? selected.handle}
                  <TrackerPlatformIcon platform={selected.platform} size={16} />
                </h2>
                <a
                  href={selected.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1 tk-num"
                >
                  {selected.url} <Icons.ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <div className="ml-auto flex items-center gap-2">
                <a
                  href={`/api/tracker/export?accountId=${selected.id}`}
                  className="tk-ghost-btn h-8 px-3 rounded-lg border border-border text-xs inline-flex items-center gap-1.5 text-muted-foreground"
                >
                  <Icons.Download className="w-3.5 h-3.5" /> CSV
                </a>
                <button
                  onClick={() => setSelectedId(null)}
                  className="tk-ghost-btn h-8 px-2.5 rounded-lg text-muted-foreground text-xs"
                >
                  Close
                </button>
              </div>
            </div>

            {/* KPI modules */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
              {(
                [
                  ["Views", selected.totals.views, METRIC_COLORS.views, "Eye"],
                  ["Likes", selected.totals.likes, METRIC_COLORS.likes, "Heart"],
                  ["Comments", selected.totals.comments, METRIC_COLORS.comments, "MessageCircle"],
                  ["Shares", selected.totals.shares, METRIC_COLORS.shares, "Share2"],
                ] as const
              ).map(([label, value, color, icon], i) => {
                const Icon = Icons[icon];
                const delta = videos.length > 0 ? sumDelta(videos, label.toLowerCase() as "views" | "likes" | "comments" | "shares") : null;
                return (
                  <div
                    key={label}
                    className="tk-kpi tk-rise"
                    style={{ ["--pc" as string]: color, animationDelay: `${i * 55}ms` }}
                  >
                    <div className="tk-kpi-glow" />
                    <div className="relative flex items-start justify-between">
                      <div>
                        <p className="tk-label">{label}</p>
                        <div className="flex items-baseline gap-2 mt-1">
                          <CountUp target={value} className="tk-num text-2xl font-bold leading-none" />
                          <Delta curr={delta} prev={delta === null ? undefined : 0} />
                        </div>
                      </div>
                      <div
                        className="w-8 h-8 rounded-lg flex items-center justify-center"
                        style={{ background: `color-mix(in oklab, ${color} 12%, transparent)` }}
                      >
                        <Icon className="w-4 h-4" style={{ color }} />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Toolbar */}
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <Select
                value={`${sort.key}:${sort.dir}`}
                onValueChange={(v) => {
                  const [key, dir] = v.split(":") as [SortKey, "asc" | "desc"];
                  setSort({ key, dir });
                }}
              >
                <SelectTrigger className="w-44 h-8 text-xs" aria-label="Sort videos">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SORT_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value} className="text-xs">
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="relative flex-1 min-w-48">
                <Icons.Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground/50" />
                <input
                  value={qInput}
                  onChange={(e) => setQInput(e.target.value)}
                  placeholder="Search titles…"
                  className="tk-input w-full h-8 rounded-lg bg-muted/40 border border-border pl-8 pr-2 text-xs transition-shadow"
                  aria-label="Search video titles"
                />
              </div>
              <span className="tk-num text-xs text-muted-foreground">
                {videos.length} vid
                {accountsData ? ` · full metrics on newest ${accountsData.hydrateLimit} · catalog ${accountsData.listLimit}` : ""}
              </span>
            </div>

            {/* Scrub progress */}
            {selectedScraping && selectedJob && (
              <div className="mb-3">
                {selectedJob.phase === "listing" || selectedJob.videosFound === 0 ? (
                  <div className="tk-shimmer-bar" style={{ ["--pc" as string]: "#FBBF24" }} aria-hidden />
                ) : (
                  <div className="tk-fill-bar" style={{ width: `${Math.max(3, Math.round((selectedJob.videosDone / selectedJob.videosFound) * 100))}%` }} aria-hidden />
                )}
                <p className="mt-1.5 text-[11px] text-amber-300 tk-num">
                  {selectedJob.phase === "listing"
                    ? "fetching video list…"
                    : `fetching metrics ${selectedJob.videosDone}/${selectedJob.videosFound}…`}
                </p>
              </div>
            )}

            {/* Table */}
            {videosLoading && videos.length === 0 ? (
              <div className="space-y-2">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="h-16 rounded-lg bg-muted/60 animate-pulse" style={{ animationDelay: `${i * 80}ms` }} />
                ))}
              </div>
            ) : videos.length === 0 ? (
              <div className="py-12 text-center">
                <div className="w-12 h-12 rounded-full border border-dashed border-border mx-auto mb-3 flex items-center justify-center">
                  <Icons.Radar className="w-5 h-5 text-muted-foreground/50" />
                </div>
                <p className="text-sm text-muted-foreground">
                  {selectedScraping
                    ? "Scrape in progress — videos land here as they come in."
                    : "Nothing scraped yet. Hit refresh on the account card."}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto -mx-2 px-2">
                <table className="tk-table w-full text-sm">
                  <thead>
                    <tr className="text-left text-[11px] uppercase tracking-[0.1em] text-muted-foreground border-b border-border">
                      <th className="py-2.5 pr-3 font-medium">Video</th>
                      <th className="py-2.5 px-2 font-medium">
                        <button
                          onClick={() => toggleSort("postedAt")}
                          className={cn(
                            "inline-flex items-center gap-1 hover:text-foreground transition-colors",
                            sort.key === "postedAt" && "text-foreground"
                          )}
                        >
                          Posted
                          {sort.key === "postedAt" &&
                            (sort.dir === "desc" ? <Icons.ChevronDown className="w-3 h-3" /> : <Icons.ChevronRight className="w-3 h-3 rotate-90" />)}
                        </button>
                      </th>
                      {(
                        [
                          ["views", "Views", METRIC_COLORS.views],
                          ["likes", "Likes", METRIC_COLORS.likes],
                          ["comments", "Comments", METRIC_COLORS.comments],
                          ["shares", "Shares", METRIC_COLORS.shares],
                        ] as const
                      ).map(([key, label, color]) => (
                        <th key={key} className="py-2.5 px-2 font-medium text-right">
                          <button
                            onClick={() => toggleSort(key)}
                            className={cn(
                              "inline-flex items-center gap-1 hover:text-foreground transition-colors",
                              sort.key === key && "text-foreground"
                            )}
                            style={sort.key === key ? { color } : undefined}
                          >
                            {label}
                            {sort.key === key &&
                              (sort.dir === "desc" ? <Icons.ChevronDown className="w-3 h-3" /> : <Icons.ChevronRight className="w-3 h-3 rotate-90" />)}
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody key={tbodyKey}>
                    {videos.map((v, i) => (
                      <tr
                        key={v.id}
                        className="tk-row tk-rise border-b border-border/40"
                        style={{ animationDelay: `${Math.min(i, 12) * 30}ms` }}
                      >
                        <td className="py-2.5 pr-3">
                          <a href={v.url} target="_blank" rel="noreferrer noopener" className="flex items-center gap-3 group">
                            <Thumb url={v.thumbnailUrl} alt={v.title ?? ""} duration={v.duration} />
                            <div className="min-w-0 max-w-72">
                              <p className="truncate group-hover:text-primary text-[13px] leading-snug transition-colors" title={v.title ?? v.url}>
                                {v.title ?? v.platformVideoId}
                              </p>
                              <p className="text-[11px] text-muted-foreground mt-0.5">
                                {v.postedAt ? formatRelative(v.postedAt) : "date unknown"}
                              </p>
                            </div>
                          </a>
                        </td>
                        <td className="py-2.5 px-2 text-xs text-muted-foreground whitespace-nowrap tk-num">
                          {v.postedAt ? new Date(v.postedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "—"}
                        </td>
                        {(
                          [
                            ["views", METRIC_COLORS.views],
                            ["likes", METRIC_COLORS.likes],
                            ["comments", METRIC_COLORS.comments],
                            ["shares", METRIC_COLORS.shares],
                          ] as const
                        ).map(([key, color]) => (
                          <td key={key} className="py-2.5 px-2 text-right align-middle">
                            <div className="flex items-center justify-end gap-1.5">
                              <span
                                className={cn("tk-num text-[13px]", v[key] === null && "text-muted-foreground/40")}
                                style={v[key] !== null ? { color } : undefined}
                              >
                                {fmtCompact(v[key])}
                              </span>
                              {key === "views" ? <Delta curr={v.views} prev={v.prev?.views} /> : null}
                              {key === "likes" ? <Delta curr={v.likes} prev={v.prev?.likes} /> : null}
                              {key === "comments" ? <Delta curr={v.comments} prev={v.prev?.comments} /> : null}
                              {key === "shares" ? <Delta curr={v.shares} prev={v.prev?.shares} /> : null}
                            </div>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Metric availability note */}
            {selectedSupport && (
              <p className="mt-3.5 text-[11px] text-muted-foreground flex items-start gap-1.5">
                <Icons.AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0 opacity-60" />
                <span>
                  {TRACKER_PLATFORMS[selected.platform as TrackerPlatform]?.hint} Missing metrics show “—” — the
                  platform doesn&apos;t expose them publicly.
                </span>
              </p>
            )}
          </Card>
        )}

        {/* Collapsed hint — accounts exist but none is open */}
      {accounts.length > 0 && !selected && (
        <Card className="p-6 text-center tk-rise border-dashed">
          <p className="text-sm text-muted-foreground inline-flex items-center gap-2">
            <Icons.ChevronRight className="w-4 h-4" />
            Select an account card above to inspect its videos and metrics.
          </p>
        </Card>
      )}

      {/* Empty state */}
        {accounts.length === 0 && !loading && (
          <Card className="p-12 text-center tk-rise relative overflow-hidden" style={{ animationDelay: "120ms" }}>
            <div
              className="pointer-events-none absolute -top-16 left-1/2 -translate-x-1/2 w-72 h-40 rounded-full opacity-[0.12]"
              style={{ background: "radial-gradient(ellipse, #8B5CF6 0%, transparent 65%)", filter: "blur(30px)" }}
              aria-hidden
            />
            <div className="relative w-14 h-14 rounded-2xl border border-border mx-auto mb-4 flex items-center justify-center bg-muted/40">
              <Icons.Radar className="w-6 h-6 text-primary/80" />
            </div>
            <h3 className="font-semibold mb-1.5">Nothing on the radar yet</h3>
            <p className="text-sm text-muted-foreground max-w-md mx-auto leading-relaxed">
              Paste a public profile URL above. The scraper lists the account&apos;s videos, pulls views, likes,
              comments and shares, and keeps every number — and every change — in your local database.
            </p>
          </Card>
        )}

        {/* Meta guide — optional cookies for login-walled platforms */}
        {metaGuideOpen && (
          <div className="tk-modal-overlay" onClick={() => setMetaGuideOpen(false)} role="presentation">
            <div
              className="tk-modal tk-rise"
              role="dialog"
              aria-modal="true"
              aria-label="Meta platforms guide"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4 mb-5">
                <div>
                  <h3 className="font-semibold text-base">Track Instagram, Facebook or X</h3>
                  <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                    These platforms hide timelines behind a login. Optional feature — core tracking
                    needs nothing from you. Your session file stays on this machine.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMetaGuideOpen(false)}
                  className="tk-ghost-btn h-8 w-8 rounded-lg border border-border inline-flex items-center justify-center text-muted-foreground"
                  aria-label="Close"
                >
                  <Icons.X className="w-4 h-4" />
                </button>
              </div>

              <div className="tk-step mb-3">
                <div className="tk-step-badge">1</div>
                <div>
                  <p className="text-sm font-medium text-foreground">Log in to the platform</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    instagram.com, facebook.com or x.com — in the browser you&apos;ll export from.
                  </p>
                </div>
              </div>

              <div className="tk-step mb-3">
                <div className="tk-step-badge">2</div>
                <div>
                  <p className="text-sm font-medium text-foreground">Export cookies (Netscape format)</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Chrome: “Get cookies.txt LOCALLY” &middot; Firefox: “cookies.txt” add-on.
                  </p>
                </div>
              </div>

              <div className="tk-step mb-4">
                <div className="tk-step-badge">3</div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground">Save the file next to crustl.db</p>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    <span className="tk-file-chip">
                      <span className="dot" style={{ background: "#E1306C" }} />
                      instagram.txt
                    </span>
                    <span className="tk-file-chip">
                      <span className="dot" style={{ background: "#1877F2" }} />
                      facebook.txt
                    </span>
                    <span className="tk-file-chip">
                      <span className="dot" style={{ background: "#9CA3AF" }} />
                      x.txt
                    </span>
                  </div>
                  <div className="mt-2.5 flex items-center gap-2 min-w-0">
                    <code className="tk-code truncate">{cookiesPath}</code>
                    <button
                      type="button"
                      onClick={copyPath}
                      className="tk-ghost-btn h-7 w-7 shrink-0 rounded-md border border-border inline-flex items-center justify-center text-muted-foreground"
                      title="Copy folder path"
                    >
                      {copied ? <Icons.Check className="w-3.5 h-3.5" /> : <Icons.Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-4 border-t border-border text-[10.5px] text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <Icons.Shield className="w-3.5 h-3.5 opacity-60" /> stays on this machine
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Icons.Clock className="w-3.5 h-3.5 opacity-60" /> sessions expire — re-export
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Icons.Trash2 className="w-3.5 h-3.5 opacity-60" /> delete the file to revoke
                </span>
              </div>

              <p className="mt-3 text-[11px] text-muted-foreground">
                Tip: refresh like a human — heavy scraping with your own session can get it
                rate-limited by the platform.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
