import { Router } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";
import { watchHistory } from "../services/watchHistory.js";
import { upsertMovieFromTmdb } from "../services/movieSync.js";
import { fromDbMovie } from "../utils/movieDto.js";
import { conflict } from "../services/library.js";
import { sharedBadges } from "../services/quiz.js";
import { preview, cover } from "../services/playlistPreview.js";

const router = Router();
const uuid = z.string().uuid();
const schema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(400).default(""),
  visibility: z.enum(["private", "unlisted", "public"]).default("private"),
  identity: z.boolean().default(false),
  ratings: z.boolean().default(false),
  stats: z.boolean().default(false),
  revision: z.number().int().positive().optional(),
  revoke: z.boolean().default(false),
  movies: z
    .array(
      z.object({
        id: z.number().int().positive().max(2147483647),
        note: z.string().trim().max(240).default(""),
      }),
    )
    .max(100)
    .refine((rows) => new Set(rows.map((m) => m.id)).size === rows.length),
});
// Never let a proxy serve an earlier visibility setting or another viewer’s data.
router.use((req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});
// Reject malformed IDs before PostgreSQL attempts to cast them to UUIDs.
router.param("id", (req, res, next, id) => (uuid.safeParse(id).success ? next() : res.sendStatus(404)));

/** List only nonempty public collections in Discover. */
router.get("/public", async (req, res) => {
  res.json(
    await prisma.$queryRaw`SELECT id,content->>'name' AS name, content->>'creator' AS creator,
    jsonb_array_length(content->'movies') AS count, content->'movies'->0->>'posterUrl' AS poster
    FROM library_private.playlists WHERE visibility='public' AND jsonb_array_length(content->'movies')>0
    ORDER BY updated DESC LIMIT 24`,
  );
});
/** Return compact Library cards without loading every film or note. */
router.get("/", requireAuth, async (req, res) => {
  const user = req.user.id;
  res.json(
    await prisma.$queryRaw`SELECT p.id,p.visibility,p.updated,p.owner_id=${user} AS mine,
    p.content->>'name' AS name,p.content->>'creator' AS creator,
    jsonb_array_length(p.content->'movies') AS count,
    (SELECT jsonb_agg(m->>'posterUrl') FROM jsonb_array_elements(p.content->'movies')
      WITH ORDINALITY AS entries(m,n) WHERE n<=4) AS posters,
    (SELECT count(*)::int FROM library_private.bookmarks WHERE playlist=p.id) AS saves
    FROM library_private.playlists p WHERE p.owner_id=${user} OR (p.visibility!='private' AND EXISTS
      (SELECT 1 FROM library_private.bookmarks WHERE playlist=p.id AND viewer=${user}))
    ORDER BY updated DESC`,
  );
});
// Serve link preview metadata through the visibility-aware handler.
router.get("/:id/preview", preview);
// Return the cover used by shared links.
router.get("/:id/cover", cover);
/** Allow guest links while returning the same 404 for private and missing lists. */
router.get("/:id", optionalAuth, async (req, res) => {
  const user = req.user?.id ?? "";
  const [row] =
    await prisma.$queryRaw`SELECT id,visibility,updated,revision,content,owner_id,owner_id=${user} AS mine,
    EXISTS(SELECT 1 FROM library_private.bookmarks WHERE playlist=p.id AND viewer=${user}) AS saved,
    (SELECT count(*)::int FROM library_private.bookmarks WHERE playlist=p.id) AS saves
    FROM library_private.playlists p WHERE id=${req.params.id}::uuid AND (visibility!='private' OR owner_id=${user})`;
  if (!row) return res.sendStatus(404);
  const { content, owner_id, ...meta } = row;
  res.json({ ...meta, ...content, badges: await sharedBadges(owner_id) });
});

