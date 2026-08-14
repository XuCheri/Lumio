"use client";

import {
  CalendarOutlined,
  CheckCircleFilled,
  GiftOutlined,
  SafetyCertificateOutlined,
  UsergroupAddOutlined,
  WalletOutlined,
} from "@ant-design/icons";
import { Card, Col, Row, Statistic, Typography } from "antd";

import { AdminShell } from "@/components/AdminShell";

const STATS = [
  {
    title: "今日 DAU",
    value: 0,
    suffix: "人",
    icon: <UsergroupAddOutlined />,
    tone: "sky",
  },
  {
    title: "今日抽卡",
    value: 0,
    suffix: "次",
    icon: <GiftOutlined />,
    tone: "aqua",
  },
  {
    title: "今日收入",
    value: 0,
    prefix: "¥",
    icon: <WalletOutlined />,
    tone: "blue",
  },
  {
    title: "待审核内容",
    value: 0,
    suffix: "条",
    icon: <SafetyCertificateOutlined />,
    tone: "mint",
  },
];

/** 数据看板(占位):接后端后替换为真实统计。 */
export default function DashboardPage() {
  return (
    <AdminShell selected="dashboard">
      <section className="page-heading">
        <div>
          <span className="page-kicker">OPERATION OVERVIEW</span>
          <Typography.Title level={2}>数据看板</Typography.Title>
          <Typography.Paragraph>
            在一处掌握 Lumio 的今日运营状态。
          </Typography.Paragraph>
        </div>
        <div className="dashboard-date-chip">
          <CalendarOutlined />
          今日数据
        </div>
      </section>

      <Row className="dashboard-stat-grid" gutter={[18, 18]}>
        {STATS.map((stat) => (
          <Col xs={24} sm={12} xl={6} key={stat.title}>
            <Card
              className={`dashboard-stat-card dashboard-stat-card--${stat.tone}`}
              bordered={false}
            >
              <div className="dashboard-stat-topline">
                <div className="dashboard-stat-icon">{stat.icon}</div>
                <span className="dashboard-stat-period">TODAY</span>
              </div>
              <Statistic
                title={stat.title}
                value={stat.value}
                prefix={stat.prefix}
                suffix={stat.suffix}
              />
            </Card>
          </Col>
        ))}
      </Row>

      <Card className="dashboard-welcome-card" bordered={false}>
        <div className="dashboard-welcome-art" aria-hidden="true">
          <div className="dashboard-orbit dashboard-orbit--outer" />
          <div className="dashboard-orbit dashboard-orbit--inner" />
          <span>光</span>
        </div>
        <div className="dashboard-welcome-copy">
          <span className="page-kicker">READY TO FLOW</span>
          <Typography.Title level={3}>让运营信息像水一样清晰</Typography.Title>
          <Typography.Paragraph>
            后台脚手架就位。奖池管理、内容审核等模块将随后端 M2/M5
            逐步接入，数据来自 @lumio/api。
          </Typography.Paragraph>
          <div className="dashboard-ready-badge">
            <CheckCircleFilled />
            系统框架已就绪
          </div>
        </div>
      </Card>
    </AdminShell>
  );
}
