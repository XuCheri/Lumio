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
  Table,
  Tag,
  Typography,
} from "antd";
import {
  HomeAdFields,
  HomeAdPlacement,
  HomeAdStatus,
  HomeAdTarget,
  HOME_AD_IMAGE_MAX_BYTES,
  PublicAdImageUrl,
  homeAdImagePreviewUrl,
  homeAdPlacementLabel,
  homeAdStatusLabel,
  homeAdTargetLabel,
  homeAdVisibilityLabel,
  isHomeAdEntityTarget,
  type HomeAdPage,
  type HomeAdView,
  type HomeAdTargetOption,
} from "@lumio/shared";
import { adminApi, AdminApiError } from "@/lib/api";
import { useAdminProfile } from "./AdminProfileContext";

const empty: HomeAdFields = {
  title: "",
  subtitle: "",
  imageUrl: "",
  placement: "hero",
  sortOrder: 0,
  targetKind: "none",
  targetId: null,
  startsAt: null,
  endsAt: null,
};
const localTime = (value: string | null) =>
  value
    ? new Date(Date.parse(value) + 8 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 16)
    : "";
const isoTime = (value: string) =>
  value ? new Date(value + "+08:00").toISOString() : null;
const displayTime = (value: string | null, fallback: string) =>
  value ? localTime(value).replace("T", " ") : fallback;
