"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Alert,
  Button,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from "antd";
import {
  ArtworkFields,
  ImageProductCategory,
  artworkStatusLabel,
  categoryLabel,
  type ArtworkPage,
  type ArtworkStatus,
  type ArtworkView,
} from "@lumio/shared";
import { adminApi, AdminApiError } from "@/lib/api";
import { useAdminProfile } from "./AdminProfileContext";
import { ArtworkMedia } from "./ArtworkMedia";

export function Artworks() {
  const profile = useAdminProfile();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [media, setMedia] = useState<ArtworkView>();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<ArtworkStatus>();
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState<ArtworkPage>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<{
    id: string;
    record?: ArtworkView;
  }>();
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("illustration");
  const [notes, setNotes] = useState("");
  const [draftStatus, setDraftStatus] = useState<"draft" | "archived">("draft");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [canReload, setCanReload] = useState(false);
  const writable =
    profile?.role === "owner" && (!editing?.record || editing.record.editable);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    adminApi
      .artworks({ q: search, status, page, pageSize: 20 }, controller.signal)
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
  }, [search, status, page, refresh]);

  const open = (record?: ArtworkView) => {
    setEditing({ id: record?.id ?? crypto.randomUUID(), record });
    setTitle(record?.title ?? "");
    setCategory(record?.category ?? "illustration");
    setNotes(record?.adminNotes ?? "");
    setDraftStatus(record?.status === "archived" ? "archived" : "draft");
    setFormError("");
    setCanReload(false);
  };
  const reload = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      open(await adminApi.artwork(editing.id));
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "重新载入失败");
    } finally {
      setSaving(false);
    }
  };
  const save = async () => {
    if (!editing || !writable || saving) return;
    const parsed = ArtworkFields.safeParse({
      title,
      category,
      adminNotes: notes,
    });
    if (!parsed.success) {
      setFormError("请填写 1–80 字的作品名称、作品分类，备注不超过 2000 字");
      return;
    }
    setSaving(true);
    setFormError("");
    setCanReload(false);
    try {
      if (editing.record)
        await adminApi.updateArtwork(editing.id, {
          ...parsed.data,
          revision: editing.record.revision,
          status: draftStatus,
        });
      else await adminApi.createArtwork({ ...parsed.data, id: editing.id });
      setEditing(undefined);
      setRefresh((n) => n + 1);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "保存失败，请重试");
      setCanReload(e instanceof AdminApiError && e.status === 409);
    } finally {
      setSaving(false);
    }
  };
  const categories = ImageProductCategory.options.map((value) => ({
    value,
    label: categoryLabel[value],
  }));
  if (!categories.some((option) => option.value === category))
    categories.push({
      value: category as (typeof categories)[number]["value"],
      label: categoryLabel[category as keyof typeof categoryLabel] ?? category,
    });
  return (
    <section>
      <Typography.Title level={2}>作品建档</Typography.Title>
      <Typography.Paragraph>
        建立图片作品草稿，整理名称、分类和内部备注，再维护画师署名。草稿须完成素材准备与奖池发布后才能供用户抽取。
      </Typography.Paragraph>
      <Space wrap style={{ marginBottom: 20 }}>
        <Input.Search
          aria-label="搜索建档作品"
          placeholder="输入作品名称"
          enterButton="搜索"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onSearch={(value) => {
            setSearch(value.trim());
            setPage(1);
          }}
        />
        <Select
          aria-label="筛选作品状态"
          placeholder="全部状态"
          allowClear
          style={{ width: 150 }}
          value={status}
          options={Object.entries(artworkStatusLabel).map(([value, label]) => ({
            value,
            label,
          }))}
          onChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
        />
        <Button onClick={() => setRefresh((n) => n + 1)}>刷新列表</Button>
        <Button
          type="primary"
          disabled={profile?.role !== "owner"}
          onClick={() => open()}
        >
          新建作品
        </Button>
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
        <Table<ArtworkView>
          rowKey="id"
          loading={loading}
          dataSource={data?.items ?? []}
          scroll={{ x: 1000 }}
          locale={{ emptyText: "没有符合条件的作品" }}
          pagination={{
            current: page,
            pageSize: 20,
            total: data?.total ?? 0,
            showSizeChanger: false,
            onChange: setPage,
          }}
          columns={[
            { title: "作品名称", dataIndex: "title" },
            {
              title: "分类",
              render: (_, row) =>
                categoryLabel[row.category as keyof typeof categoryLabel] ??
                row.category,
            },
            {
              title: "状态",
              render: (_, row) => (
                <Tag color={row.status === "draft" ? "blue" : "default"}>
                  {artworkStatusLabel[row.status]}
                </Tag>
              ),
            },
            {
              title: "画师署名",
              render: (_, row) =>
                row.artists.map((a) => a.displayName).join("、") || "待补录",
            },
            {
              title: "关联情况",
              render: (_, row) =>
                `${row.fileCount} 个文件 · ${row.poolItemCount} 个奖池条目 · ${row.entitlementCount} 份权益`,
            },
            { title: "版本", dataIndex: "revision" },
            {
              title: "操作",
              render: (_, row) => (
                <Space>
                  <Button onClick={() => setMedia(row)}>
                    {profile?.role === "owner" ? "管理母版" : "查看母版"}
                  </Button>
                  <Button onClick={() => open(row)}>
                    {row.editable && profile?.role === "owner"
                      ? "编辑"
                      : "查看"}
                  </Button>
                  <Button
                    onClick={() =>
                      router.push(`/products?id=${encodeURIComponent(row.id)}`)
                    }
                  >
                    {profile?.role === "owner" ? "维护署名" : "查看署名"}
                  </Button>
                </Space>
              ),
            },
          ]}
        />
      )}
      {media && (
        <ArtworkMedia
          id={media.id}
          title={media.title}
          onClose={() => {
            setMedia(undefined);
            setRefresh((n) => n + 1);
          }}
        />
      )}
      <Modal
        title={editing?.record ? "作品资料" : "新建作品"}
        open={Boolean(editing)}
        onCancel={() => {
          if (!saving) setEditing(undefined);
        }}
        closable={!saving}
        maskClosable={!saving}
        footer={[
          <Button
            key="cancel"
            disabled={saving}
            onClick={() => setEditing(undefined)}
          >
            关闭
          </Button>,
          ...(writable
            ? [
                <Button
                  key="save"
                  type="primary"
                  aria-label="保存作品"
                  aria-busy={saving}
                  disabled={saving}
                  loading={saving}
                  onClick={save}
                >
                  保存作品
                </Button>,
              ]
            : []),
        ]}
      >
        {editing?.record?.blockedReason && (
          <Alert
            type="info"
            showIcon
            message={editing.record.blockedReason}
            style={{ marginBottom: 16 }}
          />
        )}
        {formError && (
          <Alert
            type="error"
            showIcon
            message={formError}
            style={{ marginBottom: 16 }}
            action={
              canReload ? (
                <Button disabled={saving} onClick={reload}>
                  重新载入
                </Button>
              ) : undefined
            }
          />
        )}
        <div style={{ display: "grid", gap: 12 }}>
          <label htmlFor="artwork-title">作品名称</label>
          <Input
            id="artwork-title"
            value={title}
            maxLength={80}
            disabled={!writable || saving}
            onChange={(e) => setTitle(e.target.value)}
          />
          <label htmlFor="artwork-category">作品分类</label>
          <Select
            id="artwork-category"
            value={category}
            options={categories}
            disabled={!writable || saving}
            onChange={setCategory}
          />
          <label htmlFor="artwork-notes">内部备注</label>
          <Input.TextArea
            id="artwork-notes"
            value={notes}
            maxLength={2000}
            rows={4}
            showCount
            disabled={!writable || saving}
            onChange={(e) => setNotes(e.target.value)}
          />
          <Typography.Text type="secondary">
            备注仅供后台整理，不会展示给用户。
          </Typography.Text>
          {editing?.record && editing.record.status !== "legacy" && (
            <>
              <label htmlFor="artwork-status">作品状态</label>
              <Select
                id="artwork-status"
                value={draftStatus}
                options={[
                  { value: "draft", label: "草稿" },
                  { value: "archived", label: "已归档" },
                ]}
                disabled={!writable || saving}
                onChange={setDraftStatus}
              />
              <Typography.Text type="secondary">
                归档后保留资料，可恢复为草稿。作品进入奖池或关联交付资料后，须通过相应版本管理调整。
              </Typography.Text>
            </>
          )}
        </div>
      </Modal>
    </section>
  );
}
