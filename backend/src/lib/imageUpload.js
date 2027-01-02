import path from "node:path";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { config } from "../config.js";
import { prisma } from "./prisma.js";

const bucket = "screening-room-media";
const localRoot = new URL("../../uploads/", import.meta.url);
const imagePath = /^(avatars|community)\/[\da-f-]{36}\.(gif|jpg|png|webp)$/;

// Build authorization headers for server-side storage requests.
function storageHeaders(contentType) {
  const headers = { apikey: config.storageKey, "Content-Type": contentType };
  if (!config.storageKey.startsWith("sb_secret_")) headers.Authorization = `Bearer ${config.storageKey}`;
  return headers;
}

// Distinguish app-owned uploads from external links.
export function isManagedImage(url) {
  if (typeof url !== "string") return false;
  const localPrefix = "/api/uploads/";
  const remotePrefix = `${config.storageUrl}/storage/v1/object/public/${bucket}/`;
  return (url.startsWith(localPrefix) && imagePath.test(url.slice(localPrefix.length))) ||
    (Boolean(config.storageUrl) && url.startsWith(remotePrefix) && imagePath.test(url.slice(remotePrefix.length)));
}

// Remove an upload only when the app controls its location.
export async function removeManagedImage(url) {
  if (!isManagedImage(url)) throw new Error("Unrecognized managed image URL");
  if (url.startsWith("/api/uploads/")) {
    await fs.promises.rm(new URL(url.slice("/api/uploads/".length), localRoot), { force: true });
    return;
  }
  const prefix = `${config.storageUrl}/storage/v1/object/public/${bucket}/`;
  const response = await fetch(`${config.storageUrl}/storage/v1/object/${bucket}`, {
    method: "DELETE",
    headers: storageHeaders("application/json"),
    body: JSON.stringify({ prefixes: [url.slice(prefix.length)] }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Image storage deletion failed (${response.status})`);
}

const MIME_TO_EXT = {
  "image/gif": ".gif",
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/pjpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/x-png": ".png",
};

// Use the checked image format for the filename. The original filename may have a misleading extension.
export function extFromMime(mimeType, name) {
  const normalized = mimeType.toLowerCase().split(";")[0].trim();
  if (MIME_TO_EXT[normalized]) return MIME_TO_EXT[normalized];
  const fromName = name ? path.extname(name).toLowerCase() : "";
  if ([".gif", ".jpg", ".jpeg", ".png", ".webp"].includes(fromName)) {
    return fromName === ".jpeg" ? ".jpg" : fromName;
  }
  return null;
}

// Prepare local storage before writing uploads.
export function ensureUploadDir(absoluteDir) {
  if (!fs.existsSync(absoluteDir)) {
    fs.mkdirSync(absoluteDir, { recursive: true });
  }
}

/**
 * @param {string} uploadSubdir e.g. "avatars" or "community"
 * @returns {Promise<string>} URL of the stored image
 */
export async function saveBase64Image({ userId, uploadDir, uploadSubdir, data, mimeType, name, maxBytes = 5 * 1024 * 1024 }) {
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
  const objectPath = `${bucket}/${uploadSubdir}/${filename}`;
  const endpoint = `${config.storageUrl}/storage/v1/object`;
  const remote = Boolean(config.storageUrl && config.storageKey);
  const url = remote ? `${endpoint}/public/${objectPath}` : `/api/uploads/${uploadSubdir}/${filename}`;

  return prisma.$transaction(async (tx) => {
    await tx.uploadedImage.create({ data: { url, userId } });
    if (remote) {
      const contentType = { ".jpg": "image/jpeg", ".gif": "image/gif", ".png": "image/png", ".webp": "image/webp" }[ext];
      const response = await fetch(`${endpoint}/${objectPath}`, {
        method: "POST", headers: storageHeaders(contentType), body: buffer, signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) {
        const error = new Error("Image storage rejected the upload.");
        error.status = 502;
        throw error;
      }
    } else {
      ensureUploadDir(uploadDir);
      await fs.promises.writeFile(path.join(uploadDir, filename), buffer);
    }
    return url;
  }, { timeout: 20000 });
}
