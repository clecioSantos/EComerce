import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Shared hosting exposes more CPUs than its process/thread quota permits.
  // Bound page-data and static-generation workers instead of using that CPU count.
  experimental: {
    cpus: 2,
    // Proxy buffers the multipart body before Server Actions. Its 10 MB default
    // truncates the gallery's allowed 20 MB uploads; leave room for the form.
    proxyClientMaxBodySize: "22mb",
    serverActions: { bodySizeLimit: "22mb" },
  },
  // Keep OG tags in the initial head for every WhatsApp/Meta crawler variant.
  htmlLimitedBots: /.*/,
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "picsum.photos" },
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "placehold.co" },
    ],
  },
  serverExternalPackages: ["@prisma/adapter-pg", "pg", "pino"],
  webpack(config) {
    // The embedded agent uses NodeNext-style .js import specifiers in TypeScript.
    // Resolve them to .ts sources when bundling server actions with webpack.
    config.resolve ??= {};
    config.resolve.extensionAlias = {
      ...config.resolve.extensionAlias,
      ".js": [".ts", ".tsx", ".js"],
      ".mjs": [".mts", ".mjs"],
    };
    return config;
  },
};

export default nextConfig;