type ImageSelection = { adId: string; file: File; requestId: string };
type ImageUpload = {
  status: "uploading" | "failed" | "ready";
  message: string;
  canRetry?: boolean;
};
export function HomeAds() {
  const profile = useAdminProfile();
  const owner = profile?.role === "owner";
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [placement, setPlacement] = useState<HomeAdPlacement>();
  const [status, setStatus] = useState<HomeAdStatus>();
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState<HomeAdPage>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<{ id: string; record?: HomeAdView }>();
  const [fields, setFields] = useState<HomeAdFields>(empty);
  const [draftStatus, setDraftStatus] = useState<HomeAdStatus>("draft");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [canReload, setCanReload] = useState(false);
  const [targets, setTargets] = useState<HomeAdTargetOption[]>([]);
  const [targetSearch, setTargetSearch] = useState("");
  const [targetRefresh, setTargetRefresh] = useState(0);
  const [targetError, setTargetError] = useState("");
  const [targetLoading, setTargetLoading] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const [imageUpload, setImageUpload] = useState<ImageUpload>();
  const imageSelection = useRef<ImageSelection>();
  const imageController = useRef<AbortController>();
  const imageGeneration = useRef(0);
  const imageUploading = useRef(false);
  const uploading = imageUpload?.status === "uploading";
  const resetImageUpload = () => {
    imageGeneration.current += 1;
    imageController.current?.abort();
    imageController.current = undefined;
    imageSelection.current = undefined;
    imageUploading.current = false;
    setImageUpload(undefined);
  };
  useEffect(
    () => () => {
      imageGeneration.current += 1;
      imageController.current?.abort();
    },
    [],
  );
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    adminApi
      .homeAds({ q, placement, status, page, pageSize: 20 }, controller.signal)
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
  }, [q, placement, status, page, refresh]);
  useEffect(() => {
    setTargets([]);
    setTargetError("");
    if (!editing || !isHomeAdEntityTarget(fields.targetKind)) {
      setTargetLoading(false);
      return;
    }
    const controller = new AbortController();
    setTargetLoading(true);
    const timer = setTimeout(() => {
      adminApi
        .homeAdTargets(
          fields.targetKind as "pool" | "artist" | "merchant",
          targetSearch,
          controller.signal,
        )
        .then(setTargets)
        .catch((e: Error) => {
          if (!controller.signal.aborted) setTargetError(e.message);
        })
        .finally(() => {
          if (!controller.signal.aborted) setTargetLoading(false);
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [editing?.id, fields.targetKind, targetSearch, targetRefresh]);
  useEffect(() => setImageFailed(false), [fields.imageUrl]);
  const open = (record?: HomeAdView) => {
    resetImageUpload();
    setImageFailed(false);
    setEditing({ id: record?.id ?? crypto.randomUUID(), record });
    setFields(
      record
        ? {
            title: record.title,
            subtitle: record.subtitle,
            imageUrl: record.imageUrl,
            placement: record.placement,
            sortOrder: record.sortOrder,
            targetKind: record.targetKind,
            targetId: record.targetId,
            startsAt: record.startsAt,
            endsAt: record.endsAt,
          }
        : empty,
    );
    setDraftStatus(record?.status ?? "draft");
    setFormError("");
    setCanReload(false);
    setTargetSearch("");
  };
  const close = () => {
    if (saving) return;
    resetImageUpload();
    setEditing(undefined);
  };
  const uploadImage = async (selection: ImageSelection) => {
    if (!owner || saving || imageUploading.current) return;
    const generation = imageGeneration.current;
    const controller = new AbortController();
    imageController.current = controller;
    imageUploading.current = true;
    setImageUpload({ status: "uploading", message: "正在上传图片…" });
    const current = () =>
      generation === imageGeneration.current &&
      imageSelection.current === selection &&
      !controller.signal.aborted;
    try {
      const result = await adminApi.uploadHomeAdImage(
        selection.adId,
        selection.requestId,
        selection.file,
        controller.signal,
      );
      if (!current()) return;
      setFields((previous) => ({ ...previous, imageUrl: result.imageUrl }));
      setImageFailed(false);
      imageSelection.current = undefined;
      setImageUpload({ status: "ready", message: "图片已上传，请保存广告。" });
    } catch (error) {
      if (!current()) return;
      const detail =
        error instanceof AdminApiError
          ? error.message
          : "网络连接中断，请检查网络后重试";
      setImageUpload({
        status: "failed",
        message: `${detail}。原图片保持不变。`,
        canRetry: true,
      });
    } finally {
      if (generation === imageGeneration.current) {
        imageUploading.current = false;
        imageController.current = undefined;
      }
    }
  };
  const selectImage = (file?: File) => {
    if (!file || !editing || !owner || saving) return;
    resetImageUpload();
    if (!file.size || file.size > HOME_AD_IMAGE_MAX_BYTES) {
      setImageUpload({
        status: "failed",
        message: "请选择不超过 8 MB 的非空图片。原图片保持不变。",
      });
      return;
    }
    if (
      !(
        ["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
        (!file.type && /\.(png|jpe?g|webp)$/i.test(file.name))
      )
    ) {
      setImageUpload({
        status: "failed",
        message: "请选择 PNG、JPEG 或 WebP 图片。原图片保持不变。",
      });
      return;
    }
    const selection = {
      adId: editing.id,
      file,
      requestId: crypto.randomUUID(),
    };
    imageSelection.current = selection;
    void uploadImage(selection);
  };
  const reload = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      open(await adminApi.homeAd(editing.id));
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "重新载入失败");
    } finally {
      setSaving(false);
    }
  };
  const save = async () => {
    if (!editing || !owner || saving || imageUploading.current) return;
    const parsed = HomeAdFields.safeParse(fields);
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? "请检查广告配置");
      return;
    }
    setSaving(true);
    setFormError("");
    setCanReload(false);
    try {
      if (editing.record)
        await adminApi.updateHomeAd(editing.id, {
          ...parsed.data,
          revision: editing.record.revision,
          status: draftStatus,
        });
      else await adminApi.createHomeAd({ ...parsed.data, id: editing.id });
      resetImageUpload();
      setEditing(undefined);
      setRefresh((v) => v + 1);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "保存失败，请重试");
      setCanReload(e instanceof AdminApiError && e.status === 409);
    } finally {
      setSaving(false);
    }
  };
  const change = <K extends keyof HomeAdFields>(
    key: K,
    value: HomeAdFields[K],
  ) => setFields((current) => ({ ...current, [key]: value }));
  const targetOptions = targets.map((t) => ({
    value: t.id,
    label: `${t.label} (${t.id})`,
  }));
  if (fields.targetId && !targets.some((t) => t.id === fields.targetId))
    targetOptions.unshift({
      value: fields.targetId,
      label:
        editing?.record?.targetLabel ?? `未公开或已下架（${fields.targetId}）`,
    });
  return (
    <section>
      <Typography.Title level={2}>首页广告</Typography.Title>
      <Typography.Paragraph type="secondary">
        维护首页主图和推广位。时间统一为北京时间；排序数字越小越靠前，同序按广告
        ID 稳定排列。下架保留历史记录。
      </Typography.Paragraph>
      <Space wrap style={{ marginBottom: 16 }}>
        <Input.Search
          aria-label="搜索首页广告"
          placeholder="搜索标题或副标题"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onSearch={(value) => {
            setQ(value);
            setPage(1);
          }}
          style={{ width: 260 }}
        />
        <Select
          aria-label="筛选广告位"
          placeholder="全部广告位"
          allowClear
          value={placement}
          options={HomeAdPlacement.options.map((value) => ({
            value,
            label: homeAdPlacementLabel[value],
          }))}
          onChange={(value) => {
            setPlacement(value);
            setPage(1);
          }}
          style={{ width: 155 }}
        />
        <Select
          aria-label="筛选广告状态"
          placeholder="全部状态"
          allowClear
          value={status}
          options={HomeAdStatus.options.map((value) => ({
            value,
            label: homeAdStatusLabel[value],
          }))}
          onChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
          style={{ width: 135 }}
        />
        <Button onClick={() => setRefresh((v) => v + 1)}>刷新广告</Button>
        {owner && (
          <Button type="primary" onClick={() => open()}>
            新建广告
          </Button>
        )}
      </Space>
      {error && (
        <Alert
          type="error"
          message={error}
          action={
            <Button onClick={() => setRefresh((v) => v + 1)}>重试</Button>
          }
        />
      )}
      <Table<HomeAdView>
        rowKey="id"
        loading={loading}
        dataSource={data?.items ?? []}
        scroll={{ x: 1100 }}
        pagination={{
          current: page,
          pageSize: 20,
          total: data?.total ?? 0,
          showSizeChanger: false,
          onChange: setPage,
        }}
        columns={[
          {
            title: "广告标题",
            dataIndex: "title",
            width: 190,
            render: (_, r) => (
              <>
                <strong>{r.title}</strong>
                <div style={{ color: "#708590" }}>{r.subtitle}</div>
              </>
            ),
          },
          {
            title: "广告位",
            dataIndex: "placement",
            render: (v: HomeAdPlacement) => homeAdPlacementLabel[v],
          },
          { title: "排序", dataIndex: "sortOrder", width: 65 },
          {
            title: "状态",
            dataIndex: "status",
            render: (_, r) => (
              <Space direction="vertical" size={2}>
                <Tag>{homeAdStatusLabel[r.status]}</Tag>
                {r.status === "live" && (
                  <Tag color={r.visibility === "visible" ? "green" : "orange"}>
                    {homeAdVisibilityLabel[r.visibility]}
                  </Tag>
                )}
              </Space>
            ),
          },
          {
            title: "展示时间（北京）",
            render: (_, r) => (
              <>
                {displayTime(r.startsAt, "立即开始")}
                <br />
                {displayTime(r.endsAt, "长期展示")}
              </>
            ),
          },
          {
            title: "跳转",
            render: (_, r) => (
              <>
                {homeAdTargetLabel[r.targetKind]}
                {r.targetId && <div>{r.targetLabel ?? "目标不可用"}</div>}
              </>
            ),
          },
          {
            title: "操作",
            fixed: "right",
            width: 90,
            onCell: () => ({ style: { background: "#f5fcff" } }),
            onHeaderCell: () => ({ style: { background: "#f5fcff" } }),
            render: (_, r) => (
              <Button onClick={() => open(r)}>{owner ? "编辑" : "查看"}</Button>
            ),
          },
        ]}
      />
      <Modal
        title={editing?.record ? (owner ? "编辑广告" : "查看广告") : "新建广告"}
        open={Boolean(editing)}
        onCancel={close}
        width={660}
        styles={{
          body: {
            maxHeight: "calc(100dvh - 220px)",
            overflowY: "auto",
            overflowX: "hidden",
          },
        }}
        footer={
          <Space>
            {canReload && (
              <Button loading={saving} onClick={() => void reload()}>
                重新载入
              </Button>
            )}
            <Button disabled={saving} onClick={close}>
              关闭
            </Button>
            {owner && (
              <Button
                type="primary"
                aria-label={editing?.record ? "保存广告" : "保存草稿"}
                disabled={saving || uploading}
                loading={saving}
                onClick={() => void save()}
              >
                {editing?.record ? "保存广告" : "保存草稿"}
              </Button>
            )}
          </Space>
        }
      >
        <Space direction="vertical" size={12} style={{ width: "100%" }}>
          {formError && <Alert type="error" message={formError} />}
          <label>
            广告标题
            <Input
              aria-label="广告标题"
              value={fields.title}
              maxLength={80}
              disabled={!owner || saving}
              onChange={(e) => change("title", e.target.value)}
            />
          </label>
          <label>
            广告副标题
            <Input
              aria-label="广告副标题"
              value={fields.subtitle}
              maxLength={120}
              disabled={!owner || saving}
              onChange={(e) => change("subtitle", e.target.value)}
            />
          </label>
          <Space wrap>
            <label>
              展示广告位
              <Select
                aria-label="展示广告位"
                value={fields.placement}
                disabled={!owner || saving}
                options={HomeAdPlacement.options.map((value) => ({
                  value,
                  label: homeAdPlacementLabel[value],
                }))}
                onChange={(v) => change("placement", v)}
                style={{ display: "block", width: 160 }}
              />
            </label>
            <label>
              排序数字
              <InputNumber
                aria-label="排序数字"
                min={0}
                max={10000}
                precision={0}
                value={fields.sortOrder}
                disabled={!owner || saving}
                onChange={(v) => change("sortOrder", v ?? 0)}
                style={{ display: "block" }}
              />
            </label>
            {editing?.record && (
              <label>
                广告状态
                <Select
                  aria-label="广告状态"
                  value={draftStatus}
                  disabled={!owner || saving}
                  options={HomeAdStatus.options.map((value) => ({
                    value,
                    label: homeAdStatusLabel[value],
                  }))}
                  onChange={setDraftStatus}
                  style={{ display: "block", width: 140 }}
                />
              </label>
            )}
          </Space>
          <label>
            跳转类型
            <Select
              aria-label="跳转类型"
              value={fields.targetKind}
              disabled={!owner || saving}
              options={HomeAdTarget.options.map((value) => ({
                value,
                label: homeAdTargetLabel[value],
              }))}
              onChange={(v) => {
                setFields((f) => ({ ...f, targetKind: v, targetId: null }));
                setTargetSearch("");
              }}
              style={{ display: "block", width: "100%" }}
            />
          </label>
          {isHomeAdEntityTarget(fields.targetKind) && (
            <>
              <Select
                aria-label="跳转内容"
                showSearch
                filterOption={false}
                value={fields.targetId ?? undefined}
                disabled={!owner || saving}
                loading={targetLoading}
                options={targetOptions}
                onSearch={setTargetSearch}
                onChange={(v) => change("targetId", v)}
                placeholder="搜索公开内容名称"
                style={{ width: "100%" }}
              />
              {targetError && (
                <Alert
                  type="error"
                  message={targetError}
                  action={
                    <Button onClick={() => setTargetRefresh((v) => v + 1)}>
                      重试加载目标
                    </Button>
                  }
                />
              )}
              <Button
                disabled={
                  !owner ||
                  saving ||
                  uploading ||
                  !targets.some((t) => t.id === fields.targetId)
                }
                onClick={() => {
                  resetImageUpload();
                  change(
                    "imageUrl",
                    targets.find((t) => t.id === fields.targetId)!.imageUrl,
                  );
                }}
              >
                使用目标封面
              </Button>
            </>
          )}
          {owner && (
            <Space direction="vertical" style={{ width: "100%" }}>
              <label>
                上传广告图片
                <input
                  type="file"
                  aria-label="选择广告图片"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={saving}
                  style={{ display: "block", maxWidth: "100%", marginTop: 6 }}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    selectImage(file);
                  }}
                />
              </label>
              <Typography.Text type="secondary">
                支持 PNG、JPEG、WebP，最大 8
                MB。选择图片后自动上传，上传完成后请保存广告。
              </Typography.Text>
              {imageUpload && (
                <Alert
                  type={
                    imageUpload.status === "failed"
                      ? "error"
                      : imageUpload.status === "ready"
                        ? "success"
                        : "info"
                  }
                  showIcon
                  message={imageUpload.message}
                  action={
                    imageUpload.canRetry && (
                      <Button
                        onClick={() => {
                          if (imageSelection.current)
                            void uploadImage(imageSelection.current);
                        }}
                      >
                        重试上传
                      </Button>
                    )
                  }
                />
              )}
            </Space>
          )}
          <label>
            图片地址
            <Input
              aria-label="图片地址"
              placeholder="可公开访问的 HTTPS 图片地址"
              value={fields.imageUrl}
              maxLength={2048}
              disabled={!owner || saving || uploading}
              onChange={(e) => {
                resetImageUpload();
                change("imageUrl", e.target.value);
              }}
            />
          </label>
          {PublicAdImageUrl.safeParse(fields.imageUrl).success &&
            !imageFailed && (
              <img
                key={fields.imageUrl}
                src={homeAdImagePreviewUrl(fields.imageUrl) ?? undefined}
                alt="广告图片预览"
                onError={() => setImageFailed(true)}
                style={{
                  width: "100%",
                  height: 120,
                  objectFit: "cover",
                  borderRadius: 12,
                }}
              />
            )}
          {imageFailed && (
            <Typography.Text type="warning">
              图片暂时无法加载，请检查地址和公开访问权限。
            </Typography.Text>
          )}
          <Space wrap>
            <label>
              开始时间（北京）
              <Input
                aria-label="开始时间（北京）"
                type="datetime-local"
                value={localTime(fields.startsAt)}
                disabled={!owner || saving}
                onChange={(e) => change("startsAt", isoTime(e.target.value))}
              />
            </label>
            <label>
              结束时间（北京）
              <Input
                aria-label="结束时间（北京）"
                type="datetime-local"
                value={localTime(fields.endsAt)}
                disabled={!owner || saving}
                onChange={(e) => change("endsAt", isoTime(e.target.value))}
              />
            </label>
          </Space>
          <Typography.Text type="secondary">
            开始留空为立即，结束留空为长期。先保存草稿，再选择已上架发布；仅展示中的广告进入首页，每个广告位最多展示排序靠前的
            10 条。
          </Typography.Text>
        </Space>
      </Modal>
    </section>
  );
}
