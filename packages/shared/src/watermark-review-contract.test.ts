import { describe, expect, it } from "vitest";
import {
  DecideWatermarkReview,
  SubmitWatermarkReview,
  WithdrawWatermarkReview,
} from "./watermark-review-contract";
const id = "10000000-1000-4000-8000-100000000001";
describe("watermark review boundary", () => {
  it("binds submission to a saved revision and rejects a supplied approval, price or recipe", () => {
    const input = {
      id,
      draftId: id,
      draftRevision: 1,
      description: "  原创签名  ",
    };
    expect(SubmitWatermarkReview.parse(input).description).toBe("原创签名");
    for (const extra of [
      { status: "approved" },
      { priceCny: 10 },
      { recipe: {} },
      { userId: id },
      { draftRevision: 0 },
      { description: " " },
    ])
      expect(
        SubmitWatermarkReview.safeParse({ ...input, ...extra }).success,
      ).toBe(false);
  });
  it("requires a rejection reason and an exact operation version, with no publishing outcome", () => {
    const input = {
      requestId: id,
      revision: 1,
      outcome: "rejected",
      reason: " ",
    };
    expect(DecideWatermarkReview.safeParse(input).success).toBe(false);
    expect(
      DecideWatermarkReview.parse({ ...input, reason: "  请调整  " }).reason,
    ).toBe("请调整");
    expect(
      DecideWatermarkReview.safeParse({ ...input, outcome: "live" }).success,
    ).toBe(false);
    expect(
      WithdrawWatermarkReview.safeParse({
        requestId: id,
        revision: 1,
        status: "approved",
      }).success,
    ).toBe(false);
  });
});
