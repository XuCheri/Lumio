export interface AlipayStore {
  requestId(): string;
  pay(
    orderString: string,
    environment: "production" | "sandbox",
  ): Promise<{ resultStatus: string }>;
}
export const alipayStore: AlipayStore | null = null;
