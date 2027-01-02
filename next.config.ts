import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  experimental: {
    // Fotos de documento/selfie (já reduzidas no navegador). A Vercel limita o corpo a 4,5 MB.
    serverActions: { bodySizeLimit: "4mb" },
  },
  partialPrefetching: true,
  // Endereços de quando o teste era grátis (D96): links já enviados continuam valendo
  async redirects() {
    return [
      { source: "/teste-gratis", destination: "/teste", permanent: false },
      { source: "/teste-gratis/pedir", destination: "/teste/pedir", permanent: false },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
