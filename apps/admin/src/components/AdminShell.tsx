"use client";

import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { AdminProfile } from "@lumio/shared";
import { AdminApiError, adminApi } from "@/lib/api";
import { AdminProfileContext } from "./AdminProfileContext";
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
import { Alert, Button, Drawer, Layout, Menu, Spin } from "antd";

const { Header, Sider, Content } = Layout;

const MENU = [
  {
    key: "watermark-products",
    icon: <AppstoreOutlined />,
    label: "水印商品筹备",
  },
  { key: "renders", icon: <PictureOutlined />, label: "水印出图任务" },
  { key: "pool-drafts", icon: <AppstoreOutlined />, label: "奖池筹备" },
  { key: "artworks", icon: <PictureOutlined />, label: "作品建档" },
  { key: "products", icon: <PictureOutlined />, label: "作品署名" },
  { key: "dashboard", icon: <DashboardOutlined />, label: "数据看板" },
  { key: "pools", icon: <AppstoreOutlined />, label: "奖池归属" },
  { key: "review", icon: <SafetyOutlined />, label: "水印内容审核" },
  { key: "website-publications", icon: <SafetyOutlined />, label: "官网信息审核" },
  { key: "merchants", icon: <ShopOutlined />, label: "商家资料" },
  { key: "artists", icon: <PictureOutlined />, label: "画师资料" },
  { key: "orders", icon: <CrownOutlined />, label: "订单查询" },
  { key: "users", icon: <UserOutlined />, label: "用户查询" },
  { key: "ops", icon: <PictureOutlined />, label: "首页广告" },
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
export function AdminShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const selected = [
    "/watermark-products",
    "/renders",
    "/review",
    "/website-publications",
    "/pool-drafts",
    "/ops",
    "/users",
    "/orders",
    "/accounts",
    "/artworks",
    "/merchants",
    "/artists",
    "/products",
    "/pools",
  ].includes(pathname)
    ? pathname.slice(1)
    : "dashboard";
  const [profile, setProfile] = useState<AdminProfile | null>(null);
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    const unauthorized = () => {
      setProfile(null);
      router.replace("/login");
    };
    window.addEventListener("lumio-admin-unauthorized", unauthorized);
    adminApi
      .me(controller.signal)
      .then(setProfile)
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (!(error instanceof AdminApiError && error.status === 401))
          setError(error instanceof Error ? error.message : "无法加载后台会话");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      controller.abort();
      window.removeEventListener("lumio-admin-unauthorized", unauthorized);
    };
  }, [router]);
  const logout = async () => {
    try {
      await adminApi.logout();
      setProfile(null);
      router.replace("/login");
    } catch (error) {
      setError(error instanceof Error ? error.message : "退出失败，请重试");
    }
  };
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  if (loading)
    return (
      <main style={{ padding: 48 }}>
        <Spin aria-label="正在验证后台登录" />
      </main>
    );
  if (!profile)
    return (
      <main style={{ padding: 48 }}>
        {error && (
          <Alert
            type="error"
            message={error}
            action={
              <Button onClick={() => window.location.reload()}>重试</Button>
            }
          />
        )}
      </main>
    );
  const menu = [
    { key: "dashboard", icon: <DashboardOutlined />, label: "数据看板" },
    ...(profile.role === "owner"
      ? [{ key: "accounts", icon: <UserOutlined />, label: "后台账号" }]
      : []),
    ...MENU.filter(
      (item) =>
        item.key !== "dashboard" &&
        (profile.role === "owner" ||
          !["users", "orders", "renders"].includes(item.key)),
    ).map((item) => ({
      ...item,
      disabled: ![
        "watermark-products",
        "renders",
        "review",
        "website-publications",
        "pool-drafts",
        "ops",
        "users",
        "orders",
        "merchants",
        "artists",
        "products",
        "pools",
        "artworks",
      ].includes(item.key),
    })),
  ];
  const navigation = (mobile = false) => (
    <Menu
      className="admin-navigation"
      mode="inline"
      selectedKeys={[selected]}
      items={menu}
      onClick={({ key }) => {
        router.push(key === "dashboard" ? "/" : `/${key}`);
        if (mobile) setMobileMenuOpen(false);
      }}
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
              <strong>
                {profile.role === "owner" ? "平台所有者" : "只读账号"}
              </strong>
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
            <span>{profile.displayName}</span>
            <Button onClick={logout}>退出登录</Button>
            <div className="admin-user-mark" aria-label="运营账号">
              <UserOutlined />
            </div>
          </div>
        </Header>

        <Content className="admin-content">
          <div className="admin-content-glow admin-content-glow--one" />
          <div className="admin-content-glow admin-content-glow--two" />
          <div className="admin-content-inner">
            {error && <Alert type="error" message={error} showIcon />}
            <AdminProfileContext.Provider value={profile}>
              {children}
            </AdminProfileContext.Provider>
          </div>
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
