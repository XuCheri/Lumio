import type { ReactNode } from "react";
import { AntdRegistry } from "@ant-design/nextjs-registry";
import { ConfigProvider } from "antd";
import zhCN from "antd/locale/zh_CN";

import "./globals.css";

export const metadata = {
  title: "Lumio 管理后台",
  description: "光与水 运营管理端",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="lumio-admin-body">
        <AntdRegistry>
          <ConfigProvider
            locale={zhCN}
            theme={{
              token: {
                colorPrimary: "#2598c2",
                colorInfo: "#2598c2",
                colorSuccess: "#55aa91",
                colorWarning: "#d8a34e",
                colorText: "#183b4c",
                colorTextSecondary: "#688796",
                colorBgBase: "#f4fbfe",
                colorBgContainer: "rgba(255, 255, 255, 0.82)",
                colorBgLayout: "transparent",
                colorBorder: "#c5e2ed",
                colorBorderSecondary: "#d9edf4",
                borderRadius: 16,
                borderRadiusLG: 26,
                borderRadiusSM: 11,
                controlHeight: 42,
                controlHeightLG: 48,
                fontFamily:
                  'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif',
                boxShadow:
                  "0 12px 36px rgba(54, 127, 153, 0.10), 0 2px 10px rgba(54, 127, 153, 0.06)",
                boxShadowSecondary:
                  "0 22px 64px rgba(54, 127, 153, 0.13), 0 4px 18px rgba(54, 127, 153, 0.07)",
              },
              components: {
                Button: {
                  borderRadius: 14,
                  fontWeight: 650,
                  primaryShadow: "0 9px 22px rgba(37, 152, 194, 0.24)",
                },
                Card: {
                  colorBgContainer: "rgba(255, 255, 255, 0.80)",
                  colorBorderSecondary: "rgba(183, 220, 234, 0.78)",
                  paddingLG: 24,
                },
                Input: {
                  activeBorderColor: "#72bdd8",
                  activeShadow: "0 0 0 4px rgba(37, 152, 194, 0.10)",
                  hoverBorderColor: "#72bdd8",
                  paddingInlineLG: 16,
                },
                Layout: {
                  bodyBg: "transparent",
                  headerBg: "rgba(244, 251, 254, 0.70)",
                  siderBg: "rgba(248, 253, 255, 0.76)",
                  triggerBg: "rgba(225, 243, 249, 0.92)",
                  triggerColor: "#47788d",
                },
                Menu: {
                  itemBg: "transparent",
                  itemBorderRadius: 14,
                  itemColor: "#5f7d8c",
                  itemHoverBg: "rgba(196, 232, 244, 0.42)",
                  itemHoverColor: "#197fa6",
                  itemSelectedBg: "rgba(159, 216, 236, 0.34)",
                  itemSelectedColor: "#147fa7",
                },
              },
            }}
          >
            {children}
          </ConfigProvider>
        </AntdRegistry>
      </body>
    </html>
  );
}
