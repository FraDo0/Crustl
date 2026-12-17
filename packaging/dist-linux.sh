#!/usr/bin/env bash
# Assemble the portable Linux dist: binary + embedded UI + yt-dlp sidecar + cookies folder.
set -euo pipefail
cd "$(dirname "$0")/.."

cargo build --release

DIST="dist/crustl-linux-x64"
rm -rf "$DIST" dist/crustl-linux-x64.tar.gz
mkdir -p "$DIST/ui" "$DIST/storage/cookies"

cp target/release/crustl "$DIST/"
cp -r ui/out/* "$DIST/ui/"

# Bundle the yt-dlp sidecar so the app works out of the box.
if [ -f "$HOME/.local/bin/yt-dlp" ]; then
  cp "$HOME/.local/bin/yt-dlp" "$DIST/yt-dlp"
  chmod +x "$DIST/yt-dlp"
elif command -v yt-dlp >/dev/null 2>&1; then
  cp "$(command -v yt-dlp)" "$DIST/yt-dlp"
  chmod +x "$DIST/yt-dlp"
else
  echo "⚠ no yt-dlp found — download yt-dlp_linux into $DIST/ manually"
fi

cat > "$DIST/storage/cookies/PUT-COOKIES-HERE.txt" <<'TXT'
Optional: drop Netscape-format cookies.txt files here as
instagram.txt / facebook.txt / x.txt — see the Meta guide in the web UI.
TXT

tar -czf dist/crustl-linux-x64.tar.gz -C dist crustl-linux-x64
echo "→ $DIST  (+ dist/crustl-linux-x64.tar.gz)"
