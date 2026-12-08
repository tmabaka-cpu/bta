import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Player list uploads go through server actions; allow files up to 2 MB plus form overhead.
  experimental: { serverActions: { bodySizeLimit: "3mb" } },
};

export default nextConfig;
