"use client";
import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Button,
  Modal,
  Space,
  Spin,
  Table,
  Tag,
  Typography,
} from "antd";
import {
  ARTWORK_MAX_BYTES,
  type ArtworkMediaView,
  type ArtworkUploadView,
} from "@lumio/shared";
import { adminApi } from "@/lib/api";
import { useAdminProfile } from "./AdminProfileContext";

const labels = {
  pending: "处理中",
  ready: "已完成",
  failed: "未完成",
  discarded: "已放弃",
};
const size = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(2)} MB`
    : `${Math.ceil(bytes / 1024)} KB`;
export function ArtworkMedia({
  id,
  title,
  onClose,
}: {
  id: string;
  title: string;
  onClose: () => void;
}) {
  const profile = useAdminProfile();
  const [data, setData] = useState<ArtworkMediaView>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [inputKey, setInputKey] = useState(0);
  const [selection, setSelection] = useState<{
    file: File;
    requestId: string;
    revision: number;
  }>();
  const [preview, setPreview] = useState<ArtworkUploadView>();
  const [imageFailed, setImageFailed] = useState(false);
  const owner = profile?.role === "owner";
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const next = await adminApi.artworkMedia(id);
      setData(next);
      setPreview(next.current ?? undefined);
      setImageFailed(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "读取素材失败");
    } finally {
      setLoading(false);
    }
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);
  const upload = async () => {
    if (!selection || busy || !owner) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await adminApi.uploadArtwork(
        id,
        selection,
        selection.file,
      );
      setSelection(undefined);
      setInputKey((key) => key + 1);
      await load();
      setNotice(
        result.current
          ? "母版上传完成，已保存原文件及私有预览"
          : "该上传已完成，当前母版已有更新，请查看最新状态",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "上传未完成，请重试");
    } finally {
      setBusy(false);
    }
  };
  const discard = async (uploadId: string) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await adminApi.discardArtworkUpload(id, uploadId);
      if (selection?.requestId === uploadId) {
        setSelection(undefined);
        setInputKey((key) => key + 1);
      }
      await load();
      setNotice("未完成上传的临时文件已清理");
    } catch (e) {
      setError(e instanceof Error ? e.message : "清理失败，请重试");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      title={`作品母版 · ${title}`}
      width={860}
      onCancel={() => {
        if (!busy) onClose();
      }}
      closable={!busy}
      maskClosable={!busy}
      footer={
        <Button disabled={busy} onClick={onClose}>
          关闭
        </Button>
      }
    >
      <Typography.Paragraph>
        支持静态 PNG、JPEG、WebP，最大 20 MB，单边不超过 12000
        像素，总像素不超过 4000 万。新母版保存成功后切换当前版本，历史版本保留。
      </Typography.Paragraph>
      {error && (
        <Alert
          type="error"
          showIcon
          message={error}
          style={{ marginBottom: 12 }}
        />
      )}
      {notice && (
        <Alert
          type="success"
          showIcon
          message={notice}
          style={{ marginBottom: 12 }}
        />
      )}
      <Space wrap style={{ marginBottom: 16 }}>
        <Button
          disabled={busy}
          onClick={() => {
            setError("");
            void load();
          }}
        >
          刷新素材状态
        </Button>
        <Typography.Text>母版版本：{data?.revision ?? "—"}</Typography.Text>
      </Space>
      <Spin spinning={loading}>
        {data?.blockedReason && (
          <Alert
            type="info"
            message={data.blockedReason}
            style={{ marginBottom: 12 }}
          />
        )}
        {data && !data.storageConfigured && (
          <Alert
            type="warning"
            message="素材存储尚未开通，暂时无法上传或读取预览"
            style={{ marginBottom: 12 }}
          />
        )}
        {owner && data?.canUpload && (
          <Space
            direction="vertical"
            style={{ width: "100%", marginBottom: 20 }}
          >
            <input
              key={inputKey}
              type="file"
              aria-label="选择母版图片"
              accept="image/png,image/jpeg,image/webp"
              disabled={busy || !data.storageConfigured}
              onChange={(event) => {
                const file = event.target.files?.[0];
                setError("");
                setNotice("");
                if (!file) {
                  setSelection(undefined);
                  return;
                }
                if (!file.size || file.size > ARTWORK_MAX_BYTES) {
                  setSelection(undefined);
                  setError("请选择大小不超过 20 MB 的非空图片");
                  return;
                }
                setSelection({
                  file,
                  requestId: crypto.randomUUID(),
                  revision: data.revision,
                });
              }}
            />
            {selection && (
              <Typography.Text>
                {selection.file.name} · {size(selection.file.size)}
              </Typography.Text>
            )}
            <Button
              type="primary"
              aria-label="上传母版"
              loading={busy}
              disabled={
                !selection || busy || loading || !data.storageConfigured
              }
              onClick={upload}
            >
              上传母版
            </Button>
            <Typography.Text type="secondary">
              上传失败可直接重试；若提示母版版本已更新，请刷新状态后重新选择文件。
            </Typography.Text>
          </Space>
        )}
        {preview ? (
          <div
            style={{
              padding: 16,
              background: "#f4f8fb",
              borderRadius: 12,
              marginBottom: 20,
            }}
          >
            <Typography.Title level={5}>
              {preview.current ? "当前母版" : "历史母版"} · {preview.fileName}
            </Typography.Title>
            {preview.previewUrl && !imageFailed ? (
              <img
                src={preview.previewUrl}
                alt="母版私有预览"
                onError={() => setImageFailed(true)}
                style={{
                  display: "block",
                  maxWidth: "100%",
                  maxHeight: 300,
                  objectFit: "contain",
                  marginBottom: 12,
                }}
              />
            ) : (
              <Alert type="warning" message="预览读取失败，请刷新素材状态" />
            )}
            <Typography.Paragraph>
              {preview.width} × {preview.height} · {size(preview.bytes)} ·{" "}
              {preview.mime}
            </Typography.Paragraph>
            <Typography.Text
              type="secondary"
              style={{ wordBreak: "break-all" }}
            >
              文件摘要：{preview.sha256}
            </Typography.Text>
          </div>
        ) : (
          <Typography.Paragraph type="secondary">
            尚未上传母版
          </Typography.Paragraph>
        )}
        <Typography.Title level={5}>最近 20 次上传</Typography.Title>
        <Table<ArtworkUploadView>
          rowKey="id"
          size="small"
          pagination={false}
          dataSource={data?.uploads ?? []}
          scroll={{ x: 620 }}
          locale={{ emptyText: "暂无上传记录" }}
          columns={[
            { title: "文件", dataIndex: "fileName", ellipsis: true },
            {
              title: "状态",
              render: (_, row) => (
                <>
                  <Tag
                    color={
                      row.status === "ready"
                        ? "green"
                        : row.status === "failed"
                          ? "red"
                          : "default"
                    }
                  >
                    {labels[row.status]}
                  </Tag>
                  {row.current && <Tag color="blue">当前</Tag>}
                  {row.error && <div>{row.error}</div>}
                </>
              ),
            },
            { title: "大小", render: (_, row) => size(row.bytes) },
            {
              title: "操作",
              render: (_, row) =>
                row.status === "ready" ? (
                  <Button
                    size="small"
                    onClick={() => {
                      setPreview(row);
                      setImageFailed(false);
                    }}
                  >
                    查看预览
                  </Button>
                ) : owner ? (
                  <Button
                    size="small"
                    disabled={busy || row.cleanupComplete}
                    onClick={() => void discard(row.id)}
                  >
                    {row.cleanupComplete ? "已清理" : "清理临时文件"}
                  </Button>
                ) : (
                  "—"
                ),
            },
          ]}
        />
      </Spin>
    </Modal>
  );
}
