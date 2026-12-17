"use client";

import { TrackerView } from "@/components/views/tracker";
import { ThemeToggle } from "@/components/theme-toggle";

export default function Home() {
  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      {/* Top bar */}
      <header className="sticky top-0 z-20 bg-background/80 backdrop-blur-md border-b border-border">
        <div className="px-4 md:px-8 py-3 flex items-center gap-3">
          <img
            src="/crustl.png"
            alt="Crustl logo"
            className="w-8 h-8 rounded-lg object-cover border border-border"
            style={{ boxShadow: "0 0 22px -8px #8B5CF6" }}
          />
          <div className="flex flex-col">
            <span className="font-bold text-base leading-tight tracking-tight">
              Crustl
              <span className="tk-num text-[9px] uppercase tracking-[0.2em] text-muted-foreground/70 align-super ml-1.5">
                local
              </span>
            </span>
            <span className="text-[10px] text-muted-foreground leading-tight">
              social metrics tracker
            </span>
          </div>
          <span className="ml-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 text-xs">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse" />
            Local-first · your data stays here
          </span>
          <ThemeToggle />
        </div>
      </header>

      {/* Main */}
      <main className="flex-1 overflow-y-auto p-4 md:p-8">
        <div className="max-w-6xl mx-auto">
          <TrackerView />
        </div>
      </main>

      <footer className="mt-auto border-t border-border px-4 md:px-8 py-3 text-xs text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1">
        <span>© Crustl — local-first social metrics tracker</span>
        <span className="hidden md:inline">·</span>
        <span>Scrapes public data only, via local yt-dlp</span>
        <span className="ml-auto hidden md:inline">v1.0</span>
      </footer>
    </div>
  );
}
