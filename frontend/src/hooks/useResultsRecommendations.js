import { useCallback, useState } from "react";
import { useAsync } from "./useAsync";
import { getRecommendations } from "../services/recommendationService";
import { useProfile } from "./useProfile";

const MAX_BATCH_REFRESH = 2;

/**
 * Results-specific recommendations: sends excludeIds (seen, passed, recent picks) to the API/TMDB path.
 * `batch` bumps when the user exhausts the current list so we can fetch deeper discover pages.
 */
export function useResultsRecommendations(prefs, excludeIds) {
  const { watchRegion } = useProfile();
  const [{ batch, excluded }, setBatch] = useState(() => ({ batch: 0, excluded: excludeIds.slice(-500) }));

  // Resolve the picks for this results session.
  const fetcher = useCallback(() => {
    return getRecommendations({
      ...prefs,
      watchRegion,
      excludeIds: excluded,
      _batch: batch,
    });
  }, [prefs, watchRegion, batch, excluded]);

  const { data, error, isLoading } = useAsync(fetcher);

  const canRequestFreshBatch = batch < MAX_BATCH_REFRESH && !data?.exhausted;

  // Advance to a new set of recommendation candidates.
  const requestFreshBatch = useCallback((extra = []) => {
    if (!canRequestFreshBatch) return;
    setBatch(({ batch }) => ({ batch: batch + 1, excluded: [...new Set([...excludeIds, ...extra])].slice(-500) }));
  }, [canRequestFreshBatch, excludeIds]);

  return {
    data,
    error,
    isLoading,
    batch,
    requestFreshBatch,
    canRequestFreshBatch,
  };
}
