const SESSION_KEY = "lumio.website.session";
let refreshState = null;
let sessionGeneration = 0;
export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.status = status;
  }
}
export function session() {
  try {
    const value = JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
    return value &&
      typeof value.accessToken === "string" &&
      typeof value.refreshToken === "string"
      ? value
      : null;
  } catch {
    return null;
  }
}
function storeSession(value) {
  if (
    !value ||
    typeof value.accessToken !== "string" ||
    typeof value.refreshToken !== "string"
  )
    throw new ApiError("登录响应不完整，请重试。");
  try {
    sessionStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        accessToken: value.accessToken,
        refreshToken: value.refreshToken,
      }),
    );
  } catch {
    throw new ApiError(
      "浏览器无法保存当前会话，请允许本站使用会话存储后重试。",
    );
  }
}
export function saveSession(value) {
  storeSession(value);
  sessionGeneration++;
}
export function clearSession() {
  sessionGeneration++;
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* A blocked store contains no usable session. */
  }
}
async function send(path, { method = "GET", body, token } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch("/api" + path, {
      method,
      credentials: "omit",
      cache: "no-store",
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      const raw = result?.message;
      const message = Array.isArray(raw)
        ? raw.join("；")
        : typeof raw === "string"
          ? raw
          : "";
      throw new ApiError(
        response.status === 429
          ? "操作较频繁，请稍后再试。"
          : message || "服务暂时不可用，请稍后重试。",
        response.status,
      );
    }
    if (result === null)
      throw new ApiError("服务响应异常，请稍后重试。", response.status);
    return result;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(
      error.name === "AbortError"
        ? "请求超时，请检查网络后重试。"
        : "网络连接失败，请检查网络后重试。",
    );
  } finally {
    clearTimeout(timer);
  }
}
function staleSession() {
  return new ApiError("登录会话已切换，请在当前账号下重新操作。", 401);
}
function assertGeneration(expected) {
  if (expected !== sessionGeneration) throw staleSession();
}
function expire(expected) {
  // A stale request must never revoke a newer login.
  if (expected !== sessionGeneration) return staleSession();
  clearSession();
  window.dispatchEvent(new Event("lumio:session-expired"));
  return new ApiError("登录已失效，请重新登录。", 401);
}
async function refresh(expected) {
  assertGeneration(expected);
  if (!refreshState || refreshState.generation !== expected) {
    const state = { generation: expected, promise: null };
    state.promise = (async () => {
      try {
        const current = session();
        if (!current) throw new ApiError("登录已失效", 401);
        const pair = await send("/auth/refresh", {
          method: "POST",
          body: { refreshToken: current.refreshToken },
        });
        assertGeneration(expected);
        if (session()?.refreshToken !== current.refreshToken)
          throw staleSession();
        // Rotation belongs to the same login; only an explicit login/logout changes generation.
        storeSession(pair);
      } catch (error) {
        if (expected !== sessionGeneration) throw staleSession();
        throw expire(expected);
      }
    })().finally(() => {
      if (refreshState === state) refreshState = null;
    });
    refreshState = state;
  }
  await refreshState.promise;
}
export async function api(path, { auth = false, ...options } = {}) {
  const expected = sessionGeneration;
  const initial = auth ? session() : null;
  if (auth && !initial) throw expire(expected);
  try {
    const result = await send(path, {
      ...options,
      token: initial?.accessToken,
    });
    if (auth) assertGeneration(expected);
    return result;
  } catch (error) {
    if (!auth) throw error;
    assertGeneration(expected);
    if (error.status !== 401) throw error;
    // Another request may already have rotated this login while this 401 was in flight.
    if (session()?.accessToken === initial.accessToken) await refresh(expected);
    assertGeneration(expected);
    const rotated = session();
    if (!rotated) throw expire(expected);
    try {
      const result = await send(path, {
        ...options,
        token: rotated.accessToken,
      });
      assertGeneration(expected);
      return result;
    } catch (retryError) {
      assertGeneration(expected);
      if (retryError.status === 401) throw expire(expected);
      throw retryError;
    }
  }
}
export function node(tag, text, className) {
  const result = document.createElement(tag);
  if (text !== undefined && text !== null) result.textContent = String(text);
  if (className) result.className = className;
  return result;
}
export function link(text, href, className) {
  const result = node("a", text, className);
  result.href = href;
  return result;
}
export const kindLabel = (kind) =>
  kind === "merchant" ? "商家信息" : "画师介绍";
export const dateLabel = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : new Intl.DateTimeFormat("zh-CN", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(date);
};
export const coverPath = (style) =>
  ({
    tide: "/assets/tidal-study.svg",
    moon: "/assets/night-study.svg",
    bloom: "/assets/petal-study.svg",
  })[style] || "/assets/tidal-study.svg";
export function statePanel(title, description, action) {
  const panel = node("div", undefined, "state-panel");
  panel.append(node("h3", title), node("p", description));
  if (action) panel.append(action);
  return panel;
}
export function retryButton(callback) {
  const button = node("button", "重新加载", "button secondary");
  button.type = "button";
  button.addEventListener("click", callback);
  return button;
}
export function publisherContact(item, className = "publisher-contact") {
  const contact = node("div", undefined, className);
  const name = node("p", undefined, "publisher-name");
  name.append(
    node("span", "发布人："),
    node("strong", item.publisherName || "未提供"),
  );
  const phone = node("p", undefined, "publisher-phone");
  phone.append(node("span", "联系电话："));
  if (item.publisherPhone) {
    const digits = String(item.publisherPhone).replace(/\D/g, "");
    const dial =
      (String(item.publisherPhone).startsWith("+") ? "+" : "") + digits;
    if (digits) phone.append(link(item.publisherPhone, "tel:" + dial));
    else phone.append(document.createTextNode(item.publisherPhone));
  } else phone.append(document.createTextNode("未提供"));
  contact.append(name, phone);
  return contact;
}
export function publicationCard(item) {
  const article = node("article", undefined, "publication-card");
  const href = "/publication.html?id=" + encodeURIComponent(item.id);
  const art = link("", href, "publication-art");
  art.setAttribute("aria-label", "查看：" + item.title);
  const image = node("img");
  image.src = coverPath(item.coverStyle);
  image.alt = "";
  image.width = 600;
  image.height = 760;
  image.loading = "lazy";
  art.append(image, node("span", "品牌概念封面", "art-note"));
  const meta = node("div", undefined, "card-meta");
  meta.append(
    node("span", kindLabel(item.kind)),
    node("span", item.city || ""),
  );
  const heading = node("h3");
  heading.append(link(item.title, href));
  const foot = node("div", undefined, "card-footer");
  foot.append(node("strong", item.displayName), node("span", "查看介绍 ↗"));
  if (item.isDemo)
    article.append(node("p", "演示内容 · 非真实商家/画师", "demo-badge"));
  article.append(
    art,
    meta,
    heading,
    node("p", item.summary, "card-summary"),
    publisherContact(item),
    foot,
  );
  return article;
}
