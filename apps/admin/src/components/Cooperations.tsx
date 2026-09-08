"use client";

import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Button,
  Drawer,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from "antd";
import type {
  CooperationPage,
  CooperationView,
  SetCooperationInput,
  SupplyProfilePage,
  SupplyProfileType,
  SupplyProfileView,
} from "@lumio/shared";
import { AdminApiError, adminApi } from "@/lib/api";
import { useAdminProfile } from "./AdminProfileContext";

type Change = {
  merchantId: string;
  artistId: string;
  name: string;
  input: SetCooperationInput;
};
const message = (error: unknown) =>
  error instanceof Error ? error.message : "请求失败，请重试";
const statusOptions = [
  { value: "linked", label: "已关联" },
  { value: "unlinked", label: "已解除" },
];
const nameCell = (profile: SupplyProfileView) => (
  <>
    <strong>{profile.displayName}</strong>
    <div style={{ fontSize: 11, color: "#777" }}>{profile.id}</div>
    {profile.status === "archived" && <Tag>资料已归档</Tag>}
  </>
);

export function Cooperations({
  kind,
  profile,
  onClose,
}: {
  kind: SupplyProfileType;
  profile: SupplyProfileView;
  onClose: () => void;
}) {
  const merchant = kind === "merchants";
  const otherKind = merchant ? "artists" : "merchants";
  const label = merchant ? "画师" : "商家";
  const canEdit = useAdminProfile()?.role === "owner";
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"linked" | "unlinked">();
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState<CooperationPage>({
    items: [],
    total: 0,
    page: 1,
    pageSize: 10,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState<string>();
  const [change, setChange] = useState<Change>();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string>();
  const [conflict, setConflict] = useState(false);
  const [picker, setPicker] = useState(false);
  const [candidateQuery, setCandidateQuery] = useState("");
  const [candidatePage, setCandidatePage] = useState(1);
  const [candidates, setCandidates] = useState<SupplyProfilePage>({
    items: [],
    total: 0,
    page: 1,
    pageSize: 5,
  });
  const [candidateLoading, setCandidateLoading] = useState(false);
  const [candidateError, setCandidateError] = useState<string>();
  const [candidateRefresh, setCandidateRefresh] = useState(0);
  const [selecting, setSelecting] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(undefined);
    adminApi
      .cooperations(
        kind,
        profile.id,
        { page, q, status, pageSize: 10 },
        controller.signal,
      )
      .then((value) => {
        if (!controller.signal.aborted) setData(value);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(message(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [kind, profile.id, page, q, status, refresh]);

  useEffect(() => {
    if (!picker) return;
    const controller = new AbortController();
    setCandidateLoading(true);
    setCandidateError(undefined);
    adminApi
      .supply(
        otherKind,
        {
          q: candidateQuery,
          page: candidatePage,
          status: "active",
          pageSize: 5,
        },
        controller.signal,
      )
      .then((value) => {
        if (!controller.signal.aborted) setCandidates(value);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setCandidateError(message(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setCandidateLoading(false);
      });
    return () => controller.abort();
  }, [picker, otherKind, candidateQuery, candidatePage, candidateRefresh]);

  const prepare = (value: Change) => {
    setChange(value);
    setSaveError(undefined);
    setConflict(false);
    setSaved(undefined);
  };
  const select = async (candidate: SupplyProfileView) => {
    setSelecting(true);
    setCandidateError(undefined);
    const merchantId = merchant ? profile.id : candidate.id;
    const artistId = merchant ? candidate.id : profile.id;
    try {
      const { relation } = await adminApi.cooperation(merchantId, artistId);
      if (!mounted.current) return;
      if (relation?.status === "linked") {
        setCandidateError("双方已关联，可返回合作列表查看");
        return;
      }
      prepare({
        merchantId,
        artistId,
        name: candidate.displayName,
        input: { status: "linked", revision: relation?.revision ?? 0 },
      });
      setPicker(false);
    } catch (error) {
      if (mounted.current) setCandidateError(message(error));
    } finally {
      if (mounted.current) setSelecting(false);
    }
  };
  const save = async () => {
    if (!change || saving) return;
    setSaving(true);
    setSaveError(undefined);
    try {
      await adminApi.setCooperation(
        change.merchantId,
        change.artistId,
        change.input,
      );
      if (!mounted.current) return;
      setSaved(
        change.input.status === "linked" ? "合作关系已关联" : "合作关系已解除",
      );
      setChange(undefined);
      setRefresh((value) => value + 1);
    } catch (error) {
      if (mounted.current) {
        setSaveError(message(error));
        setConflict(error instanceof AdminApiError && error.status === 409);
      }
    } finally {
      if (mounted.current) setSaving(false);
    }
  };
  const counterpart = (row: CooperationView) =>
    merchant ? row.artist : row.merchant;

  return (
    <Drawer
      open
      title={`${profile.displayName} · 合作${label}`}
      width={940}
      onClose={onClose}
      closable={!saving && !selecting}
      maskClosable={!saving && !selecting}
      keyboard={!saving && !selecting}
    >
      <Typography.Paragraph type="secondary">
        平台维护商家与画师的合作关联，可同时关联多方。解除后保留记录，作品署名单独管理。
      </Typography.Paragraph>
      {profile.status === "archived" && (
        <Alert
          message="当前资料已归档，可查看和解除现有关联；新增或恢复关联前请先恢复资料。"
          type="info"
          style={{ marginBottom: 16 }}
        />
      )}
      {saved && (
        <Alert
          type="success"
          showIcon
          message={saved}
          style={{ marginBottom: 16 }}
        />
      )}
      <Space wrap style={{ marginBottom: 16 }}>
        <Input.Search
          aria-label={`搜索合作${label}`}
          placeholder={`搜索合作${label}`}
          allowClear
          maxLength={80}
          enterButton="搜索合作"
          onSearch={(value) => {
            setQ(value.trim());
            setPage(1);
          }}
          style={{ width: 260 }}
        />
        <Select
          aria-label="合作状态筛选"
          placeholder="全部关系"
          allowClear
          options={statusOptions}
          value={status}
          style={{ width: 140 }}
          onChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
        />
        <Button onClick={() => setRefresh((value) => value + 1)}>
          刷新合作列表
        </Button>
        {canEdit && (
          <Button
            type="primary"
            disabled={profile.status === "archived"}
            onClick={() => {
              setPicker(true);
              setCandidatePage(1);
              setCandidateQuery("");
            }}
          >
            关联{label}
          </Button>
        )}
      </Space>
      {error ? (
        <Alert
          type="error"
          showIcon
          message={error}
          action={
            <Button onClick={() => setRefresh((value) => value + 1)}>
              重试加载
            </Button>
          }
        />
      ) : (
        <Table<CooperationView>
          rowKey="id"
          loading={loading}
          dataSource={data.items}
          scroll={{ x: 700 }}
          locale={{
            emptyText: q || status ? "没有符合条件的合作关系" : "暂无合作关系",
          }}
          pagination={{
            current: page,
            pageSize: 10,
            total: data.total,
            showSizeChanger: false,
            showTotal: (total) => `共 ${total} 条`,
            onChange: setPage,
          }}
          columns={[
            {
              title: `${label}名称`,
              key: "name",
              render: (_, row) => nameCell(counterpart(row)),
            },
            {
              title: "合作状态",
              dataIndex: "status",
              render: (value) => (
                <Tag color={value === "linked" ? "green" : "default"}>
                  {value === "linked" ? "已关联" : "已解除"}
                </Tag>
              ),
            },
            {
              title: "更新于",
              dataIndex: "updatedAt",
              render: (value) =>
                new Date(value).toLocaleString("zh-CN", {
                  timeZone: "Asia/Shanghai",
                }),
            },
            ...(canEdit
              ? [
                  {
                    title: "操作",
                    key: "actions",
                    render: (_: unknown, row: CooperationView) => (
                      <Button
                        disabled={
                          loading ||
                          (row.status === "unlinked" &&
                            (profile.status === "archived" ||
                              counterpart(row).status === "archived"))
                        }
                        onClick={() =>
                          prepare({
                            merchantId: row.merchantId,
                            artistId: row.artistId,
                            name: counterpart(row).displayName,
                            input: {
                              revision: row.revision,
                              status:
                                row.status === "linked" ? "unlinked" : "linked",
                            },
                          })
                        }
                      >
                        {row.status === "linked" ? "解除关联" : "恢复关联"}
                      </Button>
                    ),
                  },
                ]
              : []),
          ]}
        />
      )}
      <Modal
        open={picker}
        title={`选择合作${label}`}
        width={760}
        footer={null}
        onCancel={() => setPicker(false)}
        closable={!selecting}
        maskClosable={!selecting}
        keyboard={!selecting}
      >
        <Input.Search
          aria-label={`搜索可关联${label}`}
          placeholder={`按名称搜索${label}`}
          allowClear
          maxLength={80}
          enterButton="搜索资料"
          onSearch={(value) => {
            setCandidateQuery(value.trim());
            setCandidatePage(1);
          }}
          style={{ marginBottom: 16 }}
        />
        {candidateError && (
          <Alert
            type="error"
            showIcon
            message={candidateError}
            action={
              <Button onClick={() => setCandidateRefresh((value) => value + 1)}>
                重新查询
              </Button>
            }
            style={{ marginBottom: 16 }}
          />
        )}
        <Table<SupplyProfileView>
          rowKey="id"
          loading={candidateLoading || selecting}
          dataSource={candidateError ? [] : candidates.items}
          locale={{
            emptyText: candidateError ? "请重试查询" : `暂无可关联${label}资料`,
          }}
          pagination={{
            current: candidatePage,
            pageSize: 5,
            total: candidates.total,
            showSizeChanger: false,
            onChange: setCandidatePage,
            showTotal: (total) => `共 ${total} 条`,
          }}
          columns={[
            {
              title: `${label}名称`,
              key: "name",
              render: (_, row) => nameCell(row),
            },
            {
              title: "操作",
              key: "select",
              render: (_, row) => (
                <Button
                  disabled={selecting || candidateLoading}
                  onClick={() => void select(row)}
                >
                  选择
                </Button>
              ),
            },
          ]}
        />
      </Modal>
      <Modal
        open={Boolean(change)}
        title={change?.input.status === "linked" ? "确认关联" : "确认解除关联"}
        onCancel={() => setChange(undefined)}
        footer={null}
        closable={!saving}
        maskClosable={!saving}
        keyboard={!saving}
      >
        <Typography.Paragraph>
          {profile.displayName} ↔ {change?.name}
        </Typography.Paragraph>
        <Typography.Paragraph type="secondary">
          {change?.input.status === "linked"
            ? "同一画师可以同时关联多个商家。"
            : "仅解除双方的合作关联，保留历史记录。"}
        </Typography.Paragraph>
        {saveError && (
          <Alert
            type="error"
            showIcon
            message={saveError}
            style={{ marginBottom: 16 }}
          />
        )}
        <Space>
          <Button
            type="primary"
            aria-label="确认操作"
            loading={saving}
            disabled={saving || conflict}
            onClick={() => void save()}
          >
            确认操作
          </Button>
          {conflict && (
            <Button
              onClick={() => {
                setChange(undefined);
                setRefresh((value) => value + 1);
              }}
            >
              刷新关系
            </Button>
          )}
          <Button disabled={saving} onClick={() => setChange(undefined)}>
            取消
          </Button>
        </Space>
      </Modal>
    </Drawer>
  );
}
