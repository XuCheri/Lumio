import { ScrollViewStyleReset } from "expo-router/html";
import type { PropsWithChildren } from "react";

/**
 * Web 端 HTML 外壳。编辑器需要：
 * - maximum-scale=1：禁浏览器整页双指缩放（否则与画布捏合缩放打架，审查 adaptation）
 * - overscroll-behavior none：禁下拉刷新/回弹（拖图层到边缘时误触发）
 */
export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="zh-CN">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover"
        />
        <ScrollViewStyleReset />
        <style
          dangerouslySetInnerHTML={{
            __html: `
              html, body, #root { width: 100%; min-height: 100%; }
              html, body { overscroll-behavior: none; margin: 0; }
              body {
                background:
                  radial-gradient(circle at 18% 14%, rgba(255,255,255,.94) 0 7%, transparent 28%),
                  radial-gradient(circle at 84% 78%, rgba(255,255,255,.7) 0 8%, transparent 32%),
                  linear-gradient(145deg, #d6edf4, #edf9fc 52%, #cce7ef);
                background-attachment: fixed;
              }
              @media (prefers-color-scheme: dark) {
                body {
                  background:
                    radial-gradient(circle at 18% 14%, rgba(112,185,207,.12), transparent 30%),
                    linear-gradient(145deg, #0a1821, #16313e 52%, #0c202b);
                }
              }
            `,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
