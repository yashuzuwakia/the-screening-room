import { Router } from "express";
import dashboard from "./dashboard.js";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { requireAdmin } from "../middleware/requireAdmin.js";
import {
  createDiscoverPin,
  deleteDiscoverPin,
  enrichPinsWithTitles,
  listDiscoverPins,
  reorderDiscoverPins,
  resetDiscoverPins,
  updateDiscoverPin,
} from "../services/discoverPinService.js";
import {
  createDiscoverExclusion,
  deleteDiscoverExclusion,
  enrichExclusionsWithTitles,
  listDiscoverExclusions,
  updateDiscoverExclusion,
} from "../services/discoverExclusionService.js";
import { searchMovies } from "../services/movieSync.js";
import { deleteAccount, requestPrivacyCleanup } from "../services/privacyService.js";

const router = Router();

// Prevent caching of sensitive admin responses.
router.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

// Require a signed-in administrator for every route below, including the dashboard and its search results.
router.use(requireAuth, requireAdmin);
// Mount the dashboard here so every dashboard request passes both checks above.
router.use("/dashboard", dashboard);

const deletionSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(120),
  ownershipConfirmed: z.literal(true),
});

// Handle the requested account removal and related cleanup.
router.post("/account-deletions", async (req, res, next) => {
  const request = deletionSchema.safeParse(req.body);
  if (!request.success) return res.status(400).json({ error: "A valid email and ownership confirmation are required." });
  try {
    await deleteAccount(request.data.email, req.user.id);
    void requestPrivacyCleanup();
    res.sendStatus(204);
  } catch (error) {
    next(error);
  }
});

const pinSchema = z.object({
  region: z.string().length(2),
  listKind: z.enum(["regional", "genre", "global"]),
  genreId: z.coerce.number().int().optional().nullable(),
  tmdbId: z.coerce.number().int().positive(),
  position: z.coerce.number().int().min(1).max(20).optional(),
  overrides: z.record(z.unknown()).optional().nullable(),
  active: z.boolean().optional(),
});

// Read featured positions with their display titles.
router.get("/discover-pins", async (req, res, next) => {
  try {
    const region = typeof req.query.region === "string" ? req.query.region : undefined;
    const listKind = typeof req.query.listKind === "string" ? req.query.listKind : undefined;
    const genreId = req.query.genreId != null ? Number(req.query.genreId) : undefined;
    const pins = await listDiscoverPins({ region, listKind, genreId });
    res.json({ pins: await enrichPinsWithTitles(pins) });
  } catch (error) {
    next(error);
  }
});

const reorderSchema = z.object({
  region: z.string().length(2),
  listKind: z.enum(["regional", "genre", "global"]),
  genreId: z.coerce.number().int().optional().nullable(),
  expected: z.array(z.number().int().positive()).optional(),
  orderedTmdbIds: z.array(z.coerce.number().int().positive()).max(20),
});

const slotSchema = z.object({
  region: z.string().length(2),
  listKind: z.enum(["regional", "genre", "global"]),
  genreId: z.coerce.number().int().optional().nullable(),
});

// Remove featured positions without clearing exclusions.
router.post("/discover-pins/reset", async (req, res, next) => {
  try {
    const body = slotSchema.parse(req.body);
    const result = await resetDiscoverPins(body);
    res.json({ ok: true, ...result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        error: error.issues.map((i) => i.message).join("; ") || "Invalid reset data",
      });
    }
    if (error.status === 400) return res.status(400).json({ error: error.message });
    next(error);
  }
});

// Check the requested order first. Save every position together so a failed edit cannot leave a half-updated list.
router.post("/discover-pins/reorder", async (req, res, next) => {
  try {
    const body = reorderSchema.parse(req.body);
    await reorderDiscoverPins(req.user.id, body);
    const pins = await listDiscoverPins({
      region: body.region,
      listKind: body.listKind,
      genreId: body.listKind === "genre" ? body.genreId : undefined,
    });
    res.json({ pins: await enrichPinsWithTitles(pins) });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        error: error.issues.map((i) => i.message).join("; ") || "Invalid reorder data",
      });
    }
    if (error.status === 400) return res.status(400).json({ error: error.message });
    next(error);
  }
});

