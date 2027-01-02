import { findCuratedSlot } from "../constants/curatedDiscover.js";
import { listActivePinEntries } from "./discoverPinService.js";
import { listActiveExcludedTmdbIds } from "./discoverExclusionService.js";
import { isSeries, seriesTitle, titlePath } from "../utils/media.js";
import { tmdbFetch } from "../lib/tmdb.js";
import { fromDbMovie, fromTmdbListItem, toDbMovieFields } from "../utils/movieDto.js";
import { prisma } from "../lib/prisma.js";

// Apply editorial fields over catalog defaults.
function applyOverrides(movie, entry) {
  const patch = entry?.overrides;
  if (!patch || typeof patch !== "object") return movie;
  const next = { ...movie };
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined && value !== null && value !== "") {
      next[key] = value;
    }
  }
  return next;
}

// Load missing details for a featured title from the correct film or TV endpoint.
async function movieFromTmdbId(tmdbId) {
  const id = Number(tmdbId);
  if (!Number.isFinite(id) || id <= 0) return null;

  const row = await prisma.movie.findUnique({ where: { tmdbId: id } });
  if (row) return fromDbMovie(row);

  try {
    const raw = await tmdbFetch(titlePath(id));
    const data = isSeries(id) ? seriesTitle(raw) : raw;
    if (!data?.poster_path && !data?.backdrop_path) return null;
    const fields = toDbMovieFields(data);
    const saved = await prisma.movie.upsert({
      where: { tmdbId: id },
      create: fields,
      update: { ...fields, syncedAt: new Date() },
    });
    return fromDbMovie(saved);
  } catch {
    return null;
  }
}

// Load cached titles together and retain editorial positions.
async function resolveCuratedEntries(entries = []) {
  const sorted = [...entries].sort((a, b) => (a.position ?? 999) - (b.position ?? 999));
  const resolved = [];

  if (!sorted.length) return [];
  const rows = await prisma.movie.findMany({ where: { tmdbId: { in: sorted.map(item => item.tmdbId) } } });
  const cached = new Map(rows.map(row => [row.tmdbId, fromDbMovie(row)]));
  for (const entry of sorted) {
    if (!entry?.tmdbId) continue;
    const movie = cached.get(entry.tmdbId) ?? await movieFromTmdbId(entry.tmdbId);
    if (!movie) continue;
    const rank = entry.position != null ? Number(entry.position) : null;
    resolved.push({
      ...applyOverrides(movie, entry),
      ...(Number.isFinite(rank) && rank > 0 ? { pinnedRank: rank } : {}),
    });
  }

  return resolved;
}

/**
 * Pins curated movies first, then TMDB discover results (no duplicates).
 */
async function collectCuratedEntries(region, context) {
  const staticSlot = findCuratedSlot(region, context);
  const dbEntries = await listActivePinEntries(region, context);
  const combined = [...dbEntries, ...(staticSlot?.entries ?? [])];
  const seen = new Set();
  return combined.filter((entry) => {
    if (!entry?.tmdbId || seen.has(entry.tmdbId)) return false;
    seen.add(entry.tmdbId);
    return true;
  });
}

// Prepend pins and apply exclusions even to lists with no featured titles.
export async function mergeCuratedDiscover(baseMovies, region, context = {}) {
  const [entries, excluded] = await Promise.all([
    collectCuratedEntries(region, context),
    listActiveExcludedTmdbIds(region, context),
  ]);
  const curated = await resolveCuratedEntries(entries.filter(entry => !excluded.has(entry.tmdbId)));
  const used = new Set();
  const merged = [];

  for (const movie of curated) {
    const id = movie.tmdbId ?? movie.id;
    if (id == null || used.has(id)) continue;
    used.add(id);
    merged.push(movie);
  }

  for (const movie of baseMovies) {
    const id = movie.tmdbId ?? movie.id;
    if (id == null || used.has(id)) continue;
    used.add(id);
    merged.push(movie);
  }

  if (!excluded.size) return merged;

  return merged.filter((movie) => {
    const id = movie.tmdbId ?? movie.id;
    return id == null || !excluded.has(Number(id));
  });
}
