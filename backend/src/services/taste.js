import { prisma } from "../lib/prisma.js";
import { getGenreName, getGenreNames } from "../constants/genres.js";
import { rank } from "./plotSearch.js";

// Aggregate preference signals from previously rated titles.
export function summarize(ratings, saved, sessions, seen) {
  const weights = new Map();
  // Accumulate one contribution to a taste signal.
  const add = (genres, amount) => {
    for (const id of genres) weights.set(id, (weights.get(id) ?? 0) + amount);
  };
  const watched = new Set(seen.map(s => s.tmdbId));
  for (const { movie, score } of ratings) {
    watched.add(movie.tmdbId);
    add(movie.genreIds, (score - 6) / 3);
  }
  for (const { movie } of saved) if (!watched.has(movie.tmdbId)) add(movie.genreIds, 0.25);
  for (const session of sessions) add(session.genres, 0.05);
  const genres = [...weights].filter(([id,w]) => w > 0 && getGenreName(id))
    .sort((a,b) => b[1]-a[1]).slice(0,4).map(([id])=>getGenreName(id));
  return { watched, weights, summary: { genres, watched: watched.size, rated: ratings.length,
    loved: ratings.filter(r => r.score >= 9).length } };
}

// Build the viewer's profile from stored interactions.
export async function loadTaste(userId) {
  const where = {userId};
  const movie = {select:{tmdbId:true, genreIds:true}};
  return summarize(...await Promise.all([
    prisma.rating.findMany({where,select:{movie,score:true}}),
    prisma.watchlistItem.findMany({where,select:{movie}}),
    prisma.recommendationSession.findMany({where,select:{genres:true},orderBy:{createdAt:"desc"},take:10}),
    prisma.userSeenMovie.findMany({where:{userId,source:"watched"},select:{tmdbId:true}}),
  ]));
}

// Raise or lower a title’s match score using the viewer’s past likes and dislikes.
export function adjust(movie, taste, similarity = 0) {
  const ids = movie.genreIds ?? [];
  const affinity = ids.reduce((n,id)=> n + Math.tanh(taste.weights.get(id) ?? 0),0) / Math.max(1,ids.length);
  const score = Math.max(0, Math.min(1, movie.score + 0.09*affinity + 0.06*similarity));
  const genre = getGenreNames(ids).find(name=>taste.summary.genres.includes(name));
  return {...movie, score, match: Math.round(score*100),
    tasteReason: genre && affinity > 0 ? genre + " is among your top genres." : null};
}

const reranks = new Map();
// Share the same pending request for matching searches. Count each new request against the daily limit before contacting Gemini.
async function fastRank(db, query, shortlist) {
  const key = JSON.stringify([query,shortlist.map(m=>m.id)]);
  const existing = reranks.get(key);
  if (existing && existing.until > Date.now()) return existing.request;
  const start = Date.now();
  const request = (async () => {
    const slots = await db.$queryRaw`
      INSERT INTO movie_search.schedule(job,batch)
      VALUES ('taste:' || (now() AT TIME ZONE 'America/Los_Angeles')::date::text,1)
      ON CONFLICT(job) DO UPDATE SET batch=movie_search.schedule.batch+1
      WHERE movie_search.schedule.batch < 60 RETURNING batch`;
    if (!slots.length) return [];
    const picks = await rank(query, shortlist, 9000);
    console.info("[taste] Gemini returned", picks.length, "matches in", Date.now()-start, "ms");
    return picks;
  })().catch(error => {
    console.warn("[taste] Rerank failed", error.code ?? (/^Gemini HTTP \d+$/.test(error.message) ? error.message : error.name));
    reranks.delete(key);
    return [];
  });
  if (reranks.size >= 100) reranks.delete(reranks.keys().next().value);
  reranks.set(key, {request,until:Date.now()+900000});
  return request;
}

// Use the viewer's taste profile to refine recommendations.
export async function personalize(movies, taste, userId, prefs, db = prisma) {
  if (!movies.length || !taste.weights.size) return movies;
  const ids = movies.map(m=>m.id);
  const similarities = new Map();
  if (taste.summary.rated) {
    try {
      const rows = await db.$queryRaw`
        WITH favorites AS (
          SELECT p.embedding FROM public.ratings r JOIN movie_search.plots p ON p.movie_id=r.movie_id
          WHERE r.user_id=${userId} AND r.score >= 7 ORDER BY r.score DESC LIMIT 20
        )
        SELECT m.tmdb_id AS id, max(1-(p.embedding OPERATOR(extensions.<=>) f.embedding)) AS similarity
        FROM public.movies m JOIN movie_search.plots p ON p.movie_id=m.id CROSS JOIN favorites f
        WHERE m.tmdb_id=ANY(${ids}::int[]) GROUP BY m.tmdb_id`;
      for (const row of rows) similarities.set(row.id,row.similarity);
    } catch { console.warn("[taste] Vector lookup unavailable"); }
  }
  const sorted = movies.map(m=>adjust(m,taste,similarities.get(m.id))).sort((a,b)=>b.score-a.score);
  if (!process.env.GEMINI_API_KEY || !taste.summary.rated || !taste.summary.genres.length) return sorted;
  let timer;
  try {
    const picks = await Promise.race([
      fastRank(db, "Mood: "+prefs.mood+". Genres: "+getGenreNames(prefs.genres).join(", ")+
        ". Prefer these genres for ties: "+taste.summary.genres.join(", "),
        sorted.slice(0,6).map(({id,title,overview})=>({id,title,overview:overview?.slice(0,350)}))),
      new Promise(resolve => { timer = setTimeout(()=>resolve(null), 1200); }),
    ]);
    if (picks?.length) {
      console.info("[taste] Applied Gemini ranking");
      const boost = new Map(picks.map((p,i)=>[p.id,(5-i)*0.01]));
      for (const m of sorted) {
        m.score = Math.min(1,m.score + (boost.get(m.id) ?? 0));
        m.match = Math.round(m.score*100);
      }
      sorted.sort((a,b)=>b.score-a.score);
    } else console.info("[taste] Local ranking", picks === null ? "time budget" : "no boost");
  } finally { clearTimeout(timer); }
  return sorted;
}
