"use client";

import { Card, Col, Row, Statistic, Typography } from "antd";

import { AdminShell } from "@/components/AdminShell";

const STATS = [
  { title: "今日 DAU", value: 0, suffix: "人" },
  { title: "今日抽卡", value: 0, suffix: "次" },
  { title: "今日收入", value: 0, prefix: "¥" },
  { title: "待审核内容", value: 0, suffix: "条" },
];

/** 数据看板(占位):接后端后替换为真实统计。 */
export default function DashboardPage() {
  return (
    <AdminShell selected="dashboard">
      <Typography.Title level={4} style={{ marginTop: 0 }}>
        数据看板
      </Typography.Title>
      <Row gutter={[16, 16]}>
        {STATS.map((s) => (
          <Col xs={12} md={6} key={s.title}>
            <Card>
              <Statistic title={s.title} value={s.value} prefix={s.prefix} suffix={s.suffix} />
            </Card>
          </Col>
        ))}
      </Row>
      <Card style={{ marginTop: 16 }}>
        <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
          后台脚手架就位。奖池管理、内容审核等模块将随后端 M2/M5 逐步接入(数据来自 @lumio/api)。
        </Typography.Paragraph>
      </Card>
    </AdminShell>
  );
}
