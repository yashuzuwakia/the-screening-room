import { getGenreNames } from "../constants/genres.js";
// Check whether an entry has review content.
export const hasReview = review => Boolean(review?.trim() && !/^verdict:(love|good|bad|ugly)$/.test(review));
import { prisma } from "../lib/prisma.js";
import { tmdbImage } from "../lib/tmdb.js";

// Load the viewer's watched titles and associated feedback.
export async function watchHistory(userId, db = prisma) {
  const where = { userId };
  const select = { tmdbId: true, title: true, posterPath: true, genreIds: true, releaseDate: true };
  const [seen, ratings] = await Promise.all([
    db.userSeenMovie.findMany({
      where: { ...where, source: "watched" },
      select: { tmdbId: true, createdAt: true },
    }),
    db.rating.findMany({
      where, select: { review: true, score: true, createdAt: true, movie: { select } },
    }),
  ]);
  const entries = new Map(seen.map(row => [row.tmdbId, { date: row.createdAt }]));
  for (const { movie, review, score, createdAt } of ratings) {
    const previous = entries.get(movie.tmdbId);
    entries.set(movie.tmdbId, {
      movie, reviewed: hasReview(review), score, date: previous?.date > createdAt ? previous.date : createdAt,
    });
  }
  const missing = seen.map(row => row.tmdbId).filter(id => !entries.get(id).movie);
  if (missing.length) {
    const movies = await db.movie.findMany({ where: { tmdbId: { in: missing } }, select });
    for (const movie of movies) entries.get(movie.tmdbId).movie = movie;
  }
  return [...entries].sort(([,a],[,b]) => b.date - a.date)
    .map(([id, { movie, score, reviewed }]) => ({
      id, title: movie?.title ?? "Movie #" + id,
      posterUrl: movie ? tmdbImage(movie.posterPath, "w185") : null,
      score: score ?? null, reviewed: !!reviewed,
      genres: getGenreNames(movie?.genreIds), year: movie?.releaseDate?.slice(0,4) || "",
    }));
}
