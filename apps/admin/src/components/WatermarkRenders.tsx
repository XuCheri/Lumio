"use client";
import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Button,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from "antd";
import {
  RenderStatus,
  renderErrorLabel,
  renderStatusLabel,
  type WatermarkRenderPage,
  type WatermarkRenderSummary,
} from "@lumio/shared";
import { adminApi } from "@/lib/api";

export function WatermarkRenders() {
  const [page, setPage] = useState(1),
    [status, setStatus] = useState<RenderStatus | undefined>(),
    [refresh, setRefresh] = useState(0),
    [data, setData] = useState<WatermarkRenderPage | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [busy, setBusy] = useState(false);
  const mounted = useRef(true),
    busyRef = useRef(false),
    attempts = useRef(new Map<string, string>());
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    void adminApi
      .watermarkRenders({ page, pageSize: 20, status }, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setData(result);
      })
      .catch((e: Error) => {
        if (!controller.signal.aborted) {
          setError(e.message);
          setData(null);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [page, status, refresh]);
  async function change(
    row: WatermarkRenderSummary,
    action: "retry" | "cancel",
  ) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      const key = `${row.id}:${row.revision}:${action}`,
        requestId = attempts.current.get(key) ?? crypto.randomUUID();
      attempts.current.set(key, requestId);
      await adminApi.changeWatermarkRender(row.id, action, {
        requestId,
        revision: row.revision,
      });
      if (mounted.current) setRefresh((v) => v + 1);
    } catch (e) {
      if (mounted.current)
        setError(e instanceof Error ? e.message : "任务操作失败");
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <section style={{ display: "grid", gap: 24, minWidth: 0 }}>
      <div>
        <Typography.Title level={2}>水印出图任务</Typography.Title>
        <Typography.Paragraph type="secondary">
          查看排队、执行及失败任务，必要时重试或取消。
        </Typography.Paragraph>
      </div>
      <Space wrap>
        <Select
          aria-label="出图状态"
          placeholder="全部状态"
          allowClear
          value={status}
          style={{ width: 160 }}
          options={RenderStatus.options.map((value) => ({
            value,
            label: renderStatusLabel[value],
          }))}
          onChange={(value) => {
            setPage(1);
            setStatus(value);
          }}
        />
        <Button
          disabled={busy || loading}
          onClick={() => setRefresh((v) => v + 1)}
        >
          刷新出图任务
        </Button>
      </Space>
      {error ? (
        <Alert
          role="alert"
          aria-label="出图任务错误"
          type="error"
          message={error}
        />
      ) : null}
      <Table
        rowKey="id"
        scroll={{ x: 900 }}
        loading={loading}
        dataSource={data?.items ?? []}
        pagination={{
          current: page,
          pageSize: 20,
          total: data?.total ?? 0,
          onChange: setPage,
          showSizeChanger: false,
        }}
        columns={[
          {
            title: "流程 / 版本",
            key: "flow",
            render: (_, row: WatermarkRenderSummary) => (
              <>
                <strong>{row.title}</strong>
                <div>
                  第 {row.draftRevision} 版 · {row.width}×{row.height}
                </div>
                {row.sourceProduct ? (
                  <div>
                    商品固定版本：{row.sourceProduct.title} · 第{" "}
                    {row.sourceProduct.version} 版（作者试运行）
                  </div>
                ) : null}
              </>
            ),
          },
          {
            title: "用户",
            key: "user",
            render: (_, row: WatermarkRenderSummary) => row.author.nickname,
          },
          {
            title: "状态",
            key: "status",
            render: (_, row: WatermarkRenderSummary) => (
              <>
                <Tag>{renderStatusLabel[row.status]}</Tag>
                {row.errorCode ? (
                  <div>{renderErrorLabel[row.errorCode]}</div>
                ) : null}
              </>
            ),
          },
          {
            title: "执行 / 手动重试",
            key: "attempts",
            render: (_, row: WatermarkRenderSummary) =>
              `${row.attempts} / ${row.retries}`,
          },
          {
            title: "创建时间",
            key: "created",
            render: (_, row: WatermarkRenderSummary) =>
              new Date(row.createdAt).toLocaleString("zh-CN"),
          },
          {
            title: "操作",
            key: "actions",
            render: (_, row: WatermarkRenderSummary) => (
              <Space>
                <Button
                  aria-label={`查看出图任务：${row.title}`}
                  onClick={() =>
                    Modal.info({
                      title: row.title,
                      okText: "关闭详情",
                      content: (
                        <div>
                          <p>状态：{renderStatusLabel[row.status]}</p>
                          <p>作者：{row.author.nickname}</p>
                          <p>来源草稿第 {row.draftRevision} 版</p>
                          <p>
                            {row.sourceProduct
                              ? `商品固定版本：${row.sourceProduct.title} · 第 ${row.sourceProduct.version} 版（作者试运行）`
                              : "来源：作者私有草稿"}
                          </p>
                          <p>
                            成品尺寸：{row.width}×{row.height}
                          </p>
                          <p>
                            创建时间：
                            {new Date(row.createdAt).toLocaleString("zh-CN")}
                          </p>
                        </div>
                      ),
                    })
                  }
                >
                  任务详情
                </Button>
                {row.status === "failed" ? (
                  <Button
                    aria-label="重试出图"
                    disabled={busy || !row.author.active}
                    onClick={() => {
                      void change(row, "retry");
                    }}
                  >
                    重试出图
                  </Button>
                ) : null}
                {row.status === "queued" || row.status === "running" ? (
                  <Button
                    aria-label="取消出图"
                    danger
                    disabled={busy || !row.author.active}
                    onClick={() =>
                      Modal.confirm({
                        title: "取消这次出图？",
                        content: row.title,
                        okText: "确认取消",
                        cancelText: "返回",
                        onOk: () => change(row, "cancel"),
                      })
                    }
                  >
                    取消出图
                  </Button>
                ) : null}
              </Space>
            ),
          },
        ]}
      />
    </section>
  );
}
