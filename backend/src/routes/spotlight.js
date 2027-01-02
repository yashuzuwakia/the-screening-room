import { Router } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";
import { requireAdmin } from "../middleware/requireAdmin.js";
import { conflict } from "../services/library.js";

const router = Router();
const uuid = z.string().uuid();
const headline = z.string().trim().min(1).max(150);
const image = z.string().regex(/^https:\/\/image\.tmdb\.org\/t\/p\/(?:w\d+|original)\/[\w.-]+$/).nullish();
const film = z.object({
  id: z.number().int().positive(), title: z.string().max(400), year: z.string().max(4),
  posterUrl: image, backdropUrl: image, note: z.string().trim().max(1200),
});
const poll = z.object({
  question: headline,
  options: z.array(z.string().trim().min(1).max(80)).min(2).max(4)
    .refine(values => new Set(values.map(v => v.toLowerCase())).size === values.length, "Use distinct choices"),
});
const article = z.object({
  title: headline, category: z.enum(["Top 10", "News", "Buzz", "Hidden gems", "Opinion", "Behind the scenes"]),
  summary: z.string().trim().max(300), body: z.string().trim().max(30000),
  spoilers: z.boolean(), source: z.union([z.literal(""), z.string().url().max(1000).regex(/^https?:\/\//i)]),
  movies: z.array(film).max(20), poll: poll.nullable(),
});
const submission = z.object({ content: article, publish: z.boolean(), revision: z.number().int().nonnegative() });
const reaction = z.union([
  z.object({ liked: z.boolean() }).strict(),
  z.object({ saved: z.boolean() }).strict(),
  z.object({ vote: z.number().int().min(0).max(3), revision: z.number().int() }).strict(),
]);

// Private responses include viewer-specific activity and may include admin drafts.
router.use((req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});
// Validate article IDs before querying the database.
router.param("id", (req, res, next, id) => {
  if (!uuid.safeParse(id).success) return res.status(404).json({ error: "Article unavailable" });
  next();
});

// Return only card metadata, never the article body or individual votes.
router.get("/", optionalAuth, async (req, res) => {
  const user = req.user?.id ?? null;
  const admin = req.user?.role === "admin";
  const rows = await prisma.$queryRaw`
    SELECT a.id, a.published, a.updated, a.content->>'title' AS title, a.content->>'category' AS category,
      a.content->>'summary' AS summary, a.content->'spoilers' AS spoilers,
      a.content->'movies'->0->>'backdropUrl' AS cover, a.content->'movies'->0->>'posterUrl' AS poster,
      coalesce(u.display_name,'The Screening Room') AS author, coalesce(mine.saved,false) AS saved,
      (SELECT count(*)::int FROM library_private.reactions r WHERE r.article=a.id AND r.liked) AS likes,
      (SELECT count(*)::int FROM library_private.comments c WHERE c.article=a.id) AS comments
    FROM library_private.articles a LEFT JOIN users u ON u.id=a.author
    LEFT JOIN library_private.reactions mine ON mine.article=a.id AND mine.viewer=${user}
    WHERE a.published IS NOT NULL OR ${admin}
    ORDER BY a.published DESC NULLS LAST, a.updated DESC`;
  res.json(rows);
});

// Check whether the article is published before loading any discussion.
router.get("/:id", optionalAuth, async (req, res) => {
  const { id } = req.params;
  const viewer = req.user?.id ?? null;
  const admin = req.user?.role === "admin";
  const [row] = await prisma.$queryRaw`
    SELECT a.id, a.content, a.revision, a.published, coalesce(u.display_name,'The Screening Room') AS author,
      coalesce(mine.saved,false) AS saved, coalesce(mine.liked,false) AS liked, mine.vote,
      (SELECT count(*)::int FROM library_private.reactions r WHERE r.article=a.id AND r.liked) AS likes,
      (SELECT jsonb_agg(r.vote) FROM library_private.reactions r WHERE r.article=a.id AND r.vote IS NOT NULL) AS votes
    FROM library_private.articles a LEFT JOIN users u ON u.id=a.author
    LEFT JOIN library_private.reactions mine ON mine.article=a.id AND mine.viewer=${viewer}
    WHERE a.id=${id}::uuid AND (a.published IS NOT NULL OR ${admin})`;
  if (!row) return res.status(404).json({ error: "Article unavailable" });
  const comments = await prisma.$queryRaw`
    SELECT c.id, c.body, c.created, u.display_name AS author,
      (c.viewer=${viewer} OR ${admin}) AS removable
    FROM library_private.comments c JOIN users u ON u.id=c.viewer
    WHERE c.article=${id}::uuid ORDER BY c.created DESC LIMIT 100`;
  row.votes = row.content.poll?.options.map((_, i) => (row.votes ?? []).filter(v => v === i).length) ?? [];
  res.json({ ...row, comments });
});

// Reuse the draft ID if a save is retried. Compare version numbers so an older tab cannot overwrite newer edits.
router.put("/:id", requireAuth, requireAdmin, async (req, res) => {
  const { id } = req.params;
  const { content, publish, revision } = submission.parse(req.body);
  if (publish && !content.body && !content.movies.length) {
    return res.status(400).json({ error: "Add article text or a movie before publishing." });
  }
  if (publish && content.category === "Buzz" && !content.source) {
    return res.status(400).json({ error: "Add a source link for Buzz." });
  }
  const json = JSON.stringify(content);
  await prisma.$transaction(async db => {
    if (revision === 0) {
      const inserted = await db.$executeRaw`INSERT INTO library_private.articles(id,author,content,published)
        VALUES (${id}::uuid,${req.user.id},${json}::jsonb,CASE WHEN ${publish} THEN now() END)
        ON CONFLICT DO NOTHING`;
      if (!inserted) conflict("Article already exists. Reload to see the saved version.");
      return;
    }
    // Finish concurrent votes before checking whether the poll is still editable.
    await db.$queryRaw`SELECT id FROM library_private.articles WHERE id=${id}::uuid FOR UPDATE`;
    const changed = await db.$executeRaw`UPDATE library_private.articles
      SET content=${json}::jsonb, revision=revision+1, updated=now(),
          published=CASE WHEN ${publish} THEN coalesce(published,now()) END
      WHERE id=${id}::uuid AND revision=${revision}::int AND
        (content->'poll' = (${json}::jsonb)->'poll' OR NOT EXISTS
          (SELECT 1 FROM library_private.reactions WHERE article=${id}::uuid AND vote IS NOT NULL))`;
    if (!changed) conflict("Reload the latest article. Polls with votes cannot be changed.");
  });
  res.json({ id });
});

// Restrict article removal to administrators.
router.delete("/:id", requireAuth, requireAdmin, async (req, res) => {
  const revision = z.number().int().positive().parse(req.body?.revision);
  const deleted = await prisma.$executeRaw`DELETE FROM library_private.articles
    WHERE id=${req.params.id}::uuid AND revision=${revision}::int`;
  if (!deleted) conflict("Article changed. Reload before deleting.");
  res.sendStatus(204);
});

// Lock the publication while recording activity so a withdrawal cannot race a vote.
async function onPublished(id, action) {
  return prisma.$transaction(async db => {
    const [row] = await db.$queryRaw`SELECT revision, content->'poll' AS poll FROM library_private.articles
      WHERE id=${id}::uuid AND published IS NOT NULL FOR SHARE`;
    if (!row) conflict("Article unavailable.");
    await action(db, row);
  });
}

// Record the signed-in viewer's reaction.
router.put("/:id/reaction", requireAuth, async (req, res) => {
  const { id } = req.params;
  const { liked, saved, vote, revision } = reaction.parse(req.body);
  await onPublished(id, async (db, row) => {
    if (vote != null && (revision !== row.revision || !row.poll?.options[vote])) conflict("Reload the poll.");
    await db.$executeRaw`INSERT INTO library_private.reactions AS r(article,viewer,liked,saved,vote)
      VALUES (${id}::uuid,${req.user.id},${liked ?? false},${saved ?? false},${vote ?? null}::int)
      ON CONFLICT(article,viewer) DO UPDATE SET
        liked=coalesce(${liked ?? null}::boolean,r.liked), saved=coalesce(${saved ?? null}::boolean,r.saved),
        vote=coalesce(excluded.vote,r.vote), updated=now()`;
  });
  res.sendStatus(204);
});

// Attach the current account to the submitted comment.
router.post("/:id/comments", requireAuth, async (req, res) => {
  const body = z.string().trim().min(1).max(1200).parse(req.body?.body);
  await onPublished(req.params.id, db => db.$executeRaw`INSERT INTO library_private.comments(id,article,viewer,body)
    VALUES (${randomUUID()}::uuid,${req.params.id}::uuid,${req.user.id},${body})`);
  res.sendStatus(204);
});

// Apply comment removal permissions inside the selected article.
router.delete("/:id/comments/:comment", requireAuth, async (req, res) => {
  const comment = uuid.parse(req.params.comment);
  await prisma.$executeRaw`DELETE FROM library_private.comments WHERE article=${req.params.id}::uuid
    AND id=${comment}::uuid AND (viewer=${req.user.id} OR ${req.user.role === "admin"})`;
  res.sendStatus(204);
});

// Translate Spotlight-specific failures before passing other errors upstream.
router.use((error, req, res, next) => {
  if (error instanceof z.ZodError) return res.status(400).json({ error: error.flatten() });
  next(error);
});
export default router;
