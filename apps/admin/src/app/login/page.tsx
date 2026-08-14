"use client";

import { useState } from "react";
import {
  ArrowRightOutlined,
  LockOutlined,
  SafetyCertificateOutlined,
  UserOutlined,
} from "@ant-design/icons";
import { Button, Card, Form, Input, Typography, message } from "antd";

type LoginForm = { username: string; password: string };

/** 后台登录(占位):接后端 M1 鉴权后走真实 /api/auth。 */
export default function LoginPage() {
  const [loading, setLoading] = useState(false);

  const onFinish = (values: LoginForm) => {
    setLoading(true);
    // TODO(M1): 调 /api/auth/login,拿 JWT 存起来,跳转看板
    setTimeout(() => {
      setLoading(false);
      message.info(`登录接口待后端 M1 接入(${values.username})`);
    }, 400);
  };

  return (
    <main className="login-page">
      <div className="login-mist login-mist--one" aria-hidden="true" />
      <div className="login-mist login-mist--two" aria-hidden="true" />
      <div className="login-layout">
        <section className="login-brand-panel">
          <div className="login-logo">
            <div className="admin-brand-mark" aria-hidden="true">
              光
            </div>
            <div className="admin-brand-copy">
              <strong>LUMIO</strong>
              <span>光与水</span>
            </div>
          </div>
          <div className="login-brand-content">
            <span className="page-kicker">LIGHT MEETS WATER</span>
            <Typography.Title>
              每一次灵感，
              <br />
              都有清晰的回响。
            </Typography.Title>
            <Typography.Paragraph>
              轻盈、安静且可靠的运营空间，让内容、创作者与每一份期待自然流动。
            </Typography.Paragraph>
          </div>
          <div className="login-brand-tags" aria-label="后台能力">
            <span>奖池运营</span>
            <span>内容审核</span>
            <span>数据洞察</span>
          </div>
        </section>

        <Card className="login-card" bordered={false}>
          <div className="login-card-icon" aria-hidden="true">
            <SafetyCertificateOutlined />
          </div>
          <span className="page-kicker">WELCOME BACK</span>
          <Typography.Title level={2}>登录运营后台</Typography.Title>
          <Typography.Paragraph className="login-card-subtitle">
            使用你的 Lumio 运营账号继续
          </Typography.Paragraph>

          <Form<LoginForm>
            className="login-form"
            layout="vertical"
            onFinish={onFinish}
            requiredMark={false}
          >
            <Form.Item
              name="username"
              label="账号"
              rules={[{ required: true, message: "请输入账号" }]}
            >
              <Input
                size="large"
                prefix={<UserOutlined />}
                placeholder="运营账号"
                autoComplete="username"
              />
            </Form.Item>
            <Form.Item
              name="password"
              label="密码"
              rules={[{ required: true, message: "请输入密码" }]}
            >
              <Input.Password
                size="large"
                prefix={<LockOutlined />}
                placeholder="输入密码"
                autoComplete="current-password"
              />
            </Form.Item>
            <Button
              className="login-submit"
              type="primary"
              size="large"
              htmlType="submit"
              loading={loading}
              icon={<ArrowRightOutlined />}
              iconPosition="end"
              block
            >
              登录
            </Button>
          </Form>
          <div className="login-card-footnote">Lumio Operations · 安全访问</div>
        </Card>
      </div>
    </main>
  );
}
