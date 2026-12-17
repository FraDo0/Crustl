import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  display: "swap",
});

const mono = JetBrains_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Crustl — social metrics tracker",
  description:
    "Local-first account metrics tracker. Paste a profile URL from YouTube, TikTok, Instagram, Facebook or X, scrape its public videos, and watch views, likes, comments and shares grow over time.",
  keywords: ["Crustl", "social media analytics", "tracker", "views", "likes", "subscribers", "metrics"],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className={`${inter.variable} ${mono.variable} font-sans antialiased`}>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem("crustl-theme");if(t==="light"){var d=document.documentElement;d.classList.remove("dark");d.classList.add("light")}}catch(e){}})();`,
          }}
        />
        {children}
      </body>
    </html>
  );
}
