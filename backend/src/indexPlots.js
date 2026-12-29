import { embed, rank } from "./services/plotSearch.js";
import { prisma } from "./lib/prisma.js";
import { setTimeout as pause } from "node:timers/promises";
import { tmdbFetch } from "./lib/tmdb.js";
import { toDbMovieFields } from "./utils/movieDto.js";

async function discover(params) {
  const { results } = await tmdbFetch("/discover/movie", params);
  const ids = [];
  for (const movie of results) {
    if (!movie.overview || movie.adult) continue;
    ids.push(movie.id);
    await prisma.movie.upsert({ where: { tmdbId: movie.id }, create: toDbMovieFields(movie), update: {} });
  }
  return ids;
}

async function indexBatch() {
  const [claim] = await prisma.$queryRaw`
    INSERT INTO movie_search.schedule(job) VALUES ('plots')
    ON CONFLICT(job) DO UPDATE SET started=now(), batch=movie_search.schedule.batch+1
    WHERE movie_search.schedule.started < now() - interval '59 minutes' RETURNING batch`;
  if (!claim) return;
  const [{ total, bytes }] = await prisma.$queryRaw`
    SELECT count(*)::int AS total, pg_database_size(current_database()) AS bytes FROM movie_search.plots`;
  if (bytes > 420000000n) return console.warn("Database storage guard reached");
  const day = offset => new Date(Date.now() - offset * 86400000).toISOString().slice(0,10);
  const [daily] = await prisma.$queryRaw`
    INSERT INTO movie_search.schedule(job) VALUES ('releases')
    ON CONFLICT(job) DO UPDATE SET started=now()
    WHERE movie_search.schedule.started::date < current_date RETURNING job`;
  if (daily) await discover({ "primary_release_date.gte": day(7), "primary_release_date.lte": day(0) });
  let regional = [];
  if (total < 10000) {
    const page = claim.batch % 500 + 1;
    regional = await discover({ page, with_origin_country: "IN" });
    await discover({ page });
  }
  const rows = await prisma.$queryRaw`
    SELECT m.id, m.tmdb_id FROM public.movies m
    LEFT JOIN movie_search.plots p ON p.movie_id=m.id
    WHERE trim(m.overview) <> '' AND (p.source IS NULL OR p.source NOT LIKE 'Film: %')
      AND (${total}::int < 10000 OR m.release_date >= ${day(14)})
    ORDER BY (m.tmdb_id = ANY(${regional.slice(0,6)}::int[])) DESC,
      (m.release_date BETWEEN ${day(7)} AND ${day(0)}) DESC NULLS LAST,
      m.popularity DESC NULLS LAST LIMIT 20`;
  let count = 0;
  for (const row of rows) {
    const film = await tmdbFetch("/movie/" + row.tmdb_id, { append_to_response: "keywords,credits" })
      .catch(error => { if (error.status !== 404) throw error; });
    if (!film?.overview) continue;
    const names = items => items?.map(item => item.name).join(", ") ?? "";
    const source = [
      "Film: " + film.title, film.original_title, film.release_date, film.original_language,
      names(film.production_countries), names(film.genres), names(film.keywords?.keywords?.slice(0,16)),
      "Director: " + names(film.credits?.crew?.filter(person => person.job === "Director")),
      "Cast: " + names(film.credits?.cast?.slice(0,5)), film.overview,
    ].filter(Boolean).join("\n");
    const vector = await embed(source);
    await prisma.$executeRaw`INSERT INTO movie_search.plots(movie_id, source, embedding)
      VALUES (${row.id}, ${source}, ${vector}::extensions.vector)
      ON CONFLICT (movie_id) DO UPDATE SET source=excluded.source, embedding=excluded.embedding`;
    count++;
    await pause(4000);
  }
  console.log("Indexed", count, "movies");
}

if (process.argv.includes("--check")) {
  await embed("A detective searches for a missing painting");
  const results = await rank("stolen painting", [{ id: 1, title: "Example", overview: "A detective investigates a stolen painting." }]);
  if (!results.length) throw new Error("No valid ranking");
  console.log("Embedding and ranking succeeded");
} else {
  await indexBatch();
}
