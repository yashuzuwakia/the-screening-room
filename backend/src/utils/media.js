// TMDB uses separate ID spaces. Reserve a positive int32 range for TV so existing
// movie links, ratings, watchlists and recommendation exclusions keep their IDs.
export const TV_OFFSET = 1_000_000_000;
// Identify series IDs in the app's reserved range.
export const isSeries = id => Number(id) > TV_OFFSET;
// Convert an app ID back to the corresponding TMDB endpoint.
export const titlePath = id => isSeries(id) ? `/tv/${Number(id) - TV_OFFSET}` : `/movie/${Number(id)}`;

const seriesGenres = new Map([[10759, [28, 12]], [10765, [878, 14]], [10768, [10752]], [10762, [10751]]]);

// Translate TV-only fields once, including recommendations nested in a detail response.
export function seriesTitle(raw) {
  const ids = raw.genre_ids ?? raw.genres?.map(genre => genre.id) ?? [];
  return {
    ...raw,
    id: TV_OFFSET + raw.id,
    title: raw.name,
    original_title: raw.original_name,
    release_date: raw.first_air_date,
    runtime: raw.episode_run_time?.find(minutes => minutes > 0) || raw.last_episode_to_air?.runtime || null,
    genre_ids: [...new Set(ids.flatMap(id => seriesGenres.get(id) ?? [id]))],
    recommendations: raw.recommendations && { results: (raw.recommendations.results ?? []).map(seriesTitle) },
  };
}

// Search each catalog separately to keep the year filter and avoid people in results.
export async function searchTitles(fetchTmdb, params, options) {
  const { query, page, year, include_adult } = params;
  const responses = await Promise.allSettled([
    fetchTmdb("/search/movie", params, options),
    fetchTmdb("/search/tv", { query, page, include_adult, first_air_date_year: year }, options),
  ]);
  if (responses.every(result => result.status === "rejected")) throw responses[0].reason;
  const [films, shows] = responses.map(result => result.value ?? {});
  return {
    results: [...(films.results ?? []), ...(shows.results ?? []).map(seriesTitle)],
    page,
    total_pages: Math.max(films.total_pages ?? 0, shows.total_pages ?? 0, 1),
    total_results: (films.total_results ?? 0) + (shows.total_results ?? 0),
  };
}

// TV discovery uses different genre IDs and episode lengths. Keep provider constraints.
export function seriesParams(params) {
  const tv = { ...params, "first_air_date.lte": new Date().toISOString().slice(0, 10) };
  delete tv.region;
  delete tv["with_runtime.gte"];
  if (tv.with_genres) {
    const genres = tv.with_genres.split("|").map(Number);
    const ids = genres.map(id => {
      for (const [seriesId, equivalents] of seriesGenres) {
        if (id !== 10751 && equivalents.includes(id)) return seriesId;
      }
      return id;
    });
    tv.with_genres = [...new Set(ids)].join("|");
  }
  return tv;
}

// Reserve room for both formats before applying the list limit.
export function balancedCatalog(items, limit) {
  const groups = [items.filter(item => !isSeries(item.id)), items.filter(item => isSeries(item.id))];
  const ordered = [];
  for (let index = 0; index < items.length && ordered.length < limit; index++) {
    for (const group of groups) if (group[index]) ordered.push(group[index]);
  }
  return ordered.slice(0, limit);
}

// Allow either media feed to succeed independently while preserving cinema-only filters.
export async function discoverTitles(fetchTmdb, params, page) {
  const films = fetchTmdb("/discover/movie", { ...params, page });
  if (params.with_release_type || params.with_genres?.includes(",")) return films;
  const shows = fetchTmdb("/discover/tv", { ...seriesParams(params), page });
  const [moviePage, tvPage] = await Promise.allSettled([films, shows]);
  if (!moviePage.value && !tvPage.value) throw moviePage.reason;
  return { results: [...(moviePage.value?.results ?? []), ...(tvPage.value?.results ?? []).map(seriesTitle)] };
}
