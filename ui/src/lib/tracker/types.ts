// Shared DTOs for the Tracker feature (used by API routes and client views).

export interface TrackedAccountDTO {
  id: string;
  platform: string;
  handle: string;
  url: string;
  displayName: string | null;
  avatarUrl: string | null;
  status: string;
  lastError: string | null;
  lastScrapedAt: string | null;
  createdAt: string;
  videoCount: number;
  totals: { views: number; likes: number; comments: number; shares: number };
}

export interface ScrapeJobDTO {
  accountId: string;
  state: "queued" | "running" | "done" | "error";
  phase: "listing" | "hydrating" | "saving" | null;
  videosFound: number;
  videosDone: number;
  startedAt: string | null;
  finishedAt: string | null;
  message: string | null;
}

export interface TrackerAccountsResponse {
  accounts: TrackedAccountDTO[];
  jobs: Record<string, ScrapeJobDTO>;
  /** Folder where optional user-provided cookies.txt files live. */
  cookiesDir: string;
  /** Newest N videos get full per-video hydration (likes/comments/shares). */
  hydrateLimit: number;
  /** Flat listing depth — videos beyond hydrateLimit still appear with views. */
  listLimit: number;
  supports: Record<string, { views: boolean; likes: boolean; comments: boolean; shares: boolean }>;
  /** Reserved for a possible future API engine — always false in the zero-credential build. */
  youtubeApi: boolean;
}

export interface MetricDelta {
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  fetchedAt: string;
}

export interface TrackedVideoDTO {
  id: string;
  accountId: string;
  platform: string;
  platformVideoId: string;
  url: string;
  title: string | null;
  thumbnailUrl: string | null;
  postedAt: string | null;
  duration: number | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  fetchedAt: string;
  /** Metrics as of the previous scrape — null until a video has 2 snapshots. */
  prev: MetricDelta | null;
}

export interface TrackerVideosResponse {
  account: { id: string; handle: string; platform: string };
  videos: TrackedVideoDTO[];
}
