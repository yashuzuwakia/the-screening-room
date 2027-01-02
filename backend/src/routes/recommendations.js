import { Router } from "express";
import { z } from "zod";
import { getMood } from "../constants/moods.js";
import { getRuntimeOption } from "../constants/runtimes.js";
import { getPlatform } from "../constants/platforms.js";
import { getRecommendations } from "../services/recommendationService.js";
import { explainMatch } from "../services/recommendationEngine.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";
import { loadTaste } from "../services/taste.js";
import { refreshCommunityStats } from "../services/ratingService.js";
import { prisma } from "../lib/prisma.js";

const router = Router();

const prefsSchema = z.object({
  mood: z.string(),
  genres: z.array(z.coerce.number().int()),
  platforms: z.array(z.string()).min(1),
  runtime: z.string(),
  watchRegion: z.string().length(2).optional(),
  excludeIds: z.array(z.coerce.number().int().positive()).max(500).optional(),
});

// Check incoming preferences before scoring candidates.
function validatePrefs(body) {
  const prefs = prefsSchema.parse(body);
  if (!getMood(prefs.mood)) throw new Error("Invalid mood");
  if (prefs.mood !== "surprise" && prefs.genres.length < 1) throw new Error("Invalid genres");
  if (!getRuntimeOption(prefs.runtime)) throw new Error("Invalid runtime");
  prefs.platforms.forEach((id) => {
    if (!getPlatform(id)) throw new Error(`Invalid platform: ${id}`);
  });
  return prefs;
}

// A quick verdict must never replace an existing review or undo a later edit.
router.post("/verdict", requireAuth, async (req, res) => {
  const scores = new Map([["love",9],["good",7.5],["bad",4.5],["ugly",2]]);
  const { tmdbId, verdict } = req.body ?? {};
  if (!Number.isInteger(tmdbId) || !scores.has(verdict)) return res.sendStatus(400);
  const movie = await prisma.movie.findUnique({where:{tmdbId}});
  if (!movie) return res.sendStatus(404);
  try {
    const rating = await prisma.$transaction(async tx => {
      const row = await tx.rating.create({data:{userId:req.user.id, movieId:movie.id,
        score:scores.get(verdict), review:"verdict:"+verdict}});
      await refreshCommunityStats(movie.id, tx);
      return row;
    });
    res.status(201).json({id:rating.id, updatedAt:rating.updatedAt});
  } catch (error) {
    if (error.code === "P2002") return res.sendStatus(409);
    throw error;
  }
});

// Remove the viewer's saved verdict.
router.delete("/verdict", requireAuth, async (req, res) => {
  const parsed = z.object({id:z.string(), updatedAt:z.string().datetime()}).safeParse(req.body);
  if (!parsed.success) return res.sendStatus(400);
  const removed = await prisma.$transaction(async tx => {
    const where = {...parsed.data, userId:req.user.id};
    const row = await tx.rating.findFirst({where});
    if (!row || !(await tx.rating.deleteMany({where})).count) return false;
    await refreshCommunityStats(row.movieId, tx);
    return true;
  });
  res.sendStatus(removed ? 200 : 409);
});

// Read the signed-in viewer's taste summary.
router.get("/taste", requireAuth, async (req, res) => {
  res.set("Cache-Control", "private, no-store").json((await loadTaste(req.user.id)).summary);
});

// Allow guest matching and personalize when a session is present.
router.post("/", optionalAuth, async (req, res, next) => {
  try {
    const prefs = validatePrefs(req.body);
    const payload = await getRecommendations(prefs, req.user?.id);

    const top = payload.results[0];
    const explanation = top ? explainMatch(top, prefs) : null;

    if (req.user) {
      await prisma.recommendationSession.create({
        data: {
          userId: req.user.id,
          mood: prefs.mood,
          genres: prefs.genres,
          platforms: prefs.platforms,
          runtime: prefs.runtime,
          results: payload.results,
          source: payload.source,
          elapsedMs: payload.elapsedMs,
        },
      });
    }

    res.json({ ...payload, explanation });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: error.flatten() });
    if (error.message?.startsWith("Invalid")) return res.status(400).json({ error: error.message });
    next(error);
  }
});

export default router;
