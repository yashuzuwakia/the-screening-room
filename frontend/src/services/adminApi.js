import { apiFetch, isApiMode } from "./apiClient.js";

// Reject admin actions when only the local catalog is enabled.
function requireApi() {
  if (!isApiMode()) throw new Error("Admin tools require the backend (set VITE_USE_API=true).");
}

// List featured titles in the chosen country and tab.
export async function listDiscoverPins(params = {}) {
  requireApi();
  const query = new URLSearchParams();
  if (params.region) query.set("region", params.region);
  if (params.listKind) query.set("listKind", params.listKind);
  if (params.genreId != null) query.set("genreId", String(params.genreId));
  const qs = query.toString();
  return apiFetch(`/admin/discover-pins${qs ? `?${qs}` : ""}`);
}

// Add a title at the requested position.
export async function createDiscoverPin(body) {
  requireApi();
  return apiFetch("/admin/discover-pins", { method: "POST", body });
}

// Send both the new order and the order the admin saw. The server compares them to detect changes made in another tab.
export async function reorderDiscoverPins(body) {
  requireApi();
  return apiFetch("/admin/discover-pins/reorder", { method: "POST", body });
}

// Remove the custom order for one list.
export async function resetDiscoverPins(body) {
  requireApi();
  return apiFetch("/admin/discover-pins/reset", { method: "POST", body });
}

// Patch a pin by its database ID.
export async function updateDiscoverPin(id, body) {
  requireApi();
  return apiFetch(`/admin/discover-pins/${id}`, { method: "PATCH", body });
}

// Remove one pin without hiding its title.
export async function deleteDiscoverPin(id) {
  requireApi();
  return apiFetch(`/admin/discover-pins/${id}`, { method: "DELETE" });
}

// Find titles by name and optional year for curation.
export async function adminSearchMovies(q, year, signal) {
  requireApi();
  const params = new URLSearchParams({ q });
  if (year) params.set("year", String(year));
  return apiFetch(`/admin/movies/search?${params.toString()}`, { signal });
}

// Load exclusion records for the chosen country and tab.
export async function listDiscoverExclusions(params = {}) {
  requireApi();
  const query = new URLSearchParams();
  if (params.region) query.set("region", params.region);
  if (params.listKind) query.set("listKind", params.listKind);
  if (params.genreId != null) query.set("genreId", String(params.genreId));
  const qs = query.toString();
  return apiFetch(`/admin/discover-exclusions${qs ? `?${qs}` : ""}`);
}

// Hide a title within a specific list.
export async function createDiscoverExclusion(body) {
  requireApi();
  return apiFetch("/admin/discover-exclusions", { method: "POST", body });
}

// Change an exclusion without replacing the record.
export async function updateDiscoverExclusion(id, body) {
  requireApi();
  return apiFetch(`/admin/discover-exclusions/${id}`, { method: "PATCH", body });
}

// Remove the exclusion so the title can appear again.
export async function deleteDiscoverExclusion(id) {
  requireApi();
  return apiFetch(`/admin/discover-exclusions/${id}`, { method: "DELETE" });
}
