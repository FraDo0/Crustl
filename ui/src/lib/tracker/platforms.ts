// Tracker platforms — URL parsing + per-platform scraping config for yt-dlp.
// Pure module (no node imports) so both client and server can import it.

export type TrackerPlatform = "youtube" | "tiktok" | "instagram" | "facebook" | "x";

export interface TrackerPlatformInfo {
  id: TrackerPlatform;
  label: string;
  color: string;
  icon: string; // 2-letter badge
  hostPatterns: RegExp[]; // hostnames that map to this platform
  // Which metrics the platform publicly exposes. Used for honest UI:
  // a metric not exposed by the platform shows "—" instead of 0.
  exposes: {
    views: boolean;
    likes: boolean;
    comments: boolean;
    shares: boolean;
  };
  hint: string; // short note shown in the UI
}

export const TRACKER_PLATFORMS: Record<TrackerPlatform, TrackerPlatformInfo> = {
  youtube: {
    id: "youtube",
    label: "YouTube",
    color: "#FF0000",
    icon: "YT",
    hostPatterns: [/^([a-z0-9-]+\.)*youtube\.com$/i, /^youtu\.be$/i, /^([a-z0-9-]+\.)*youtube-nocookie\.com$/i],
    exposes: { views: true, likes: true, comments: false, shares: false },
    hint: "Views and likes come from the watch page. YouTube doesn't expose share counts, and comment totals now require pulling the full comment thread, so they're left blank.",
  },
  tiktok: {
    id: "tiktok",
    label: "TikTok",
    color: "#FF0050",
    icon: "TT",
    hostPatterns: [/^([a-z0-9-]+\.)*tiktok\.com$/i],
    exposes: { views: true, likes: true, comments: true, shares: true },
    hint: "Views, likes, comments and shares all come from the video page.",
  },
  instagram: {
    id: "instagram",
    label: "Instagram",
    color: "#E1306C",
    icon: "IG",
    hostPatterns: [/^([a-z0-9-]+\.)*instagram\.com$/i],
    exposes: { views: true, likes: true, comments: true, shares: false },
    hint: "Instagram blocks anonymous access. Optional workaround: provide your own session file (cookies.txt) — see the Meta guide in the toolbar. Entirely your choice.",
  },
  facebook: {
    id: "facebook",
    label: "Facebook",
    color: "#0866FF",
    icon: "FB",
    hostPatterns: [/^([a-z0-9-]+\.)*facebook\.com$/i, /^([a-z0-9-]+\.)*fb\.com$/i, /^fb\.watch$/i],
    exposes: { views: true, likes: false, comments: false, shares: false },
    hint: "Facebook requires a login for page listings. Optional workaround: your own session file — see the Meta guide in the toolbar. Entirely your choice.",
  },
  x: {
    id: "x",
    label: "X (Twitter)",
    color: "#1A1A1A",
    icon: "X",
    hostPatterns: [/^([a-z0-9-]+\.)*(twitter|x)\.com$/i],
    exposes: { views: true, likes: true, comments: true, shares: true },
    hint: "X timelines require a login. Optional workaround: your own session file — see the Meta guide in the toolbar. Entirely your choice.",
  },
};

export const TRACKER_PLATFORM_LIST = Object.values(TRACKER_PLATFORMS);

export function isTrackerPlatform(v: unknown): v is TrackerPlatform {
  return typeof v === "string" && v in TRACKER_PLATFORMS;
}

/** Detect a tracker platform from a URL string. Returns null if unknown. */
export function detectPlatform(rawUrl: string): TrackerPlatform | null {
  let host: string;
  try {
    // Tolerate pasted URLs without a scheme.
    const withScheme = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    host = new URL(withScheme).hostname;
  } catch {
    return null;
  }
  for (const info of TRACKER_PLATFORM_LIST) {
    if (info.hostPatterns.some((re) => re.test(host))) return info.id;
  }
  return null;
}

export interface NormalizedAccount {
  platform: TrackerPlatform;
  handle: string;
  url: string; // canonical URL to hand to yt-dlp
}

