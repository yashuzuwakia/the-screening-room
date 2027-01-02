import { embed, rank } from "./services/plotSearch.js";
import { prisma } from "./lib/prisma.js";
import { setTimeout as pause } from "node:timers/promises";
import { tmdbFetch } from "./lib/tmdb.js";
import { toDbMovieFields } from "./utils/movieDto.js";
import { budget, discoveryPage } from "./indexBudget.js";
import { isSeries, seriesTitle, titlePath } from "./utils/media.js";

// Share the existing daily embedding budget between films and series.
async function discover(params, tv = false) {
  const page = await tmdbFetch(tv ? "/discover/tv" : "/discover/movie", params);
  const results = tv ? page.results.map(seriesTitle) : page.results;
  const ids = [];
  for (const movie of results) {
    if (!movie.overview || movie.adult) continue;
    ids.push(movie.id);
    await prisma.movie.upsert({ where: { tmdbId: movie.id }, create: toDbMovieFields(movie), update: {} });
  }
  return ids;
}

// Only one worker can claim the next batch. Other workers exit before calling Gemini.
async function indexBatch() {
  // The dashboard shows when this job started. It can still stop here without adding any titles if today's allowance is gone.
  const [claim] = await prisma.$queryRaw`
    INSERT INTO movie_search.schedule(job) VALUES ('plots')
    ON CONFLICT(job) DO UPDATE SET started=now(), batch=movie_search.schedule.batch+1
    WHERE movie_search.schedule.started < now() - interval '20 minutes' RETURNING batch`;
  if (!claim) return;
  const [{ total, bytes, used }] = await prisma.$queryRaw`
    SELECT count(*)::int AS total, pg_database_size(current_database()) AS bytes,
      coalesce((SELECT batch FROM movie_search.schedule WHERE job =
        'free:' || (now() AT TIME ZONE 'America/Los_Angeles')::date::text),0) AS used
    FROM movie_search.plots`;
  const limit = budget(total, used, bytes);
  if (!limit) return console.log("Paused", total, used, bytes);
  // Format a day offset for TMDB release filters.
  const day = offset => new Date(Date.now() - offset * 86400000).toISOString().slice(0,10);
  const [daily] = await prisma.$queryRaw`
    INSERT INTO movie_search.schedule(job) VALUES ('releases')
    ON CONFLICT(job) DO UPDATE SET started=now()
    WHERE movie_search.schedule.started::date < current_date RETURNING job`;
  if (daily) await discover({ "primary_release_date.gte": day(7), "primary_release_date.lte": day(0) });
  const regional = [];
  for (let i = 0; i < Math.ceil(limit / 16); i++) {
    const [cursor] = await prisma.$queryRaw`
      INSERT INTO movie_search.schedule(job) VALUES ('catalog')
      ON CONFLICT(job) DO UPDATE SET batch=movie_search.schedule.batch+1 RETURNING batch`;
    const params = discoveryPage(cursor.batch);
    const tv = cursor.batch % 3 === 0;
    const dateField = tv ? "first_air_date.lte" : "primary_release_date.lte";
    const ids = await discover({ ...params, sort_by: "vote_count.desc", [dateField]: day(0) }, tv);
    if (params.with_origin_country === "IN") regional.push(...ids);
  }
  const rows = await prisma.$queryRaw`
    SELECT m.id, m.tmdb_id FROM public.movies m
    LEFT JOIN movie_search.plots p ON p.movie_id=m.id
    WHERE trim(m.overview) <> '' AND p.movie_id IS NULL
    ORDER BY (m.tmdb_id = ANY(${regional.slice(0,Math.ceil(limit*0.4))}::int[])) DESC,
      (m.release_date BETWEEN ${day(7)} AND ${day(0)}) DESC NULLS LAST,
      m.popularity DESC NULLS LAST LIMIT ${limit}`;
  let count = 0;
  for (const row of rows) {
    const raw = await tmdbFetch(titlePath(row.tmdb_id), { append_to_response: "keywords,credits" })
      .catch(error => { if (error.status !== 404) throw error; });
    if (!raw?.overview || raw.adult) continue;
    const tv = isSeries(row.tmdb_id);
    const film = tv ? seriesTitle(raw) : raw;
    // Flatten credit or genre objects into searchable text.
    const names = items => items?.map(item => item.name).join(", ") ?? "";
    const source = [
      (tv ? "Series: " : "Film: ") + film.title, film.original_title, film.release_date, film.original_language,
      names(film.production_countries), names(film.genres), names((film.keywords?.keywords ?? film.keywords?.results)?.slice(0,16)),
      "Director: " + names(film.credits?.crew?.filter(person => person.job === "Director")),
      "Cast: " + names(film.credits?.cast?.slice(0,5)), film.overview,
    ].filter(Boolean).join("\n");
    // Reserve before the external call. Failed requests still count toward today's limit.
    const reserved = await prisma.$queryRaw`
      INSERT INTO movie_search.schedule(job,batch)
      VALUES ('free:' || (now() AT TIME ZONE 'America/Los_Angeles')::date::text,1)
      ON CONFLICT(job) DO UPDATE SET batch=movie_search.schedule.batch+1
      WHERE movie_search.schedule.batch < 900 RETURNING batch`;
    if (!reserved.length) break;
    const vector = await embed(source);
    await prisma.$executeRaw`INSERT INTO movie_search.plots(movie_id, source, embedding)
      VALUES (${row.id}, ${source}, ${vector}::extensions.vector)
      ON CONFLICT (movie_id) DO NOTHING`;
    count++;
    await pause(1200);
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
