"use client";

import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Button,
  Descriptions,
  Empty,
  Input,
  Modal,
  Select,
  Space,
  Spin,
  Table,
  Tag,
  Timeline,
  Typography,
} from "antd";
import { AdminApiError } from "@/lib/api";
import {
  publicationKindLabels,
  publicationStatusLabels,
  websitePublicationsApi,
  type PublicationDecision,
  type PublicationHistory,
  type PublicationKind,
  type PublicationStatus,
  type WebsitePublication,
  type WebsitePublicationPage,
} from "@/lib/website-publications-api";
import { useAdminProfile } from "./AdminProfileContext";

const actionLabels: Record<PublicationHistory["action"], string> = {
  create: "保存草稿",
  payment: "付款核验",
  import: "平台内容导入",
  edit: "修改信息",
  submit: "提交审核",
  withdraw: "撤回信息",
  approve: "审核通过",
  reject: "退回修改",
  unpublish: "下架信息",
};

function timeLabel(value: string | null | undefined): string {
  return value ? new Date(value).toLocaleString("zh-CN") : "—";
}

function StatusTag({ status }: { status: PublicationStatus }) {
  const color = {
    draft: "default",
    pending: "processing",
    approved: "warning",
    published: "success",
    rejected: "warning",
    withdrawn: "default",
  }[status];
  return <Tag color={color}>{publicationStatusLabels[status]}</Tag>;
}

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
  const [row, setRow] = useState<WebsitePublication | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reason, setReason] = useState("");
  const busyRef = useRef(false);
  const mounted = useRef(true);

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
    websitePublicationsApi
      .detail(id, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setRow(result);
        setStale(false);
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted)
          setError(e instanceof Error ? e.message : "信息详情加载失败");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [id, refresh]);

  async function decide(decision: PublicationDecision) {
    if (
      !row ||
      busyRef.current ||
      stale ||
      profile?.role !== "owner" ||
      row.author.deleted
    )
      return;
    if (decision !== "approve" && !reason.trim()) {
      setError(decision === "reject" ? "请填写退回原因" : "请填写下架原因");
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await websitePublicationsApi.review(id, {
        revision: row.revision,
        decision,
        reason: reason.trim(),
      });
      if (!mounted.current) return;
      setRow(result);
      setReason("");
      setNotice(
        {
          approve:
            result.status === "approved"
              ? "审核通过，发布者付款核验后公开展示。"
              : "审核通过，信息已公开展示。",
          reject: "已退回，发布者可查看原因并修改后重新提交。",
          unpublish: "已下架，信息不再公开展示。",
        }[decision],
      );
      changed();
    } catch (e) {
      if (!mounted.current) return;
      const conflict = e instanceof AdminApiError && e.status === 409;
      if (conflict) setStale(true);
      setError(
        conflict
          ? "信息已被修改或处理，请重新读取最新内容后再审核。"
          : e instanceof Error
            ? e.message
            : "审核未完成，请重试",
      );
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  const canReview =
    profile?.role === "owner" && !busy && !stale && !row?.author.deleted;
  return (
    <Modal
      title="官网信息详情与审核"
      open
      width={900}
      footer={null}
      onCancel={close}
      closable={!busy}
      maskClosable={!busy}
      keyboard={!busy}
    >
      <Space direction="vertical" size="middle" style={{ width: "100%" }}>
        {error && <Alert type="error" role="alert" message={error} />}
        {notice && <Alert type="success" role="status" message={notice} />}
        <Button
          disabled={busy || loading}
          onClick={() => {
            setNotice("");
            setRefresh((n) => n + 1);
          }}
        >
          重新读取最新内容
        </Button>
        {loading && <Spin aria-label="正在加载信息详情" />}
        {row && (
          <>
            <div>
              <Typography.Title level={4} style={{ overflowWrap: "anywhere" }}>
                {row.title}
              </Typography.Title>
              <StatusTag status={row.status} />
              <Tag>{publicationKindLabels[row.kind]}</Tag>
              <Typography.Text type="secondary">
                第 {row.revision} 版
              </Typography.Text>
            </div>
            {row.author.deleted && (
              <Alert
                type="warning"
                message="发布者账号已注销，该信息不会公开展示，无法继续审核。"
              />
            )}
            <Descriptions bordered size="small" column={{ xs: 1, sm: 2 }}>
              <Descriptions.Item label="公开名称">
                {row.displayName}
              </Descriptions.Item>
              <Descriptions.Item label="公开联系人">
                {row.publisherName || "未填写"}
              </Descriptions.Item>
              <Descriptions.Item label="公开电话">
                {row.publisherPhone || "未填写"}
              </Descriptions.Item>
              <Descriptions.Item label="公开同意时间">
                {timeLabel(row.contactConsentAt)}
              </Descriptions.Item>
              <Descriptions.Item label="发布费用">
                {row.feeWaiverReason
                  ? `豁免：${row.feeWaiverReason}`
                  : "按收费规则核验付款"}
              </Descriptions.Item>
              <Descriptions.Item label="所在城市">
                {row.city || "未填写"}
              </Descriptions.Item>
              <Descriptions.Item label="发布者账号昵称">
                {row.author.nickname}
              </Descriptions.Item>
              <Descriptions.Item label="封面样式">
                {{ tide: "潮汐", moon: "月夜", bloom: "花间" }[row.coverStyle]}
                （品牌插画）
              </Descriptions.Item>
              <Descriptions.Item label="提交时间">
                {timeLabel(row.submittedAt)}
              </Descriptions.Item>
              <Descriptions.Item label="更新时间">
                {timeLabel(row.updatedAt)}
              </Descriptions.Item>
              <Descriptions.Item label="最近审核">
                {timeLabel(row.reviewedAt)}
              </Descriptions.Item>
              <Descriptions.Item label="公开时间">
                {timeLabel(row.publishedAt)}
              </Descriptions.Item>
            </Descriptions>
            <div>
              <Typography.Title level={5}>信息摘要</Typography.Title>
              <Typography.Paragraph
                style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
              >
                {row.summary}
              </Typography.Paragraph>
              <Typography.Title level={5}>详细内容</Typography.Title>
              <Typography.Paragraph
                style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
              >
                {row.body}
              </Typography.Paragraph>
              <Typography.Title level={5}>公开联系说明</Typography.Title>
              <Typography.Paragraph
                style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
              >
                {row.contactText || "未填写"}
              </Typography.Paragraph>
            </div>
            {row.reason && (
              <Alert
                type="info"
                message="最近审核意见"
                description={
                  <span
                    style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
                  >
                    {row.reason}
                  </span>
                }
              />
            )}
            {profile?.role !== "owner" ? (
              <Alert
                type="info"
                message="当前账号为只读权限，可查看内容与审核记录。"
              />
            ) : row.status === "pending" || row.status === "published" ? (
              <>
                <Typography.Text type="secondary">
                  核对发布主体、内容与联系说明后操作。普通信息通过审核后进入待付款状态，核验到账后公开；已付费或有明确费用豁免的信息直接公开。退回和下架原因会展示给发布者。
                </Typography.Text>
                <Input.TextArea
                  aria-label="官网审核意见"
                  placeholder={
                    row.status === "published"
                      ? "请说明下架原因（必填）"
                      : "审核意见；退回时必填，请说明需要修改的内容"
                  }
                  rows={3}
                  maxLength={1000}
                  showCount
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  disabled={!canReview}
                />
                <Space wrap>
                  {row.status === "pending" ? (
                    <>
                      <Button
                        type="primary"
                        loading={busy}
                        disabled={!canReview}
                        onClick={() => void decide("approve")}
                      >
                        通过审核
                      </Button>
                      <Button
                        danger
                        disabled={!canReview}
                        onClick={() => void decide("reject")}
                      >
                        退回修改
                      </Button>
                    </>
                  ) : (
                    <Button
                      danger
                      loading={busy}
                      disabled={!canReview}
                      onClick={() => void decide("unpublish")}
                    >
                      下架信息
                    </Button>
                  )}
                </Space>
              </>
            ) : (
              <Typography.Text type="secondary">
                该信息当前无需审核，发布者重新提交后可进行审核。
              </Typography.Text>
            )}
            <div>
              <Typography.Title level={5}>处理记录</Typography.Title>
              {row.history?.length ? (
                <Timeline
                  items={row.history.map((event, index) => ({
                    key: `${event.revision}-${event.action}-${index}`,
                    children: (
                      <div style={{ overflowWrap: "anywhere" }}>
                        <Typography.Text strong>
                          {actionLabels[event.action]}
                        </Typography.Text>
                        <div>
                          {event.actorType === "admin"
                            ? "平台审核"
                            : "发布者操作"}
                          {" · "}第 {event.revision} 版 ·{" "}
                          {timeLabel(event.createdAt)}
                        </div>
                        <Typography.Text type="secondary">
                          {event.fromStatus
                            ? `${publicationStatusLabels[event.fromStatus]} → `
                            : ""}
                          {publicationStatusLabels[event.toStatus]}
                        </Typography.Text>
                        {event.reason && (
                          <div style={{ whiteSpace: "pre-wrap" }}>
                            {event.reason}
                          </div>
                        )}
                      </div>
                    ),
                  }))}
                />
              ) : (
                <Typography.Text type="secondary">暂无处理记录</Typography.Text>
              )}
            </div>
          </>
        )}
      </Space>
    </Modal>
  );
}

export function WebsitePublications() {
  const [data, setData] = useState<WebsitePublicationPage | null>(null);
  const [status, setStatus] = useState<PublicationStatus | undefined>(
    "pending",
  );
  const [kind, setKind] = useState<PublicationKind | undefined>();
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setLoading(true);
    setError("");
    websitePublicationsApi
      .list({ status, kind, q, page, pageSize: 20 }, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        const lastPage = Math.max(1, Math.ceil(result.total / 20));
        if (page > lastPage) setPage(lastPage);
        else setData(result);
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted)
          setError(e instanceof Error ? e.message : "审核列表加载失败");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [status, kind, q, page, refresh]);

  return (
    <section>
      <Typography.Title level={2}>官网信息审核</Typography.Title>
      <Typography.Paragraph type="secondary">
        核对画师、商家提交的介绍与合作信息，通过后在官网公开展示。发布类别不代表平台已核验其经营资质或签约身份。
      </Typography.Paragraph>
      <Space wrap style={{ marginBottom: 20 }}>
        <Input.Search
          aria-label="搜索官网信息"
          placeholder="搜索名称、标题或摘要"
          maxLength={80}
          allowClear
          style={{ width: 260, maxWidth: "100%" }}
          onSearch={(value) => {
            setQ(value.trim());
            setPage(1);
          }}
        />
        <Select
          aria-label="官网信息状态"
          value={status ?? "all"}
          style={{ width: 160 }}
          onChange={(value: PublicationStatus | "all") => {
            setStatus(value === "all" ? undefined : value);
            setPage(1);
          }}
          options={[
            { label: "全部状态", value: "all" },
            ...Object.entries(publicationStatusLabels).map(
              ([value, label]) => ({
                value,
                label,
              }),
            ),
          ]}
        />
        <Select
          aria-label="官网信息类别"
          value={kind ?? "all"}
          style={{ width: 140 }}
          onChange={(value: PublicationKind | "all") => {
            setKind(value === "all" ? undefined : value);
            setPage(1);
          }}
          options={[
            { label: "全部类别", value: "all" },
            { label: "画师信息", value: "artist" },
            { label: "商家信息", value: "merchant" },
          ]}
        />
        <Button disabled={loading} onClick={() => setRefresh((n) => n + 1)}>
          刷新官网信息
        </Button>
      </Space>
      {error ? (
        <Alert
          type="error"
          role="alert"
          message={error}
          action={
            <Button onClick={() => setRefresh((n) => n + 1)}>重试</Button>
          }
        />
      ) : (
        <Table<WebsitePublication>
          rowKey="id"
          loading={loading}
          dataSource={data?.items ?? []}
          scroll={{ x: 1000 }}
          locale={{ emptyText: <Empty description="暂无符合条件的官网信息" /> }}
          pagination={{
            current: page,
            pageSize: 20,
            total: data?.total ?? 0,
            showSizeChanger: false,
            showTotal: (total) => `共 ${total} 条`,
            onChange: setPage,
          }}
          columns={[
            { title: "标题", dataIndex: "title", width: 240, ellipsis: true },
            { title: "公开名称", dataIndex: "displayName", width: 160 },
            {
              title: "类别",
              width: 100,
              render: (_, row) => publicationKindLabels[row.kind],
            },
            {
              title: "状态",
              width: 150,
              render: (_, row) => <StatusTag status={row.status} />,
            },
            {
              title: "发布者",
              width: 160,
              render: (_, row) =>
                row.author.deleted ? "账号已注销" : row.author.nickname,
            },
            {
              title: "更新时间",
              width: 180,
              render: (_, row) => timeLabel(row.updatedAt),
            },
            {
              title: "操作",
              width: 120,
              fixed: "right",
              render: (_, row) => (
                <Button onClick={() => setSelected(row.id)}>查看信息</Button>
              ),
            },
          ]}
        />
      )}
      {selected && (
        <ReviewDialog
          key={selected}
          id={selected}
          close={() => setSelected(null)}
          changed={() => setRefresh((n) => n + 1)}
        />
      )}
    </section>
  );
}
