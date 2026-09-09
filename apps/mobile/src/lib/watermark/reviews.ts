import {
  WatermarkReviewPage,
  WatermarkReviewSummary,
  WatermarkReviewView,
  type SubmitWatermarkReview,
  type WatermarkReviewStatus,
  type WithdrawWatermarkReview,
} from "@lumio/shared";
import { http } from "../http";

export const reviewQueryKey = (userId: string) =>
  ["account", "watermark-reviews", userId] as const;
export const watermarkReviews = {
  async list(page = 1, status?: WatermarkReviewStatus) {
    return WatermarkReviewPage.parse(
      await http(
        `/me/watermark/reviews?page=${page}&pageSize=20${status ? `&status=${status}` : ""}`,
        { auth: true },
      ),
    );
  },
  async get(id: string) {
    return WatermarkReviewView.parse(
      await http(`/me/watermark/reviews/${encodeURIComponent(id)}`, {
        auth: true,
      }),
    );
  },
  async submit(input: SubmitWatermarkReview) {
    return WatermarkReviewSummary.parse(
      await http("/me/watermark/reviews", {
        auth: true,
        method: "POST",
        body: input,
      }),
    );
  },
  async withdraw(id: string, input: WithdrawWatermarkReview) {
    return WatermarkReviewSummary.parse(
      await http(`/me/watermark/reviews/${encodeURIComponent(id)}/withdraw`, {
        auth: true,
        method: "PUT",
        body: input,
      }),
    );
  },
};