/**
 * Normalize a pasted account URL into the canonical form yt-dlp scrapes best,
 * extracting a display handle. Throws Error with a friendly message on input
 * that parses but clearly isn't an account/profile URL.
 */
export function normalizeAccountUrl(rawUrl: string): NormalizedAccount {
  const trimmed = rawUrl.trim();
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const u = new URL(withScheme);
  const host = u.hostname.replace(/^www\./i, "").toLowerCase();
  const platform = detectPlatform(host);
  if (!platform) throw new Error("Unsupported site. Supported: YouTube, TikTok, Instagram, Facebook, X.");

  // Strip tracking junk.
  for (const key of [...u.searchParams.keys()]) {
    if (key !== "v") u.searchParams.delete(key);
  }

  const segs = u.pathname.split("/").filter(Boolean);

  switch (platform) {
    case "youtube": {
      // Accept @handle, /channel/UC..., /c/name, /user/name. Force the /videos tab.
      let handle = "";
      let url = "";
      if (segs[0]?.startsWith("@")) {
        handle = segs[0];
        url = `https://www.youtube.com/${handle}/videos`;
      } else if (segs[0] === "channel" && segs[1]) {
        handle = `@${segs[1]}`;
        url = `https://www.youtube.com/channel/${segs[1]}/videos`;
      } else if ((segs[0] === "c" || segs[0] === "user") && segs[1]) {
        handle = `@${segs[1]}`;
        url = `https://www.youtube.com/${segs[0]}/${segs[1]}/videos`;
      } else if (host === "youtu.be" || segs[0] === "shorts" || segs[0] === "watch") {
        throw new Error("That's a single video URL. Paste the channel URL, e.g. https://www.youtube.com/@handle");
      } else {
        throw new Error("Not a YouTube channel URL. Use https://www.youtube.com/@handle");
      }
      return { platform, handle, url };
    }
    case "tiktok": {
      // https://www.tiktok.com/@handle
      if (!segs[0]?.startsWith("@")) {
        throw new Error("Not a TikTok profile URL. Use https://www.tiktok.com/@handle");
      }
      const handle = segs[0];
      return { platform, handle, url: `https://www.tiktok.com/${handle}` };
    }
    case "instagram": {
      // https://www.instagram.com/username/ — skip reserved paths.
      const reserved = new Set(["p", "reel", "reels", "tv", "explore", "stories", "accounts", "direct"]);
      const name = segs[0];
      if (!name || reserved.has(name.toLowerCase())) {
        throw new Error("Not an Instagram profile URL. Use https://www.instagram.com/username/");
      }
      return { platform, handle: `@${name}`, url: `https://www.instagram.com/${name}/` };
    }
    case "facebook": {
      // https://www.facebook.com/PageName or /PageName/videos or /profile.php?id=...
      if (segs[0] === "profile.php") {
        const id = u.searchParams.get("id");
        if (!id) throw new Error("Profile URL missing ?id=… parameter.");
        return { platform, handle: `profile ${id}`, url: `https://www.facebook.com/profile.php?id=${id}&sk=videos` };
      }
      if (!segs[0] || ["watch", "reel", "share", "video"].includes(segs[0].toLowerCase())) {
        throw new Error("That's a single video URL. Paste the page/profile URL, e.g. https://www.facebook.com/PageName");
      }
      const name = segs[0];
      return { platform, handle: name, url: `https://www.facebook.com/${name}/videos` };
    }
    case "x": {
      // https://x.com/handle — a timeline. A single status URL is an error.
      const name = segs[0];
      if (!name || ["home", "explore", "notifications", "messages", "i", "search", "settings"].includes(name.toLowerCase())) {
        throw new Error("Not an X profile URL. Use https://x.com/handle");
      }
      if (segs[1] === "status" || segs[1] === "statuses") {
        throw new Error("That's a single post URL. Paste the profile URL, e.g. https://x.com/handle");
      }
      return { platform, handle: `@${name}`, url: `https://x.com/${name}` };
    }
  }
}
