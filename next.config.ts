import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

export default function config(phase: string): NextConfig {
  const dev = phase === PHASE_DEVELOPMENT_SERVER;
  return {
    // Files named *.dev.tsx / *.dev.ts exist only on the dev server: that is how /edit
    // and its write API are left out of production completely.
    pageExtensions: dev ? ["dev.tsx", "dev.ts", "tsx", "ts"] : ["tsx", "ts"],
    poweredByHeader: false,
    devIndicators: false,
    async headers() {
      return [{ source: "/:path*", headers: [
        { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive, noimageindex" },
        { key: "Referrer-Policy", value: "no-referrer" },
      ] }];
    },
  };
}
