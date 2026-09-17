"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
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
  WatermarkProductStatus,
  UpdateWatermarkProduct,
  watermarkProductStatusLabel,
  type AddWatermarkProductVersion,
  type WatermarkProductPage,
  type WatermarkProductView,
  type WatermarkProductVersionView,
  type WatermarkReviewPage,
} from "@lumio/shared";
import { AdminApiError, adminApi } from "@/lib/api";
import { useAdminProfile } from "./AdminProfileContext";
import { WatermarkReviewPreview } from "./WatermarkReviewPreview";

type Attempt =
  | { kind: "update"; input: UpdateWatermarkProduct }
  | { kind: "version"; input: AddWatermarkProductVersion };

function VersionPreview({
  productId,
  versionId,
}: {
  productId: string;
  versionId: string;
}) {
  const [row, setRow] = useState<WatermarkProductVersionView | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [, setReady] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setRow(null);
    setError("");
    adminApi
      .watermarkProductVersion(productId, versionId, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setRow(value);
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted) setError(error.message);
      });
    return () => controller.abort();
  }, [productId, versionId, refresh]);
  return (
    <section aria-label="商品固定版本预览">
      {error ? (
        <Alert
          type="error"
          message={error}
          action={
            <Button onClick={() => setRefresh((value) => value + 1)}>
              重试版本读取
            </Button>
          }
        />
      ) : !row ? (
        <Spin />
      ) : null}
      {row ? (
        <>
          <Typography.Title level={5}>
            商品版本 {row.version} · 草稿第 {row.draftRevision} 版
          </Typography.Title>
          <Typography.Paragraph>审核时名称：{row.title}</Typography.Paragraph>
          <Typography.Paragraph style={{ whiteSpace: "pre-wrap" }}>
            审核时说明：{row.description}
          </Typography.Paragraph>
          <WatermarkReviewPreview row={row.review} onReady={setReady} />
        </>
      ) : null}
    </section>
  );
}

function ApprovedVersions({
  row,
  disabled,
  add,
}: {
  row: WatermarkProductView;
  disabled: boolean;
  add: (reviewId: string) => void;
}) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<WatermarkReviewPage | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setData(null);
    setError("");
    adminApi
      .watermarkReviews(
        { page, pageSize: 5, status: "approved", draftId: row.draftId },
        controller.signal,
      )
      .then((value) => {
        if (!controller.signal.aborted) setData(value);
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted) setError(error.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [page, row.draftId, row.revision, refresh]);
  const used = new Set(row.versions.map((version) => version.reviewId));
  const latestDraftRevision = Math.max(
    ...row.versions.map((version) => version.draftRevision),
  );
  return (
    <section aria-label="可追加的审核版本">
      <Typography.Title level={5}>追加内容版本</Typography.Title>
      <Typography.Paragraph type="secondary">
        从同一流程已通过审核的更新版本中选择。追加后保留所有旧版内容和素材。
      </Typography.Paragraph>
      <Button
        onClick={() => setRefresh((value) => value + 1)}
        disabled={loading}
      >
        刷新可用版本
      </Button>
      {error ? <Alert role="alert" type="error" message={error} /> : null}
      <Table
        rowKey="id"
        size="small"
        loading={loading}
        dataSource={data?.items ?? []}
        pagination={{
          current: page,
          pageSize: 5,
          total: data?.total ?? 0,
          showSizeChanger: false,
          onChange: setPage,
        }}
        columns={[
          { title: "审核名称", dataIndex: "title" },
          {
            title: "草稿版本",
            render: (_, review) => `第 ${review.draftRevision} 版`,
          },
          {
            title: "操作",
            render: (_, review) => {
              const included = used.has(review.id),
                older = review.draftRevision <= latestDraftRevision;
              return (
                <Button
                  aria-label={`追加草稿第 ${review.draftRevision} 版`}
                  disabled={
                    disabled || included || older || !review.author.active
                  }
                  onClick={() => add(review.id)}
                >
                  {included
                    ? "已纳入商品"
                    : older
                      ? "早于当前商品版本"
                      : "追加此版本"}
                </Button>
              );
            },
          },
        ]}
      />
    </section>
  );
}

