"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Alert,
  Button,
  Input,
  Modal,
  Select,
  Space,
  Spin,
  Table,
  Tag,
  Typography,
} from "antd";
import {
  watermarkReviewStatusLabel,
  WatermarkReviewStatus,
  type WatermarkReviewView,
  type WatermarkReviewPage,
  type DecideWatermarkReview,
} from "@lumio/shared";
import { AdminApiError, adminApi } from "@/lib/api";
import { useAdminProfile } from "./AdminProfileContext";
import { WatermarkReviewPreview } from "./WatermarkReviewPreview";

function ReviewDialog({
  id,
  close,
  changed,
}: {
  id: string;
  close: () => void;
  changed: () => void;
}) {
  const profile = useAdminProfile();
  const router = useRouter();
  const productAttempt = useRef<{ id: string; reviewId: string } | null>(null);
  const [row, setRow] = useState<WatermarkReviewView | null>(null),
    [refresh, setRefresh] = useState(0);
  const [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false);
  const [reason, setReason] = useState(""),
    [previewReady, setPreviewReady] = useState(false);
  const attempt = useRef<{ fingerprint: string; id: string } | null>(null),
    busyRef = useRef(false),
    mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setRow(null);
    setLoading(true);
    setError("");
    adminApi
      .watermarkReview(id, controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) setRow(next);
      })
      .catch((e: Error) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [id, refresh]);
  async function prepareProduct() {
    if (
      !row ||
      row.status !== "approved" ||
      profile?.role !== "owner" ||
      busyRef.current
    )
      return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    if (!productAttempt.current || productAttempt.current.reviewId !== row.id)
      productAttempt.current = { id: crypto.randomUUID(), reviewId: row.id };
    try {
      const existing = await adminApi.watermarkProducts({
        page: 1,
        pageSize: 1,
        draftId: row.draftId,
      });
      let productId = existing.items[0]?.id;
      if (!productId) {
        try {
          productId = (
            await adminApi.createWatermarkProduct(productAttempt.current)
          ).id;
        } catch (error) {
          if (!(error instanceof AdminApiError && error.status === 409))
            throw error;
          const concurrent = await adminApi.watermarkProducts({
            page: 1,
            pageSize: 1,
            draftId: row.draftId,
          });
          productId = concurrent.items[0]?.id;
          if (!productId) throw error;
        }
      }
      if (mounted.current)
        router.push(`/watermark-products?id=${encodeURIComponent(productId)}`);
    } catch (error) {
      if (mounted.current)
        setError(
          error instanceof Error ? error.message : "商品筹备失败，请重试",
        );
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  async function decide(outcome: "approved" | "rejected") {
    if (!row || busyRef.current) return;
    if (outcome === "rejected" && !reason.trim()) {
      setError("请填写退回原因");
      return;
    }
    const fields = { revision: row.revision, outcome, reason: reason.trim() };
    const fingerprint = JSON.stringify({ id, ...fields });
    if (attempt.current?.fingerprint !== fingerprint)
      attempt.current = { fingerprint, id: crypto.randomUUID() };
    const input: DecideWatermarkReview = {
      ...fields,
      requestId: attempt.current.id,
    };
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await adminApi.decideWatermarkReview(id, input);
      if (mounted.current) {
        setRow((current) => (current ? { ...current, ...result } : current));
        changed();
      }
    } catch (e) {
      if (mounted.current)
        setError(e instanceof Error ? e.message : "审核失败，请重试");
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <Modal
      open
      title="水印内容审核"
      width={1040}
      footer={null}
      onCancel={close}
      closable={!busy}
      maskClosable={!busy}
      keyboard={!busy}
    >
      {loading ? <Spin /> : null}
      {error ? (
        <Alert
          role="alert"
          type="error"
          message={error}
          style={{ marginBottom: 16 }}
        />
      ) : null}
      <Button
        disabled={loading || busy}
        onClick={() => setRefresh((n) => n + 1)}
      >
        重新读取提交版本
      </Button>
      {row ? (
        <Space
          direction="vertical"
          size="large"
          style={{ width: "100%", paddingTop: 16 }}
        >
          <div>
            <Typography.Title level={4}>{row.title}</Typography.Title>
            <Tag>{watermarkReviewStatusLabel[row.status]}</Tag>
            <span>
              作者：{row.author.nickname} · 草稿第 {row.draftRevision} 版
            </span>
          </div>
          <Typography.Paragraph style={{ whiteSpace: "pre-wrap" }}>
            {row.description}
          </Typography.Paragraph>
          <Typography.Paragraph type="secondary">
            审核对象是本次提交的固定版本。内容通过不会自动公开售卖或发放购买权益。
          </Typography.Paragraph>
          <WatermarkReviewPreview row={row} onReady={setPreviewReady} />
          <div>
            <Typography.Title level={5}>替换槽位</Typography.Title>
            {row.recipe.slots.map((slot) => (
              <div key={slot.id}>
                {slot.label} ·{" "}
                {
                  {
                    baseImage: "底图",
                    logoImage: "LOGO 图片",
                    text: "文字",
                    color: "颜色",
                  }[slot.kind]
                }
                {slot.required ? "（必填）" : ""}
                {slot.kind === "text" ? `：${slot.default ?? ""}` : ""}
              </div>
            ))}
          </div>
          {row.reason ? (
            <Alert
              type={row.status === "rejected" ? "warning" : "info"}
              message={`审核意见：${row.reason}`}
            />
          ) : null}
          {row.status === "pending" ? (
            <>
              <Input.TextArea
                aria-label="审核意见"
                placeholder="退回时请说明需要修改的内容"
                maxLength={500}
                showCount
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                disabled={profile?.role !== "owner" || busy}
              />
              <Space>
                <Button
                  aria-label="内容审核通过"
                  type="primary"
                  loading={busy}
                  disabled={
                    profile?.role !== "owner" ||
                    !previewReady ||
                    !row.author.active ||
                    busy
                  }
                  onClick={() => {
                    void decide("approved");
                  }}
                >
                  内容审核通过
                </Button>
                <Button
                  danger
                  disabled={
                    profile?.role !== "owner" || busy || !row.author.active
                  }
                  onClick={() => {
                    void decide("rejected");
                  }}
                >
                  退回修改
                </Button>
              </Space>
            </>
          ) : null}
          {row.status === "approved" ? (
            <Button
              aria-label="筹备商品"
              aria-busy={busy}
              type="primary"
              disabled={profile?.role !== "owner" || busy || !row.author.active}
              loading={busy}
              onClick={() => void prepareProduct()}
            >
              筹备商品
            </Button>
          ) : null}
          <Button disabled={busy} onClick={close}>
            关闭审核详情
          </Button>
        </Space>
      ) : null}
    </Modal>
  );
}

export function WatermarkReviews() {
  const [page, setPage] = useState(1),
    [status, setStatus] = useState<WatermarkReviewStatus | undefined>(
      "pending",
    );
  const [q, setQ] = useState(""),
    [refresh, setRefresh] = useState(0),
    [selected, setSelected] = useState<string | null>(null);
  const [data, setData] = useState<WatermarkReviewPage | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setData(null);
    adminApi
      .watermarkReviews({ page, pageSize: 20, status, q }, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setData(value);
      })
      .catch((e: Error) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [page, status, q, refresh]);
  return (
    <section>
      <Typography.Title level={2}>水印内容审核</Typography.Title>
      <Typography.Paragraph type="secondary">
        核对创作者提交的固定版本、引用素材和不同图片尺寸的效果；退回原因会展示给作者。
      </Typography.Paragraph>
      <Space wrap style={{ marginBottom: 20 }}>
        <Input.Search
          aria-label="搜索水印审核"
          placeholder="按流程名称搜索"
          allowClear
          onSearch={(value) => {
            setQ(value);
            setPage(1);
          }}
        />
        <Select
          aria-label="审核状态"
          value={status ?? "all"}
          style={{ width: 210 }}
          onChange={(value) => {
            setStatus(
              value === "all" ? undefined : WatermarkReviewStatus.parse(value),
            );
            setPage(1);
          }}
          options={[
            { label: "全部状态", value: "all" },
            ...WatermarkReviewStatus.options.map((value) => ({
              value,
              label: watermarkReviewStatusLabel[value],
            })),
          ]}
        />
        <Button onClick={() => setRefresh((n) => n + 1)}>刷新审核列表</Button>
      </Space>
      {error ? (
        <Alert
          type="error"
          message={error}
          role="alert"
          style={{ marginBottom: 16 }}
        />
      ) : null}
      <Table
        rowKey="id"
        loading={loading}
        dataSource={data?.items ?? []}
        scroll={{ x: 850 }}
        pagination={{
          current: page,
          pageSize: 20,
          total: data?.total ?? 0,
          showSizeChanger: false,
          onChange: setPage,
        }}
        columns={[
          { title: "流程", dataIndex: "title" },
          { title: "作者", render: (_, row) => row.author.nickname },
          {
            title: "提交版本",
            render: (_, row) => `第 ${row.draftRevision} 版`,
          },
          {
            title: "状态",
            render: (_, row) => (
              <Tag>{watermarkReviewStatusLabel[row.status]}</Tag>
            ),
          },
          {
            title: "提交时间",
            render: (_, row) => new Date(row.createdAt).toLocaleString("zh-CN"),
          },
          {
            title: "操作",
            render: (_, row) => (
              <Button
                disabled={!row.author.active}
                onClick={() => setSelected(row.id)}
              >
                查看审核
              </Button>
            ),
          },
        ]}
      />
      {selected ? (
        <ReviewDialog
          key={selected}
          id={selected}
          close={() => setSelected(null)}
          changed={() => setRefresh((n) => n + 1)}
        />
      ) : null}
    </section>
  );
}
