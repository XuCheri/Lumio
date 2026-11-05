import { request } from "./api";

export type PublicationKind = "artist" | "merchant";
export type PublicationStatus =
  | "draft"
  | "pending"
  | "approved"
  | "published"
  | "rejected"
  | "withdrawn";
export type PublicationDecision = "approve" | "reject" | "unpublish";

export interface PublicationHistory {
  action:
    | "create"
    | "edit"
    | "submit"
    | "withdraw"
    | "payment"
    | "import"
    | PublicationDecision;
  revision: number;
  fromStatus: PublicationStatus | null;
  toStatus: PublicationStatus;
  reason: string | null;
  actorType: "user" | "admin";
  createdAt: string;
}

export interface WebsitePublication {
  id: string;
  kind: PublicationKind;
  displayName: string;
  title: string;
  summary: string;
  body: string;
  city: string;
  contactText: string;
  publisherName: string;
  publisherPhone: string;
  contactConsentAt: string | null;
  isDemo: boolean;
  feeWaiverReason: string;
  coverStyle: "tide" | "moon" | "bloom";
  status: PublicationStatus;
  revision: number;
  reason: string | null;
  author: { id: string; nickname: string; deleted: boolean };
  createdAt: string;
  updatedAt: string;
  submittedAt: string | null;
  publishedAt: string | null;
  reviewedAt: string | null;
  history?: PublicationHistory[];
}

export interface WebsitePublicationPage {
  items: WebsitePublication[];
  total: number;
  page: number;
  pageSize: number;
}

export const publicationStatusLabels: Record<PublicationStatus, string> = {
  draft: "草稿",
  pending: "待审核",
  approved: "审核通过／待付款",
  published: "已发布",
  rejected: "已退回",
  withdrawn: "已撤回／下架",
};

export const publicationKindLabels: Record<PublicationKind, string> = {
  artist: "画师信息",
  merchant: "商家信息",
};

export const websitePublicationsApi = {
  list: (
    query: {
      status?: PublicationStatus;
      kind?: PublicationKind;
      q?: string;
      page: number;
      pageSize: number;
    },
    signal?: AbortSignal,
  ) => {
    const search = new URLSearchParams();
    for (const [name, value] of Object.entries(query)) {
      if (value !== undefined && value !== "") search.set(name, String(value));
    }
    return request<WebsitePublicationPage>(`/website-publications?${search}`, {
      signal,
    });
  },
  detail: (id: string, signal?: AbortSignal) =>
    request<WebsitePublication>(
      `/website-publications/${encodeURIComponent(id)}`,
      { signal },
    ),
  review: (
    id: string,
    input: { revision: number; decision: PublicationDecision; reason?: string },
  ) =>
    request<WebsitePublication>(
      `/website-publications/${encodeURIComponent(id)}/review`,
      { method: "POST", body: JSON.stringify(input) },
    ),
};
