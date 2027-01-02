import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { limits, budget } from "../indexBudget.js";
import { TV_OFFSET } from "../utils/media.js";

// Only titles with a nonblank plot can enter the queue. Count them without loading the full plots or their numerical search data.
const eligible = Prisma.sql`coalesce(trim(m.overview), '') <> ''`;

// Read the counts together so the cards describe the same moment. Use the indexer's Pacific date to find today's attempts.
export async function readIndex() {
  try {
    const [row] = await prisma.$queryRaw`
      SELECT count(*)::int AS catalog,
        count(p.movie_id)::int AS indexed,
        count(p.movie_id) FILTER (WHERE m.tmdb_id > ${TV_OFFSET})::int AS series,
        count(*) FILTER (WHERE p.movie_id IS NULL AND ${eligible})::int AS pending,
        pg_database_size(current_database()) AS bytes,
        now() AS checked,
        (SELECT started FROM movie_search.schedule WHERE job='plots') AS started,
        coalesce((SELECT batch FROM movie_search.schedule WHERE job =
          'free:' || (now() AT TIME ZONE 'America/Los_Angeles')::date::text), 0) AS used
      FROM public.movies m LEFT JOIN movie_search.plots p ON p.movie_id=m.id`;
    return {
      ...row, bytes: Number(row.bytes), limits,
      capacity: budget(row.indexed, row.used, row.bytes),
      missing: row.catalog - row.indexed - row.pending,
    };
  } catch (error) {
    // Local databases may not have the optional plot schema installed.
    if (error.meta?.code === "42P01") return { unavailable: true };
    throw error;
  }
}

// Treat characters like % as part of the title. When titles match, sort by ID so they stay in the same order across pages.
export async function searchIndex({ search, format, status, page }, size) {
  const state = {
    indexed: Prisma.sql`p.movie_id IS NOT NULL`,
    pending: Prisma.sql`p.movie_id IS NULL AND ${eligible}`,
    missing: Prisma.sql`p.movie_id IS NULL AND NOT (${eligible})`,
  };
  const media = format === "all" ? Prisma.empty :
    Prisma.sql`AND (m.tmdb_id > ${TV_OFFSET}) = ${format === "series"}`;
  const rows = await prisma.$queryRaw`
    SELECT m.tmdb_id AS id, m.title, left(m.release_date, 4) AS year
    FROM public.movies m LEFT JOIN movie_search.plots p ON p.movie_id=m.id
    WHERE ${state[status]} ${media} AND strpos(lower(m.title), lower(${search})) > 0
    ORDER BY m.title, m.tmdb_id LIMIT ${size + 1} OFFSET ${(page - 1) * size}`;
  return { titles: rows.slice(0, size), more: rows.length > size };
}
