use crate::error::{Error, Result};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Platform {
    YouTube,
    TikTok,
    Instagram,
    Facebook,
    X,
}

impl Platform {
    pub fn as_str(&self) -> &'static str {
        match self {
            Platform::YouTube => "youtube",
            Platform::TikTok => "tiktok",
            Platform::Instagram => "instagram",
            Platform::Facebook => "facebook",
            Platform::X => "x",
        }
    }

    pub fn from_str(s: &str) -> Option<Platform> {
        Some(match s {
            "youtube" => Platform::YouTube,
            "tiktok" => Platform::TikTok,
            "instagram" => Platform::Instagram,
            "facebook" => Platform::Facebook,
            "x" => Platform::X,
            _ => return None,
        })
    }

    pub fn accent(&self) -> &'static str {
        match self {
            Platform::YouTube => "#FF0033",
            Platform::TikTok => "#25F4EE",
            Platform::Instagram => "#E1306C",
            Platform::Facebook => "#1877F2",
            Platform::X => "#1A1A1A",
        }
    }
}

fn first_seg(path: &str) -> &str {
    path.split('/').next().unwrap_or_default()
}

/// Detect platform + canonical URL + handle from a pasted profile URL.
/// Public data only — no credentials anywhere.
pub fn detect(raw: &str) -> Result<(Platform, String, String)> {
    let url = raw.trim();
    let no_scheme = url
        .trim_start_matches("https://")
        .trim_start_matches("http://")
        .trim_start_matches("www.");
    let (host, path) = match no_scheme.split_once('/') {
        Some((h, p)) => (h.to_ascii_lowercase(), p.trim_end_matches('/').to_string()),
        None => (no_scheme.to_ascii_lowercase(), String::new()),
    };
    let seg0 = first_seg(&path).to_string();

    match host.as_str() {
        "youtube.com" | "m.youtube.com" | "youtu.be" => {
            if let Some(rest) = path.strip_prefix('@') {
                let handle = rest.split(['/', '?']).next().unwrap_or_default().to_string();
                if handle.is_empty() {
                    return Err(Error::BadUrl(url.into()));
                }
                return Ok((
                    Platform::YouTube,
                    format!("https://www.youtube.com/@{handle}"),
                    format!("@{handle}"),
                ));
            }
            Err(Error::BadUrl(format!(
                "{url} — use a channel handle URL like https://www.youtube.com/@handle"
            )))
        }
        "tiktok.com" => {
            if !seg0.starts_with('@') || seg0.len() < 2 {
                return Err(Error::BadUrl(format!(
                    "{url} — use a profile URL like https://www.tiktok.com/@handle"
                )));
            }
            Ok((
                Platform::TikTok,
                format!("https://www.tiktok.com/{seg0}"),
                seg0,
            ))
        }
        "instagram.com" => {
            const RESERVED: [&str; 8] = [
                "p", "reel", "reels", "tv", "explore", "stories", "accounts", "direct",
            ];
            if seg0.is_empty() || RESERVED.contains(&seg0.to_lowercase().as_str()) {
                return Err(Error::BadUrl(format!(
                    "{url} — use a profile URL like https://www.instagram.com/username/"
                )));
            }
            let name = seg0.trim_end_matches('/');
            Ok((
                Platform::Instagram,
                format!("https://www.instagram.com/{name}/"),
                format!("@{name}"),
            ))
        }
        "facebook.com" | "fb.com" => {
            // profile.php?id=… — personal profile (views only, best-effort)
            if path.starts_with("profile.php") {
                let id = path
                    .split_once('?')
                    .map(|(_, q)| q)
                    .and_then(|q| {
                        q.split('&').find_map(|kv| {
                            kv.split_once('=').filter(|(k, _)| *k == "id").map(|(_, v)| v.to_string())
                        })
                    })
                    .ok_or_else(|| Error::BadUrl("Profile URL missing ?id=… parameter.".into()))?;
                return Ok((
                    Platform::Facebook,
                    format!("https://www.facebook.com/profile.php?id={id}&sk=videos"),
                    format!("profile {id}"),
                ));
            }
            if seg0.is_empty()
                || ["watch", "reel", "share", "video"].contains(&seg0.to_lowercase().as_str())
            {
                return Err(Error::BadUrl(format!(
                    "{url} — that's a single video URL. Paste the page/profile URL, e.g. https://www.facebook.com/PageName"
                )));
            }
            let name = path.split('/').next().unwrap_or_default().to_string();
            Ok((
                Platform::Facebook,
                format!("https://www.facebook.com/{name}/videos"),
                name,
            ))
        }
        "fb.watch" => Err(Error::BadUrl(format!(
            "{url} — that's a single video link. Paste the page/profile URL instead."
        ))),
        "x.com" | "twitter.com" => {
            const RESERVED: [&str; 7] = [
                "home", "explore", "notifications", "messages", "i", "search", "settings",
            ];
            let segs: Vec<&str> = path.split('/').collect();
            if seg0.is_empty() || RESERVED.contains(&seg0.to_lowercase().as_str()) {
                return Err(Error::BadUrl(format!(
                    "{url} — use a profile URL like https://x.com/handle"
                )));
            }
            if segs.get(1).map(|s| *s == "status" || *s == "statuses").unwrap_or(false) {
                return Err(Error::BadUrl(format!(
                    "{url} — that's a single post URL. Paste the profile URL, e.g. https://x.com/handle"
                )));
            }
            Ok((Platform::X, format!("https://x.com/{seg0}"), format!("@{seg0}")))
        }
        other => Err(Error::BadUrl(format!(
            "{url} — supported: YouTube, TikTok, Instagram, Facebook, X (got host '{other}')"
        ))),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn youtube() {
        let (p, url, handle) = detect("https://www.youtube.com/@KuzzuuTani/videos").unwrap();
        assert_eq!(p, Platform::YouTube);
        assert_eq!(url, "https://www.youtube.com/@KuzzuuTani");
        assert_eq!(handle, "@KuzzuuTani");
        assert!(detect("https://www.youtube.com/watch?v=abc").is_err());
    }

    #[test]
    fn tiktok() {
        let (p, url, handle) = detect("tiktok.com/@couxshpin").unwrap();
        assert_eq!(p, Platform::TikTok);
        assert_eq!(url, "https://www.tiktok.com/@couxshpin");
        assert_eq!(handle, "@couxshpin");
    }

    #[test]
    fn instagram() {
        let (p, url, handle) = detect("https://www.instagram.com/nasa/").unwrap();
        assert_eq!(p, Platform::Instagram);
        assert_eq!(url, "https://www.instagram.com/nasa/");
        assert_eq!(handle, "@nasa");
        // single-post and reserved paths rejected
        assert!(detect("https://www.instagram.com/p/Cxyz/").is_err());
        assert!(detect("https://www.instagram.com/explore/").is_err());
    }

    #[test]
    fn facebook() {
        let (p, url, handle) = detect("https://www.facebook.com/NASA").unwrap();
        assert_eq!(p, Platform::Facebook);
        assert_eq!(url, "https://www.facebook.com/NASA/videos");
        assert_eq!(handle, "NASA");

        let (p2, url2, handle2) = detect("facebook.com/profile.php?id=100001&sk=videos").unwrap();
        assert_eq!(p2, Platform::Facebook);
        assert_eq!(url2, "https://www.facebook.com/profile.php?id=100001&sk=videos");
        assert_eq!(handle2, "profile 100001");

        assert!(detect("https://www.facebook.com/watch/?v=1").is_err());
        assert!(detect("https://fb.watch/abc123/").is_err());
    }

    #[test]
    fn x_twitter() {
        let (p, url, handle) = detect("https://x.com/nasa").unwrap();
        assert_eq!(p, Platform::X);
        assert_eq!(url, "https://x.com/nasa");
        assert_eq!(handle, "@nasa");
        let (p2, _, _) = detect("https://twitter.com/nasa").unwrap();
        assert_eq!(p2, Platform::X);
        assert!(detect("https://x.com/nasa/status/123").is_err());
        assert!(detect("https://x.com/home").is_err());
    }

    #[test]
    fn roundtrip_from_str() {
        for p in [
            Platform::YouTube,
            Platform::TikTok,
            Platform::Instagram,
            Platform::Facebook,
            Platform::X,
        ] {
            assert_eq!(Platform::from_str(p.as_str()), Some(p));
        }
    }
}
