import path from "node:path";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { config } from "../config.js";

const MIME_TO_EXT = {
  "image/gif": ".gif",
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/pjpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/x-png": ".png",
};

export function extFromMime(mimeType, name) {
  const normalized = mimeType.toLowerCase().split(";")[0].trim();
  if (MIME_TO_EXT[normalized]) return MIME_TO_EXT[normalized];
  const fromName = name ? path.extname(name).toLowerCase() : "";
  if ([".gif", ".jpg", ".jpeg", ".png", ".webp"].includes(fromName)) {
    return fromName === ".jpeg" ? ".jpg" : fromName;
  }
  return null;
}

export function ensureUploadDir(absoluteDir) {
  if (!fs.existsSync(absoluteDir)) {
    fs.mkdirSync(absoluteDir, { recursive: true });
  }
}

/**
 * @param {string} uploadSubdir e.g. "avatars" or "community"
 * @returns {Promise<string>} URL of the stored image
 */
export async function saveBase64Image({ uploadDir, uploadSubdir, data, mimeType, name, maxBytes = 5 * 1024 * 1024 }) {
  const ext = extFromMime(mimeType, name);
  if (!ext) {
    const err = new Error("Only GIF, JPEG, PNG, or WebP images are allowed");
    err.status = 400;
    throw err;
  }

  let buffer;
  try {
    buffer = Buffer.from(data, "base64");
  } catch {
    const err = new Error("Invalid image data");
    err.status = 400;
    throw err;
  }

  if (buffer.length < 16) {
    const err = new Error("Image file is too small");
    err.status = 400;
    throw err;
  }
  if (buffer.length > maxBytes) {
    const err = new Error(`Image must be ${Math.round(maxBytes / (1024 * 1024))} MB or smaller`);
    err.status = 400;
    throw err;
  }

  const filename = `${randomUUID()}${ext}`;
  if (config.storageUrl && config.storageKey) {
    const objectPath = `screening-room-media/${uploadSubdir}/${filename}`;
    const endpoint = `${config.storageUrl}/storage/v1/object`;
    const contentType = { ".jpg": "image/jpeg", ".gif": "image/gif", ".png": "image/png", ".webp": "image/webp" }[ext];
    const headers = { apikey: config.storageKey, "Content-Type": contentType };
    if (!config.storageKey.startsWith("sb_secret_")) headers.Authorization = `Bearer ${config.storageKey}`;
    const response = await fetch(`${endpoint}/${objectPath}`, {
      method: "POST", headers, body: buffer, signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      const error = new Error("Image storage rejected the upload.");
      error.status = 502;
      throw error;
    }
    return `${endpoint}/public/${objectPath}`;
  }
  ensureUploadDir(uploadDir);
  fs.writeFileSync(path.join(uploadDir, filename), buffer);
  return `/api/uploads/${uploadSubdir}/${filename}`;
}
