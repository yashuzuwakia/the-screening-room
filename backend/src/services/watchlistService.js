import { prisma } from "../lib/prisma.js";
import { ensureMoviesSynced } from "./movieSync.js";
import { fromDbMovie } from "../utils/movieDto.js";

export async function listWatchlist(userId) {
  const items = await prisma.watchlistItem.findMany({
    where: { userId },
    include: { movie: true },
    orderBy: { addedAt: "desc" },
  });
  return items.map((item) => fromDbMovie(item.movie, { addedAt: item.addedAt }));
}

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

export async function removeFromWatchlist(userId, tmdbId) {
  const movie = await prisma.movie.findUnique({ where: { tmdbId } });
  if (!movie) return;
  await prisma.watchlistItem.deleteMany({ where: { userId, movieId: movie.id } });
}

export async function removeManyFromWatchlist(userId, tmdbIds) {
  const ids = [...new Set(tmdbIds.map(Number).filter((id) => Number.isInteger(id) && id > 0))];
  if (ids.length === 0) return 0;
  const movies = await prisma.movie.findMany({
    where: { tmdbId: { in: ids } },
    select: { id: true },
  });
  if (movies.length === 0) return 0;
  const result = await prisma.watchlistItem.deleteMany({
    where: { userId, movieId: { in: movies.map((m) => m.id) } },
  });
  return result.count;
}
