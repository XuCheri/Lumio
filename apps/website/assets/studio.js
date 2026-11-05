import {
  api,
  session,
  saveSession,
  clearSession,
  node,
  link,
  kindLabel,
  dateLabel,
  statePanel,
  retryButton,
} from "./api.js";
const $ = (selector) => document.querySelector(selector);
const authForm = $("#auth-form");
const publicationForm = $("#publication-form");
const statusNames = {
  draft: "草稿",
  pending: "待审核",
  approved: "已审核·待付款",
  published: "已发布",
  rejected: "已退回",
  withdrawn: "已撤回",
};
let mode = "password";
let current = null;
let newDraftId = null;
let dirty = false;
let mutationBusy = false;
let minePage = 1;
let mineRequest = 0;
let editorRequest = 0;
let workspaceEpoch = 0;
let otpUntil = 0;
let otpTimer;
function setMutationBusy(busy) {
  mutationBusy = busy;
  document
    .querySelectorAll(
      "#new-publication, #close-editor, #auth-submit, [data-auth-mode], #mine-list button, #publication-form button, #payment-panel button, #payment-panel input, #payment-orders-panel button",
    )
    .forEach((button) => {
      button.disabled = busy;
    });
  $("#auth-form-fields").disabled = busy;
  tickOtp();
}
function message(text, error = false) {
  const panel = $("#studio-message");
  panel.textContent = text;
  panel.className = error ? "notice error" : "notice";
  panel.hidden = !text;
}
function showAuth() {
  workspaceEpoch++;
  mineRequest++;
  editorRequest++;
  current = null;
  dirty = false;
  $("#auth-panel").hidden = false;
  $("#workspace-panel").hidden = true;
  $("#editor-panel").hidden = true;
  $("#mine-list").replaceChildren();
  publicationForm.reset();
  paymentRequest++;
  paymentContext = null;
  $("#payment-panel").hidden = true;
  $("#payment-content").replaceChildren();
  $("#payment-orders-list").replaceChildren();
}
window.addEventListener("lumio:session-expired", () => {
  showAuth();
  message("登录已失效，请重新登录。未保存的内容不会自动提交。", true);
});
window.addEventListener("beforeunload", (event) => {
  if (dirty) {
    event.preventDefault();
    event.returnValue = "";
  }
});
function setMode(next) {
  if (mutationBusy) return;
  mode = next;
  document
    .querySelectorAll("[data-auth-mode]")
    .forEach((button) =>
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.authMode === mode),
      ),
    );
  $("#auth-code-field").hidden = mode === "password";
  $("#auth-password-field").hidden = mode === "otp";
  $("#auth-nickname-field").hidden = mode !== "register";
  $("#auth-code").required = mode !== "password";
  $("#auth-code").disabled = mode === "password";
  $("#auth-password").required = mode !== "otp";
  $("#auth-password").disabled = mode === "otp";
  $("#auth-password").autocomplete =
    mode === "register" ? "new-password" : "current-password";
  $("#auth-code").value = "";
  $("#auth-password").value = "";
  $("#auth-submit").textContent = mode === "register" ? "注册并登录" : "登录";
  message("");
}
document
  .querySelectorAll("[data-auth-mode]")
  .forEach((button) =>
    button.addEventListener("click", () => setMode(button.dataset.authMode)),
  );
