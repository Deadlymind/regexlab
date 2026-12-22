import type { NextConfig } from "next";

/** A static export: `next build` writes plain HTML, CSS and JS to `out/`, for any file host. */
const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
};

export default nextConfig;
