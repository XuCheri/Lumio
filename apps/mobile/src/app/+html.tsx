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
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
        <ScrollViewStyleReset />
        <style dangerouslySetInnerHTML={{ __html: "html,body{overscroll-behavior:none;}" }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
