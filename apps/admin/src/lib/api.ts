import { HomeAdImageView as HomeAdImageSchema } from "@lumio/shared";
import type {
  WatermarkProductQuery,
  WatermarkProductPage,
  WatermarkProductView,
  WatermarkProductVersionView,
  CreateWatermarkProduct,
  UpdateWatermarkProduct,
  AddWatermarkProductVersion,
  WatermarkRenderQuery,
  WatermarkRenderPage,
  WatermarkRenderSummary,
  ChangeWatermarkRender,
  WatermarkReviewQuery,
  WatermarkReviewPage,
  WatermarkReviewView,
  WatermarkReviewSummary,
  DecideWatermarkReview,
  PublishPoolInput,
  SetPoolAvailabilityInput,
  PoolPublicationHistory,
  CreatePoolDraftInput,
  UpdatePoolDraftInput,
  PoolDraftView,
  PoolDraftPage,
  PoolDraftQuery,
  CreateHomeAdInput,
  UpdateHomeAdInput,
  HomeAdPage,
  HomeAdQuery,
  HomeAdView,
  HomeAdTargetOption,
  HomeAdImageView,
} from "@lumio/shared";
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
import type {
  ArtworkMediaView,
  ArtworkUploadInput,
  ArtworkUploadView,
  ArtworkPage,
  ArtworkQuery,
  ArtworkView,
  CreateArtworkInput,
  UpdateArtworkInput,
  AttributionKind,
  AttributionPage,
  AttributionQuery,
  AttributionRecord,
  SetPoolMerchantInput,
  SetProductArtistsInput,
  AdminAccountView,
  AdminDashboard,
  AdminLoginInput,
  AdminProfile,
  SupplyProfileType,
  SupplyProfileQuery,
  SupplyProfilePage,
  SupplyProfileView,
  CreateArtistInput,
  CreateMerchantInput,
  UpdateArtistInput,
  UpdateMerchantInput,
  CooperationPage,
  CooperationQuery,
  CooperationView,
  SetCooperationInput,
} from "@lumio/shared";

