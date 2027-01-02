import { z } from "zod";
import { getGenreName } from "../constants/genres.js";
import { PLATFORMS } from "../constants/platforms.js";
import { tmdbFetch } from "../lib/tmdb.js";
import { fromTmdbListItem } from "../utils/movieDto.js";
import { listActiveExcludedTmdbIds } from "./discoverExclusionService.js";
import { listActivePinEntries } from "./discoverPinService.js";

const services = new Map(PLATFORMS.filter(p => p.providerIds.length).map(p => [p.id, p.providerIds]));
services.set("hotstar", [122]);
services.set("zee5", [232]);
services.set("sonyliv", [237]);
const genre = z.string().regex(/^\d{1,5}$/).refine(id => Boolean(getGenreName(Number(id))));
const sorts = { popular: "popularity.desc", rating: "vote_average.desc", newest: "primary_release_date.desc" };

// Only accept known choices. Never let a URL supply an arbitrary TMDB request.
export const filterSchema = z.object({
  region: z.string().regex(/^[A-Z]{2}$/),
  scope: z.enum(["global", "regional"]),
  sort: z.enum(["popular", "rating", "newest"]),
  page: z.coerce.number().int().min(1).max(500),
  language: z.string().regex(/^[a-z]{2}$/).optional(),
  platform: z.string().refine(id => services.has(id)).optional(),
  category: genre.optional(),
  genre: genre.optional(),
  year: z.coerce.number().int().min(1888).max(new Date().getUTCFullYear()).optional(),
  rating: z.enum(["5","6","7","8","9"]).optional(),
  runtime: z.enum(["short","standard","long","epic"]).optional(),
});

// Country tabs select films made locally. Streaming availability always uses the viewer's region.
export function movieQuery(filters) {
  const { region, scope, category, genre, language, platform, year, rating, runtime, sort, page } = filters;
  const [min, max] = { short: [1,89], standard: [90,119], long: [120,149], epic: [150] }[runtime] ?? [];
  return {
    page, sort_by: sorts[sort], include_adult: false,
    "primary_release_date.lte": new Date().toISOString().slice(0,10),
    with_origin_country: scope === "regional" ? region : undefined,
    with_original_language: language, primary_release_year: year,
    with_genres: category ?? genre,
    "vote_average.gte": rating, "vote_count.gte": rating || sort === "rating" ? 10 : undefined,
    "with_runtime.gte": min, "with_runtime.lte": max,
    watch_region: platform ? region : undefined,
    with_watch_providers: services.get(platform)?.join("|"),
  };
}

// Share identical lookups for five minutes. Bound memory even when visitors try many combinations.
const cache = new Map();
function catalog(params) {
  const key = JSON.stringify(params);
  const hit = cache.get(key);
  if (hit?.until > Date.now()) return hit.request;
  if (cache.size >= 60) cache.delete(cache.keys().next().value);
  const request = tmdbFetch("/discover/movie", params, new Map());
  cache.set(key, { request, until: Date.now() + 300000 });
  request.catch(() => { if (cache.get(key)?.request === request) cache.delete(key); });
  return request;
}

// Apply editorial rules after filtering. A pin can move a matching film up, never add an unrelated one.
export async function filteredMovies(filters) {
  const context = filters.category ? { genreId: Number(filters.category) } : { tab: filters.scope };
  const [page, hidden, pins] = await Promise.all([
    catalog(movieQuery(filters)),
    listActiveExcludedTmdbIds(filters.region, context),
    listActivePinEntries(filters.region, context),
  ]);
  const ranks = new Map(pins.map(pin => [pin.tmdbId, pin.position]));
  const movies = page.results.filter(movie => movie.poster_path && !hidden.has(movie.id))
    .map(movie => ({ ...fromTmdbListItem(movie), pinnedRank: ranks.get(movie.id) }));
  return { movies, pages: Math.min(500, page.total_pages || 1) };
}
