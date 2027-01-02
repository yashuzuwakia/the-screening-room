import { Router } from "express";
import { saveSeries } from "../services/movieSeries.js";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import {
  addToWatchlist,
  listWatchlist,
  removeFromWatchlist,
  removeManyFromWatchlist,
} from "../services/watchlistService.js";

const router = Router();

// Require an account for every watchlist operation.
router.use(requireAuth);

// Read only the current user's collection.
router.get("/", async (req, res, next) => {
  try {
    res.json({ items: await listWatchlist(req.user.id) });
  } catch (error) {
    next(error);
  }
});

// Resolve membership on the server so the client only submits a collection ID.
router.post("/series/:id", async (req, res, next) => {
  const id = z.coerce.number().int().positive().safeParse(req.params.id);
  if (!id.success) return res.status(400).json({ error: "Invalid collection" });
  try {
    res.json(await saveSeries(id.data, req.user.id));
  } catch (error) {
    next(error);
  }
});

// Add one catalog title for this viewer.
router.post("/", async (req, res, next) => {
  try {
    const tmdbId = Number(req.body.tmdbId);
    if (!tmdbId) return res.status(400).json({ error: "tmdbId is required" });
    const movie = await addToWatchlist(req.user.id, tmdbId);
    res.status(201).json({ movie });
  } catch (error) {
    next(error);
  }
});

// Remove the submitted selection as one operation.
router.delete("/bulk", async (req, res, next) => {
  try {
    const body = z.object({ tmdbIds: z.array(z.coerce.number().int().positive()).min(1).max(100) }).parse(req.body);
    const removed = await removeManyFromWatchlist(req.user.id, body.tmdbIds);
    res.json({ removed });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: error.flatten() });
    next(error);
  }
});

// Remove one entry by external title ID.
router.delete("/:tmdbId", async (req, res, next) => {
  try {
    await removeFromWatchlist(req.user.id, Number(req.params.tmdbId));
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

export default router;
