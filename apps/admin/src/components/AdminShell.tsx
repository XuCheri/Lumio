"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import {
  AppstoreOutlined,
  CrownOutlined,
  DashboardOutlined,
  PictureOutlined,
  SafetyOutlined,
  ShopOutlined,
  UserOutlined,
} from "@ant-design/icons";
import { Layout, Menu, theme } from "antd";

const { Header, Sider, Content } = Layout;

const MENU = [
  { key: "dashboard", icon: <DashboardOutlined />, label: "数据看板" },
  { key: "pools", icon: <AppstoreOutlined />, label: "奖池管理" },
  { key: "review", icon: <SafetyOutlined />, label: "内容审核" },
  { key: "creators", icon: <ShopOutlined />, label: "画师 / 店铺" },
  { key: "members", icon: <CrownOutlined />, label: "会员 / 订单" },
  { key: "users", icon: <UserOutlined />, label: "用户管理" },
  { key: "ops", icon: <PictureOutlined />, label: "运营配置" },
];

/** 后台整体布局壳:左侧菜单 + 顶栏 + 内容区。 */
export function AdminShell({ selected = "dashboard", children }: { selected?: string; children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const { token } = theme.useToken();

  return (
    <Layout style={{ minHeight: "100vh" }}>
      <Sider collapsible collapsed={collapsed} onCollapse={setCollapsed} theme="light" style={{ borderRight: `1px solid ${token.colorBorderSecondary}` }}>
        <div style={{ height: 56, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: collapsed ? 16 : 18, color: token.colorPrimary }}>
          {collapsed ? "🫧" : "🫧 LUMIO"}
        </div>
        <Menu mode="inline" selectedKeys={[selected]} items={MENU} />
      </Sider>
      <Layout>
        <Header style={{ background: token.colorBgContainer, paddingInline: 20, display: "flex", alignItems: "center", borderBottom: `1px solid ${token.colorBorderSecondary}` }}>
          <span style={{ fontWeight: 700 }}>光与水 · 运营管理后台</span>
        </Header>
        <Content style={{ margin: 20 }}>{children}</Content>
      </Layout>
    </Layout>
  );
}
