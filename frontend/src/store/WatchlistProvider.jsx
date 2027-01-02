import { useCallback, useEffect, useState } from "react";
import { WatchlistContext } from "./watchlistContext";
import { useProfile } from "../hooks/useProfile";
import { useLocalStorage } from "../hooks/useLocalStorage";
import { apiFetch, getAuthToken, isApiMode } from "../services/apiClient.js";

const STORAGE_KEY = "moviematch:watchlist";

// Convert a catalog result into a saved-title entry.
const toEntry = (movie) => ({
  id: movie.id ?? movie.tmdbId,
  title: movie.title,
  year: movie.year,
  rating: movie.rating ?? movie.communityRating,
  posterUrl: movie.posterUrl,
  genreIds: movie.genreIds ?? [],
  overview: movie.overview,
  runtime: movie.runtime,
  addedAt: movie.addedAt ?? Date.now(),
});

// Expose account-aware watchlist data and mutations to descendants.
export default function WatchlistProvider({ children }) {
  const [localItems, setItems] = useLocalStorage(STORAGE_KEY, []);
  const { isSignedIn } = useProfile();
  const apiMode = isApiMode();
  const token = apiMode && isSignedIn ? getAuthToken() : null;
  const [remote, setRemote] = useState(null);
  const items = apiMode ? (token && remote?.token === token ? remote.items : []) : localItems;
  const synced = !token || remote?.token === token;

  const [revision, setRevision] = useState(0);
  // Refresh the saved collection from its current source.
  const reload = useCallback(() => {
    setRemote(null);
    setRevision(n => n + 1);
  }, []);
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    apiFetch("/watchlist", { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setRemote({ token, items: data.items.map(toEntry) });
    }).catch(() => {
      if (!controller.signal.aborted) setRemote({ token, items: [], error: true });
    });
    return () => controller.abort();
  }, [token, revision]);

  // Check whether this title's ID is already saved. Different movies can have the same name.
  const has = (id) => items.some((item) => item.id === id);

  // Save a title in the active collection.
  const add = async (movie) => {
    if (apiMode) {
      if (!token) return;
      const result = await apiFetch("/watchlist", { method: "POST", body: { tmdbId: movie.id } });
      const entry = toEntry(result.movie);
      setRemote((current) => current?.token === token
        ? { token, items: [entry, ...current.items.filter((item) => item.id !== entry.id)] }
        : current);
      return;
    }
    setItems((current) => (current.some((i) => i.id === movie.id) ? current : [toEntry(movie), ...current]));
  };

  // Drop one title from the active collection.
  const remove = async (id) => {
    if (apiMode) {
      if (!token) return;
      await apiFetch(`/watchlist/${id}`, { method: "DELETE" });
      setRemote((current) => current?.token === token
        ? { token, items: current.items.filter((item) => item.id !== id) }
        : current);
      return;
    }
    setItems((current) => current.filter((item) => item.id !== id));
  };

  // Choose add or remove based on membership.
  const toggle = async (movie) => (has(movie.id) ? remove(movie.id) : add(movie));

  // Remove selected IDs as a group.
  const removeMany = async (ids) => {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return;
    if (apiMode) {
      if (!token) return;
      for (let i = 0; i < unique.length; i += 100) {
        const chunk = unique.slice(i, i + 100);
        if (chunk.length === 1) await remove(chunk[0]);
        else {
          await apiFetch("/watchlist/bulk", { method: "DELETE", body: { tmdbIds: chunk } });
          setRemote(current => current?.token === token
            ? { token, items: current.items.filter(item => !chunk.includes(item.id)) } : current);
        }
      }
      return;
    }
    setItems((current) => current.filter((item) => !unique.includes(item.id)));
  };

  // Empty the current saved collection.
  const clear = async () => {
    if (items.length === 0) return;
    const ids = items.map((m) => m.id);
    await removeMany(ids);
  };

  return (
    <WatchlistContext.Provider value={{ items, has, add, remove, removeMany, toggle, clear, synced, reload, loadError: Boolean(token && synced && remote?.error) }}>
      {children}
    </WatchlistContext.Provider>
  );
}
