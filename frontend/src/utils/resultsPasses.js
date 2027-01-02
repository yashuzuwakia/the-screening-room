/**
 * Results pass/skip state: passed = per-search URL; seen = global for Find (localStorage + optional /api/seen).
 */
import { syncSeenToServer } from "../services/seenApi.js";

const PASSED_PREFIX = "moviematch:results-passed:";
const SEEN_KEY = "moviematch:seen-movies";
const SEEN_CHANGED = "moviematch:seen-changed";

// Notify other widgets of exclusion changes.
function notifySeenChanged() {
  try {
    window.dispatchEvent(new Event(SEEN_CHANGED));
  } catch {
    /* ignore */
  }
}

// Remember skips separately for each search. Skipping a film tonight should not mark it watched.
function searchKey(search) {
  return search?.startsWith("?") ? search.slice(1) : search ?? "";
}

// Read titles skipped during this search.
export function loadPassedIds(search) {
  try {
    const raw = localStorage.getItem(`${PASSED_PREFIX}${searchKey(search)}`);
    if (!raw) return new Set();
    const ids = JSON.parse(raw);
    return new Set(Array.isArray(ids) ? ids : []);
  } catch {
    return new Set();
  }
}

// Save skips without marking them watched.
export function savePassedIds(search, ids) {
  try {
    localStorage.setItem(`${PASSED_PREFIX}${searchKey(search)}`, JSON.stringify([...ids]));
  } catch {
    /* ignore */
  }
}

// Load longer-lived seen IDs.
export function loadSeenMovieIds() {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    const ids = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(ids) ? ids.map(Number) : []);
  } catch {
    return new Set();
  }
}

// Combine local and incoming exclusion IDs.
export function mergeSeenMovieIds(ids) {
  const seen = loadSeenMovieIds();
  ids.forEach((id) => seen.add(Number(id)));
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-500)));
  } catch {
    /* ignore */
  }
  return seen;
}

// Add one title to the seen set.
export function markMovieSeen(tmdbId, { sync = true, source = "watched" } = {}) {
  const id = Number(tmdbId);
  if (!Number.isFinite(id)) return;
  mergeSeenMovieIds([id]);
  if (sync) void syncSeenToServer([id], source);
  notifySeenChanged();
}

// Return one title to the recommendation pool.
export function unmarkMovieSeen(tmdbId) {
  const id = Number(tmdbId);
  if (!Number.isFinite(id)) return;
  const seen = loadSeenMovieIds();
  if (!seen.has(id)) return;
  seen.delete(id);
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seen]));
  } catch {
    /* ignore */
  }
  notifySeenChanged();
}

export const SEEN_CHANGED_EVENT = SEEN_CHANGED;

// Skip a group for this search without changing viewing history.
export function markMoviesPassed(tmdbIds) {
  const ids = tmdbIds.map(Number).filter((id) => Number.isFinite(id));
  if (!ids.length) return;
  mergeSeenMovieIds(ids);
  void syncSeenToServer(ids, "passed");
}
