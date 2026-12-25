import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["yaml"],
  turbopack: {
    root: process.cwd(),
  },
};

export default nextConfig;
