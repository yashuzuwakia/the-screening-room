import { useCallback, useEffect, useState } from "react";
import { useAsync } from "./useAsync";
import {
  savedPicks,
  getGlobalPopularMovies,
  getMovieDetails,
  getMoviesByGenre,
  getTrendingMovies,
  searchMovies,
  suggestMovies,
} from "../services/movieService";
import { useProfile } from "./useProfile";

// Public preview loads independently of the live service and never crosses regions.
function usePopularPreview(fetcher, region, revision = 0) {
  const result = useAsync(fetcher, revision);
  const [preview, setPreview] = useState(null);
  useEffect(() => {
    if (!region) return;
    const controller = new AbortController();
    const cached = savedPicks(region);
    async function readPreview() {
      if (cached) return cached;
      if (!["global","IN","US"].includes(region)) return null;
      const response = await fetch("/picks-"+region+".json", { signal:controller.signal });
      return response.ok ? response.json() : null;
    }
    readPreview().then(movies => {
      if (!controller.signal.aborted && Array.isArray(movies) && movies.length) setPreview({region,movies});
    }).catch(() => { /* Live feed still runs independently. */ });
    return () => controller.abort();
  }, [region]);
  if (region && preview?.region === region && (result.isLoading || result.error)) {
    return { data:preview.movies, isLoading:false, error:null, preview:true };
  }
  return result;
}

/** Worldwide popular — unchanged when country changes. */
export function useTrendingMovies() {
  const fetcher = useCallback(() => getGlobalPopularMovies(), []);
  return usePopularPreview(fetcher, "global");
}

/** Popular in the user's selected country. */
export function useRegionalPopularMovies() {
  const { watchRegion } = useProfile();
  const fetcher = useCallback(() => getTrendingMovies(watchRegion), [watchRegion]);
  return usePopularPreview(fetcher, watchRegion);
}

/**
 * @param {number|null} genreId
 * @param {"global"|"regional"} scope — when no genre, choose worldwide vs country list
 */
export function useMovieList(genreId, scope = "global", reloadEpoch = 0) {
  const { watchRegion } = useProfile();
  const fetcher = useCallback(() => {
    if (genreId != null) return getMoviesByGenre(genreId, watchRegion);
    if (scope === "regional") return getTrendingMovies(watchRegion);
    return getGlobalPopularMovies();
  }, [genreId, scope, watchRegion]);
  return usePopularPreview(fetcher, genreId != null ? null : scope === "regional" ? watchRegion : "global", reloadEpoch);
}

export function useMovieSearch(query, options = {}) {
  const trimmed = typeof query === "string" ? query.trim() : "";
  const sort = options.sort ?? "relevance";
  const year = options.year ?? "";
  const minRating = options.minRating ?? "";
  const page = options.page ?? 1;
  const { watchRegion } = useProfile();
  const region = options.region ?? watchRegion;

  const fetcher = useCallback(
    (signal) => searchMovies(trimmed, { sort, year, minRating, page, region, signal }),
    [trimmed, sort, year, minRating, page, region],
  );
  return useAsync(fetcher);
}

export function useMovieSuggest(query, { enabled = true, limit = 8, lookup = suggestMovies } = {}) {
  const trimmed = typeof query === "string" ? query.trim() : "";
  const [settledQuery, setSettledQuery] = useState("");
  useEffect(() => {
    if (!enabled || trimmed.length < 2) return;
    const timer = window.setTimeout(() => setSettledQuery(trimmed), 250);
    return () => window.clearTimeout(timer);
  }, [enabled, trimmed]);
  const requestQuery = enabled && trimmed === settledQuery ? settledQuery : "";
  const fetcher = useCallback((signal) => {
    if (!requestQuery) return Promise.resolve(null);
    return lookup(requestQuery, limit, signal);
  }, [requestQuery, limit, lookup]);
  const result = useAsync(fetcher);
  return {
    ...result,
    data: requestQuery ? result.data : null,
    isLoading: enabled && trimmed.length >= 2 && (!requestQuery || result.isLoading),
  };
}

export function useMovieDetails(id) {
  const { watchRegion } = useProfile();
  const fetcher = useCallback(
    () => (id ? getMovieDetails(id, watchRegion) : Promise.resolve(null)),
    [id, watchRegion],
  );
  return useAsync(fetcher);
}
