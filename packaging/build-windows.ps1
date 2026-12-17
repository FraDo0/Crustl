# ONE-COMMAND Windows build: produces dist\crustl-windows-x64.zip
# — a fully portable folder: unzip anywhere, double-click crustl.exe. No installs for end users.
#
# One-time prereqs (builder only): rustup + VS Build Tools (C++) + Bun — see windows-build.md.
$ErrorActionPreference = "Stop"
Set-Location (Join-Path (Split-Path $PSCommandPath -Parent) "..")

Write-Host "==> [1/3] building web UI (static export)" -ForegroundColor Cyan
Push-Location ui
bun install
bun --bun run build
Pop-Location

Write-Host "==> [2/3] building crustl.exe (release, static CRT)" -ForegroundColor Cyan
cargo build --release

Write-Host "==> [3/3] assembling portable dist" -ForegroundColor Cyan
$dist = "dist\crustl-windows-x64"
New-Item -ItemType Directory -Force "$dist\ui", "$dist\storage\cookies" | Out-Null
Copy-Item target\release\crustl.exe $dist\ -Force
Copy-Item ui\out\* $dist\ui\ -Recurse -Force

# yt-dlp sidecar — downloaded once, reused on later builds
if (!(Test-Path "$dist\yt-dlp.exe")) {
  Invoke-WebRequest "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe" `
    -OutFile "$dist\yt-dlp.exe"
}

Set-Content "$dist\storage\cookies\PUT-COOKIES-HERE.txt" `
  "Optional: drop Netscape cookies.txt here as instagram.txt / facebook.txt / x.txt. See the Meta guide in the web UI."

if (Test-Path dist\crustl-windows-x64.zip) { Remove-Item dist\crustl-windows-x64.zip -Force }
Compress-Archive -Path $dist -DestinationPath dist\crustl-windows-x64.zip

Write-Host ""
Write-Host "DONE -> $dist  (+ dist\crustl-windows-x64.zip)" -ForegroundColor Green
Write-Host "End users: unzip anywhere, double-click crustl.exe — browser opens. Nothing to install."
