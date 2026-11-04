// Local-only website host used by the real API/browser regression suite.
import { createServer, request as proxyRequest } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";

const root = resolve("apps/website");
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "application/javascript",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".txt": "text/plain",
  ".xml": "application/xml",
};
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1:3433");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; base-uri 'self'; object-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; form-action 'none'",
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (url.pathname.startsWith("/api/")) {
    const upstream = proxyRequest(
      `http://127.0.0.1:3431${req.url}`,
      { method: req.method, headers: req.headers },
      (response) => {
        res.writeHead(response.statusCode, response.headers);
        response.pipe(res);
      },
    );
    upstream.on("error", () => {
      if (!res.headersSent) res.writeHead(502);
      res.end("API unavailable");
    });
    req.pipe(upstream);
    return;
  }
  try {
    const name = decodeURIComponent(url.pathname);
    if (
      name.split("/").some((p) => p.startsWith(".")) ||
      !["GET", "HEAD"].includes(req.method)
    )
      throw new Error("invalid");
    let file = resolve(root, "." + (name === "/" ? "/index.html" : name));
    if (!file.startsWith(root + sep) || !types[extname(file)])
      throw new Error("invalid");
    if (!(await stat(file)).isFile()) throw new Error("invalid");
    const data = await readFile(file);
    res.writeHead(200, {
      "Content-Type": types[extname(file)],
      "Cache-Control": "no-store",
    });
    res.end(req.method === "HEAD" ? undefined : data);
  } catch {
    res.writeHead(404);
    res.end("Not found");
  }
});
server.listen(3433, "127.0.0.1");
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => server.close(() => process.exit(0)));
