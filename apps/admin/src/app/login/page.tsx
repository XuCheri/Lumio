"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRightOutlined,
  LockOutlined,
  SafetyCertificateOutlined,
  UserOutlined,
} from "@ant-design/icons";
import { Alert, Button, Card, Form, Input, Typography } from "antd";
import { adminApi } from "@/lib/api";

type LoginForm = { username: string; password: string };

export default function LoginPage() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const router = useRouter();

  const onFinish = async (values: LoginForm) => {
    setLoading(true);
    setError(undefined);
    try {
      await adminApi.login(values);
      router.replace("/");
    } catch (error) {
      setError(error instanceof Error ? error.message : "登录失败，请稍后重试");
    } finally {
      setLoading(false);
    }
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
              rules={[
                { required: true, message: "请输入账号" },
                {
                  pattern: /^[A-Za-z0-9._-]{3,64}$/,
                  message: "账号为 3–64 位字母、数字、点、下划线或短横线",
                },
              ]}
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
              rules={[
                { required: true, message: "请输入密码" },
                { min: 12, max: 72, message: "密码长度为 12–72 位" },
              ]}
            >
              <Input.Password
                size="large"
                prefix={<LockOutlined />}
                placeholder="输入密码"
                autoComplete="current-password"
              />
            </Form.Item>
            {error && (
              <Alert
                type="error"
                message={error}
                showIcon
                style={{ marginBottom: 16 }}
              />
            )}
            <Button
              className="login-submit"
              type="primary"
              size="large"
              htmlType="submit"
              aria-label="登录"
              loading={loading}
              icon={<ArrowRightOutlined aria-hidden="true" />}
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
