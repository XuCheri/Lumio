"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Input,
  Select,
  Space,
  Spin,
  Table,
  Tabs,
  Tag,
  Typography,
} from "antd";
import type { TableProps } from "antd";
import type {
  CustomerAsset,
  CustomerDetail,
  CustomerLedger,
  CustomerLedgerQuery,
  CustomerOrder,
  CustomerOrderDetail,
  CustomerOrderQuery,
  CustomerPage,
  CustomerPageQuery,
  CustomerQuery,
  CustomerSummary,
} from "@lumio/shared";
import { CustomerLedgerKind, CustomerOrderStatus } from "@lumio/shared";
import { adminApi } from "@/lib/api";

const orderLabels: Record<string, string> = {
  pending: "待支付",
  paid: "已支付",
  fulfilled: "已履约",
  cancelled: "已取消",
  refunding: "退款中",
  refunded: "已退款",
  failed: "失败",
};
const ledgerLabels: Record<string, string> = {
  buyer_top_up: "充值入账",
  direct_purchase_debit: "购买扣款",
  gacha_draw_debit: "抽取扣款",
  platform_fee_credit: "平台费用入账",
  creator_pending_credit: "创作者待结算",
  refund_credit: "退款入账",
  settlement_paid: "结算支出",
};
const assetLabels: Record<string, string> = {
  verified: "已确认",
  downloadable: "可下载",
  downloaded: "已下载",
  expired: "已过期",
};
const membershipLabels: Record<string, string> = {
  none: "无会员",
  monthly: "月度",
  quarterly: "季度",
  annual: "年度",
};
const channelLabels: Record<string, string> = {
  apple_iap: "Apple IAP",
  wechat_pay: "微信支付",
  alipay: "支付宝",
};
const time = (value: string | null) =>
  value
    ? new Intl.DateTimeFormat("zh-CN", {
        timeZone: "Asia/Shanghai",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      }).format(new Date(value))
    : "—";
const signed = (value: number) => (value > 0 ? `+${value}` : String(value));
const userLink = (id: string) => `/users?id=${encodeURIComponent(id)}`;
const orderLink = (id: string) => `/orders?id=${encodeURIComponent(id)}`;
const unitNote =
  "时间均为北京时间（UTC+8）。金额单位：元；钻石和抽奖券分别记账。";

