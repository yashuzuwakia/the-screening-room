import { prisma } from "../lib/prisma.js";
import { seedSpotlight } from "./spotlightLaunch.js";
import { randomUUID } from "node:crypto";
import { refreshCommunityStats } from "./ratingService.js";
import { hasReview } from "./watchHistory.js";

// Initialize storage required by the library routes.
export async function prepareLibrary() {
  await prisma.$transaction(async db => {
    await db.$executeRaw`CREATE SCHEMA IF NOT EXISTS library_private`;
    await db.$executeRaw`CREATE TABLE IF NOT EXISTS library_private.quiz_rounds (
      member text REFERENCES public.users(id) ON DELETE CASCADE, week date NOT NULL,
      questions jsonb NOT NULL, answers integer[] NOT NULL DEFAULT '{}',
      PRIMARY KEY(member, week))`;
    // Each member has one row per theme. Playing again replaces the five questions and keeps the best score and total rounds.
    await db.$executeRaw`CREATE TABLE IF NOT EXISTS library_private.quiz_games (
      member text REFERENCES public.users(id) ON DELETE CASCADE, theme text NOT NULL,
      game uuid NOT NULL, questions jsonb NOT NULL, answers integer[] NOT NULL DEFAULT '{}',
      best integer, completed integer NOT NULL DEFAULT 0, PRIMARY KEY(member, theme))`;
    await db.$executeRaw`CREATE TABLE IF NOT EXISTS library_private.badge_choices (
      member text REFERENCES public.users(id) ON DELETE CASCADE, badge text NOT NULL,
      PRIMARY KEY(member, badge))`;
    await db.$executeRaw`CREATE TABLE IF NOT EXISTS library_private.articles (
      id uuid PRIMARY KEY, author text REFERENCES public.users(id) ON DELETE CASCADE,
      content jsonb NOT NULL, revision integer NOT NULL DEFAULT 1,
      published timestamptz, updated timestamptz NOT NULL DEFAULT now())`;
    await db.$executeRaw`CREATE TABLE IF NOT EXISTS library_private.reactions (
      article uuid REFERENCES library_private.articles(id) ON DELETE CASCADE,
      viewer text REFERENCES public.users(id) ON DELETE CASCADE,
      liked boolean NOT NULL DEFAULT false, saved boolean NOT NULL DEFAULT false,
      vote integer, updated timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(article, viewer))`;
    await db.$executeRaw`CREATE TABLE IF NOT EXISTS library_private.comments (
      id uuid PRIMARY KEY, article uuid NOT NULL REFERENCES library_private.articles(id) ON DELETE CASCADE,
      viewer text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
      body text NOT NULL, created timestamptz NOT NULL DEFAULT now())`;
    await db.$executeRaw`CREATE INDEX IF NOT EXISTS comments_article ON library_private.comments(article, created)`;
    await seedSpotlight(db);
    await db.$executeRaw`CREATE TABLE IF NOT EXISTS library_private.playlists (
      id uuid PRIMARY KEY, owner_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
      visibility text NOT NULL CHECK (visibility IN ('private','unlisted','public')),
      content jsonb NOT NULL, revision integer NOT NULL DEFAULT 1,
      updated timestamptz NOT NULL DEFAULT now())`;
    await db.$executeRaw`CREATE INDEX IF NOT EXISTS playlists_owner ON library_private.playlists(owner_id)`;
    await db.$executeRaw`CREATE TABLE IF NOT EXISTS library_private.bookmarks (
      playlist uuid REFERENCES library_private.playlists(id) ON DELETE CASCADE,
      viewer text REFERENCES public.users(id) ON DELETE CASCADE,
      PRIMARY KEY(playlist,viewer))`;
    await db.$executeRaw`CREATE TABLE IF NOT EXISTS library_private.lists (
      token uuid PRIMARY KEY, owner_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
      name text NOT NULL, movies jsonb NOT NULL, created timestamptz NOT NULL DEFAULT now())`;
    await db.$executeRaw`CREATE INDEX IF NOT EXISTS lists_owner ON library_private.lists(owner_id)`;
    await db.$executeRaw`CREATE TABLE IF NOT EXISTS library_private.undo (
      token uuid PRIMARY KEY, owner_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
      payload jsonb NOT NULL, created timestamptz NOT NULL DEFAULT now())`;
    await db.$executeRaw`CREATE TABLE IF NOT EXISTS library_private.origins (
      id integer PRIMARY KEY, language text, countries text[] NOT NULL)`;
    await db.$executeRaw`DELETE FROM library_private.undo WHERE created < now() - interval '5 minutes'`;
  });
}

