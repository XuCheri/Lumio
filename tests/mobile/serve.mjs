import { createServer, request } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";

// 仅测试使用：与 Nginx 一样提供导出的 H5 页面及同源 /api 代理。
const root = resolve("apps/mobile/dist");
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".woff2": "font/woff2",
};
const server = createServer(async (req, res) => {
  if (req.url?.startsWith("/api/")) {
    const proxy = request(
      {
        hostname: "127.0.0.1",
        port: 3411,
        path: req.url,
        method: req.method,
        headers: req.headers,
      },
      (response) => {
        res.writeHead(response.statusCode ?? 502, response.headers);
        response.pipe(res);
      },
    );
    proxy.on("error", () => {
      res.writeHead(502);
      res.end("Test API unavailable");
    });
    req.pipe(proxy);
    return;
  }
  try {
    const pathname = decodeURIComponent(
      new URL(req.url ?? "/", "http://localhost").pathname,
    );
    let file = resolve(root, `.${pathname}`);
    if (file !== root && !file.startsWith(`${root}${sep}`)) {
      res.writeHead(403);
      res.end();
      return;
    }
    if (file === root || pathname.endsWith("/"))
      file = resolve(file, "index.html");
    else if (!extname(file)) file += ".html";
    const body = await readFile(file);
    res.writeHead(200, {
      "Content-Type": types[extname(file)] ?? "application/octet-stream",
    });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end("Not found");
  }
});
server.listen(3422, "127.0.0.1");
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => {
    server.closeAllConnections();
    server.close(() => process.exit(0));
  });
