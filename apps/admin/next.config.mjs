import { fileURLToPath } from "node:url";

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: "standalone",
  poweredByHeader: false,
  experimental: {
    outputFileTracingRoot: fileURLToPath(new URL("../../", import.meta.url)),
    // 保持小规格服务器的构建内存可控。
    cpus: 2,
  },
  // 后台调用后端 api;开发期可用 rewrites 代理到本地 NestJS
  async rewrites() {
    const target = process.env.API_ORIGIN || "http://localhost:3001";
    return [{ source: "/api/:path*", destination: `${target}/api/:path*` }];
  },
};

export default nextConfig;