// Report an edit that no longer matches stored state.
export function conflict(message = "History changed. Refresh and try again.") {
  throw Object.assign(new Error(message), { status: 409 });
}

// Capture the title state needed for history changes.
export function snapshot(rows, ids, showRatings) {
  const byId = new Map(rows.map(m => [m.id, m]));
  return [...new Set(ids)].map(id => {
    const movie = byId.get(id);
    if (!movie) conflict();
    const { title, year, posterUrl, score } = movie;
    return { id, title, year, posterUrl, ...(showRatings ? { score } : {}) };
  });
}

const scores = { love: 9, good: 7.5, bad: 4.5, ugly: 2 };
// Apply a change to the viewer's watch history.
export async function changeHistory(userId, tmdbId, action, expected) {
  return prisma.$transaction(async db => {
    const key = { userId, tmdbId };
    const seen = await db.userSeenMovie.findUnique({ where: { userId_tmdbId: key } });
    const movie = await db.movie.findUnique({ where: { tmdbId }, select: { id: true } });
    const ratingKey = { userId, movieId: movie?.id };
    const rating = movie && await db.rating.findUnique({ where: { userId_movieId: ratingKey } });
    const watched = seen?.source === "watched";
    if ((!watched && !rating) || (rating?.score ?? null) !== expected) conflict();
    const deleting = action === "remove" || action === "clear";
    const written = hasReview(rating?.review);
    if (written && deleting) conflict("Remove your written review first to avoid losing it.");
    if (deleting && rating) await db.rating.delete({ where: { id: rating.id } });
    if (!deleting) {
      if (!movie) conflict("Open this movie first to load its details.");
      const data = { score: scores[action], review: written ? rating.review : "verdict:" + action };
      await db.rating.upsert({ where: { userId_movieId: ratingKey },
        create: { ...ratingKey, ...data, createdAt: seen?.createdAt }, update: data });
    }
    if (action === "clear" && !watched) {
      if (!rating) conflict();
      const data = { source: "watched", createdAt: rating.createdAt };
      await db.userSeenMovie.upsert({ where: { userId_tmdbId: key }, create: { ...key, ...data }, update: data });
    }
    if (rating || !deleting) await refreshCommunityStats(movie.id, db);
    if (action !== "remove") return {};
    if (watched) await db.userSeenMovie.delete({ where: { id: seen.id } });
    const token = randomUUID();
    const payload = JSON.stringify({ tmdbId, seen: watched ? seen : null, rating });
    await db.$executeRaw`INSERT INTO library_private.undo(token,owner_id,payload)
      VALUES (${token}::uuid,${userId},${payload}::jsonb)`;
    return { token };
  }, { isolationLevel: "Serializable" });
}

// Restore a previously removed history entry.
export async function undoRemoval(userId, token) {
  await prisma.$transaction(async db => {
    const [row] = await db.$queryRaw`DELETE FROM library_private.undo WHERE token=${token}::uuid
      AND owner_id=${userId} AND created > now() - interval '5 minutes' RETURNING payload`;
    if (!row) conflict("Undo expired or already used.");
    const { tmdbId, seen, rating } = row.payload;
    if (await db.rating.findFirst({ where: { userId, movie: { tmdbId } } }) ||
        await db.userSeenMovie.findFirst({ where: { userId, tmdbId, source: "watched" } })) conflict();
    if (seen) await db.userSeenMovie.create({ data: seen });
    if (rating) {
      await db.rating.create({ data: rating });
      await refreshCommunityStats(rating.movieId, db);
    }
  }, { isolationLevel: "Serializable" });
}
