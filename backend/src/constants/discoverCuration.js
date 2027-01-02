/** Region code for the Discover “Global” tab (not a real ISO country). */
export const GLOBAL_DISCOVER_REGION = "GL";

// Identify whether the request targets worldwide picks, a country or a single genre.
export function normalizeListKind(listKind) {
  if (listKind === "genre") return "genre";
  if (listKind === "global") return "global";
  return "regional";
}

// Build the shared region, list and genre key used by both pins and exclusions.
export function resolveCurationSlot({ region, listKind, genreId }) {
  const listKindNorm = normalizeListKind(listKind);
  const regionCode =
    listKindNorm === "global" ? GLOBAL_DISCOVER_REGION : (region || "").toUpperCase();
  return {
    region: regionCode,
    listKind: listKindNorm,
    genreId: listKindNorm === "genre" ? Number(genreId) : null,
  };
}