function tickOtp() {
  const seconds = Math.max(0, Math.ceil((otpUntil - Date.now()) / 1000));
  $("#send-code").textContent = seconds ? seconds + " 秒后重试" : "获取验证码";
  $("#send-code").disabled = seconds > 0 || mutationBusy;
  if (!seconds && otpTimer) {
    clearInterval(otpTimer);
    otpTimer = null;
  }
}
$("#send-code").addEventListener("click", async () => {
  if (mutationBusy || Date.now() < otpUntil) return;
  if (!$("#auth-phone").reportValidity()) return;
  if (!$("#auth-consent").checked) {
    message("请先阅读并同意《用户协议》、《服务条款》与《隐私协议》。", true);
    $("#auth-consent").focus();
    return;
  }
  setMutationBusy(true);
  try {
    await api("/auth/otp/send", {
      method: "POST",
      body: {
        phone: $("#auth-phone").value.trim(),
        scene: mode === "register" ? "register" : "login",
      },
    });
    otpUntil = Date.now() + 60000;
    message("验证码已发送，请在当前页面填写。");
    clearInterval(otpTimer);
    otpTimer = setInterval(tickOtp, 1000);
  } catch (error) {
    message(error.message, true);
  } finally {
    setMutationBusy(false);
    tickOtp();
  }
});
authForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (mutationBusy || !authForm.reportValidity()) return;
  setMutationBusy(true);
  message("正在验证账号…");
  const phone = $("#auth-phone").value.trim();
  const password = $("#auth-password").value;
  const code = $("#auth-code").value.trim();
  const path =
    mode === "register"
      ? "/auth/register"
      : mode === "otp"
        ? "/auth/otp/login"
        : "/auth/login";
  const body =
    mode === "register"
      ? {
          phone,
          password,
          code,
          ...($("#auth-nickname").value.trim()
            ? { nickname: $("#auth-nickname").value.trim() }
            : {}),
        }
      : mode === "otp"
        ? { phone, code }
        : { phone, password };
  try {
    const result = await api(path, { method: "POST", body });
    saveSession(result);
    $("#auth-password").value = "";
    $("#auth-code").value = "";
    showWorkspace(result.user);
    message("已登录。可以创建介绍，或继续编辑已保存的内容。");
    await loadMine();
  } catch (error) {
    message(error.message, true);
  } finally {
    setMutationBusy(false);
  }
});
function showWorkspace(user) {
  workspaceEpoch++;
  $("#auth-panel").hidden = true;
  $("#workspace-panel").hidden = false;
  $("#account-label").textContent = user?.nickname
    ? "你好，" + user.nickname
    : "已登录光与水账号";
  minePage = 1;
  loadPaymentOrders();
  resumePaymentReturn();
}
$("#logout").addEventListener("click", async () => {
  if (dirty && !window.confirm("还有未保存的修改，确认退出登录？")) return;
  const token = session()?.refreshToken;
  clearSession();
  showAuth();
  message("已退出当前页面登录。");
  if (token) {
    try {
      await api("/auth/logout", {
        method: "POST",
        body: { refreshToken: token },
      });
    } catch {
      message(
        "本页登录凭据已清除。服务端会话撤销暂未确认，如需帮助请联系支持。",
        true,
      );
    }
  }
});
function itemButton(text, callback, style = "secondary") {
  const button = node("button", text, "button " + style);
  button.type = "button";
  button.disabled = mutationBusy;
  button.addEventListener("click", callback);
  return button;
}
function mineCard(item) {
  const card = node("article", undefined, "mine-card");
  const body = node("div");
  const status = node("div", undefined, "status-line");
  status.append(
    node(
      "span",
      statusNames[item.status] || item.status,
      "badge " + item.status,
    ),
    node("span", kindLabel(item.kind) + " · 版本 " + item.revision),
  );
  body.append(
    status,
    node("h3", item.title),
    node("p", item.displayName + " · 更新于 " + dateLabel(item.updatedAt)),
  );
  if (item.reason)
    body.append(node("p", "审核意见：" + item.reason, "review-reason"));
  const actions = node("div", undefined, "actions");
  actions.append(itemButton("编辑", () => openEditor(item.id)));
  if (!["pending", "published", "approved"].includes(item.status))
    actions.append(
      itemButton("提交审核", () => changeStatus(item, "submit"), "primary"),
    );
  if (item.status === "approved")
    actions.append(
      itemButton("付款发布", () => openPayment(item.id), "primary"),
    );
  if (item.status !== "withdrawn")
    actions.append(itemButton("撤回", () => changeStatus(item, "withdraw")));
  if (item.status === "published")
    actions.append(
      link(
        "查看公开页 ↗",
        "/publication.html?id=" + encodeURIComponent(item.id),
        "button secondary",
      ),
    );
  card.append(body, actions);
  return card;
}
async function loadMine() {
  if (!session()) return;
  const request = ++mineRequest;
  const container = $("#mine-list");
  container.setAttribute("aria-busy", "true");
  container.replaceChildren(node("p", "正在加载我的发布…", "state-message"));
  $("#mine-pagination").hidden = true;
  const query = new URLSearchParams({ page: String(minePage), pageSize: "12" });
  if ($("#mine-status").value) query.set("status", $("#mine-status").value);
  try {
    const data = await api("/website/me/publications?" + query, { auth: true });
    if (request !== mineRequest) return;
    if (minePage > 1 && !data.items.length) {
      minePage--;
      return loadMine();
    }
    container.replaceChildren(
      ...(data.items.length
        ? data.items.map(mineCard)
        : [
            statePanel(
              "这里，等待你的第一份介绍。",
              $("#mine-status").value
                ? "当前状态下还没有信息，可以切换筛选条件。"
                : "从创作风格、服务方向或合作意向开始，写下你想让大家认识的内容。",
              itemButton("新建介绍", () => openEditor(), "primary"),
            ),
          ]),
    );
    const pages = Math.max(1, Math.ceil(data.total / 12));
    $("#mine-pagination").hidden = pages <= 1;
    $("#mine-page").textContent = minePage + " / " + pages;
    $("#mine-prev").disabled = minePage <= 1;
    $("#mine-next").disabled = minePage >= pages;
  } catch (error) {
    if (request === mineRequest && error.status !== 401)
      container.replaceChildren(
        statePanel(
          "暂时无法加载我的发布",
          error.message,
          retryButton(loadMine),
        ),
      );
  } finally {
    if (request === mineRequest) container.setAttribute("aria-busy", "false");
  }
}
$("#mine-filters").addEventListener("submit", (event) => {
  event.preventDefault();
  minePage = 1;
  loadMine();
});
$("#mine-prev").addEventListener("click", () => {
  if (minePage > 1) {
    minePage--;
    loadMine();
  }
});
$("#mine-next").addEventListener("click", () => {
  minePage++;
  loadMine();
});
const editableFields = [
  "kind",
  "displayName",
  "title",
  "summary",
  "body",
  "city",
  "contactText",
  "publisherName",
  "publisherPhone",
  "coverStyle",
];
function newId() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return (
    hex.slice(0, 8) +
    "-" +
    hex.slice(8, 12) +
    "-" +
    hex.slice(12, 16) +
    "-" +
    hex.slice(16, 20) +
    "-" +
    hex.slice(20)
  );
}
function fillEditor(item) {
  current = item;
  newDraftId = item ? null : newId();
  publicationForm.reset();
  if (item)
    editableFields.forEach((key) => {
      publicationForm.elements[key].value = item[key] || "";
    });
  $("#editor-heading").textContent = item ? "编辑介绍" : "新建介绍";
  $("#editor-state").textContent = item
    ? "当前状态：" +
      (statusNames[item.status] || item.status) +
      " · 版本 " +
      item.revision +
      (item.reason ? "。审核意见：" + item.reason : "") +
      (["published", "pending"].includes(item.status)
        ? "。保存修改会使原版本下架或退出审核，新版本需重新提交。"
        : "")
    : "草稿不会公开展示；保存并提交后进入审核。首次审核通过后按公示价格付款，核验成功后公开；同一条信息修改重审不重复收费。";
  $("#editor-panel").hidden = false;
  dirty = false;
}
function lockEditor() {
  const controls = Array.from(publicationForm.elements).map((control) => ({
    control,
    disabled: control.disabled,
  }));
  controls.forEach(({ control }) => {
    control.disabled = true;
  });
  return () =>
    controls.forEach(({ control, disabled }) => {
      control.disabled = disabled;
    });
}
async function openEditor(id) {
  if (mutationBusy) return;
  if (dirty && !window.confirm("还有未保存的修改，确认放弃并切换？")) return;
  const request = ++editorRequest;
  let opened = false;
  setMutationBusy(true);
  const unlock = lockEditor();
  try {
    const item = id
      ? await api("/website/me/publications/" + encodeURIComponent(id), {
          auth: true,
        })
      : null;
    if (request !== editorRequest) return;
    fillEditor(item);
    $("#editor-panel").scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
      block: "start",
    });
    opened = true;
    message("");
  } catch (error) {
    message(error.message, true);
  } finally {
    unlock();
    setMutationBusy(false);
    if (opened && request === editorRequest)
      $("#publication-name").focus({ preventScroll: true });
  }
}
$("#new-publication").addEventListener("click", () => openEditor());
$("#close-editor").addEventListener("click", () => {
  if (
    mutationBusy ||
    (dirty && !window.confirm("还有未保存的修改，确认关闭编辑？"))
  )
    return;
  editorRequest++;
  dirty = false;
  current = null;
  $("#editor-panel").hidden = true;
  publicationForm.reset();
});
publicationForm.addEventListener("input", () => {
  dirty = true;
});
publicationForm.addEventListener("change", () => {
  dirty = true;
});
function errorMessage(error) {
  if (error.status === 0)
    return (
      error.message +
      " 请求结果未确认，请先查看我的发布中的最新状态，再决定是否重试。"
    );
  return error.status === 409
    ? "内容已在其他页面或审核流程中更新。请关闭编辑后重新打开，核对最新状态再操作；本次修改未覆盖服务端版本。"
    : error.message;
}
async function changeStatus(item, action) {
  if (mutationBusy) return;
  if (
    action === "withdraw" &&
    !window.confirm(
      "确认撤回这份信息？公开展示或当前审核会停止，你之后仍可编辑并重新提交。",
    )
  )
    return;
  if (dirty && current?.id === item.id) {
    message("这份信息还有未保存的修改，请先保存或关闭编辑后操作。", true);
    return;
  }
  if (action === "submit") {
    if (!item.publisherName || !item.publisherPhone) {
      await openEditor(item.id);
      message(
        "请填写可以公开的发布人姓名和电话，确认公开范围后再提交审核。",
        true,
      );
      return;
    }
    if (
      !window.confirm(
        "审核和付款核验通过后，所有访客无需登录即可查看这份信息、发布人姓名（" +
          item.publisherName +
          "）和电话（" +
          item.publisherPhone +
          "）。确认你有权公开这些资料并提交审核？",
      )
    )
      return;
  }
  const epoch = workspaceEpoch;
  setMutationBusy(true);
  const unlock = current?.id === item.id ? lockEditor() : () => {};
  try {
    const result = await api(
      "/website/me/publications/" + encodeURIComponent(item.id) + "/" + action,
      {
        auth: true,
        method: "POST",
        body: {
          revision: item.revision,
          ...(action === "submit" ? { publicContactConsent: true } : {}),
        },
      },
    );
    if (epoch !== workspaceEpoch) return;
    if (current?.id === item.id) fillEditor(result);
    message(
      action === "submit"
        ? "已提交审核。审核通过前不会在公开目录展示。"
        : "信息已撤回，公开目录不再展示。",
    );
    await loadMine();
  } catch (error) {
    if (epoch === workspaceEpoch) {
      message(errorMessage(error), true);
      await loadMine();
    }
  } finally {
    unlock();
    setMutationBusy(false);
  }
}
publicationForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (mutationBusy || !publicationForm.reportValidity()) return;
  const submit = event.submitter?.value === "submit";
  const contactConsent = $("#publication-consent").checked;
  if (
    submit &&
    (!publicationForm.elements.publisherName.value.trim() ||
      !publicationForm.elements.publisherPhone.value.trim())
  ) {
    message("提交审核前，请填写可公开的发布人姓名和联系电话。", true);
    (!publicationForm.elements.publisherName.value.trim()
      ? publicationForm.elements.publisherName
      : publicationForm.elements.publisherPhone
    ).focus();
    return;
  }
  if (submit && !contactConsent) {
    message(
      "请确认你有权公开发布人姓名、电话和信息，并勾选公开确认后再提交审核。",
      true,
    );
    $("#publication-consent").focus();
    return;
  }
  if (
    current &&
    ["published", "pending"].includes(current.status) &&
    !window.confirm(
      "保存后原版本将立即下架或退出审核，新内容需重新审核。确认继续？",
    )
  )
    return;
  const body = Object.fromEntries(
    editableFields.map((key) => [
      key,
      publicationForm.elements[key].value.trim(),
    ]),
  );
  if (current) body.revision = current.revision;
  else body.id = newDraftId;
  const epoch = workspaceEpoch;
  setMutationBusy(true);
  const unlock = lockEditor();
  let saved = false;
  try {
    const result = await api(
      "/website/me/publications" +
        (current ? "/" + encodeURIComponent(current.id) : ""),
      { auth: true, method: current ? "PATCH" : "POST", body },
    );
    if (epoch !== workspaceEpoch) return;
    saved = true;
    fillEditor(result);
    if (submit) {
      const submitted = await api(
        "/website/me/publications/" + encodeURIComponent(result.id) + "/submit",
        {
          auth: true,
          method: "POST",
          body: { revision: result.revision, publicContactConsent: true },
        },
      );
      if (epoch !== workspaceEpoch) return;
      fillEditor(submitted);
    }
    message(
      submit
        ? "已保存并提交审核。审核结果将在我的发布中显示。"
        : "草稿已保存，尚未公开展示。确认内容后可以提交审核。",
    );
    minePage = 1;
    await loadMine();
  } catch (error) {
    if (epoch === workspaceEpoch) {
      message(
        (saved ? "保存已确认，提交审核结果请以最新列表状态为准。" : "") +
          errorMessage(error),
        true,
      );
      await loadMine();
    }
  } finally {
    unlock();
    setMutationBusy(false);
  }
});
// Payment amounts and completion always come from the authenticated server.
let paymentContext = null;
let paymentRequest = 0;
let ordersRequest = 0;
let ordersCursor = null;
let paymentReturnHandled = false;
const paymentIntents = new Map();
const money = (fen) =>
  Number.isSafeInteger(fen) && fen > 0
    ? new Intl.NumberFormat("zh-CN", {
        style: "currency",
        currency: "CNY",
      }).format(fen / 100)
    : null;
