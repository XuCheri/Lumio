"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Button,
  Checkbox,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Typography,
} from "antd";
import type {
  AttributionKind,
  AttributionPage,
  AttributionRecord,
  SupplyProfileView,
} from "@lumio/shared";
import { adminApi } from "@/lib/api";
import { useAdminProfile } from "./AdminProfileContext";

export function Attributions({
  kind,
  initialId,
}: {
  kind: AttributionKind;
  initialId?: string;
}) {
  const profile = useAdminProfile();
  const readOnly = profile?.role !== "owner";
  const products = kind === "products";
  const label = products ? "作品署名" : "奖池归属";
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [unmapped, setUnmapped] = useState(false);
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState<AttributionPage>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<AttributionRecord>();
  const [selected, setSelected] = useState<string[]>([]);
  const [options, setOptions] = useState<SupplyProfileView[]>([]);
  const [knownOptions, setKnownOptions] = useState<SupplyProfileView[]>([]);
  const [optionSearch, setOptionSearch] = useState("");
  const [optionError, setOptionError] = useState("");
  const [optionLoading, setOptionLoading] = useState(false);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    adminApi
      .attributions(
        kind,
        {
          q: search,
          page,
          pageSize: 20,
          unmapped: unmapped ? "yes" : undefined,
        },
        controller.signal,
      )
      .then(setData)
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
  }, [kind, search, page, unmapped, refresh]);

  useEffect(() => {
    if (!editing) return;
    const controller = new AbortController();
    setOptionError("");
    setOptionLoading(true);
    const timer = setTimeout(() => {
      adminApi
        .supply(
          products ? "artists" : "merchants",
          { status: "active", q: optionSearch, pageSize: 100 },
          controller.signal,
        )
        .then((result) => {
          setOptions(result.items);
          setKnownOptions((previous) => [
            ...new Map(
              [...previous, ...result.items].map((p) => [p.id, p]),
            ).values(),
          ]);
          if (result.total > 100)
            setOptionError("匹配超过 100 条，请输入更完整的名称缩小范围");
        })
        .catch((e: Error) => {
          if (!controller.signal.aborted) {
            setOptions([]);
            setOptionError(e.message);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setOptionLoading(false);
        });
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [editing, products, optionSearch]);

  const open = useCallback(
    (record: AttributionRecord) => {
      setEditing(record);
      setSelected(
        products
          ? record.artists.map((a) => a.id)
          : record.merchant
            ? [record.merchant.id]
            : [],
      );
      setFormError("");
      setOptionSearch("");
      setOptions([]);
      setKnownOptions([]);
    },
    [products],
  );
  useEffect(() => {
    if (!initialId) return;
    let cancelled = false;
    adminApi
      .attribution(kind, initialId)
      .then((record) => {
        if (!cancelled) open(record);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [initialId, kind, open]);
  const reload = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      open(await adminApi.attribution(kind, editing.id));
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "载入失败");
    } finally {
      setSaving(false);
    }
  };
  const save = async () => {
    if (!editing || readOnly || saving) return;
    setSaving(true);
    setFormError("");
    try {
      await adminApi.setAttribution(
        kind,
        editing.id,
        products
          ? { revision: editing.revision, artistIds: selected }
          : { revision: editing.revision, merchantId: selected[0] ?? null },
      );
      setEditing(undefined);
      setRefresh((n) => n + 1);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };
  const choices = new Map(
    [
      ...knownOptions.filter((p) => selected.includes(p.id)),
      ...(editing?.artists ?? []),
      ...(editing?.merchant ? [editing.merchant] : []),
      ...options,
    ].map((p) => [
      p.id,
      { label: `${p.displayName} (${p.id.slice(0, 8)})`, value: p.id },
    ]),
  );
  const moveUp = (index: number) =>
    setSelected((ids) => {
      const next = [...ids];
      [next[index - 1], next[index]] = [next[index]!, next[index - 1]!];
      return next;
    });
  return (
    <section>
      <Typography.Title level={2}>{label}</Typography.Title>
      <Typography.Paragraph>
        {products
          ? "按展示顺序维护作品的画师署名，最多 20 位。署名不代表签约或商用授权。"
          : "为已有奖池指定负责商家。旧店铺信息仅供核对，归属需要明确补录。"}
      </Typography.Paragraph>
      <Space wrap style={{ marginBottom: 20 }}>
        <Input.Search
          aria-label={`搜索${products ? "作品" : "奖池"}名称`}
          placeholder="输入名称"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onSearch={(value) => {
            setSearch(value.trim());
            setPage(1);
          }}
          enterButton="搜索"
        />
        <Checkbox
          checked={unmapped}
          onChange={(e) => {
            setUnmapped(e.target.checked);
            setPage(1);
          }}
        >
          仅待补录
        </Checkbox>
        <Button onClick={() => setRefresh((n) => n + 1)}>刷新列表</Button>
      </Space>
      {error ? (
        <Alert
          type="error"
          showIcon
          message={error}
          action={
            <Button onClick={() => setRefresh((n) => n + 1)}>重试</Button>
          }
        />
      ) : (
        <Table<AttributionRecord>
          rowKey="id"
          loading={loading}
          dataSource={data?.items ?? []}
          locale={{ emptyText: "没有符合条件的内容" }}
          scroll={{ x: 750 }}
          pagination={{
            current: page,
            pageSize: 20,
            total: data?.total ?? 0,
            showSizeChanger: false,
            onChange: setPage,
          }}
          columns={[
            { title: "名称", dataIndex: "title" },
            {
              title: products ? "画师署名（顺序）" : "负责商家",
              render: (_, row) =>
                products
                  ? row.artists.map((a) => a.displayName).join("、") || "待补录"
                  : (row.merchant?.displayName ?? "待补录"),
            },
            ...(!products
              ? [{ title: "旧店铺信息", dataIndex: "legacyLabel" }]
              : []),
            { title: "版本", dataIndex: "revision" },
            {
              title: "操作",
              render: (_, row) => (
                <Button
                  disabled={profile?.role !== "owner"}
                  onClick={() => open(row)}
                >
                  编辑
                </Button>
              ),
            },
          ]}
        />
      )}
      <Modal
        title={`编辑${label}`}
        open={Boolean(editing)}
        onCancel={() => {
          if (!saving) setEditing(undefined);
        }}
        footer={[
          <Button
            key="cancel"
            disabled={saving}
            onClick={() => setEditing(undefined)}
          >
            取消
          </Button>,
          <Button
            key="save"
            type="primary"
            aria-label="保存"
            aria-busy={saving}
            disabled={saving || readOnly}
            loading={saving}
            onClick={save}
          >
            保存
          </Button>,
        ]}
        maskClosable={!saving}
        closable={!saving}
      >
        <Typography.Paragraph>{editing?.title}</Typography.Paragraph>
        {formError && (
          <Alert
            type="error"
            showIcon
            message={formError}
            action={
              <Button disabled={saving} onClick={reload}>
                重新载入
              </Button>
            }
            style={{ marginBottom: 12 }}
          />
        )}
        <label htmlFor="attribution-selection">
          {products ? "画师署名" : "负责商家"}
        </label>
        <Select
          id="attribution-selection"
          aria-label={products ? "画师署名" : "负责商家"}
          style={{ width: "100%", marginTop: 8 }}
          mode={products ? "multiple" : undefined}
          showSearch
          allowClear
          filterOption={false}
          loading={optionLoading}
          disabled={saving || readOnly}
          placeholder="输入名称搜索资料"
          options={[...choices.values()]}
          onSearch={setOptionSearch}
          searchValue={optionSearch}
          value={products ? selected : selected[0]}
          onChange={(value: string | string[] | undefined) => {
            setSelected(Array.isArray(value) ? value : value ? [value] : []);
            setOptionSearch("");
          }}
        />
        {optionError && (
          <Typography.Paragraph type="warning">
            {optionError}
          </Typography.Paragraph>
        )}
        {products &&
          selected.map((id, index) => (
            <div
              key={id}
              style={{
                display: "flex",
                justifyContent: "space-between",
                marginTop: 10,
              }}
            >
              <span>
                {index + 1}. {choices.get(id)?.label ?? id}
              </span>
              <Button
                size="small"
                disabled={index === 0 || saving || readOnly}
                onClick={() => moveUp(index)}
                aria-label={`上移第 ${index + 1} 位画师`}
              >
                上移
              </Button>
            </div>
          ))}
        <Typography.Paragraph type="secondary" style={{ marginTop: 16 }}>
          清空后标记为待补录。保存会立即更新公开目录；已生成的抽取和权益记录保留当时的署名。
        </Typography.Paragraph>
      </Modal>
    </section>
  );
}