// 每次切换查询立即隐藏旧结果；晚到的响应不能覆盖新用户/筛选条件。
function useQuery<T>(key: string, load: (signal: AbortSignal) => Promise<T>) {
  const [attempt, setAttempt] = useState(0);
  const activeKey = `${key}/${attempt}`;
  const [state, setState] = useState<{
    key: string;
    data?: T;
    error?: string;
  }>();
  useEffect(() => {
    const abort = new AbortController();
    load(abort.signal)
      .then((data) => {
        if (!abort.signal.aborted) setState({ key: activeKey, data });
      })
      .catch((error: unknown) => {
        if (!abort.signal.aborted)
          setState({
            key: activeKey,
            error: error instanceof Error ? error.message : "加载失败",
          });
      });
    return () => abort.abort();
    // key 完整包含端点和筛选项；避免 render 创建的新回调触发重复请求。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKey]);
  return {
    data: state?.key === activeKey ? state.data : undefined,
    error: state?.key === activeKey ? state.error : undefined,
    loading: state?.key !== activeKey,
    retry: () => setAttempt((v) => v + 1),
  };
}
function ErrorNotice({ error, retry }: { error?: string; retry: () => void }) {
  return error ? (
    <Alert
      type="error"
      showIcon
      message={error}
      action={<Button onClick={retry}>重试</Button>}
    />
  ) : null;
}
function PageTable<T extends { id: string }>({
  result,
  columns,
  change,
}: {
  result: ReturnType<typeof useQuery<CustomerPage<T>>>;
  columns: TableProps<T>["columns"];
  change: (page: number, pageSize: number) => void;
}) {
  return (
    <>
      <ErrorNotice {...result} />
      {!result.error && (
        <Table
          rowKey="id"
          dataSource={result.data?.items ?? []}
          loading={result.loading}
          columns={columns}
          scroll={{ x: 1000 }}
          locale={{ emptyText: "暂无记录" }}
          pagination={{
            current: result.data?.page ?? 1,
            pageSize: result.data?.pageSize ?? 20,
            total: result.data?.total ?? 0,
            showSizeChanger: true,
            pageSizeOptions: [20, 50, 100],
            showTotal: (n) => `共 ${n} 条`,
            onChange: change,
          }}
        />
      )}
    </>
  );
}
function RangeFilter({
  onChange,
}: {
  onChange: (range: { from?: string; to?: string }) => void;
}) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [error, setError] = useState("");
  const apply = () => {
    const start = from ? new Date(`${from}:00+08:00`) : undefined;
    const end = to ? new Date(`${to}:59.999+08:00`) : undefined;
    if (
      (start && !Number.isFinite(start.getTime())) ||
      (end && !Number.isFinite(end.getTime())) ||
      (start && end && start > end)
    ) {
      setError("请输入有效的时间范围，开始时间不能晚于结束时间");
      return;
    }
    setError("");
    onChange({ from: start?.toISOString(), to: end?.toISOString() });
  };
  return (
    <div style={{ marginBottom: 16 }}>
      <Space wrap>
        <label>
          开始时间（北京）
          <Input
            aria-label="开始时间（北京）"
            type="datetime-local"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label>
          结束时间（北京）
          <Input
            aria-label="结束时间（北京）"
            type="datetime-local"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
        <Button onClick={apply}>应用时间</Button>
        <Button
          onClick={() => {
            setFrom("");
            setTo("");
            setError("");
            onChange({});
          }}
        >
          清除时间
        </Button>
      </Space>
      {error && <Alert type="error" message={error} />}
    </div>
  );
}
const orderColumns: TableProps<CustomerOrder>["columns"] = [
  {
    title: "订单号",
    dataIndex: "id",
    render: (id) => <Link href={orderLink(id)}>{id}</Link>,
  },
  {
    title: "用户 ID",
    dataIndex: "userId",
    render: (id) => <Link href={userLink(id)}>{id}</Link>,
  },
  {
    title: "订单类型 / SKU",
    render: (_, row) =>
      `${row.kind === "topup" ? "充值" : row.kind === "membership" ? "会员" : row.kind} / ${row.skuId}`,
  },
  {
    title: "金额（元）",
    dataIndex: "amountCny",
    render: (n) => `¥${n.toFixed(2)}`,
  },
  {
    title: "状态",
    dataIndex: "status",
    render: (status) => <Tag>{orderLabels[status] ?? status}</Tag>,
  },
  { title: "创建时间", dataIndex: "createdAt", render: time },
];
function OrdersTable({ userId }: { userId?: string }) {
  const [query, setQuery] = useState<CustomerOrderQuery>({
    page: 1,
    pageSize: 20,
  });
  const result = useQuery(
    `orders/${userId ?? "all"}/${JSON.stringify(query)}`,
    (signal) => adminApi.customerOrders({ ...query, userId }, signal),
  );
  return (
    <>
      <Space wrap style={{ marginBottom: 16 }}>
        <Input.Search
          aria-label="搜索订单号"
          placeholder="精确搜索订单号"
          allowClear
          onSearch={(q) => setQuery((v) => ({ ...v, q, page: 1 }))}
          style={{ width: 320 }}
        />
        <Select
          aria-label="订单状态"
          placeholder="全部订单状态"
          allowClear
          style={{ width: 160 }}
          options={CustomerOrderStatus.options.map((value) => ({
            value,
            label: orderLabels[value],
          }))}
          onChange={(status) => setQuery((v) => ({ ...v, status, page: 1 }))}
        />
        <Button onClick={result.retry}>刷新订单</Button>
      </Space>
      <RangeFilter
        onChange={(range) =>
          setQuery((v) => ({ ...v, from: range.from, to: range.to, page: 1 }))
        }
      />
      <PageTable
        result={result}
        columns={orderColumns}
        change={(page, pageSize) => setQuery((v) => ({ ...v, page, pageSize }))}
      />
    </>
  );
}
function LedgerTable({
  userId,
  orderId,
}: {
  userId: string;
  orderId?: string;
}) {
  const [query, setQuery] = useState<CustomerLedgerQuery>({
    page: 1,
    pageSize: 20,
  });
  const result = useQuery(
    `ledger/${userId}/${orderId ?? "all"}/${JSON.stringify(query)}`,
    (signal) => adminApi.customerLedger(userId, { ...query, orderId }, signal),
  );
  return (
    <>
      <Space wrap style={{ marginBottom: 16 }}>
        <Select
          aria-label="流水类型"
          placeholder="全部流水类型"
          allowClear
          style={{ width: 200 }}
          options={CustomerLedgerKind.options.map((value) => ({
            value,
            label: ledgerLabels[value],
          }))}
          onChange={(kind) => setQuery((v) => ({ ...v, kind, page: 1 }))}
        />
        <Button onClick={result.retry}>刷新流水</Button>
      </Space>
      <RangeFilter
        onChange={(range) =>
          setQuery((v) => ({ ...v, from: range.from, to: range.to, page: 1 }))
        }
      />
      <PageTable
        result={result}
        change={(page, pageSize) => setQuery((v) => ({ ...v, page, pageSize }))}
        columns={[
          {
            title: "流水号 / 时间",
            render: (_, row) => (
              <>
                {row.id}
                <br />
                {time(row.createdAt)}
              </>
            ),
          },
          {
            title: "类型 / 摘要",
            render: (_, row) => (
              <>
                {ledgerLabels[row.kind]}
                <br />
                {row.title}
              </>
            ),
          },
          { title: "钻石变动", dataIndex: "diamonds", render: signed },
          { title: "券变动", dataIndex: "tickets", render: signed },
          { title: "变动后钻石", dataIndex: "balanceDiamonds" },
          { title: "变动后券", dataIndex: "balanceTickets" },
          {
            title: "来源",
            render: (_, row) => (
              <>
                {row.referenceType}
                <br />
                {row.referenceId}
                {row.linkedOrderId && (
                  <>
                    <br />
                    <Link href={orderLink(row.linkedOrderId)}>
                      查看关联订单
                    </Link>
                  </>
                )}
              </>
            ),
          },
        ]}
      />
    </>
  );
}
function AssetsTable({ userId }: { userId: string }) {
  const [query, setQuery] = useState<CustomerPageQuery>({
    page: 1,
    pageSize: 20,
  });
  const result = useQuery(
    `assets/${userId}/${JSON.stringify(query)}`,
    (signal) => adminApi.customerAssets(userId, query, signal),
  );
  return (
    <>
      <Typography.Paragraph type="secondary">
        此处展示权益记录状态；实际下载还取决于授权有效期和交付文件是否就绪。
      </Typography.Paragraph>
      <Button style={{ marginBottom: 16 }} onClick={result.retry}>
        刷新权益
      </Button>
      <PageTable<CustomerAsset>
        result={result}
        change={(page, pageSize) => setQuery({ page, pageSize })}
        columns={[
          {
            title: "作品 / 权益号",
            render: (_, row) => (
              <>
                {row.title}
                <br />
                {row.id}
                <br />
                作品 ID：{row.productId}
              </>
            ),
          },
          {
            title: "记录状态",
            dataIndex: "status",
            render: (value) => assetLabels[value] ?? value,
          },
          {
            title: "授权",
            dataIndex: "kind",
            render: (value) =>
              ({
                perpetual_unlimited: "永久不限次",
                credit_pack: "次数包",
                membership_included: "会员包含",
              })[value as string] ?? value,
          },
          {
            title: "剩余次数",
            dataIndex: "remainingUses",
            render: (n) => n ?? "—",
          },
          { title: "获得时间", dataIndex: "acquiredAt", render: time },
          { title: "到期时间", dataIndex: "expiresAt", render: time },
          { title: "溯源号", dataIndex: "traceId" },
        ]}
      />
    </>
  );
}
function UserDetail({ id }: { id: string }) {
  const result = useQuery<CustomerDetail>(`user/${id}`, (signal) =>
    adminApi.customer(id, signal),
  );
  const user = result.data;
  return (
    <>
      <Space>
        <Link href="/users">返回用户列表</Link>
        <Button onClick={result.retry}>刷新用户</Button>
      </Space>
      <Typography.Title level={2}>用户详情</Typography.Title>
      <ErrorNotice {...result} />
      {result.loading && <Spin />}
      {user && (
        <>
          <Card>
            <Descriptions
              column={{ xs: 1, sm: 2, lg: 3 }}
              items={[
                { key: "id", label: "用户 ID", children: user.id },
                { key: "name", label: "昵称", children: user.nickname },
                { key: "no", label: "光水号", children: user.lumioNo ?? "—" },
                {
                  key: "phone",
                  label: "手机号",
                  children: user.maskedPhone ?? "未绑定",
                },
                {
                  key: "state",
                  label: "账号状态",
                  children: user.deletedAt
                    ? `已注销 · ${time(user.deletedAt)}`
                    : "正常",
                },
                {
                  key: "created",
                  label: "注册时间",
                  children: time(user.createdAt),
                },
                {
                  key: "wallet",
                  label: "钱包余额",
                  children: user.wallet
                    ? `${user.wallet.diamonds} 钻石 / ${user.wallet.gachaTickets} 张抽奖券`
                    : "尚未创建钱包",
                },
                {
                  key: "balance-time",
                  label: "钱包更新时间",
                  children: time(user.wallet?.updatedAt ?? null),
                },
                {
                  key: "member",
                  label: "会员记录",
                  children: user.membership
                    ? `${membershipLabels[user.membership.tier] ?? user.membership.tier} · 到期 ${time(user.membership.expiresAt)}`
                    : "无会员记录",
                },
              ]}
            />
          </Card>
          <Typography.Paragraph type="secondary" style={{ marginTop: 16 }}>
            {unitNote}
          </Typography.Paragraph>
          <Tabs
            destroyInactiveTabPane
            items={[
              {
                key: "orders",
                label: `订单（${user.orderCount}）`,
                children: <OrdersTable key={id} userId={id} />,
              },
              {
                key: "ledger",
                label: `余额流水（${user.ledgerCount}）`,
                children: <LedgerTable key={id} userId={id} />,
              },
              {
                key: "assets",
                label: `权益（${user.assetCount}）`,
                children: <AssetsTable key={id} userId={id} />,
              },
            ]}
          />
        </>
      )}
    </>
  );
}
export function Customers({ id }: { id?: string }) {
  return id ? <UserDetail key={id} id={id} /> : <UserList />;
}
function UserList() {
  const [query, setQuery] = useState<CustomerQuery>({ page: 1, pageSize: 20 });
  const result = useQuery(`users/${JSON.stringify(query)}`, (signal) =>
    adminApi.customers(query, signal),
  );
  return (
    <>
      <Typography.Title level={2}>用户查询</Typography.Title>
      <Space wrap style={{ marginBottom: 16 }}>
        <Input.Search
          aria-label="搜索用户"
          placeholder="用户 ID、光水号或昵称"
          allowClear
          style={{ width: 340 }}
          onSearch={(q) => setQuery((v) => ({ ...v, q, page: 1 }))}
        />
        <Select
          aria-label="用户状态"
          placeholder="全部账号状态"
          allowClear
          style={{ width: 160 }}
          options={[
            { value: "active", label: "正常" },
            { value: "deleted", label: "已注销" },
          ]}
          onChange={(status) => setQuery((v) => ({ ...v, status, page: 1 }))}
        />
        <Button onClick={result.retry}>刷新用户</Button>
      </Space>
      <PageTable<CustomerSummary>
        result={result}
        change={(page, pageSize) => setQuery((v) => ({ ...v, page, pageSize }))}
        columns={[
          {
            title: "昵称 / ID",
            render: (_, row) => (
              <Link href={userLink(row.id)}>
                {row.nickname}
                <br />
                {row.id}
              </Link>
            ),
          },
          { title: "光水号", dataIndex: "lumioNo", render: (n) => n ?? "—" },
          {
            title: "手机号",
            dataIndex: "maskedPhone",
            render: (n) => n ?? "未绑定",
          },
          {
            title: "状态",
            dataIndex: "deletedAt",
            render: (n) => <Tag>{n ? "已注销" : "正常"}</Tag>,
          },
          { title: "注册时间（北京）", dataIndex: "createdAt", render: time },
        ]}
      />
    </>
  );
}
export function CustomerOrders({ id }: { id?: string }) {
  return id ? (
    <OrderDetail key={id} id={id} />
  ) : (
    <>
      <Typography.Title level={2}>订单查询</Typography.Title>
      <Typography.Paragraph type="secondary">{unitNote}</Typography.Paragraph>
      <OrdersTable />
    </>
  );
}
function OrderDetail({ id }: { id: string }) {
  const result = useQuery<CustomerOrderDetail>(`order/${id}`, (signal) =>
    adminApi.customerOrder(id, signal),
  );
  const order = result.data;
  return (
    <>
      <Space>
        <Link href="/orders">返回订单列表</Link>
        <Button onClick={result.retry}>刷新订单</Button>
      </Space>
      <Typography.Title level={2}>订单详情</Typography.Title>
      <ErrorNotice {...result} />
      {result.loading && <Spin />}
      {order && (
        <>
          <Card>
            <Descriptions
              column={2}
              items={[
                { key: "id", label: "订单号", children: order.id },
                {
                  key: "user",
                  label: "用户",
                  children: (
                    <Link href={userLink(order.userId)}>
                      {order.user.nickname} · {order.user.id}
                    </Link>
                  ),
                },
                {
                  key: "amount",
                  label: "金额（元）",
                  children: `¥${order.amountCny.toFixed(2)}`,
                },
                {
                  key: "status",
                  label: "订单状态",
                  children: orderLabels[order.status],
                },
                { key: "sku", label: "SKU", children: order.skuId },
                {
                  key: "channel",
                  label: "支付渠道",
                  children: order.channel
                    ? (channelLabels[order.channel] ?? order.channel)
                    : "无支付记录",
                },
                {
                  key: "external",
                  label: "渠道交易号",
                  children: order.externalId ?? "未记录",
                },
                {
                  key: "created",
                  label: "创建时间",
                  children: time(order.createdAt),
                },
                {
                  key: "paid",
                  label: "支付时间",
                  children: time(order.paidAt),
                },
              ]}
            />
          </Card>
          <Typography.Title level={3}>关联余额流水</Typography.Title>
          <Typography.Paragraph type="secondary">
            包含此订单的充值和会员赠钻记录。没有流水不代表未支付，请结合订单状态核对。
            {unitNote}
          </Typography.Paragraph>
          <LedgerTable userId={order.userId} orderId={order.id} />
        </>
      )}
    </>
  );
}
