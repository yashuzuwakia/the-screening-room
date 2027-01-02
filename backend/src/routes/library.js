import { Router } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { prisma } from "../lib/prisma.js";
import { tmdbFetch } from "../lib/tmdb.js";
import { titlePath } from "../utils/media.js";
import { sharedBadges } from "../services/quiz.js";
import { watchHistory } from "../services/watchHistory.js";
import { changeHistory, conflict, snapshot, undoRemoval } from "../services/library.js";

const router = Router();
const tokenSchema = z.string().uuid();
const id = z.number().int().positive().max(2147483647);
// Validate library input before passing it to database functions.
function parse(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) throw Object.assign(new Error("Invalid library request"), { status: 400 });
  return result.data;
}
// Keep private history and link responses out of caches.
router.use((req,res,next) => { res.set("Cache-Control", "private, no-store"); next(); });
// Let guests open a valid shared list before the routes that require sign-in.
router.post("/open", async (req,res) => {
  const token = parse(tokenSchema, req.body?.token);
  const [list] = await prisma.$queryRaw`SELECT name,movies,owner_id FROM library_private.lists WHERE token=${token}::uuid`;
  if (!list) return res.sendStatus(404);
  res.json({ name: list.name, movies: list.movies, badges: await sharedBadges(list.owner_id) });
});
// Require a session for all remaining library actions.
router.use(requireAuth);
// Apply the submitted watch history edit.
router.post("/change", async (req,res) => {
  const body = parse(z.object({ id, expected: z.number().nullable(),
    action: z.enum(["love","good","bad","ugly","clear","remove"]) }), req.body);
  res.json(await changeHistory(req.user.id, body.id, body.action, body.expected));
});
// Reverse a supported history removal.
router.post("/undo", async (req,res) => {
  await undoRemoval(req.user.id, parse(tokenSchema, req.body?.token));
  res.sendStatus(204);
});
// List the signed-in viewer's sharing links.
router.get("/lists", async (req,res) => {
  res.json(await prisma.$queryRaw`SELECT name, token, created, jsonb_array_length(movies) AS count,
    (movies->0 ? 'score') AS ratings FROM library_private.lists WHERE owner_id=${req.user.id} ORDER BY created DESC`);
});
// Create a shareable selection with the requested rating visibility.
router.post("/lists", async (req,res) => {
  const { name, ids, ratings } = parse(z.object({ name:z.string().trim().min(1).max(80),
    ids:z.array(id).min(1), ratings:z.boolean().default(false) }),req.body);
  const owner = req.user.id;
  const movies = JSON.stringify(snapshot(await watchHistory(owner),ids,ratings));
  const token = randomUUID();
  const inserted = await prisma.$executeRaw`INSERT INTO library_private.lists(token,owner_id,name,movies)
    SELECT ${token}::uuid,${owner},${name},${movies}::jsonb
    WHERE (SELECT count(*) FROM library_private.lists WHERE owner_id=${owner}) < 30`;
  if (!inserted) conflict("Revoke an old link first. You can have 30 active links.");
  res.json({ token });
});
// Disable the selected share link.
router.post("/revoke", async (req,res) => {
  const token = parse(tokenSchema, req.body?.token);
  await prisma.$executeRaw`DELETE FROM library_private.lists WHERE owner_id=${req.user.id} AND token=${token}::uuid`;
  res.sendStatus(204);
});
// Load country data for library filtering.
router.get("/origins", async (req,res) => {
  const ids = (await watchHistory(req.user.id)).map(m => m.id);
  const rows = await prisma.$queryRaw`SELECT * FROM library_private.origins WHERE id=ANY(${ids}::int[])`;
  const cached = new Set(rows.map(row => row.id));
  const missing = ids.filter(key => !cached.has(key));
  const batch = missing.slice(0,8);
  const updates = await Promise.allSettled(batch.map(async key => {
    const movie = await tmdbFetch(titlePath(key));
    return { id:key, language:movie.original_language, countries:movie.origin_country ?? [] };
  }));
  const records = updates.filter(r => r.status === "fulfilled").map(r => r.value);
  if (records.length) await prisma.$executeRaw`INSERT INTO library_private.origins
    SELECT * FROM jsonb_to_recordset(${JSON.stringify(records)}::jsonb) AS t(id int,language text,countries text[])
    ON CONFLICT DO NOTHING`;
  res.json({ rows: rows.concat(records), more: missing.length > batch.length && records.length > 0 });
});
export default router;
