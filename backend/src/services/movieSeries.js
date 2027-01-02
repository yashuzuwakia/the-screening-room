import { prisma } from "../lib/prisma.js";
import { tmdbFetch } from "../lib/tmdb.js";
import { fromTmdbListItem, toDbMovieFields } from "../utils/movieDto.js";

// Never merge collections by title. Remakes and reboots may share names.
async function collection(id) {
  const data = await tmdbFetch(`/collection/${id}`);
  const films = new Map();
  for (const film of data.parts ?? []) {
    if (film.id && film.title && !film.adult) films.set(film.id, film);
  }
  const parts = [...films.values()].sort((a, b) =>
    (a.release_date || "9999").localeCompare(b.release_date || "9999") || a.id - b.id);
  return { name: data.name, parts };
}

// Match Library history, including rated films and excluding passes.
async function watchedIds(db, userId, ids) {
  if (!userId) return new Set();
  const tmdbId = { in: ids };
  const [seen, rated] = await Promise.all([
    db.userSeenMovie.findMany({ where: { userId, tmdbId, source: "watched" }, select: { tmdbId: true } }),
    db.movie.findMany({ where: { tmdbId, ratings: { some: { userId } } }, select: { tmdbId: true } }),
  ]);
  return new Set([...seen, ...rated].map(row => row.tmdbId));
}

// Only public TMDB data is cached. Watched markers belong to the current viewer.
export async function readSeries(id, userId) {
  const { name, parts } = await collection(id);
  const watched = await watchedIds(prisma, userId, parts.map(film => film.id));
  return {
    name,
    movies: parts.map(film => ({ ...fromTmdbListItem(film), watched: watched.has(film.id) })),
  };
}

// Finish remote lookups before locking database rows. A unique key prevents two requests from saving the same item twice.
export async function saveSeries(id, userId) {
  const { parts } = await collection(id);
  if (parts.length < 2) return { count: 0 };
  return prisma.$transaction(async db => {
    const watched = await watchedIds(db, userId, parts.map(film => film.id));
    const candidates = parts.filter(film => !watched.has(film.id));
    if (!candidates.length) return { count: 0 };
    await db.movie.createMany({ data: candidates.map(toDbMovieFields), skipDuplicates: true });
    const missing = await db.movie.findMany({
      where: {
        tmdbId: { in: candidates.map(film => film.id) },
        watchlist: { none: { userId } },
      },
      select: { id: true },
    });
    if (!missing.length) return { count: 0 };
    return db.watchlistItem.createMany({
      data: missing.map(movie => ({ userId, movieId: movie.id })),
      skipDuplicates: true,
    });
  });
}
