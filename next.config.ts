import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lets phones on the local network load the dev server.
  allowedDevOrigins: ["172.20.8.86", "*.local"],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "avatars.githubusercontent.com",
        pathname: "**",
      },
      {
        protocol: "https",
        hostname: "upload.wikimedia.org",
        pathname: "**",
      }
    ],
  }
};

export default nextConfig;
