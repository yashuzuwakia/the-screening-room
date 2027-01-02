import { apiFetch, getAuthToken } from "./apiClient.js";
import { guessImageMime } from "../utils/imageMime.js";

// Load discussions for one catalog ID.
export function fetchMovieDiscussion(tmdbId, { take = 20, cursor } = {}) {
  const params = new URLSearchParams({ take: String(take) });
  if (cursor) params.set("cursor", cursor);
  return apiFetch(`/community/movies/${tmdbId}/posts?${params}`, { auth: false });
}

// Start a thread linked to this title.
export function createMovieDiscussionComment(tmdbId, { body, mediaUrls = [] }) {
  return apiFetch(`/community/movies/${tmdbId}/posts`, { method: "POST", body: { body, mediaUrls } });
}

// Request a page of the community timeline.
export function fetchCommunityFeed({ take = 20, cursor } = {}) {
  const params = new URLSearchParams({ take: String(take) });
  if (cursor) params.set("cursor", cursor);
  return apiFetch(`/community/feed?${params}`, { auth: false });
}

// Fetch a single discussion with its replies.
export function fetchCommunityPost(postId) {
  return apiFetch(`/community/posts/${postId}`);
}

// Publish a new discussion as the current user.
export function createCommunityPost(body) {
  return apiFetch("/community/posts", { method: "POST", body });
}

// Add a response under an existing discussion.
export function replyToPost(postId, { body, mediaUrls = [] }) {
  return apiFetch(`/community/posts/${postId}/replies`, { method: "POST", body: { body, mediaUrls } });
}

// Toggle the viewer's reaction on the server.
export function togglePostLike(postId) {
  return apiFetch(`/community/posts/${postId}/like`, { method: "POST" });
}

// Request removal of a discussion.
export function deleteCommunityPost(postId) {
  return apiFetch(`/community/posts/${postId}`, { method: "DELETE" });
}

// Encode a selected attachment for JSON transport.
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== "string") {
        reject(new Error("Could not read file"));
        return;
      }
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.readAsDataURL(file);
  });
}

// Send an attachment and return its hosted location.
export async function uploadCommunityMedia(file) {
  if (!getAuthToken()) {
    throw new Error("Sign in to upload images");
  }
  const data = await fileToBase64(file);
  return apiFetch("/community/media/upload", {
    method: "POST",
    body: {
      data,
      mimeType: guessImageMime(file),
      name: file.name,
    },
  });
}
