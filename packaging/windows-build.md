# Building the Windows exe

**Two ways — pick one:**

## Option A — GitHub builds it for you (zero local setup)

Once this repo is pushed to GitHub, the `release.yml` workflow builds the Windows exe
and Linux dist automatically on every `v*` tag and attaches them to a GitHub Release.
Push a tag, download the zip. That's the whole process.

## Option B — build locally on the Windows machine

Cross-compiling the bundled C (SQLite) from Linux needs toolchains we can't install
without admin rights — so build the Windows exe **on the Windows machine** (10 minutes,
one-time setup).

### One-time setup

1. Install **Rust**: https://rustup.rs → run `rustup-init.exe` (default options).
2. Install **Visual Studio Build Tools**: https://visualstudio.microsoft.com/downloads/
   → "Build Tools for Visual Studio" → check **"Desktop development with C++"**.
   (Provides `link.exe` — required by the MSVC toolchain.)
3. Install **Bun**: https://bun.sh → `powershell -c "irm bun.sh/install.ps1 | iex"`
   (builds the static UI).

### Build — one command

From the project folder (copy `Crustl - Rust/` over, or `git clone`):

```powershell
.\packaging\build-windows.ps1
```

That single script: builds the static UI → builds `crustl.exe` (release, static CRT —
no VC++ redistributable needed on user machines) → downloads `yt-dlp.exe` → assembles
`dist\crustl-windows-x64.zip`.

> If `bun --bun run build` complains, plain `bun run build` also works on Windows
> (Node 20+ handles it fine there).

### What end users do

Unzip anywhere → double-click `crustl.exe` → browser opens at `http://localhost:3000`.
**No installs. No dependencies.** The exe is statically linked and expects `ui\` next to
it (served as the web UI); `crustl.db` is created next to itself when the folder is
writable → the whole folder is portable.

## Notes

- `crustl update` downloads the latest `yt-dlp.exe` automatically on Windows too.
- Signed builds (kills SmartScreen warnings) need a code-signing certificate — later.
- Prefer building on Linux? `packaging/dist-linux.sh` does the same for Linux.