// Create a pin under the signed-in administrator.
router.post("/discover-pins", async (req, res, next) => {
  try {
    const body = pinSchema.parse(req.body);
    const pin = await createDiscoverPin(req.user.id, body);
    res.status(201).json({ pin });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        error: error.issues.map((i) => i.message).join("; ") || "Invalid pin data",
      });
    }
    if (error.status === 400) return res.status(400).json({ error: error.message });
    if (error.code === "P2021") {
      return res.status(503).json({
        error: "Discover pins table is missing. In backend/: npx prisma db push, then restart the API.",
      });
    }
    next(error);
  }
});

// Edit one saved pin by database ID.
router.patch("/discover-pins/:id", async (req, res, next) => {
  try {
    const schema = z.object({
      position: z.coerce.number().int().min(1).max(20).optional(),
      active: z.boolean().optional(),
      overrides: z.record(z.unknown()).optional().nullable(),
    });
    const body = schema.parse(req.body);
    const pin = await updateDiscoverPin(req.params.id, body);
    const [enriched] = await enrichPinsWithTitles([pin]);
    res.json({ pin: enriched ?? pin });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        error: error.issues.map((i) => i.message).join("; ") || "Invalid pin data",
      });
    }
    if (error.status === 404) return res.status(404).json({ error: error.message });
    next(error);
  }
});

// Remove a position without blocking organic discovery.
router.delete("/discover-pins/:id", async (req, res, next) => {
  try {
    await deleteDiscoverPin(req.params.id);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

const exclusionSchema = z.object({
  region: z.string().length(2),
  listKind: z.enum(["regional", "genre", "global"]),
  genreId: z.coerce.number().int().optional().nullable(),
  tmdbId: z.coerce.number().int().positive(),
  active: z.boolean().optional(),
});

// Return hidden entries with recognizable title labels.
router.get("/discover-exclusions", async (req, res, next) => {
  try {
    const region = typeof req.query.region === "string" ? req.query.region : undefined;
    const listKind = typeof req.query.listKind === "string" ? req.query.listKind : undefined;
    const genreId = req.query.genreId != null ? Number(req.query.genreId) : undefined;
    const rows = await listDiscoverExclusions({ region, listKind, genreId });
    res.json({ exclusions: await enrichExclusionsWithTitles(rows) });
  } catch (error) {
    next(error);
  }
});

// Record an exclusion for the selected list.
router.post("/discover-exclusions", async (req, res, next) => {
  try {
    const body = exclusionSchema.parse(req.body);
    const row = await createDiscoverExclusion(req.user.id, body);
    const [enriched] = await enrichExclusionsWithTitles([row]);
    res.status(201).json({ exclusion: enriched ?? row });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        error: error.issues.map((i) => i.message).join("; ") || "Invalid exclusion data",
      });
    }
    if (error.status === 400) return res.status(400).json({ error: error.message });
    if (error.code === "P2021") {
      return res.status(503).json({
        error: "Discover exclusions table is missing. In backend/: npx prisma db push, then restart the API.",
      });
    }
    next(error);
  }
});

// Change the exclusion's active state.
router.patch("/discover-exclusions/:id", async (req, res, next) => {
  try {
    const schema = z.object({ active: z.boolean().optional() });
    const body = schema.parse(req.body);
    const row = await updateDiscoverExclusion(req.params.id, body);
    const [enriched] = await enrichExclusionsWithTitles([row]);
    res.json({ exclusion: enriched ?? row });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        error: error.issues.map((i) => i.message).join("; ") || "Invalid exclusion data",
      });
    }
    next(error);
  }
});

// Restore a title to the eligible catalog.
router.delete("/discover-exclusions/:id", async (req, res, next) => {
  try {
    await deleteDiscoverExclusion(req.params.id);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

// Include films and series in the admin picker.
router.get("/movies/search", async (req, res, next) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const year = req.query.year != null && req.query.year !== "" ? Number(req.query.year) : undefined;
    if (q.length < 1) return res.json({ movies: [], query: q });
    const result = await searchMovies(q, {
      includeSeries: true,
      year: Number.isFinite(year) ? year : undefined,
      sort: "relevance",
      page: 1,
    });
    res.json({ movies: result.movies?.slice(0, 12) ?? [], query: q });
  } catch (error) {
    next(error);
  }
});

export default router;
