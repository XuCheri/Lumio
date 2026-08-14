"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import {
  AppstoreOutlined,
  CrownOutlined,
  DashboardOutlined,
  MenuOutlined,
  PictureOutlined,
  SafetyOutlined,
  ShopOutlined,
  UserOutlined,
} from "@ant-design/icons";
import { Button, Drawer, Layout, Menu } from "antd";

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

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`admin-brand${compact ? " admin-brand--compact" : ""}`}>
      <div className="admin-brand-mark" aria-hidden="true">
        光
      </div>
      {!compact && (
        <div className="admin-brand-copy">
          <strong>LUMIO</strong>
          <span>光与水</span>
        </div>
      )}
    </div>
  );
}

/** 后台整体布局壳:左侧菜单 + 顶栏 + 内容区。 */
export function AdminShell({
  selected = "dashboard",
  children,
}: {
  selected?: string;
  children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navigation = (mobile = false) => (
    <Menu
      className="admin-navigation"
      mode="inline"
      selectedKeys={[selected]}
      items={MENU}
      onClick={mobile ? () => setMobileMenuOpen(false) : undefined}
    />
  );

  return (
    <Layout className="admin-shell">
      <Sider
        className="admin-sider"
        width={244}
        collapsible
        collapsed={collapsed}
        collapsedWidth={82}
        onCollapse={setCollapsed}
        theme="light"
      >
        <Brand compact={collapsed} />
        {!collapsed && <div className="admin-nav-caption">运营工作台</div>}
        {navigation()}
        {!collapsed && (
          <div className="admin-sider-note">
            <span className="admin-sider-note-dot" />
            <div>
              <strong>服务状态正常</strong>
              <span>Lumio Operations</span>
            </div>
          </div>
        )}
      </Sider>

      <Layout className="admin-main">
        <Header className="admin-header">
          <div className="admin-header-leading">
            <Button
              className="admin-mobile-menu-button"
              type="text"
              icon={<MenuOutlined />}
              aria-label="打开导航菜单"
              onClick={() => setMobileMenuOpen(true)}
            />
            <div className="admin-header-copy">
              <span>LUMIO STUDIO</span>
              <strong>光与水 · 运营管理后台</strong>
            </div>
          </div>
          <div className="admin-header-actions">
            <div className="admin-status-pill">
              <span />
              在线
            </div>
            <div className="admin-user-mark" aria-label="运营账号">
              <UserOutlined />
            </div>
          </div>
        </Header>

        <Content className="admin-content">
          <div className="admin-content-glow admin-content-glow--one" />
          <div className="admin-content-glow admin-content-glow--two" />
          <div className="admin-content-inner">{children}</div>
        </Content>
      </Layout>

      <Drawer
        className="admin-mobile-drawer"
        placement="left"
        width={292}
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        title={<Brand />}
      >
        <div className="admin-nav-caption">运营工作台</div>
        {navigation(true)}
      </Drawer>
    </Layout>
  );
}
