"use client";

import { useState } from "react";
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
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "linear-gradient(160deg,#FFF0F7,#EFEBFF)" }}>
      <Card style={{ width: 360 }}>
        <Typography.Title level={3} style={{ textAlign: "center", marginTop: 0 }}>
          🫧 LUMIO 后台
        </Typography.Title>
        <Form<LoginForm> layout="vertical" onFinish={onFinish} requiredMark={false}>
          <Form.Item name="username" label="账号" rules={[{ required: true, message: "请输入账号" }]}>
            <Input size="large" placeholder="运营账号" autoComplete="username" />
          </Form.Item>
          <Form.Item name="password" label="密码" rules={[{ required: true, message: "请输入密码" }]}>
            <Input.Password size="large" placeholder="密码" autoComplete="current-password" />
          </Form.Item>
          <Button type="primary" size="large" htmlType="submit" loading={loading} block>
            登录
          </Button>
        </Form>
      </Card>
    </div>
  );
}
