"use client";
import { useEffect, useState } from "react";
import { Alert, Table, Tag, Typography } from "antd";
import type { AdminAccountView } from "@lumio/shared";
import { adminApi } from "@/lib/api";

export default function AccountsPage() {
  const [accounts, setAccounts] = useState<AdminAccountView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  useEffect(() => {
    let active = true;
    adminApi
      .accounts()
      .then((data) => {
        if (active) setAccounts(data);
      })
      .catch((error: unknown) => {
        if (active)
          setError(error instanceof Error ? error.message : "加载失败");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <>
      <Typography.Title level={2}>后台账号</Typography.Title>
      {error ? (
        <Alert type="error" showIcon message={error} />
      ) : (
        <Table
          rowKey="id"
          dataSource={accounts}
          loading={loading}
          pagination={false}
          columns={[
            { title: "账号", dataIndex: "username" },
            { title: "显示名称", dataIndex: "displayName" },
            {
              title: "角色",
              dataIndex: "role",
              render: (role: string) =>
                role === "owner" ? "平台所有者" : "只读账号",
            },
            {
              title: "状态",
              dataIndex: "disabledAt",
              render: (value: string | null) => (
                <Tag color={value ? "default" : "green"}>
                  {value ? "已停用" : "正常"}
                </Tag>
              ),
            },
          ]}
        />
      )}
    </>
  );
}