/** Check the draft, look up movie details on the server and save the whole playlist in one step. If a check fails, keep the previous version. */
async function write(req, res) {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || (req.params.id && !parsed.data.revision))
    return res
      .status(400)
      .json({ error: "Check the title, notes and movie selection. Maximum 100 distinct films." });
  const { movies, visibility, revision, revoke, ...content } = parsed.data;
  const owner = req.user.id;
  const old = req.params.id;
  if (old) {
    const [current] = await prisma.$queryRaw`SELECT revision FROM library_private.playlists
      WHERE id=${old}::uuid AND owner_id=${owner}`;
    if (!current) return res.sendStatus(404);
    if (current.revision !== revision) conflict("Playlist changed. Reopen it before editing.");
  }
  const ids = movies.map((m) => m.id);
  const cached = await prisma.movie.findMany({ where: { tmdbId: { in: ids } } });
  const byId = new Map(cached.map((m) => [m.tmdbId, m]));
  const missing = ids.filter((id) => !byId.get(id)?.runtime);
  for (let i = 0; i < missing.length; i += 5) {
    await Promise.all(
      missing.slice(i, i + 5).map(async (id) => {
        try {
          byId.set(id, await upsertMovieFromTmdb(id));
        } catch {
          if (!byId.has(id)) conflict("A film could not be loaded. Try again shortly.");
        }
      }),
    );
  }
  const history = content.stats || content.ratings ? await watchHistory(owner) : [];
  const scores = new Map(history.map((m) => [m.id, m.score]));
  if (content.identity) content.creator = req.user.displayName;
  if (content.stats) content.watched = history.length;
  content.movies = movies.map(({ id, note }) => {
    const { title, year, posterUrl, runtime, genreIds } = fromDbMovie(byId.get(id));
    return {
      id,
      note,
      title,
      year,
      posterUrl,
      runtime,
      genreIds,
      ...(content.ratings ? { score: scores.get(id) ?? null } : {}),
    };
  });
  const data = JSON.stringify(content);
  const id = await prisma.$transaction(async (db) => {
    if (old) {
      const [current] = await db.$queryRaw`SELECT visibility FROM library_private.playlists
        WHERE id=${old}::uuid AND owner_id=${owner} AND revision=${revision} FOR UPDATE`;
      if (!current) conflict("Playlist changed. Reopen it before editing.");
      // Rotate shared IDs and drop previous bookmarks when the audience changes.
      if (!revoke && (current.visibility === visibility || current.visibility === "private")) {
        await db.$executeRaw`UPDATE library_private.playlists SET content=${data}::jsonb,
          visibility=${visibility},revision=revision+1,updated=now() WHERE id=${old}::uuid`;
        return old;
      }
      await db.$executeRaw`DELETE FROM library_private.playlists WHERE id=${old}::uuid`;
    }
    // Check one new list at a time for each account. Otherwise two simultaneous saves could both take the last available spot.
    if (!old) {
      await db.$queryRaw`SELECT id FROM public.users WHERE id=${owner} FOR UPDATE`;
      const [usage] =
        await db.$queryRaw`SELECT count(*)::int AS total FROM library_private.playlists WHERE owner_id=${owner}`;
      if (usage.total >= 30) conflict("You have 30 playlists. Delete one to create another.");
    }
    const fresh = randomUUID();
    await db.$executeRaw`INSERT INTO library_private.playlists(id,owner_id,content,visibility)
      VALUES (${fresh}::uuid,${owner},${data}::jsonb,${visibility})`;
    return fresh;
  });
  res.json({ id });
}
// Run the same checks when creating and editing a playlist so both paths enforce the same limits.
router.post("/", requireAuth, write);
// Apply the shared writer to an existing playlist ID.
router.put("/:id", requireAuth, write);
/** Delete only the owner’s list. The database removes its bookmarks automatically. */
router.delete("/:id", requireAuth, async (req, res) => {
  const n =
    await prisma.$executeRaw`DELETE FROM library_private.playlists WHERE id=${req.params.id}::uuid AND owner_id=${req.user.id}`;
  res.sendStatus(n ? 204 : 404);
});
/** Set an explicit bookmark state so retries never add duplicate saves. */
router.put("/:id/bookmark", requireAuth, async (req, res) => {
  const user = req.user.id;
  const id = req.params.id;
  if (req.body?.saved === false) {
    await prisma.$executeRaw`DELETE FROM library_private.bookmarks WHERE playlist=${id}::uuid AND viewer=${user}`;
  } else if (req.body?.saved === true) {
    const [allowed] = await prisma.$queryRaw`INSERT INTO library_private.bookmarks(playlist,viewer)
      SELECT id,${user} FROM library_private.playlists WHERE id=${id}::uuid AND visibility!='private'
      AND owner_id<>${user} ON CONFLICT(playlist,viewer) DO UPDATE SET viewer=excluded.viewer RETURNING playlist`;
    if (!allowed) return res.sendStatus(404);
  } else return res.sendStatus(400);
  res.sendStatus(204);
});
export default router;
