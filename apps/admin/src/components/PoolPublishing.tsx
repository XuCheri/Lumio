"use client";
import { useEffect, useRef, useState } from "react";
import { Alert, Button, Popconfirm, Space, Table, Typography } from "antd";
import type { PoolDraftView, PoolPublicationHistory } from "@lumio/shared";
import { adminApi, AdminApiError } from "@/lib/api";

export function PoolPublishing({
  record,
  disabled,
  unsaved,
  onUpdated,
  onBusy,
  onConflict,
}: {
  record: PoolDraftView;
  disabled: boolean;
  unsaved: boolean;
  onUpdated: (record: PoolDraftView) => void;
  onBusy: (busy: boolean) => void;
  onConflict: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [history, setHistory] = useState<PoolPublicationHistory>();
  const [historyError, setHistoryError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(false);
  const [confirm, setConfirm] = useState<"publish" | "availability" | null>(
    null,
  );
  const lock = useRef(false);
  const attempt = useRef<{ key: string; id: string }>();
  const publication = record.publication;
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setHistoryError("");
    adminApi
      .poolPublications(record.id, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setHistory(value);
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setHistory(undefined);
          setHistoryError(e.message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [record.id, publication?.revision, refresh]);
  async function run(kind: "publish" | "live" | "ended") {
    if (lock.current || disabled || unsaved) return;
    lock.current = true;
    setBusy(true);
    onBusy(true);
    setError("");
    try {
      let updated: PoolDraftView;
      if (kind === "publish") {
        const key = `${record.id}:${record.revision}:${publication?.revision ?? 0}`;
        if (attempt.current?.key !== key)
          attempt.current = { key, id: crypto.randomUUID() };
        updated = await adminApi.publishPool(record.id, {
          requestId: attempt.current.id,
          draftRevision: record.revision,
          poolRevision: publication?.revision ?? 0,
        });
      } else {
        updated = await adminApi.setPoolAvailability(record.id, {
          poolRevision: publication!.revision,
          status: kind,
        });
      }
      onUpdated(updated);
      setRefresh((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "发布操作失败，请重试");
      if (e instanceof AdminApiError && e.status === 409) onConflict();
    } finally {
      lock.current = false;
      setBusy(false);
      onBusy(false);
    }
  }
  const status = !publication
    ? "尚未发布"
    : publication.status === "ended"
      ? "已停售"
      : publication.endsAt && Date.parse(publication.endsAt) <= Date.now()
        ? "已到期"
        : publication.startsAt && Date.parse(publication.startsAt) > Date.now()
          ? "等待开始"
          : "正在开售";
  const cannotPublish =
    disabled ||
    unsaved ||
    busy ||
    record.status !== "draft" ||
    !!record.preparationIssues.length ||
    publication?.draftRevision === record.revision;
  return (
    <section aria-label="奖池发布管理" style={{ marginTop: 24 }}>
      <Typography.Title level={4}>发布与版本</Typography.Title>
      <Typography.Paragraph>
        {status}
        {publication
          ? ` · 第 ${publication.version} 版 · 来源草稿修订 ${publication.draftRevision}`
          : ""}
      </Typography.Paragraph>
      {publication && (
        <Typography.Paragraph type="secondary">
          草稿归档不会停售已发布版本；停止抽取请使用“停售”。
        </Typography.Paragraph>
      )}
      {unsaved && (
        <Alert type="info" message="请先保存当前修改，再操作发布状态" />
      )}
      {error && <Alert type="error" message={error} />}
      <Space wrap style={{ marginBlock: 12 }}>
        <Popconfirm
          open={confirm === "publish"}
          onOpenChange={(open) =>
            setConfirm(open && !cannotPublish ? "publish" : null)
          }
          title={publication ? "发布新版本？" : "正式发布奖池？"}
          description={
            publication
              ? "将按已保存配置建立新库存和保底进度，旧版本停止抽取，历史资产保留。"
              : "按已保存价格、库存和排期向用户开放，并提供带水印的低清预览。"
          }
          okText="确认发布"
          okButtonProps={{ "aria-label": "确认发布" }}
          cancelText="取消"
          onConfirm={() => {
            setConfirm(null);
            void run("publish");
          }}
          disabled={cannotPublish}
        >
          <Button
            type="primary"
            disabled={cannotPublish}
            loading={busy}
            aria-label="发布保存的奖池版本"
          >
            {publication ? "发布新版本" : "正式发布"}
          </Button>
        </Popconfirm>
        {publication && (
          <Popconfirm
            open={confirm === "availability"}
            onOpenChange={(open) =>
              setConfirm(
                open && !disabled && !unsaved && !busy ? "availability" : null,
              )
            }
            title={
              publication.status === "ended"
                ? "重新开售当前版本？"
                : "停售当前版本？"
            }
            description="保持当前版本的价格、剩余库存和抽取进度。"
            okText="确认"
            okButtonProps={{ "aria-label": "确认开售状态" }}
            cancelText="取消"
            disabled={disabled || unsaved || busy}
            onConfirm={() => {
              setConfirm(null);
              void run(publication.status === "ended" ? "live" : "ended");
            }}
          >
            <Button
              disabled={disabled || unsaved || busy}
              aria-label="切换奖池开售状态"
            >
              {publication.status === "ended" ? "重新开售" : "停售"}
            </Button>
          </Popconfirm>
        )}
      </Space>
      {historyError ? (
        <Alert
          type="error"
          message={historyError}
          action={
            <Button onClick={() => setRefresh((v) => v + 1)}>
              重试版本记录
            </Button>
          }
        />
      ) : (
        <Table
          size="small"
          rowKey="id"
          loading={loading}
          dataSource={history}
          pagination={false}
          scroll={{ y: 240 }}
          columns={[
            {
              title: "版本",
              render: (_, v) =>
                `第 ${v.version} 版${v.current ? "（当前）" : ""}`,
            },
            { title: "名称", dataIndex: "title" },
            {
              title: "单价",
              render: (_, v) =>
                `${v.unitPriceAmount} ${v.currency === "diamond" ? "钻石" : "扭蛋券"}`,
            },
            {
              title: "初始／剩余库存",
              render: (_, v) => `${v.totalStock} / ${v.remainingStock}`,
            },
            {
              title: "发布时间",
              render: (_, v) =>
                new Date(v.publishedAt).toLocaleString("zh-CN", {
                  timeZone: "Asia/Shanghai",
                }),
            },
          ]}
        />
      )}
    </section>
  );
}
