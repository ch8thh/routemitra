import type { VercelConfig } from "@vercel/config/v1";

// Public API requests stay same-origin. Browser routing needs no remote planner.
const origin = process.env.ROUTEMITRA_API_ORIGIN;
if (origin && !/^https:\/\/[a-z0-9.-]+\/?$/i.test(origin)) {
  throw new Error(
    "Set ROUTEMITRA_API_ORIGIN to the public HTTPS backend origin, e.g. https://api.example.org",
  );
}
export const config: VercelConfig = {
  framework: "vite",
  buildCommand: "VITE_PLANNER=browser npm run build",
  outputDirectory: "dist",
  rewrites: origin
    ? [
        {
          source: "/api/:path*",
          destination: origin.replace(/\/$/, "") + "/api/:path*",
        },
      ]
    : [],
};
