import {
  api,
  node,
  link,
  kindLabel,
  dateLabel,
  coverPath,
  statePanel,
  retryButton,
  publicationCard,
  publisherContact,
} from "./api.js";
const featured = document.querySelector("#featured-list");
if (featured) {
  const load = async () => {
    featured.setAttribute("aria-busy", "true");
    featured.replaceChildren(node("p", "正在加载公开信息…", "state-message"));
    try {
      const data = await api("/website/publications?pageSize=3");
      featured.replaceChildren(
        ...(data.items.length
          ? data.items.map(publicationCard)
          : [
              statePanel(
                "留一个位置，给你的创作。",
                "这里将展示审核通过的真实信息。当前还没有公开介绍，欢迎写下你的第一份。",
                link("成为发布者 ↗", "/studio.html", "button secondary"),
              ),
            ]),
      );
    } catch (error) {
      featured.replaceChildren(
        statePanel("暂时未能加载公开信息", error.message, retryButton(load)),
      );
    } finally {
      featured.setAttribute("aria-busy", "false");
    }
  };
  load();
}
const list = document.querySelector("#directory-list");
if (list) {
  const form = document.querySelector("#directory-filters");
  const params = new URLSearchParams(location.search);
  form.elements.kind.value = ["artist", "merchant"].includes(params.get("kind"))
    ? params.get("kind")
    : "";
  form.elements.q.value = (params.get("q") || "").slice(0, 80);
  let page = Math.max(
    1,
    Math.min(10000, Number.parseInt(params.get("page"), 10) || 1),
  );
  let requestNumber = 0;
  const load = async () => {
    const ticket = ++requestNumber;
    const query = new URLSearchParams({ page: String(page), pageSize: "18" });
    if (form.elements.kind.value) query.set("kind", form.elements.kind.value);
    if (form.elements.q.value.trim())
      query.set("q", form.elements.q.value.trim());
    history.replaceState(null, "", "/directory.html?" + query);
    list.setAttribute("aria-busy", "true");
    list.replaceChildren(node("p", "正在加载公开信息…", "state-message"));
    document.querySelector("#directory-pagination").hidden = true;
    document.querySelector("#directory-count").textContent = "";
    try {
      const data = await api("/website/publications?" + query);
      if (ticket !== requestNumber) return;
      if (page > 1 && !data.items.length && data.total > 0) {
        page = Math.max(1, Math.ceil(data.total / 18));
        return load();
      }
      document.querySelector("#directory-count").textContent =
        "共 " + data.total + " 条公开信息";
      list.replaceChildren(
        ...(data.items.length
          ? data.items.map(publicationCard)
          : [
              statePanel(
                "还没有找到相关介绍",
                form.elements.q.value || form.elements.kind.value
                  ? "试试其他关键词或切换信息类别。"
                  : "审核通过的信息会出现在这里。欢迎提交你的创作或合作介绍。",
                link("发布我的介绍 ↗", "/studio.html", "button secondary"),
              ),
            ]),
      );
      const pages = Math.max(1, Math.ceil(data.total / 18));
      document.querySelector("#directory-pagination").hidden = pages <= 1;
      document.querySelector("#directory-page").textContent =
        page + " / " + pages;
      document.querySelector("#directory-prev").disabled = page <= 1;
      document.querySelector("#directory-next").disabled = page >= pages;
    } catch (error) {
      if (ticket === requestNumber)
        list.replaceChildren(
          statePanel("暂时未能加载公开信息", error.message, retryButton(load)),
        );
    } finally {
      if (ticket === requestNumber) list.setAttribute("aria-busy", "false");
    }
  };
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    page = 1;
    load();
  });
  document.querySelector("#directory-prev").addEventListener("click", () => {
    if (page > 1) {
      page--;
      load();
    }
  });
  document.querySelector("#directory-next").addEventListener("click", () => {
    page++;
    load();
  });
  load();
}
const detail = document.querySelector("#publication-detail");
if (detail) {
  const id = new URLSearchParams(location.search).get("id");
  const load = async () => {
    detail.setAttribute("aria-busy", "true");
    detail.replaceChildren(node("p", "正在加载信息…", "state-message"));
    if (!id || !/^[a-f0-9-]{36}$/i.test(id)) {
      detail.replaceChildren(
        statePanel(
          "没有找到这份介绍",
          "链接可能不完整，请返回公开目录查看。",
          link("返回目录", "/directory.html", "button secondary"),
        ),
      );
      detail.setAttribute("aria-busy", "false");
      return;
    }
    try {
      const item = await api("/website/publications/" + encodeURIComponent(id));
      document.title = item.title + " · 光与水";
      const layout = node("div", undefined, "detail-layout");
      const cover = node("figure", undefined, "detail-cover");
      const image = node("img");
      image.src = coverPath(item.coverStyle);
      image.alt = "平台提供的品牌概念封面，不代表发布者作品";
      image.width = 600;
      image.height = 760;
      cover.append(
        image,
        node("figcaption", "光与水品牌概念封面 · 非发布者作品"),
      );
      const content = node("div", undefined, "detail-content");
      if (item.isDemo)
        content.append(
          node(
            "p",
            "演示内容 · 非真实商家/画师。本资料仅用于展示网站功能，不接受实际委托或交易；下方联系方式仅供平台功能咨询。",
            "notice demo-notice",
          ),
        );
      content.append(
        node("div", kindLabel(item.kind) + " / " + item.displayName, "eyebrow"),
        node("h1", item.title),
        node("p", item.summary, "detail-summary"),
      );
      const meta = node("div", undefined, "detail-meta");
      if (item.city) meta.append(node("span", item.city));
      meta.append(node("span", "发布于 " + dateLabel(item.publishedAt)));
      const publisher = node("section", undefined, "contact-block");
      publisher.append(node("h2", "发布人信息"), publisherContact(item));
      content.append(meta, publisher, node("div", item.body, "detail-body"));
      if (item.contactText) {
        const contact = node("section", undefined, "contact-block");
        contact.append(node("h2", "公开联系方式"), node("p", item.contactText));
        content.append(contact);
      }
      const note = node(
        "p",
        "以上信息由发布者提供，类别及内容审核不代表平台资质认证或合作背书。如有权益问题，请通过",
        "detail-note",
      );
      note.append(
        link("联系与投诉", "/support.html"),
        document.createTextNode("向我们反馈，并附上当前页面地址。"),
      );
      content.append(note);
      layout.append(cover, content);
      detail.replaceChildren(layout);
    } catch (error) {
      detail.replaceChildren(
        error.status === 404
          ? statePanel(
              "这份介绍暂未公开",
              "信息可能尚未通过审核、已撤回或已经下架。",
              link("返回公开目录", "/directory.html", "button secondary"),
            )
          : statePanel("暂时未能加载信息", error.message, retryButton(load)),
      );
    } finally {
      detail.setAttribute("aria-busy", "false");
    }
  };
  load();
}
