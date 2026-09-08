import { describe, expect, it } from "vitest";
import {
  CreateArtistInput,
  CreateMerchantInput,
  UpdateArtistInput,
} from "./supply-contract";

const input = {
  id: "622c9048-f565-4fa9-82ad-2fb746f456ba",
  displayName: "  山川  ",
  bio: "  简介  ",
  status: "active",
};
describe("供给资料契约", () => {
  it("商家和画师有独立字段，不接受账号、角色或旧 Creator 注入", () => {
    expect(CreateArtistInput.parse(input).displayName).toBe("山川");
    expect(CreateArtistInput.parse(input).bio).toBe("简介");
    expect(CreateMerchantInput.safeParse(input).success).toBe(false);
    expect(
      CreateMerchantInput.safeParse({ ...input, kind: "self_operated" })
        .success,
    ).toBe(true);
    for (const extra of [
      { kind: "self_operated" },
      { role: "owner" },
      { creatorId: "old" },
      { userId: "buyer" },
      { verified: true },
      { revision: 999 },
    ])
      expect(CreateArtistInput.safeParse({ ...input, ...extra }).success).toBe(
        false,
      );
  });
  it("限制名称、简介、状态、创建 ID 和更新版本", () => {
    for (const invalid of [
      { id: "x" },
      { displayName: "  " },
      { displayName: "字".repeat(81) },
      { bio: "字".repeat(1001) },
      { status: "published" },
      { bio: null },
    ])
      expect(
        CreateArtistInput.safeParse({ ...input, ...invalid }).success,
      ).toBe(false);
    const { id, ...fields } = input;
    expect(
      UpdateArtistInput.safeParse({ ...fields, revision: 1 }).success,
    ).toBe(true);
    for (const revision of [0, -1, 1.2, "1", 2147483647, null, undefined])
      expect(UpdateArtistInput.safeParse({ ...fields, revision }).success).toBe(
        false,
      );
  });
});