export class AdminApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function request<T>(
  path: string,
  init?: RequestInit,
  binary = false,
): Promise<T> {
  const response = await fetch(`/api/admin${path}`, {
    ...init,
    credentials: "same-origin",
    cache: "no-store",
    headers: {
      ...(typeof init?.body === "string"
        ? { "Content-Type": "application/json" }
        : {}),
      ...init?.headers,
    },
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as {
      message?: string | string[];
    };
    if (response.status === 401 && typeof window !== "undefined")
      window.dispatchEvent(new Event("lumio-admin-unauthorized"));
    throw new AdminApiError(
      response.status,
      Array.isArray(body.message)
        ? body.message.join("；")
        : body.message || "请求失败，请稍后重试",
    );
  }
  return (binary ? response.blob() : response.json()) as Promise<T>;
}

function customerSearch(query: object) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query))
    if (value !== undefined && value !== "") search.set(key, String(value));
  return search.toString();
}
export const adminApi = {
  watermarkProducts: (query: WatermarkProductQuery, signal?: AbortSignal) =>
    request<WatermarkProductPage>(
      `/watermark-products?${customerSearch(query)}`,
      { signal },
    ),
  watermarkProduct: (id: string, signal?: AbortSignal) =>
    request<WatermarkProductView>(
      `/watermark-products/${encodeURIComponent(id)}`,
      { signal },
    ),
  createWatermarkProduct: (input: CreateWatermarkProduct) =>
    request<WatermarkProductView>("/watermark-products", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  updateWatermarkProduct: (id: string, input: UpdateWatermarkProduct) =>
    request<WatermarkProductView>(
      `/watermark-products/${encodeURIComponent(id)}`,
      { method: "PUT", body: JSON.stringify(input) },
    ),
  addWatermarkProductVersion: (id: string, input: AddWatermarkProductVersion) =>
    request<WatermarkProductView>(
      `/watermark-products/${encodeURIComponent(id)}/versions`,
      { method: "POST", body: JSON.stringify(input) },
    ),
  watermarkProductVersion: (
    id: string,
    versionId: string,
    signal?: AbortSignal,
  ) =>
    request<WatermarkProductVersionView>(
      `/watermark-products/${encodeURIComponent(id)}/versions/${encodeURIComponent(versionId)}`,
      { signal },
    ),
  watermarkRenders: (query: WatermarkRenderQuery, signal?: AbortSignal) =>
    request<WatermarkRenderPage>(
      `/watermark-renders?${customerSearch(query)}`,
      { signal },
    ),
  changeWatermarkRender: (
    id: string,
    action: "retry" | "cancel",
    input: ChangeWatermarkRender,
  ) =>
    request<WatermarkRenderSummary>(
      `/watermark-renders/${encodeURIComponent(id)}/${action}`,
      { method: "POST", body: JSON.stringify(input) },
    ),
  watermarkReviews: (query: WatermarkReviewQuery, signal?: AbortSignal) =>
    request<WatermarkReviewPage>(
      `/watermark-reviews?${customerSearch(query)}`,
      { signal },
    ),
  watermarkReview: (id: string, signal?: AbortSignal) =>
    request<WatermarkReviewView>(
      `/watermark-reviews/${encodeURIComponent(id)}`,
      { signal },
    ),
  decideWatermarkReview: (id: string, input: DecideWatermarkReview) =>
    request<WatermarkReviewSummary>(
      `/watermark-reviews/${encodeURIComponent(id)}/decision`,
      { method: "PUT", body: JSON.stringify(input) },
    ),
  watermarkReviewMaterial: (
    id: string,
    materialId: string,
    signal?: AbortSignal,
  ) =>
    request<Blob>(
      `/watermark-reviews/${encodeURIComponent(id)}/materials/${encodeURIComponent(materialId)}`,
      { signal },
      true,
    ),
  publishPool: (id: string, input: PublishPoolInput) =>
    request<PoolDraftView>(`/pool-drafts/${encodeURIComponent(id)}/publish`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  setPoolAvailability: (id: string, input: SetPoolAvailabilityInput) =>
    request<PoolDraftView>(
      `/pool-drafts/${encodeURIComponent(id)}/availability`,
      { method: "PUT", body: JSON.stringify(input) },
    ),
  poolPublications: (id: string, signal?: AbortSignal) =>
    request<PoolPublicationHistory>(
      `/pool-drafts/${encodeURIComponent(id)}/publications`,
      { signal },
    ),
  poolDrafts: (query: PoolDraftQuery, signal?: AbortSignal) =>
    request<PoolDraftPage>(`/pool-drafts?${customerSearch(query)}`, { signal }),
  poolDraft: (id: string, signal?: AbortSignal) =>
    request<PoolDraftView>(`/pool-drafts/${encodeURIComponent(id)}`, {
      signal,
    }),
  createPoolDraft: (input: CreatePoolDraftInput) =>
    request<PoolDraftView>("/pool-drafts", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  updatePoolDraft: (id: string, input: UpdatePoolDraftInput) =>
    request<PoolDraftView>(`/pool-drafts/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(input),
    }),
  homeAds: (query: HomeAdQuery, signal?: AbortSignal) =>
    request<HomeAdPage>(`/home-ads?${customerSearch(query)}`, { signal }),
  homeAd: (id: string) =>
    request<HomeAdView>(`/home-ads/${encodeURIComponent(id)}`),
  homeAdTargets: (
    kind: "pool" | "artist" | "merchant",
    q: string,
    signal?: AbortSignal,
  ) =>
    request<HomeAdTargetOption[]>(
      `/home-ads/targets?${customerSearch({ kind, q })}`,
      { signal },
    ),
  createHomeAd: (input: CreateHomeAdInput) =>
    request<HomeAdView>("/home-ads", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  updateHomeAd: (id: string, input: UpdateHomeAdInput) =>
    request<HomeAdView>(`/home-ads/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(input),
    }),
  uploadHomeAdImage: async (
    adId: string,
    requestId: string,
    file: File,
    signal?: AbortSignal,
  ): Promise<HomeAdImageView> => {
    const form = new FormData();
    form.append("requestId", requestId);
    form.append("file", file);
    const response = await request<unknown>(
      `/home-ads/${encodeURIComponent(adId)}/images`,
      { method: "POST", body: form, signal },
    );
    const parsed = HomeAdImageSchema.safeParse(response);
    if (
      !parsed.success ||
      parsed.data.adId !== adId ||
      parsed.data.id !== requestId
    )
      throw new AdminApiError(502, "上传结果暂未确认，请重试");
    return parsed.data;
  },
  customers: (query: CustomerQuery, signal?: AbortSignal) =>
    request<CustomerPage<CustomerSummary>>(`/users?${customerSearch(query)}`, {
      signal,
    }),
  customer: (id: string, signal?: AbortSignal) =>
    request<CustomerDetail>(`/users/${encodeURIComponent(id)}`, { signal }),
  customerOrders: (query: CustomerOrderQuery, signal?: AbortSignal) =>
    request<CustomerPage<CustomerOrder>>(`/orders?${customerSearch(query)}`, {
      signal,
    }),
  customerOrder: (id: string, signal?: AbortSignal) =>
    request<CustomerOrderDetail>(`/orders/${encodeURIComponent(id)}`, {
      signal,
    }),
  customerLedger: (
    id: string,
    query: CustomerLedgerQuery,
    signal?: AbortSignal,
  ) =>
    request<CustomerPage<CustomerLedger>>(
      `/users/${encodeURIComponent(id)}/ledger?${customerSearch(query)}`,
      { signal },
    ),
  customerAssets: (
    id: string,
    query: CustomerPageQuery,
    signal?: AbortSignal,
  ) =>
    request<CustomerPage<CustomerAsset>>(
      `/users/${encodeURIComponent(id)}/assets?${customerSearch(query)}`,
      { signal },
    ),
  artworkMedia: (id: string) =>
    request<ArtworkMediaView>(`/artworks/${encodeURIComponent(id)}/media`),
  uploadArtwork: (id: string, input: ArtworkUploadInput, file: File) => {
    const form = new FormData();
    form.append("requestId", input.requestId);
    form.append("revision", String(input.revision));
    form.append("file", file);
    return request<ArtworkUploadView>(
      `/artworks/${encodeURIComponent(id)}/media`,
      { method: "POST", body: form },
    );
  },
  discardArtworkUpload: (id: string, uploadId: string) =>
    request<ArtworkUploadView>(
      `/artworks/${encodeURIComponent(id)}/media/${encodeURIComponent(uploadId)}`,
      { method: "DELETE" },
    ),
  artworks: (query: ArtworkQuery, signal?: AbortSignal) => {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(query))
      if (value !== undefined && value !== "") search.set(key, String(value));
    return request<ArtworkPage>(`/artworks?${search}`, { signal });
  },
  artwork: (id: string) =>
    request<ArtworkView>(`/artworks/${encodeURIComponent(id)}`),
  createArtwork: (input: CreateArtworkInput) =>
    request<ArtworkView>("/artworks", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  updateArtwork: (id: string, input: UpdateArtworkInput) =>
    request<ArtworkView>(`/artworks/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(input),
    }),
  attributions: (
    kind: AttributionKind,
    query: AttributionQuery,
    signal?: AbortSignal,
  ) => {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(query))
      if (value !== undefined && value !== "") search.set(key, String(value));
    return request<AttributionPage>(`/attribution/${kind}?${search}`, {
      signal,
    });
  },
  attribution: (kind: AttributionKind, id: string) =>
    request<AttributionRecord>(
      `/attribution/${kind}/${encodeURIComponent(id)}`,
    ),
  setAttribution: (
    kind: AttributionKind,
    id: string,
    input: SetPoolMerchantInput | SetProductArtistsInput,
  ) =>
    request<AttributionRecord>(
      `/attribution/${kind}/${encodeURIComponent(id)}`,
      { method: "PUT", body: JSON.stringify(input) },
    ),
  login: (input: AdminLoginInput) =>
    request<AdminProfile>("/auth/login", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  me: (signal?: AbortSignal) => request<AdminProfile>("/auth/me", { signal }),
  logout: () => request<{ ok: true }>("/auth/logout", { method: "POST" }),
  dashboard: () => request<AdminDashboard>("/dashboard"),
  accounts: () => request<AdminAccountView[]>("/accounts"),
  cooperations: (
    kind: SupplyProfileType,
    id: string,
    query: CooperationQuery,
    signal?: AbortSignal,
  ) => {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(query))
      if (value !== undefined && value !== "") search.set(key, String(value));
    return request<CooperationPage>(
      `/${kind}/${id}/${kind === "merchants" ? "artists" : "merchants"}?${search}`,
      { signal },
    );
  },
  cooperation: (merchantId: string, artistId: string) =>
    request<{ relation: CooperationView | null }>(
      `/merchants/${merchantId}/artists/${artistId}`,
    ),
  setCooperation: (
    merchantId: string,
    artistId: string,
    input: SetCooperationInput,
  ) =>
    request<CooperationView>(`/merchants/${merchantId}/artists/${artistId}`, {
      method: "PUT",
      body: JSON.stringify(input),
    }),
  supply: (
    kind: SupplyProfileType,
    query: SupplyProfileQuery,
    signal?: AbortSignal,
  ) => {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(query))
      if (value !== undefined && value !== "") search.set(key, String(value));
    return request<SupplyProfilePage>(`/${kind}?${search}`, { signal });
  },
  supplyProfile: (kind: SupplyProfileType, id: string) =>
    request<SupplyProfileView>(`/${kind}/${encodeURIComponent(id)}`),
  createSupply: (
    kind: SupplyProfileType,
    input: CreateArtistInput | CreateMerchantInput,
  ) =>
    request<SupplyProfileView>(`/${kind}`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  updateSupply: (
    kind: SupplyProfileType,
    id: string,
    input: UpdateArtistInput | UpdateMerchantInput,
  ) =>
    request<SupplyProfileView>(`/${kind}/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(input),
    }),
};
