import { prisma } from "../lib/prisma.js";
import { ensureMoviesSynced } from "./movieSync.js";
import { fromDbMovie } from "../utils/movieDto.js";

// Load saved titles with their display metadata.
export async function listWatchlist(userId) {
  const items = await prisma.watchlistItem.findMany({
    where: { userId },
    include: { movie: true },
    orderBy: { addedAt: "desc" },
  });
  return items.map((item) => fromDbMovie(item.movie, { addedAt: item.addedAt }));
}

// Save a title for this account.
export async function addToWatchlist(userId, tmdbId) {
  let movie = await prisma.movie.findUnique({ where: { tmdbId } });
  if (!movie) {
    await ensureMoviesSynced([tmdbId]);
    movie = await prisma.movie.findUniqueOrThrow({ where: { tmdbId } });
  }
  await prisma.watchlistItem.upsert({
    where: { userId_movieId: { userId, movieId: movie.id } },
    create: { userId, movieId: movie.id },
    update: {},
  });
  return fromDbMovie(movie);
}

// Remove a single saved title for the current user.
export async function removeFromWatchlist(userId, tmdbId) {
  return removeManyFromWatchlist(userId, [tmdbId]);
}

// Remove a selection without affecting other users.
export async function removeManyFromWatchlist(userId, tmdbIds) {
  const ids = [...new Set(tmdbIds.map(Number).filter(id => Number.isInteger(id) && id > 0))];
  if (!ids.length) return 0;
  const result = await prisma.watchlistItem.deleteMany({
    where: { userId, movie: { tmdbId: { in: ids } } },
  });
  return result.count;
}
