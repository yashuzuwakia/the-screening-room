import { readIndex, searchIndex } from "../services/indexMonitor.js";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { conflict } from "../services/library.js";

// The parent router checks that the visitor is a signed-in admin before any handler in this file runs.
const router = Router();
const pageSize = 15;
const role = z.enum(["user", "admin"]);
const listing = z.object({
  page: z.number().int().min(1).max(100000),
  section: z.enum(["users", "posts", "replies", "comments"]),
  search: z.string().trim().max(120).default(""),
  role: role.optional(),
});
const userFields = {
  id: true, displayName: true, email: true, role: true, emailVerifiedAt: true, createdAt: true,
};

// Keep email searches out of access logs and never return credentials.
router.post("/list", async (req, res) => {
  const parsed = listing.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Check the selected filters." });
  const { page, section, search, role } = parsed.data;
  const skip = (page - 1) * pageSize;
  const take = pageSize + 1;
  const orderBy = [{ createdAt: "desc" }, { id: "desc" }];
  const match = { contains: search, mode: "insensitive" };
  const author = { select: { displayName: true } };
  let rows;
  if (section === "users") {
    rows = await prisma.user.findMany({
      where: { role, OR: [{ email: match }, { displayName: match }] },
      select: userFields, orderBy, skip, take,
    });
  } else if (section === "comments") {
    rows = await prisma.$queryRaw`
      SELECT c.id, c.article, c.body, c.created AS "createdAt", u.display_name AS author,
        a.content->>'title' AS title
      FROM library_private.comments c
      JOIN library_private.articles a ON a.id=c.article
      JOIN public.users u ON u.id=c.viewer
      WHERE a.published IS NOT NULL AND
        (c.body ILIKE ${ "%" + search + "%" } OR u.display_name ILIKE ${ "%" + search + "%" }
          OR a.content->>'title' ILIKE ${ "%" + search + "%" })
      ORDER BY c.created DESC, c.id DESC LIMIT ${take} OFFSET ${skip}`;
  } else {
    const replies = section === "replies";
    const model = replies ? prisma.communityReply : prisma.communityPost;
    rows = await model.findMany({
      where: {
        deletedAt: null,
        ...(replies && { post: { deletedAt: null } }),
        OR: [{ body: match }, { user: { displayName: match } }, replies ? { post: { title: match } } : { title: match }],
      },
      select: {
        id: true, body: true, createdAt: true, user: author,
        ...(replies ? { post: { select: { id: true, title: true } } } : { title: true }),
      },
      orderBy, skip, take,
    });
  }
  res.json({ rows: rows.slice(0, pageSize), more: rows.length > pageSize });
});

// Lock both accounts in a stable order and recheck authority after any concurrent change.
// A verified acting admin always remains, even if two admins try to demote each other.
router.patch("/users/:id", async (req, res) => {
  const target = req.params.id;
  const actor = req.user.id;
  const parsed = z.object({ role, email: z.string().max(320) }).safeParse(req.body);
  if (!parsed.success || target === actor) return res.status(400).json({ error: "Choose another account." });
  const desired = parsed.data.role;
  await prisma.$transaction(async db => {
    const accounts = await db.$queryRaw`SELECT id, role, email_verified_at, session_version
      FROM public.users WHERE id IN (${actor}, ${target}) ORDER BY id FOR UPDATE`;
    const operator = accounts.find(account => account.id === actor);
    if (operator?.role !== "admin" || !operator.email_verified_at || operator.session_version !== req.user.sessionVersion) {
      throw Object.assign(new Error("Admin access required."), { status: 403 });
    }
    const result = await db.user.updateMany({
      where: {
        id: target, email: parsed.data.email, role: desired === "admin" ? "user" : "admin",
        ...(desired === "admin" && { emailVerifiedAt: { not: null } }),
      },
      data: { role: desired },
    });
    if (!result.count) conflict("Account changed or unverified. Refresh the directory.");
  });
  res.sendStatus(204);
});

// Match the existing post moderation policy and exclude hidden replies from discussion.
router.delete("/replies/:id", async (req, res) => {
  await prisma.communityReply.updateMany({
    where: { id: req.params.id, deletedAt: null }, data: { deletedAt: new Date() },
  });
  res.sendStatus(204);
});

// Keep the database size check separate from paginated title lookups.
router.get("/rag", async (_req, res) => {
  res.json(await readIndex());
});

// Validate filters and bound the page number before reading title details.
router.post("/rag/titles", async (req, res) => {
  const filters = z.object({
    search: z.string().trim().max(120),
    format: z.enum(["all", "movie", "series"]),
    status: z.enum(["indexed", "pending", "missing"]),
    page: z.number().int().min(1).max(100000),
  }).safeParse(req.body);
  if (!filters.success) return res.status(400).json({ error: "Check the title filters." });
  res.json(await searchIndex(filters.data, pageSize));
});

export default router;
