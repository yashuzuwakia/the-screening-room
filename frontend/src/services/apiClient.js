const configuredBase = (import.meta.env.VITE_API_URL?.trim() || "/api").replace(/\/$/, "");
// Route production requests through the site's own origin, including sign-in.
export const API_BASE = import.meta.env.PROD && configuredBase === "https://the-screening-room-api.onrender.com/api"
  ? "/api" : configuredBase;
export const AUTH_STORAGE_KEY = "moviematch:token";

// Read the current sign-in token from browser storage.
export function getAuthToken() {
  try {
    return localStorage.getItem(AUTH_STORAGE_KEY);
  } catch {
    return null;
  }
}

// Save a new credential or clear it at sign-out.
export function setAuthToken(token) {
  if (token) localStorage.setItem(AUTH_STORAGE_KEY, token);
  else localStorage.removeItem(AUTH_STORAGE_KEY);
}

// Coordinate authentication, request cancellation and API error handling.
export async function apiFetch(path, { method = "GET", body, auth = true, signal } = {}) {
  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";

  if (auth) {
    const token = getAuthToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  // Create a fresh request on retry so the same options, sign-in details and cancellation signal are used again.
  const request = () => fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal,
  });

  // A sleeping instance may outlast the proxy timeout. Never replay a mutation.
  const retryable = method === "GET" && /^\/(health|auth\/me|watchlist|movies\/(trending|discover))(\?|$)/.test(path);
  let response;
  try {
    response = await request();
  } catch (error) {
    if (!retryable || signal?.aborted || error.name === "AbortError") throw error;
  }
  if (retryable && (!response || [502,503,504].includes(response.status))) {
    await new Promise(resolve => setTimeout(resolve, 1500));
    if (auth && (headers.Authorization ?? "") !== (getAuthToken() ? "Bearer " + getAuthToken() : "")) {
      throw new DOMException("Session changed", "AbortError");
    }
    response = await request();
  }
  if (response.status === 204) return null;

  const data = await response.json().catch(() => {
    if (response.ok) throw new Error("The movie service is reconnecting. Please retry.");
    return {};
  });
  if (!response.ok) {
    let message = "Request failed";
    if (typeof data.error === "string") message = data.error;
    else if (typeof data.message === "string") message = data.message;
    else if (!Object.keys(data).length) message = `Request failed (${response.status})`;
    else if (response.status === 304) message = "Cached response was stale — refresh the page and try again.";
    else if (data.error && typeof data.error === "object") {
      const parts = [...(data.error.formErrors ?? [])];
      for (const [field, errs] of Object.entries(data.error.fieldErrors ?? {})) {
        if (Array.isArray(errs) && errs.length) parts.push(`${field}: ${errs.join(", ")}`);
      }
      if (parts.length) message = parts.join("; ");
    }
    const err = new Error(message);
    err.status = response.status;
    throw err;
  }
  return data;
}

// Choose the backend when the build enables it or supplies an API URL.
export const isApiMode = () => import.meta.env.VITE_USE_API === "true" || Boolean(import.meta.env.VITE_API_URL?.trim());
