import type { NextConfig } from "next";

// Same-origin API proxy: browser calls go to /api/* on the frontend origin
// and Next rewrites them to the Render backend server-side. This avoids
// CORS entirely, so preview deployments (whose origin is not in the
// backend's FRONTEND_URL allow-list) work the same as production.
const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "https://nehilbhakta-taskboard.onrender.com";

const nextConfig: NextConfig = {
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_URL}/api/:path*` }];
  },
};
export default nextConfig;
