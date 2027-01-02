import { prisma } from "../lib/prisma.js";
import { ensureMoviesSynced } from "./movieSync.js";
import { fromDbMovie } from "../utils/movieDto.js";

// Recompute the community rating shown to other viewers.
export async function refreshCommunityStats(movieId, db = prisma) {
  const agg = await db.rating.aggregate({
    where: { movieId },
    _avg: { score: true },
    _count: { _all: true },
  });

  return db.movie.update({
    where: { id: movieId },
    data: {
      communityAvg: agg._avg.score,
      communityCount: agg._count._all,
    },
  });
}

// Save the viewer's score and update community statistics.
export async function setRating(userId, tmdbId, score, review = null) {
  if (score < 0.5 || score > 10) {
    const err = new Error("Score must be between 0.5 and 10");
    err.status = 400;
    throw err;
  }

  let movie = await prisma.movie.findUnique({ where: { tmdbId } });
  if (!movie) {
    await ensureMoviesSynced([tmdbId]);
    movie = await prisma.movie.findUniqueOrThrow({ where: { tmdbId } });
  }

  const userRating = await prisma.rating.upsert({
    where: { userId_movieId: { userId, movieId: movie.id } },
    create: { userId, movieId: movie.id, score, review },
    update: { score, review },
  });

  const updated = await refreshCommunityStats(movie.id);

  return {
    movie: fromDbMovie(updated),
    userRating: { score: userRating.score, review: userRating.review },
  };
}

// Remove the viewer's score and refresh the community rating.
export async function deleteRating(userId, tmdbId) {
  const movie = await prisma.movie.findUnique({ where: { tmdbId } });
  if (!movie) return null;

  await prisma.rating.deleteMany({ where: { userId, movieId: movie.id } });
  const updated = await refreshCommunityStats(movie.id);
  return updated ? fromDbMovie(updated) : null;
}

// Read the current viewer's rating for one title.
export async function getUserRating(userId, tmdbId) {
  const movie = await prisma.movie.findUnique({ where: { tmdbId } });
  if (!movie) return null;
  return prisma.rating.findUnique({
    where: { userId_movieId: { userId, movieId: movie.id } },
    select: { score: true, review: true, updatedAt: true },
  });
}
