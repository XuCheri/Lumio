/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // 后台调用后端 api;开发期可用 rewrites 代理到本地 NestJS
  async rewrites() {
    const target = process.env.API_ORIGIN || "http://localhost:3001";
    return [{ source: "/api/:path*", destination: `${target}/api/:path*` }];
  },
};

export default nextConfig;
