import { describe, expect, it } from "vitest";
import { SetCooperationInput } from "./cooperation-contract";

describe("平台合作关联契约", () => {
  it("支持首次关联、解除和恢复，不允许创建已解除关系", () => {
    for (const input of [
      { status: "linked", revision: 0 },
      { status: "unlinked", revision: 1 },
      { status: "linked", revision: 2 },
    ])
      expect(SetCooperationInput.safeParse(input).success).toBe(true);
    expect(
      SetCooperationInput.safeParse({ status: "unlinked", revision: 0 })
        .success,
    ).toBe(false);
  });
  it("拒绝权限或合同注入，以及无效状态、缺失和越界版本", () => {
    for (const invalid of [
      { role: "owner" },
      { exclusive: true },
      { merchantId: "other" },
      { status: "signed" },
      { revision: -1 },
      { revision: "1" },
      { revision: 1.5 },
      { revision: 2147483647 },
      { revision: null },
      { revision: undefined },
    ])
      expect(
        SetCooperationInput.safeParse({
          status: "linked",
          revision: 0,
          ...invalid,
        }).success,
      ).toBe(false);
  });
});
