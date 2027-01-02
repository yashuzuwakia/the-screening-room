import { Router } from "express";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { saveBase64Image } from "../lib/imageUpload.js";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { config } from "../config.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const UPLOAD_DIR = path.join(__dirname, "../../uploads/community");

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const uploadSchema = z.object({
  data: z.string().min(1),
  mimeType: z.string().min(3).max(64),
  name: z.string().max(200).optional(),
});

const router = Router();

// Validate an attachment before returning its hosted URL.
router.post("/media/upload", requireAuth, async (req, res, next) => {
  try {
    const { data, mimeType, name } = uploadSchema.parse(req.body);
    const url = await saveBase64Image({ userId: req.user.id, uploadDir: UPLOAD_DIR, uploadSubdir: "community", data, mimeType, name });
    res.status(201).json({ url });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: "Missing image data" });
    }
    next(error);
  }
});

// Expose GIF availability to the composer.
router.get("/gifs/config", (_req, res) => {
  res.json({ searchEnabled: Boolean(config.giphyApiKey) });
});

// Search GIFs through the backend provider.
router.get("/gifs", async (req, res, next) => {
  try {
    const query = String(req.query.q ?? "").trim();
    if (query.length < 2) return res.json({ items: [] });
    const key = config.giphyApiKey;
    if (!key) {
      return res.json({ items: [], hint: "Set GIPHY_API_KEY on the API to enable GIF search." });
    }
    const url = new URL("https://api.giphy.com/v1/gifs/search");
    url.searchParams.set("api_key", key);
    url.searchParams.set("q", query);
    url.searchParams.set("limit", "12");
    url.searchParams.set("rating", "pg-13");
    const response = await fetch(url);
    if (!response.ok) {
      return res.status(502).json({ error: "GIF search unavailable" });
    }
    const payload = await response.json();
    const items = (payload.data ?? [])
      .map((gif) => ({
        id: gif.id,
        title: gif.title || query,
        url:
          gif.images?.fixed_height?.url ||
          gif.images?.downsized_medium?.url ||
          gif.images?.original?.url ||
          null,
        previewUrl: gif.images?.fixed_height_small?.url || gif.images?.preview_gif?.url || null,
      }))
      .filter((item) => item.url);
    res.json({ items });
  } catch (error) {
    next(error);
  }
});

export default router;