function ProductDialog({
  id,
  close,
  changed,
}: {
  id: string;
  close: () => void;
  changed: () => void;
}) {
  const profile = useAdminProfile();
  const [row, setRow] = useState<WatermarkProductView | null>(null);
  const [title, setTitle] = useState(""),
    [description, setDescription] = useState("");
  const [selectedVersion, setSelectedVersion] = useState<string | null>(null);
  const [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false),
    [attempt, setAttempt] = useState<Attempt | null>(null);
  const [refresh, setRefresh] = useState(0);
  const busyRef = useRef(false),
    mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  function accept(value: WatermarkProductView) {
    setRow(value);
    setTitle(value.title);
    setDescription(value.description);
    setSelectedVersion((previous) =>
      value.versions.some((version) => version.id === previous)
        ? previous
        : value.latestVersionId,
    );
  }
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setConflict(false);
    setAttempt(null);
    setRow(null);
    adminApi
      .watermarkProduct(id, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) accept(value);
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted) setError(error.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [id, refresh]);
  async function mutate(next: Attempt) {
    if (busyRef.current || profile?.role !== "owner") return;
    busyRef.current = true;
    setBusy(true);
    setAttempt(next);
    setError("");
    try {
      if (next.kind === "update")
        await adminApi.updateWatermarkProduct(id, next.input);
      else await adminApi.addWatermarkProductVersion(id, next.input);
      // Replay receipts describe the original success. Read current state so a
      // delayed retry cannot replace a later successful edit in the UI.
      const latest = await adminApi.watermarkProduct(id);
      if (mounted.current) {
        accept(latest);
        setAttempt(null);
        changed();
      }
    } catch (error) {
      if (mounted.current) {
        if (error instanceof AdminApiError && error.status < 500) {
          setAttempt(null);
          if (error.status === 409) setConflict(true);
        }
        setError(
          error instanceof Error
            ? error.message
            : "操作结果暂未确认，请重试原操作",
        );
      }
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  function update(status: WatermarkProductStatus) {
    if (!row || attempt || conflict) return;
    const parsed = UpdateWatermarkProduct.safeParse({
      requestId: crypto.randomUUID(),
      revision: row.revision,
      title: !row.author.active && status === "archived" ? row.title : title,
      description:
        !row.author.active && status === "archived"
          ? row.description
          : description,
      status,
    });
    if (!parsed.success) {
      setError("请填写商品名称（1–80 字）和商品说明（1–2000 字）");
      return;
    }
    void mutate({ kind: "update", input: parsed.data });
  }
  const readOnly = profile?.role !== "owner";
  const actionDisabled = readOnly || loading || busy || !!attempt || conflict;
  const disabled = actionDisabled || !row?.author.active;
  return (
    <Modal
      open
      title="水印商品筹备详情"
      width={1100}
      footer={null}
      onCancel={close}
      closable={!busy}
      maskClosable={!busy}
      keyboard={!busy}
    >
      <Space direction="vertical" size="large" style={{ width: "100%" }}>
        <Alert
          type="info"
          showIcon
          message="此商品尚未公开售卖"
          description="这里保存商品资料及审核通过的固定内容版本。定价、购买授权和公开上架将在销售规则确定后接入。"
        />
        {readOnly ? (
          <Alert type="info" message="当前账号仅可查看商品资料与历史版本" />
        ) : null}
        {error ? (
          <Alert
            role="alert"
            type="error"
            message={error}
            description={
              conflict
                ? "商品已发生变化，请重新读取最新商品后再修改。当前内容不会覆盖服务器上的更新。"
                : attempt
                  ? "操作结果暂未确认。重试会沿用原请求；也可重新读取服务器状态。"
                  : undefined
            }
          />
        ) : null}
        <Space wrap>
          <Button
            disabled={busy || loading}
            onClick={() => setRefresh((value) => value + 1)}
          >
            重新读取最新商品
          </Button>
          {attempt && !busy ? (
            <Button type="primary" onClick={() => void mutate(attempt)}>
              重试原操作
            </Button>
          ) : null}
        </Space>
        {loading ? <Spin /> : null}
        {row ? (
          <>
            <div>
              <Tag>{watermarkProductStatusLabel[row.status]}</Tag>
              <span>
                作者：{row.author.nickname} · 共 {row.versionCount} 个固定版本 ·
                资料修订 {row.revision}
              </span>
            </div>
            {!row.author.active ? (
              <Alert
                type="warning"
                message="作者账号已停用，可按原资料归档；不能修改内容、追加版本或恢复筹备。"
              />
            ) : null}
            {row.preparationIssues.length ? (
              <Alert
                type="warning"
                message="待完成的筹备事项"
                description={
                  <ul>
                    {row.preparationIssues.map((issue) => (
                      <li key={issue}>{issue}</li>
                    ))}
                  </ul>
                }
              />
            ) : null}
            <label>
              商品名称
              <Input
                aria-label="商品名称"
                value={title}
                maxLength={80}
                showCount
                disabled={disabled}
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <label>
              商品说明
              <Input.TextArea
                aria-label="商品说明"
                value={description}
                maxLength={2000}
                showCount
                rows={4}
                disabled={disabled}
                onChange={(event) => setDescription(event.target.value)}
              />
            </label>
            <Space wrap>
              <Button
                aria-label="保存商品资料"
                aria-busy={busy && attempt?.kind === "update"}
                type="primary"
                disabled={disabled}
                loading={busy && attempt?.kind === "update"}
                onClick={() => update(row.status)}
              >
                保存商品资料
              </Button>
              <Button
                disabled={
                  actionDisabled ||
                  (!row.author.active && row.status === "archived")
                }
                onClick={() =>
                  update(row.status === "draft" ? "archived" : "draft")
                }
              >
                {row.status === "draft" ? "归档商品" : "恢复筹备"}
              </Button>
            </Space>
            <section aria-label="商品版本历史">
              <Typography.Title level={5}>固定版本历史</Typography.Title>
              <Table
                rowKey="id"
                size="small"
                pagination={false}
                dataSource={row.versions}
                columns={[
                  {
                    title: "商品版本",
                    render: (_, version) => `版本 ${version.version}`,
                  },
                  {
                    title: "来源",
                    render: (_, version) =>
                      `草稿第 ${version.draftRevision} 版`,
                  },
                  { title: "审核时名称", dataIndex: "title" },
                  {
                    title: "操作",
                    render: (_, version) => (
                      <Button
                        aria-label={`查看商品版本 ${version.version}`}
                        disabled={busy}
                        type={
                          selectedVersion === version.id ? "primary" : "default"
                        }
                        onClick={() => setSelectedVersion(version.id)}
                      >
                        查看固定版本
                      </Button>
                    ),
                  },
                ]}
              />
            </section>
            {selectedVersion ? (
              <VersionPreview
                key={selectedVersion}
                productId={id}
                versionId={selectedVersion}
              />
            ) : null}
            <ApprovedVersions
              row={row}
              disabled={disabled || row.status !== "draft"}
              add={(reviewId) => {
                if (!disabled && !attempt)
                  void mutate({
                    kind: "version",
                    input: {
                      requestId: crypto.randomUUID(),
                      revision: row.revision,
                      reviewId,
                    },
                  });
              }}
            />
          </>
        ) : null}
        <Button disabled={busy} onClick={close}>
          关闭商品详情
        </Button>
      </Space>
    </Modal>
  );
}

export function WatermarkProducts() {
  const router = useRouter(),
    params = useSearchParams();
  const selected = params.get("id");
  const [page, setPage] = useState(1),
    [q, setQ] = useState("");
  const [status, setStatus] = useState<WatermarkProductStatus | undefined>();
  const [data, setData] = useState<WatermarkProductPage | null>(null);
  const [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setData(null);
    setError("");
    adminApi
      .watermarkProducts({ page, pageSize: 20, q, status }, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setData(value);
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted) setError(error.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [page, q, status, refresh]);
  return (
    <section>
      <Typography.Title level={2}>水印商品筹备</Typography.Title>
      <Typography.Paragraph type="secondary">
        从内容审核通过的流程建立商品资料，保留每次采用的固定版本，便于后续销售配置。
      </Typography.Paragraph>
      <Space wrap style={{ marginBottom: 20 }}>
        <Input.Search
          aria-label="搜索水印商品"
          placeholder="按商品名称搜索"
          allowClear
          onSearch={(value) => {
            setQ(value);
            setPage(1);
          }}
        />
        <Select
          aria-label="商品状态"
          value={status ?? "all"}
          style={{ width: 180 }}
          onChange={(value) => {
            setStatus(
              value === "all" ? undefined : WatermarkProductStatus.parse(value),
            );
            setPage(1);
          }}
          options={[
            { value: "all", label: "全部状态" },
            ...WatermarkProductStatus.options.map((value) => ({
              value,
              label: watermarkProductStatusLabel[value],
            })),
          ]}
        />
        <Button onClick={() => setRefresh((value) => value + 1)}>
          刷新商品列表
        </Button>
        <Button onClick={() => router.push("/review")}>前往内容审核</Button>
      </Space>
      {error ? <Alert role="alert" type="error" message={error} /> : null}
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
          { title: "商品名称", dataIndex: "title" },
          { title: "作者", render: (_, row) => row.author.nickname },
          {
            title: "状态",
            render: (_, row) => (
              <Tag>{watermarkProductStatusLabel[row.status]}</Tag>
            ),
          },
          { title: "固定版本", dataIndex: "versionCount" },
          {
            title: "更新于",
            render: (_, row) => new Date(row.updatedAt).toLocaleString("zh-CN"),
          },
          {
            title: "操作",
            render: (_, row) => (
              <Button
                onClick={() =>
                  router.push(
                    `/watermark-products?id=${encodeURIComponent(row.id)}`,
                  )
                }
              >
                查看商品
              </Button>
            ),
          },
        ]}
      />
      {selected ? (
        <ProductDialog
          key={selected}
          id={selected}
          close={() => router.replace("/watermark-products")}
          changed={() => setRefresh((value) => value + 1)}
        />
      ) : null}
    </section>
  );
}
