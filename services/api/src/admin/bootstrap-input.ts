import { AdminLoginInput } from "@lumio/shared";

/** 通过管道接收凭证，避免把初始化密码放进命令参数或部署日志。 */
export async function readBootstrapInput(
  source: AsyncIterable<Buffer | string>,
) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of source) {
    const bytes = Buffer.from(chunk);
    size += bytes.length;
    if (size > 4096) throw new Error("初始化输入过大");
    chunks.push(bytes);
  }
  const value: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("初始化输入格式错误");
  const data = value as Record<string, unknown>;
  if (
    Object.keys(data).some(
      (key) => !["username", "password", "displayName"].includes(key),
    )
  )
    throw new Error("初始化输入包含未知字段");
  if (data.displayName !== undefined && typeof data.displayName !== "string")
    throw new Error("初始化显示名称格式错误");
  const displayName =
    (data.displayName as string | undefined)?.trim() || "平台所有者";
  if (displayName.length > 64) throw new Error("显示名称不能超过 64 个字符");
  return {
    input: AdminLoginInput.parse({
      username: data.username,
      password: data.password,
    }),
    displayName,
  };
}
