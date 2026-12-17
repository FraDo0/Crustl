import type { NextConfig } from "next";

// Static export — the Rust binary (crustl serve) hosts this folder and the API.
const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
  typescript: { ignoreBuildErrors: true },
  reactStrictMode: false,
};

export default nextConfig;
