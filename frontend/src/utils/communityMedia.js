export const COMMUNITY_MEDIA_MAX = 4;

// Allow text or supported attachments to satisfy the comment requirement.
export function canSubmitComment({ text, mediaUrls }) {
  const trimmed = text?.trim() ?? "";
  const media = (mediaUrls ?? []).filter(Boolean);
  return Boolean(trimmed || media.length);
}
