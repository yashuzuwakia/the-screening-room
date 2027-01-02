import { useCallback } from "react";
import { useAsync } from "./useAsync";
import { getRecommendations } from "../services/recommendationService";
import { preferencesFromSearch } from "../utils/preferences";
import { useProfile } from "./useProfile";

// Load matches when the viewer's recommendation criteria change.
export function useRecommendations(search) {
  const { watchRegion } = useProfile();
  // Request a batch with the current search inputs.
  const fetcher = useCallback(() => {
    const prefs = preferencesFromSearch(new URLSearchParams(search));
    return prefs ? getRecommendations({ ...prefs, watchRegion }) : Promise.resolve(null);
  }, [search, watchRegion]);
  return useAsync(fetcher);
}
