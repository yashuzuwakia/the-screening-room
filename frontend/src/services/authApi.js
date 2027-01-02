import { apiFetch, setAuthToken } from "./apiClient.js";
import { guessImageMime } from "../utils/imageMime.js";

// Encode an avatar file for a JSON request.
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

// Submit new account details for registration.
export async function registerUser({ email, password, displayName, watchRegion }) {
  const data = await apiFetch("/auth/register", {
    method: "POST",
    body: { email, password, displayName, watchRegion },
    auth: false,
  });
  return data;
}

// Exchange email and password for a session.
export async function loginUser({ email, password }) {
  const data = await apiFetch("/auth/login", { method: "POST", body: { email, password }, auth: false });
  if (data.token) setAuthToken(data.token);
  return data;
}

// End the current sign-in session in this browser.
export function logoutUser() {
  setAuthToken(null);
}

// Find the account behind the stored session.
export async function fetchMe() {
  const data = await apiFetch("/auth/me");
  return data.user;
}

// Save the selected streaming region.
export async function updateUserWatchRegion(watchRegion) {
  const data = await apiFetch("/auth/me", { method: "PATCH", body: { watchRegion } });
  return data.user;
}

// Send editable profile fields to the account endpoint.
export async function updateUserProfile(body) {
  const data = await apiFetch("/auth/me", { method: "PATCH", body });
  return data.user;
}

// Upload an avatar and return the server response.
export async function uploadProfileAvatar(file) {
  const data = await fileToBase64(file);
  const payload = await apiFetch("/auth/me/avatar", {
    method: "POST",
    body: {
      data,
      mimeType: guessImageMime(file),
      name: file.name,
    },
  });
  return payload;
}

// Initiate the email recovery flow.
export async function requestPasswordReset(email) {
  return apiFetch("/auth/forgot-password", { method: "POST", body: { email }, auth: false });
}

// Exchange a recovery credential for a new password.
export async function resetPassword({ token, password }) {
  return apiFetch("/auth/reset-password", { method: "POST", body: { token, password }, auth: false });
}

// Submit the confirmation token from the emailed link.
export function verifyEmail(token, password) {
  return apiFetch("/auth/verify-email", { method: "POST", body: { token, password }, auth: false });
}

// Request a challenge before Google authentication.
export function requestGoogleChallenge(confirmGoogle) {
  const path = confirmGoogle ? "/auth/me/sign-in-method/challenge" : "/auth/google/challenge";
  return apiFetch(path, { method: "POST", auth: confirmGoogle });
}

// Send the Google credential for server verification.
export async function loginWithGoogle({ credential, nonce, watchRegion }) {
  const result = await apiFetch("/auth/google", {
    method: "POST", body: { credential, nonce, watchRegion }, auth: false,
  });
  setAuthToken(result.token);
  return result;
}

// Submit the requested account sign-in method.
export async function chooseSignInMethod(body) {
  const result = await apiFetch("/auth/me/sign-in-method", { method: "POST", body });
  setAuthToken(result.token);
  return result.user;
}
