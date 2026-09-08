import { pathToFileURL } from "node:url";

export async function verifyAdminDeployment(base, revision) {
  if (!/^[a-f0-9]{40}$/.test(revision)) throw new Error("必须指定完整提交号");
  const origin = new URL(base);
  if (
    !["http:", "https:"].includes(origin.protocol) ||
    origin.username ||
    origin.password
  )
    throw new Error("后台验证地址不合法");
  const get = async (path, status = 200) => {
    const response = await fetch(new URL(path, origin), {
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (response.status !== status) throw new Error(`${path} 状态异常`);
    return response;
  };
  const own = await get("/health");
  const health = await own.json();
  if (
    health.status !== "ok" ||
    health.service !== "lumio-admin" ||
    health.revision !== revision
  )
    throw new Error("后台发布版本不一致");
  if (!own.headers.get("cache-control")?.includes("no-store"))
    throw new Error("版本接口不应缓存");
  const login = await get("/login");
  if (!login.headers.get("content-type")?.includes("text/html"))
    throw new Error("登录页类型错误");
  const html = await login.text();
  if (!html.includes("登录运营后台")) throw new Error("登录页内容不完整");
  const assets = [
    ...new Set(
      [
        ...html.matchAll(
          /(?:src|href)="(\/_next\/static\/[^"?#]+\.(?:js|css))(?:\?[^"#]*)?"/g,
        ),
      ].map((match) => match[1]),
    ),
  ];
  if (
    !assets.some((asset) => asset.endsWith(".js")) ||
    !assets.some((asset) => asset.endsWith(".css"))
  )
    throw new Error("登录页静态资源缺失");
  for (const asset of assets) {
    const response = await get(asset);
    const type = response.headers.get("content-type") || "";
    if (
      !(asset.endsWith(".css")
        ? type.includes("text/css")
        : /(?:application|text)\/javascript/.test(type))
    )
      throw new Error("静态资源类型错误");
    if (!(await response.arrayBuffer()).byteLength)
      throw new Error("静态资源为空");
  }
  const api = await (await get("/api/health")).json();
  if (api.status !== "ok" || api.db !== "up")
    throw new Error("后台 API 代理或数据库不可用");
  await get("/api/admin/auth/me", 401);
  return { revision, assets: assets.length };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  verifyAdminDeployment(
    process.env.ADMIN_VERIFY_URL || "http://127.0.0.1:3002",
    process.argv[2] || "",
  )
    .then((result) =>
      console.log(
        `后台发布验证通过：${result.revision}，${result.assets} 个静态资源，API 代理与未登录保护正常`,
      ),
    )
    .catch((error) => {
      console.error(`后台发布验证失败：${error.message}`);
      process.exitCode = 1;
    });
}
