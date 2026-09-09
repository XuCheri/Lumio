"use client";

import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Button,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Spin,
  Table,
  Tag,
  Typography,
} from "antd";
import {
  PoolDraftFields,
  type PoolDraftConfig,
  type PoolDraftItem,
  type PoolDraftPage,
  type PoolDraftView,
} from "@lumio/shared";
import { adminApi, AdminApiError } from "@/lib/api";
import { useAdminProfile } from "./AdminProfileContext";
import { PoolPublishing } from "./PoolPublishing";

const emptyConfig = (): PoolDraftConfig => ({
  merchantId: null,
  tier: "standard",
  currency: "diamond",
  unitPriceAmount: null,
  startsAt: null,
  endsAt: null,
  pityEvery: null,
  themes: [],
  items: [],
  adminNotes: "",
});
const toLocalTime = (value: string | null) =>
  value
    ? new Date(Date.parse(value) + 8 * 3600000).toISOString().slice(0, 16)
    : "";
const toIsoTime = (value: string) =>
  value ? new Date(value + "+08:00").toISOString() : null;

function ReferenceSelect({
  kind,
  value,
  label,
  disabled,
  onChange,
}: {
  kind: "merchant" | "artwork";
  value?: string;
  label?: string;
  disabled: boolean;
  onChange: (id: string | null, label?: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<{ value: string; label: string }[]>(
    [],
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (disabled) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      setError("");
      const promise =
        kind === "merchant"
          ? adminApi
              .supply(
                "merchants",
                { q: query, status: "active", pageSize: 50 },
                controller.signal,
              )
              .then((page) =>
                page.items.map((item) => ({
                  value: item.id,
                  label: item.displayName,
                })),
              )
          : adminApi
              .artworks(
                { q: query, status: "draft", pageSize: 50 },
                controller.signal,
              )
              .then((page) =>
                page.items.map((item) => ({
                  value: item.id,
                  label: item.title,
                })),
              );
      promise
        .then((rows) => {
          if (!controller.signal.aborted) setOptions(rows);
        })
        .catch((e: Error) => {
          if (!controller.signal.aborted) {
            setOptions([]);
            setError(e.message);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [kind, query, disabled, refresh]);
  const merged =
    value && !options.some((o) => o.value === value)
      ? [{ value, label: label || value }, ...options]
      : options;
  return (
    <div>
      <Select
        aria-label={kind === "merchant" ? "选择草稿商家" : "选择加入的作品"}
        placeholder={kind === "merchant" ? "搜索商家名称" : "搜索图片作品名称"}
        style={{ width: "100%", minWidth: 220 }}
        showSearch
        filterOption={false}
        allowClear
        value={value}
        options={merged}
        loading={loading && !disabled}
        disabled={disabled}
        onSearch={setQuery}
        onChange={(id, option) =>
          onChange(
            id ?? null,
            option && "label" in option ? String(option.label) : undefined,
          )
        }
      />
      {error && (
        <Alert
          type="error"
          message={error}
          action={
            <Button onClick={() => setRefresh((v) => v + 1)}>重试加载</Button>
          }
        />
      )}
    </div>
  );
}

export function PoolDrafts() {
  const writable = useAdminProfile()?.role === "owner";
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"draft" | "archived">();
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState<PoolDraftPage>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<{
    id: string;
    record?: PoolDraftView;
  }>();
  const [title, setTitle] = useState("");
  const [config, setConfig] = useState<PoolDraftConfig>(emptyConfig);
  const [draftStatus, setDraftStatus] = useState<"draft" | "archived">("draft");
  const [names, setNames] = useState<Record<string, string>>({});
  const [merchantName, setMerchantName] = useState("");
  const [saving, setSaving] = useState(false);
  const [opening, setOpening] = useState(false);
  const [formError, setFormError] = useState("");
  const [canReload, setCanReload] = useState(false);
  const generation = useRef(0);
  const saveLock = useRef(false);
  const publicationLock = useRef(false);
  const [publishing, setPublishing] = useState(false);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    adminApi
      .poolDrafts({ q: search, status, page, pageSize: 20 }, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setData(result);
      })
      .catch((e: Error) => {
        if (!controller.signal.aborted) {
          setData(undefined);
          setError(e.message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [search, status, page, refresh]);
  const fill = (record: PoolDraftView) => {
    setEditing({ id: record.id, record });
    setTitle(record.title);
    setConfig(record.config);
    setDraftStatus(record.status);
    setMerchantName(record.merchantName ?? "");
    setNames(Object.fromEntries(record.artworks.map((p) => [p.id, p.title])));
  };
  const open = async (id?: string) => {
    const request = ++generation.current;
    setEditing({ id: id ?? crypto.randomUUID() });
    setTitle("");
    setConfig(emptyConfig());
    setNames({});
    setMerchantName("");
    setDraftStatus("draft");
    setFormError("");
    setCanReload(false);
    setOpening(!!id);
    if (id) {
      try {
        const record = await adminApi.poolDraft(id);
        if (generation.current === request) fill(record);
      } catch (e) {
        if (generation.current === request) {
          setFormError(e instanceof Error ? e.message : "读取失败");
          setCanReload(true);
        }
      } finally {
        if (generation.current === request) setOpening(false);
      }
    }
  };
  const field = <K extends keyof PoolDraftConfig>(
    key: K,
    value: PoolDraftConfig[K],
  ) => setConfig((old) => ({ ...old, [key]: value }));
  const itemField = (id: string, change: Partial<PoolDraftItem>) =>
    setConfig((old) => ({
      ...old,
      items: old.items.map((item) =>
        item.productId === id ? { ...item, ...change } : item,
      ),
    }));
  const save = async () => {
    if (!editing || !writable || opening || canReload || saveLock.current)
      return;
    const parsed = PoolDraftFields.safeParse({ title, config });
    if (!parsed.success) {
      setFormError(
        parsed.error.issues.map((issue) => issue.message).join("；"),
      );
      return;
    }
    saveLock.current = true;
    setSaving(true);
    setFormError("");
    const request = generation.current;
    try {
      const record = editing.record
        ? await adminApi.updatePoolDraft(editing.id, {
            ...parsed.data,
            revision: editing.record.revision,
            status: draftStatus,
          })
        : await adminApi.createPoolDraft({ ...parsed.data, id: editing.id });
      if (generation.current === request) {
        fill(record);
        setRefresh((v) => v + 1);
      }
    } catch (e) {
      if (generation.current === request) {
        setFormError(e instanceof Error ? e.message : "保存失败，请重试");
        setCanReload(e instanceof AdminApiError && e.status === 409);
      }
    } finally {
      saveLock.current = false;
      if (generation.current === request) setSaving(false);
    }
  };
  const disabled = !writable || saving || opening || canReload || publishing;
  return (
    <section>
      <Typography.Title level={2}>奖池筹备</Typography.Title>
      <Typography.Paragraph>
        整理各期商家、作品、价格、库存和初始权重，检查缺项后发布到
        App。草稿仅后台可见，发布后的修改通过新版本生效。
      </Typography.Paragraph>
      <Space wrap style={{ marginBottom: 20 }}>
        <Input.Search
          aria-label="搜索奖池草稿"
          placeholder="输入奖池名称"
          enterButton="搜索"
          onSearch={(value) => {
            setSearch(value.trim());
            setPage(1);
          }}
        />
        <Select
          aria-label="筛选奖池草稿状态"
          placeholder="全部状态"
          allowClear
          style={{ width: 150 }}
          value={status}
          options={[
            { value: "draft", label: "草稿" },
            { value: "archived", label: "已归档" },
          ]}
          onChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
        />
        <Button onClick={() => setRefresh((v) => v + 1)}>刷新列表</Button>
        <Button type="primary" disabled={!writable} onClick={() => void open()}>
          新建奖池草稿
        </Button>
      </Space>
      {error ? (
        <Alert
          type="error"
          message={error}
          action={
            <Button onClick={() => setRefresh((v) => v + 1)}>重试</Button>
          }
        />
      ) : (
        <Table
          rowKey="id"
          dataSource={data?.items ?? []}
          loading={loading}
          pagination={{
            current: page,
            pageSize: 20,
            total: data?.total ?? 0,
            showSizeChanger: false,
            onChange: setPage,
          }}
          columns={[
            { title: "名称", dataIndex: "title" },
            { title: "作品数", dataIndex: "itemCount" },
            {
              title: "状态",
              render: (_, row) => (
                <Tag>{row.status === "draft" ? "草稿" : "已归档"}</Tag>
              ),
            },
            { title: "修订", dataIndex: "revision" },
            {
              title: "操作",
              render: (_, row) => (
                <Button onClick={() => void open(row.id)}>
                  {writable ? "维护草稿" : "查看草稿"}
                </Button>
              ),
            },
          ]}
        />
      )}
      <Modal
        title={
          editing?.record
            ? `奖池草稿 · ${editing.record.title}`
            : "新建奖池草稿"
        }
        open={!!editing}
        width={1000}
        style={{ top: 24 }}
        styles={{
          body: { maxHeight: "calc(100vh - 180px)", overflowY: "auto" },
        }}
        maskClosable={false}
        destroyOnClose
        onCancel={() => {
          if (!saveLock.current && !publicationLock.current) {
            generation.current++;
            setEditing(undefined);
          }
        }}
        cancelText="关闭"
        okText="保存草稿并检查"
        confirmLoading={saving}
        onOk={() => void save()}
        okButtonProps={{ disabled, "aria-label": "保存草稿并检查" }}
        cancelButtonProps={{ disabled: saving }}
        closable={!saving}
      >
        {opening ? (
          <Spin aria-label="载入奖池草稿" />
        ) : (
          <Space direction="vertical" size="middle" style={{ width: "100%" }}>
            {formError && (
              <Alert
                type="error"
                message={formError}
                action={
                  canReload ? (
                    <Button onClick={() => void open(editing?.id)}>
                      重新载入
                    </Button>
                  ) : undefined
                }
              />
            )}
            <label>
              奖池名称
              <Input
                aria-label="奖池草稿名称"
                maxLength={80}
                value={title}
                disabled={disabled}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label>
              所属商家
              <ReferenceSelect
                kind="merchant"
                value={config.merchantId ?? undefined}
                label={merchantName}
                disabled={disabled}
                onChange={(id, label) => {
                  field("merchantId", id);
                  setMerchantName(label ?? "");
                }}
              />
            </label>
            <Space wrap>
              <label>
                奖池类型
                <Select
                  aria-label="奖池类型"
                  value={config.tier}
                  disabled={disabled}
                  style={{ width: 150 }}
                  onChange={(value) => field("tier", value)}
                  options={[
                    { value: "standard", label: "普通池" },
                    { value: "limited", label: "限定池" },
                    { value: "daily_free", label: "每日免费池" },
                  ]}
                />
              </label>
              <label>
                计价单位
                <Select
                  aria-label="奖池计价单位"
                  value={config.currency}
                  disabled={disabled}
                  style={{ width: 130 }}
                  onChange={(value) => field("currency", value)}
                  options={[
                    { value: "diamond", label: "钻石" },
                    { value: "gacha_ticket", label: "扭蛋券" },
                  ]}
                />
              </label>
              <label>
                单抽价格
                <InputNumber
                  aria-label="奖池单抽价格"
                  value={config.unitPriceAmount}
                  min={0}
                  max={1000000}
                  precision={0}
                  disabled={disabled}
                  onChange={(value) => field("unitPriceAmount", value)}
                />
              </label>
              <label>
                保底抽数
                <InputNumber
                  aria-label="保底抽数"
                  placeholder="未配置"
                  value={config.pityEvery}
                  min={1}
                  max={1000000}
                  precision={0}
                  disabled={disabled}
                  onChange={(value) => field("pityEvery", value)}
                />
              </label>
            </Space>
            <Space wrap>
              <label>
                开始时间（北京时间）
                <Input
                  aria-label="草稿开始时间"
                  type="datetime-local"
                  value={toLocalTime(config.startsAt)}
                  disabled={disabled}
                  onChange={(e) => field("startsAt", toIsoTime(e.target.value))}
                />
              </label>
              <label>
                结束时间（北京时间）
                <Input
                  aria-label="草稿结束时间"
                  type="datetime-local"
                  value={toLocalTime(config.endsAt)}
                  disabled={disabled}
                  onChange={(e) => field("endsAt", toIsoTime(e.target.value))}
                />
              </label>
            </Space>
            <label>
              题材标签
              <Select
                aria-label="奖池题材标签"
                mode="tags"
                maxCount={10}
                style={{ width: "100%" }}
                value={config.themes}
                disabled={disabled}
                tokenSeparators={[",", "，"]}
                onChange={(value) => field("themes", value)}
              />
            </label>
            <ReferenceSelect
              kind="artwork"
              disabled={disabled || config.items.length >= 100}
              onChange={(id, label) => {
                if (!id || config.items.some((item) => item.productId === id))
                  return;
                setNames((old) => ({ ...old, [id]: label ?? id }));
                field("items", [
                  ...config.items,
                  { productId: id, rarity: "normal", stock: 1, weightBps: 1 },
                ]);
              }}
            />
            <Table<PoolDraftItem>
              rowKey="productId"
              dataSource={config.items}
              pagination={false}
              size="small"
              scroll={{ x: 760 }}
              columns={[
                {
                  title: "作品",
                  render: (_, item) => names[item.productId] ?? item.productId,
                },
                {
                  title: "款式",
                  render: (_, item, index) => (
                    <Select
                      aria-label={`第${index + 1}件款式`}
                      disabled={disabled}
                      style={{ width: 100 }}
                      value={item.rarity}
                      options={[
                        { value: "normal", label: "普通款" },
                        { value: "rare", label: "稀有款" },
                        { value: "hidden", label: "隐藏款" },
                      ]}
                      onChange={(value) =>
                        itemField(item.productId, { rarity: value })
                      }
                    />
                  ),
                },
                {
                  title: "初始库存",
                  render: (_, item, index) => (
                    <InputNumber
                      aria-label={`第${index + 1}件库存`}
                      disabled={disabled}
                      value={item.stock}
                      min={1}
                      max={1000000}
                      precision={0}
                      onChange={(value) =>
                        itemField(item.productId, { stock: value ?? 0 })
                      }
                    />
                  ),
                },
                {
                  title: "初始权重（万分比）",
                  render: (_, item, index) => (
                    <InputNumber
                      aria-label={`第${index + 1}件权重`}
                      disabled={disabled}
                      value={item.weightBps}
                      min={1}
                      max={10000}
                      precision={0}
                      onChange={(value) =>
                        itemField(item.productId, { weightBps: value ?? 0 })
                      }
                    />
                  ),
                },
                {
                  title: "操作",
                  render: (_, item) => (
                    <Button
                      disabled={disabled}
                      onClick={() =>
                        field(
                          "items",
                          config.items.filter(
                            (row) => row.productId !== item.productId,
                          ),
                        )
                      }
                    >
                      移除
                    </Button>
                  ),
                },
              ]}
            />
            <Typography.Text>
              当前权重合计：
              {config.items.reduce((sum, item) => sum + item.weightBps, 0)} /
              10000。10000 表示 100%；实际抽取概率还受剩余库存及保底规则影响。
            </Typography.Text>
            <label>
              内部备注
              <Input.TextArea
                aria-label="奖池内部备注"
                maxLength={2000}
                rows={3}
                disabled={disabled}
                value={config.adminNotes}
                onChange={(e) => field("adminNotes", e.target.value)}
              />
            </label>
            {editing?.record && (
              <label>
                草稿状态
                <Select
                  aria-label="草稿状态"
                  style={{ width: 150 }}
                  disabled={disabled}
                  value={draftStatus}
                  onChange={setDraftStatus}
                  options={[
                    { value: "draft", label: "草稿" },
                    { value: "archived", label: "已归档" },
                  ]}
                />
              </label>
            )}
            {editing?.record && (
              <Alert
                type={
                  editing.record.preparationIssues.length ? "warning" : "info"
                }
                message={`已保存修订 ${editing.record.revision} 的准备检查`}
                description={
                  editing.record.preparationIssues.length ? (
                    <ul>
                      {editing.record.preparationIssues.map((issue) => (
                        <li key={issue}>{issue}</li>
                      ))}
                    </ul>
                  ) : (
                    "当前未发现资料缺项。发布时仍会重新核验素材和合作关系。"
                  )
                }
              />
            )}
            {editing?.record && (
              <PoolPublishing
                key={editing.id}
                record={editing.record}
                disabled={disabled}
                unsaved={
                  title !== editing.record.title ||
                  draftStatus !== editing.record.status ||
                  JSON.stringify(config) !==
                    JSON.stringify(editing.record.config)
                }
                onBusy={(value) => {
                  publicationLock.current = value;
                  setPublishing(value);
                }}
                onConflict={() => setCanReload(true)}
                onUpdated={(record) => {
                  fill(record);
                  setRefresh((v) => v + 1);
                }}
              />
            )}
          </Space>
        )}
      </Modal>
    </section>
  );
}
