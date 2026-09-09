import { renderFlowToDataURL } from "@lumio/shared/browser-watermark";
// Trusted bundle only. Caller passes validated JSON and in-memory image data,
// never HTML, scripts, URLs to fetch, account tokens or storage credentials.
(
  globalThis as unknown as { lumioRender: typeof renderFlowToDataURL }
).lumioRender = renderFlowToDataURL;
