"use client";
import { useEffect, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Col,
  Row,
  Spin,
  Statistic,
  Typography,
} from "antd";
import type { AdminDashboard } from "@lumio/shared";
import { adminApi } from "@/lib/api";

export default function DashboardPage() {
  const [data, setData] = useState<AdminDashboard>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const load = async () => {
    setLoading(true);
    setError(undefined);
    try {
      setData(await adminApi.dashboard());
    } catch (error) {
      setError(error instanceof Error ? error.message : "加载失败");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void load();
  }, []);
  const stats = data
    ? [
        { title: "总用户", value: data.totalUsers, tone: "sky" },
        { title: "在售奖池", value: data.activePools, tone: "aqua" },
        { title: "今日抽取", value: data.todayDraws, tone: "blue" },
        { title: "已发权益", value: data.totalEntitlements, tone: "mint" },
      ]
    : [];
  return (
    <>
      <section className="page-heading">
        <div>
          <span className="page-kicker">OPERATION OVERVIEW</span>
          <Typography.Title level={2}>数据看板</Typography.Title>
          <Typography.Paragraph>
            {data
              ? `${data.day} · 今日指标按北京时间统计`
              : "查看当前平台运营数据"}
          </Typography.Paragraph>
        </div>
        <Button onClick={load} loading={loading}>
          刷新数据
        </Button>
      </section>
      {error && <Alert type="error" message={error} showIcon />}
      {!data && loading && <Spin aria-label="正在加载运营数据" />}
      <Row className="dashboard-stat-grid" gutter={[18, 18]}>
        {stats.map((stat) => (
          <Col xs={24} sm={12} xl={6} key={stat.title}>
            <Card
              className={`dashboard-stat-card dashboard-stat-card--${stat.tone}`}
              bordered={false}
              data-testid={`stat-${stat.title}`}
            >
              <Statistic title={stat.title} value={stat.value} />
            </Card>
          </Col>
        ))}
      </Row>
    </>
  );
}
