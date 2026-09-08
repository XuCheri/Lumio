export const productArtistsInclude = {
  artists: { orderBy: { position: "asc" }, include: { artist: true } },
} as const;
export const artistCredits = (
  product?: {
    artists?: { artist: { id: string; displayName: string } }[];
  } | null,
) =>
  (product?.artists ?? []).map(({ artist }) => ({
    id: artist.id,
    displayName: artist.displayName,
  }));
export const merchantView = (
  merchant?: {
    id: string;
    displayName: string;
    kind: "self_operated" | "third_party";
  } | null,
) =>
  merchant
    ? {
        id: merchant.id,
        displayName: merchant.displayName,
        kind: merchant.kind,
      }
    : null;
