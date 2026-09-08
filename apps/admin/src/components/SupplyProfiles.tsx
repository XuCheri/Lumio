"use client";

import { useEffect, useState } from "react";
import {
  Alert,
  Button,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from "antd";
import {
  MerchantFields,
  SupplyProfileFields,
  type SupplyProfilePage,
  type SupplyProfileType,
  type SupplyProfileView,
} from "@lumio/shared";
import { AdminApiError, adminApi } from "@/lib/api";
import { useAdminProfile } from "./AdminProfileContext";
import { Cooperations } from "./Cooperations";

type Fields = {
  displayName: string;
  bio: string;
  status: "active" | "archived";
  kind?: "self_operated" | "third_party";
};
type Draft = { id: string; revision?: number };
const statusOptions = [
  { value: "active", label: "使用中" },
  { value: "archived", label: "已归档" },
];
const kindOptions = [
  { value: "self_operated", label: "平台自营" },
  { value: "third_party", label: "入驻商家" },
];
const message = (error: unknown) =>
  error instanceof Error ? error.message : "请求失败，请重试";
const fieldsOf = (record: SupplyProfileView): Fields => ({
  displayName: record.displayName,
  bio: record.bio,
  status: record.status,
  ...("kind" in record ? { kind: record.kind } : {}),
});

export function SupplyProfiles({ kind }: { kind: SupplyProfileType }) {
  const merchant = kind === "merchants";
  const label = merchant ? "商家" : "画师";
  const canEdit = useAdminProfile()?.role === "owner";
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"active" | "archived">();
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState<SupplyProfilePage>({
    items: [],
    total: 0,
    page: 1,
    pageSize: 20,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [draft, setDraft] = useState<Draft>();
  const [cooperationProfile, setCooperationProfile] =
    useState<SupplyProfileView>();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string>();
  const [conflict, setConflict] = useState(false);
  const [form] = Form.useForm<Fields>();

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(undefined);
    adminApi
      .supply(kind, { q, status, page, pageSize: 20 }, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setData(value);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(message(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [kind, q, status, page, refresh]);

  const open = (record?: SupplyProfileView) => {
    form.resetFields();
    form.setFieldsValue(
      record
        ? fieldsOf(record)
        : {
            displayName: "",
            bio: "",
            status: "active",
            ...(merchant ? { kind: "third_party" } : {}),
          },
    );
    setDraft(
      record
        ? { id: record.id, revision: record.revision }
        : { id: crypto.randomUUID() },
    );
    setSaveError(undefined);
    setConflict(false);
    setSaved(false);
  };
  const reloadDraft = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      open(await adminApi.supplyProfile(kind, draft.id));
    } catch (error) {
      setSaveError(message(error));
    } finally {
      setSaving(false);
    }
  };
  const save = async (values: Fields) => {
    if (!draft || saving) return;
    const parsed = (merchant ? MerchantFields : SupplyProfileFields).safeParse(
      values,
    );
    if (!parsed.success) {
      setSaveError(
        parsed.error.issues.map((issue) => issue.message).join("；"),
      );
      return;
    }
    setSaving(true);
    setSaveError(undefined);
    setConflict(false);
    try {
      if (draft.revision)
        await adminApi.updateSupply(kind, draft.id, {
          ...parsed.data,
          revision: draft.revision,
        });
      else await adminApi.createSupply(kind, { ...parsed.data, id: draft.id });
      setDraft(undefined);
      setSaved(true);
      setRefresh((value) => value + 1);
    } catch (error) {
      setSaveError(message(error));
      setConflict(error instanceof AdminApiError && error.status === 409);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Typography.Title level={2}>{label}资料</Typography.Title>
      <Typography.Paragraph type="secondary">
        维护{label}
        名称、简介和资料状态。归档用于整理资料，奖池发布状态需在奖池中管理。
      </Typography.Paragraph>
      {saved && (
        <Alert
          type="success"
          showIcon
          message="资料已保存"
          closable
          onClose={() => setSaved(false)}
          style={{ marginBottom: 16 }}
        />
      )}
      <Space wrap style={{ marginBottom: 20 }}>
        <Input.Search
          aria-label={`搜索${label}名称`}
          placeholder={`搜索${label}名称`}
          allowClear
          maxLength={80}
          enterButton="搜索"
          onSearch={(value) => {
            setQ(value.trim());
            setPage(1);
          }}
          style={{ width: 300 }}
        />
        <Select
          aria-label="资料状态筛选"
          placeholder="全部状态"
          allowClear
          value={status}
          options={statusOptions}
          style={{ width: 140 }}
          onChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
        />
        <Button onClick={() => setRefresh((value) => value + 1)}>
          刷新列表
        </Button>
        {canEdit && (
          <Button type="primary" onClick={() => open()}>
            新建{label}
          </Button>
        )}
      </Space>
      {error ? (
        <Alert
          type="error"
          showIcon
          message={error}
          action={
            <Button onClick={() => setRefresh((value) => value + 1)}>
              重试
            </Button>
          }
        />
      ) : (
        <Table<SupplyProfileView>
          rowKey="id"
          dataSource={data.items}
          loading={loading}
          scroll={{ x: 750 }}
          locale={{
            emptyText: q || status ? "没有符合条件的资料" : `暂无${label}资料`,
          }}
          pagination={{
            current: page,
            pageSize: 20,
            total: data.total,
            showSizeChanger: false,
            showTotal: (total) => `共 ${total} 条`,
            onChange: setPage,
          }}
          columns={[
            {
              title: `${label}名称`,
              dataIndex: "displayName",
              render: (name: string, record) => (
                <>
                  <strong>{name}</strong>
                  <div style={{ fontSize: 11, color: "#777" }}>{record.id}</div>
                </>
              ),
            },
            ...(merchant
              ? [
                  {
                    title: "经营类型",
                    key: "kind",
                    render: (_: unknown, record: SupplyProfileView) =>
                      "kind" in record && record.kind === "self_operated"
                        ? "平台自营"
                        : "入驻商家",
                  },
                ]
              : []),
            {
              title: "简介",
              dataIndex: "bio",
              ellipsis: true,
              render: (value: string) => value || "—",
            },
            {
              title: "资料状态",
              dataIndex: "status",
              render: (value: string) => (
                <Tag color={value === "active" ? "green" : "default"}>
                  {value === "active" ? "使用中" : "已归档"}
                </Tag>
              ),
            },
            {
              title: "更新于",
              dataIndex: "updatedAt",
              render: (value: string) =>
                new Date(value).toLocaleString("zh-CN", {
                  timeZone: "Asia/Shanghai",
                }),
            },
            {
              title: "操作",
              key: "actions",
              render: (_: unknown, record: SupplyProfileView) => (
                <Space>
                  <Button onClick={() => setCooperationProfile(record)}>
                    {merchant ? "合作画师" : "合作商家"}
                  </Button>
                  {canEdit && (
                    <Button onClick={() => open(record)}>编辑</Button>
                  )}
                </Space>
              ),
            },
          ]}
        />
      )}
      {cooperationProfile && (
        <Cooperations
          kind={kind}
          profile={cooperationProfile}
          onClose={() => setCooperationProfile(undefined)}
        />
      )}
      <Modal
        title={`${draft?.revision ? "编辑" : "新建"}${label}`}
        open={Boolean(draft)}
        onCancel={() => {
          if (!saving) setDraft(undefined);
        }}
        footer={null}
        maskClosable={false}
        closable={!saving}
        keyboard={!saving}
        forceRender
      >
        <Form<Fields>
          form={form}
          layout="vertical"
          onFinish={save}
          disabled={saving}
        >
          <Form.Item
            name="displayName"
            label={`${label}名称`}
            rules={[
              {
                required: true,
                whitespace: true,
                message: `请填写${label}名称`,
              },
              { max: 80 },
            ]}
          >
            <Input maxLength={80} />
          </Form.Item>
          {merchant && (
            <Form.Item
              name="kind"
              label="经营类型"
              rules={[{ required: true }]}
            >
              <Select options={kindOptions} />
            </Form.Item>
          )}
          <Form.Item name="bio" label="简介" rules={[{ max: 1000 }]}>
            <Input.TextArea rows={4} maxLength={1000} showCount />
          </Form.Item>
          <Form.Item
            name="status"
            label="资料状态"
            rules={[{ required: true }]}
          >
            <Select options={statusOptions} />
          </Form.Item>
          {saveError && (
            <Alert
              type="error"
              showIcon
              message={saveError}
              style={{ marginBottom: 16 }}
              action={
                conflict ? (
                  <Button onClick={reloadDraft}>重新载入</Button>
                ) : undefined
              }
            />
          )}
          {conflict && (
            <Typography.Paragraph type="secondary">
              重新载入会用服务器上的最新资料替换当前填写内容。
            </Typography.Paragraph>
          )}
          <Space>
            <Button
              type="primary"
              htmlType="submit"
              aria-label="保存"
              loading={saving}
              disabled={saving || conflict}
            >
              保存
            </Button>
            <Button onClick={() => setDraft(undefined)}>取消</Button>
          </Space>
        </Form>
      </Modal>
    </>
  );
}