const orderNames = {
  pending: "等待付款／核验",
  paid: "付款已确认",
  closed: "订单已关闭",
  paid_review_required: "付款已确认·资料需重新审核",
};
async function loadPublicationPricing() {
  const target = $("#publication-fee-status");
  try {
    const data = await api("/website/payments/config");
    const price = money(data.priceFen);
    target.textContent =
      "有偿信息发布" +
      (price ? " · " + price + "／条。" : "，价格正在配置。") +
      "先审核后付款，支付核验后公开；同一条信息修改重审不重复收费。" +
      (data.enabled
        ? "公开姓名、电话和全文免费浏览。"
        : "收款尚未开放。" + (data.message || "支付通道正在配置中。"));
  } catch {
    target.textContent =
      "有偿信息发布：先审核后付款，核验后公开。价格和支付通道暂未确认，收款尚未开放；公开信息免费浏览。";
  }
}
function orderDetails(order) {
  const box = node("div", undefined, "payment-order-detail");
  box.append(
    node("p", "订单号：" + order.id),
    node("p", "本次金额：" + (money(order.amountFen) || "金额异常")),
    node("p", "状态：" + (orderNames[order.status] || "等待核验")),
    node("p", "支付截止：" + new Date(order.expiresAt).toLocaleString("zh-CN")),
  );
  return box;
}
function checkoutLink(value, amountFen) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("支付宝支付地址无效，请稍后重试。");
  }
  if (
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    !["openapi.alipay.com", "openapi-sandbox.dl.alipaydev.com"].includes(
      url.hostname,
    ) ||
    url.pathname !== "/gateway.do"
  ) {
    throw new Error("支付宝支付地址未通过安全检查，请联系平台处理。");
  }
  const result = link(
    "前往支付宝支付 " + money(amountFen) + " ↗",
    url.href,
    "button primary",
  );
  result.target = "_blank";
  result.rel = "noopener noreferrer";
  return result;
}
function forgetClosedPaymentIntent(order) {
  if (order?.status !== "closed") return;
  const key =
    order.publicationId +
    ":" +
    order.publicationRevision +
    ":" +
    order.terminal;
  // An old closed-order response must not erase a newer request for this revision.
  if (paymentIntents.get(key) === order.requestId) paymentIntents.delete(key);
  try {
    const storageKey = "lumio.website.payment." + key;
    if (sessionStorage.getItem(storageKey) === order.requestId)
      sessionStorage.removeItem(storageKey);
  } catch {
    /* The server-confirmed state still governs the in-memory intent. */
  }
}
function intentFor(publicationId, revision, terminal, existing) {
  forgetClosedPaymentIntent(existing);
  if (existing?.status === "pending")
    return {
      requestId: existing.requestId,
      revision: existing.publicationRevision,
      terminal: existing.terminal,
    };
  const key = publicationId + ":" + revision + ":" + terminal;
  let id = paymentIntents.get(key);
  if (!id) {
    try {
      id = sessionStorage.getItem("lumio.website.payment." + key);
    } catch {
      /* in-memory id still prevents a duplicate click */
    }
  }
  if (!id || !/^[a-f0-9-]{36}$/i.test(id)) {
    id = newId();
    try {
      sessionStorage.setItem("lumio.website.payment." + key, id);
    } catch {
      /* current tab keeps the same request id */
    }
  }
  paymentIntents.set(key, id);
  return { requestId: id, revision, terminal };
}
async function syncPaymentOrder(order, action = "reconcile") {
  if (mutationBusy) return;
  const epoch = workspaceEpoch;
  setMutationBusy(true);
  message(
    action === "cancel"
      ? "正在确认订单能否取消…"
      : "正在向支付渠道核验，请稍候…",
  );
  try {
    const result = await api(
      "/website/me/publication-payments/" +
        encodeURIComponent(order.id) +
        "/" +
        action,
      { auth: true, method: "POST", body: {} },
    );
    if (epoch !== workspaceEpoch) return;
    forgetClosedPaymentIntent(result.order);
    message(
      result.message ||
        (result.order.status === "paid"
          ? "服务端已确认付款。公开状态请以我的发布为准。"
          : result.order.status === "paid_review_required"
            ? "付款已确认，资料需要重新审核，免重复收费。"
            : result.order.status === "closed"
              ? "订单已关闭。"
              : "尚未确认付款，请稍后再次查询。"),
    );
    await loadMine();
    await loadPaymentOrders();
    if (paymentContext?.publicationId === order.publicationId)
      await openPayment(order.publicationId, true);
  } catch (error) {
    if (epoch === workspaceEpoch) message(errorMessage(error), true);
  } finally {
    setMutationBusy(false);
  }
}
async function openPayment(publicationId, force = false) {
  if (mutationBusy && !force) return;
  const epoch = workspaceEpoch;
  const ticket = ++paymentRequest;
  paymentContext = { publicationId };
  const panel = $("#payment-panel");
  panel.hidden = false;
  $("#payment-content").replaceChildren(node("p", "正在读取发布服务与订单…"));
  try {
    const [state, publication] = await Promise.all([
      api(
        "/website/me/publications/" +
          encodeURIComponent(publicationId) +
          "/payment",
        { auth: true },
      ),
      api("/website/me/publications/" + encodeURIComponent(publicationId), {
        auth: true,
      }),
    ]);
    if (epoch !== workspaceEpoch || ticket !== paymentRequest) return;
    renderPayment(publication, state);
    panel.scrollIntoView({ behavior: "auto", block: "start" });
  } catch (error) {
    if (epoch === workspaceEpoch && ticket === paymentRequest)
      $("#payment-content").replaceChildren(
        statePanel(
          "暂时无法读取付款信息",
          error.message,
          retryButton(() => openPayment(publicationId)),
        ),
      );
  }
}
function renderPayment(publication, state) {
  const content = $("#payment-content");
  content.replaceChildren(
    node("h3", publication.title),
    node("p", "有偿信息发布 · 同一条信息仅收费一次，编辑重新审核不重复收费。"),
  );
  if (state.order) content.append(orderDetails(state.order));
  forgetClosedPaymentIntent(state.order);
  if (state.waived) {
    content.append(
      node(
        "p",
        "平台已记录本条资料的发布费用减免，无需付款。这是费用豁免记录，不是支付宝付款。" +
          (publication.status === "published"
            ? "这份信息已公开。"
            : "修改或撤回后仍需重新提交审核。"),
        "notice",
      ),
    );
    return;
  }
  if (state.paid) {
    content.append(
      node(
        "p",
        publication.status === "published"
          ? "付款许可已确认，这份信息已公开。"
          : "付款许可已确认。资料修改或撤回后需要重新提交审核，不会重复收费。",
        "notice",
      ),
    );
    return;
  }
  const activeOrder = state.order?.status === "pending" ? state.order : null;
  if (activeOrder) {
    const actions = node("div", undefined, "actions");
    actions.append(
      itemButton("查询付款结果", () => syncPaymentOrder(activeOrder)),
      itemButton("取消未付款订单", () =>
        syncPaymentOrder(activeOrder, "cancel"),
      ),
    );
    content.append(actions);
  }
  const amount = activeOrder?.amountFen ?? state.priceFen;
  if (!state.enabled || !money(amount)) {
    content.append(
      node(
        "p",
        "收款尚未开放。" +
          (state.message || "价格或支付宝通道正在配置，暂不收款。"),
        "notice subtle",
      ),
    );
    return;
  }
  if (publication.status !== "approved") {
    content.append(
      node(
        "p",
        "这份信息尚不处于已审核待付款状态，请先完成审核或核对最新状态。",
        "notice subtle",
      ),
    );
    return;
  }
  if (activeOrder && new Date(activeOrder.expiresAt).getTime() <= Date.now()) {
    content.append(
      node(
        "p",
        "原支付链接已到期。请先查询或取消订单，待支付渠道确认后再继续。",
        "notice subtle",
      ),
    );
    return;
  }
  content.append(
    node(
      "p",
      "本次发布费用 " + money(amount) + "／条，审核已通过，付款经核验后公开。",
      "payment-price",
    ),
  );
  const explain = node("p", undefined, "small");
  explain.append(
    document.createTextNode(
      "收款服务主体：光栖水野（河北）文化传媒有限公司。付款与服务规则见",
    ),
    link("《服务条款》", "/terms.html"),
    document.createTextNode(
      "；退款或对账问题可通过官方邮箱提供订单号申请核实。",
    ),
  );
  content.append(explain);
  const supported = state.terminals || [];
  const terminal = node("select");
  terminal.id = "payment-terminal";
  for (const value of supported)
    if (["pc", "wap"].includes(value)) {
      const option = node(
        "option",
        value === "pc" ? "电脑网页付款" : "手机网页付款",
      );
      option.value = value;
      terminal.append(option);
    }
  if (!terminal.options.length) {
    content.append(
      node("p", "没有可用的支付宝付款入口，收款尚未开放。", "notice subtle"),
    );
    return;
  }
  if (activeOrder) {
    terminal.value = activeOrder.terminal;
    terminal.disabled = true;
  } else if (
    window.matchMedia("(max-width: 767px)").matches &&
    supported.includes("wap")
  )
    terminal.value = "wap";
  const terminalField = node("label", undefined, "field");
  terminalField.append(node("span", "付款方式"), terminal);
  content.append(terminalField);
  const check = node("input");
  check.type = "checkbox";
  check.id = "payment-confirm";
  const agreement = node("label", undefined, "check-line");
  agreement.append(
    check,
    node(
      "span",
      "我确认本次信息发布服务费用为 " +
        money(amount) +
        "，已阅读服务条款，并自愿前往支付宝付款。",
    ),
  );
  const prepare = itemButton(
    activeOrder ? "继续原订单付款" : "生成支付宝付款订单",
    async () => {
      if (!check.checked) {
        message("请先核对并确认本次费用后再继续。", true);
        check.focus();
        return;
      }
      const epoch = workspaceEpoch;
      const ticket = paymentRequest;
      const payload = intentFor(
        publication.id,
        publication.revision,
        terminal.value,
        activeOrder,
      );
      setMutationBusy(true);
      try {
        const result = await api(
          "/website/me/publications/" +
            encodeURIComponent(publication.id) +
            "/payment",
          { auth: true, method: "POST", body: payload },
        );
        if (epoch !== workspaceEpoch || ticket !== paymentRequest) return;
        if (result.order.amountFen !== amount) {
          message("服务端订单金额发生变化，请重新核对本次金额后操作。", true);
          await openPayment(publication.id, true);
          return;
        }
        const jump = checkoutLink(result.checkoutUrl, result.order.amountFen);
        const next = node("div", undefined, "payment-checkout");
        next.append(
          orderDetails(result.order),
          jump,
          node(
            "p",
            "支付宝将在新页面打开。完成付款后返回这里点击“查询付款结果”；回到本站本身不代表付款成功。",
            "small",
          ),
          itemButton("查询付款结果", () => syncPaymentOrder(result.order)),
          itemButton("取消未付款订单", () =>
            syncPaymentOrder(result.order, "cancel"),
          ),
        );
        content.replaceChildren(next);
        await loadPaymentOrders();
      } catch (error) {
        if (epoch === workspaceEpoch && ticket === paymentRequest)
          message(errorMessage(error), true);
      } finally {
        setMutationBusy(false);
      }
    },
    "primary",
  );
  content.append(agreement, prepare);
}
function paymentOrderCard(order) {
  const card = node("article", undefined, "mine-card");
  const description = node("div");
  description.append(
    node("h3", "信息发布服务 · " + (money(order.amountFen) || "待核对")),
    orderDetails(order),
  );
  const actions = node("div", undefined, "actions");
  if (order.status === "pending")
    actions.append(
      itemButton("继续付款", () => openPayment(order.publicationId)),
      itemButton("查询付款", () => syncPaymentOrder(order)),
      itemButton("取消订单", () => syncPaymentOrder(order, "cancel")),
    );
  else
    actions.append(
      itemButton("查看发布资料", () => openEditor(order.publicationId)),
    );
  card.append(description, actions);
  return card;
}
async function loadPaymentOrders(append = false) {
  if (!session()) return;
  const epoch = workspaceEpoch;
  const ticket = ++ordersRequest;
  const target = $("#payment-orders-list");
  if (!append) target.replaceChildren(node("p", "正在读取订单…", "small"));
  $("#payment-orders-next").hidden = true;
  try {
    const data = await api(
      "/website/me/publication-payments" +
        (append && ordersCursor
          ? "?cursor=" + encodeURIComponent(ordersCursor)
          : ""),
      { auth: true },
    );
    if (epoch !== workspaceEpoch || ticket !== ordersRequest) return;
    if (!append) target.replaceChildren();
    if (!data.items.length && !append)
      target.append(
        node(
          "p",
          "还没有发布服务订单。信息审核通过后可在“我的发布”中付款发布。",
          "small",
        ),
      );
    else target.append(...data.items.map(paymentOrderCard));
    ordersCursor = data.nextCursor || null;
    $("#payment-orders-next").hidden = !ordersCursor;
  } catch (error) {
    if (
      epoch === workspaceEpoch &&
      ticket === ordersRequest &&
      error.status !== 401
    )
      target.replaceChildren(
        statePanel(
          "暂时未能读取订单",
          error.message,
          retryButton(() => loadPaymentOrders()),
        ),
      );
  }
}
async function resumePaymentReturn() {
  if (paymentReturnHandled) return;
  const value = new URLSearchParams(location.search).get("payment");
  if (!value) return;
  if (!/^[a-f0-9-]{36}$/i.test(value)) {
    message("支付返回链接不完整，请在发布服务订单中查询。", true);
    paymentReturnHandled = true;
    return;
  }
  const epoch = workspaceEpoch;
  paymentReturnHandled = true;
  try {
    const result = await api(
      "/website/me/publication-payments/" +
        encodeURIComponent(value) +
        "/reconcile",
      { auth: true, method: "POST", body: {} },
    );
    if (epoch !== workspaceEpoch) return;
    forgetClosedPaymentIntent(result.order);
    message(
      result.message ||
        (result.order.status === "paid"
          ? "服务端已确认付款。"
          : result.order.status === "paid_review_required"
            ? "付款已确认，资料需重新审核，免重复收费。"
            : "尚未确认付款，请在订单列表继续查询。"),
    );
    await loadMine();
    await loadPaymentOrders();
  } catch (error) {
    if (epoch === workspaceEpoch) {
      paymentReturnHandled = false;
      message(
        "已返回网站，付款结果尚未确认。请登录原付款账号，在订单列表查询。" +
          error.message,
        true,
      );
    }
  }
}
$("#close-payment").addEventListener("click", () => {
  if (!mutationBusy) {
    paymentRequest++;
    paymentContext = null;
    $("#payment-panel").hidden = true;
  }
});
$("#refresh-payment-orders").addEventListener("click", () => {
  if (!mutationBusy) loadPaymentOrders();
});
$("#payment-orders-next").addEventListener("click", () => {
  if (!mutationBusy && ordersCursor) loadPaymentOrders(true);
});
loadPublicationPricing();
if (new URLSearchParams(location.search).has("payment") && !session())
  message(
    "已从支付宝返回。请登录原付款账号后查询结果；返回网站不代表付款成功。",
  );

$("#auth-form-fields").disabled = false;
$("#publication-form-fields").disabled = false;
setMode("password");
if (session()) {
  setMutationBusy(true);
  $("#auth-panel").hidden = true;
  message("正在恢复登录状态…");
  const epoch = workspaceEpoch;
  api("/auth/me", { auth: true })
    .then(async (user) => {
      if (epoch !== workspaceEpoch) return;
      showWorkspace(user);
      message("");
      await loadMine();
    })
    .catch((error) => {
      if (error.status !== 401) {
        $("#auth-panel").hidden = false;
        message(error.message, true);
      }
    })
    .finally(() => setMutationBusy(false));
}
