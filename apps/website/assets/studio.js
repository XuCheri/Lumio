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
      "#new-publication, #close-editor, #auth-submit, [data-auth-mode], #mine-list button, #publication-form button",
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
    message("请先阅读并同意发布服务规则与网站隐私说明。", true);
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
  if (!["pending", "published"].includes(item.status))
    actions.append(
      itemButton("提交审核", () => changeStatus(item, "submit"), "primary"),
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
    : "草稿不会公开展示；保存并提交后进入审核，通过后才会公开展示。";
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
  const epoch = workspaceEpoch;
  setMutationBusy(true);
  const unlock = current?.id === item.id ? lockEditor() : () => {};
  try {
    const result = await api(
      "/website/me/publications/" + encodeURIComponent(item.id) + "/" + action,
      { auth: true, method: "POST", body: { revision: item.revision } },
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
        { auth: true, method: "POST", body: { revision: result.revision } },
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
