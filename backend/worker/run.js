import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";
import { setTimeout as pause } from "node:timers/promises";
import { readFileSync, writeFileSync, renameSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { createServer } from "node:net";
import { once } from "node:events";

process.chdir(fileURLToPath(new URL(".", import.meta.url)));
dotenv.config({path: ".env.local"});
dotenv.config({path: "../.env"});
const { INDEX_DATABASE_URL: url, INDEX_GEMINI_KEY: apiKey, TMDB_API_KEY } = process.env;
const mode = process.argv[2];
const groups = ["hi","ta","en","hi","te","en","ko","en","ml","en","ja","kn","fr","es","en"];
const stateFile = "progress.local";
const state = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile)) :
  { pages: {}, cursor: 0, pending: [], submitted: 0 };
// Write the pending batch information to disk so a restart can continue without submitting the same titles again.
function save() {
  writeFileSync("next.local", JSON.stringify(state), {flush:true});
  renameSync("next.local", stateFile);
}

// Read catalog details for the offline indexing worker.
async function tmdb(path, params) {
  const query = new URLSearchParams({...params, api_key: TMDB_API_KEY});
  await pause(250);
  const res = await fetch("https://api.themoviedb.org/3/" + path + "?" + query, {signal: AbortSignal.timeout(20000)});
  if (!res.ok) throw Error("TMDB " + res.status);
  return res.json();
}

// Gather unindexed titles from the rotating discovery groups.
async function collect(db, size) {
  const { toDbMovieFields } = await import("../src/utils/movieDto.js");
  while (state.pending.length < size) {
    if (groups.every(lang => state.pages[lang] > 500)) break;
    const lang = groups[state.cursor % groups.length];
    const page = state.pages[lang] || 1;
    if (page > 500) { state.cursor++; continue; }
    const data = await tmdb("discover/movie", {with_original_language:lang, page,
      "primary_release_date.lte":new Date().toISOString().slice(0,10), sort_by:"vote_count.desc"});
    const ids = data.results.filter(m => !m.adult && m.overview).map(m => m.id);
    const existing = await db.$queryRaw`SELECT tmdb_id FROM public.movies m
      JOIN movie_search.plots p ON p.movie_id=m.id WHERE tmdb_id=ANY(${ids}::int[])`;
    for (const id of ids) {
      if (state.pending.length >= size) return;
      if (existing.some(m => m.tmdb_id === id) || state.pending.some(m => m.fields.tmdbId === id)) continue;
      const film = await tmdb("movie/"+id,{append_to_response:"credits,keywords"})
        .catch(e => { if (e.message !== "TMDB 404") throw e; });
      if (!film?.overview || film.adult) continue;
      // Extract readable credit and metadata labels.
      const names = (items=[]) => items.map(x=>x.name).join(", ");
      const source = ["Film: "+film.title, film.original_title, film.release_date, lang,
        names(film.production_countries), names(film.genres), names(film.keywords?.keywords?.slice(0,16)),
        "Director: "+names(film.credits?.crew?.filter(p=>p.job==="Director")),
        "Cast: "+names(film.credits?.cast?.slice(0,5)), film.overview].filter(Boolean).join("\n").slice(0,1500);
      state.pending.push({fields:toDbMovieFields(film), source});
    }
    state.pages[lang] = page >= data.total_pages ? 501 : page+1;
    state.cursor++;
    save();
  }
}

// Submit or import a batch according to the worker command and checkpoint.
async function main() {
  console.log("Local settings", {TMDB:!!TMDB_API_KEY, Supabase:!!url, Gemini:!!apiKey, submitted:state.submitted, job:state.job});
  if (!["pilot","build","check"].includes(mode)) return;
  if (!url || !TMDB_API_KEY || !apiKey) throw Error("Missing worker settings");
  const lock = createServer(socket => socket.destroy()).listen(48176, "127.0.0.1");
  await once(lock, "listening");
  lock.unref();
  const target = createHash("sha256").update(new URL(url).host + new URL(url).username + new URL(url).pathname).digest("hex");
  if (state.target && target !== state.target) throw Error("Database changed");
  state.target = target;
  process.env.DATABASE_URL = url;
  const {prisma:db} = await import("../src/lib/prisma.js");
  const ai = new GoogleGenAI({apiKey, httpOptions:{retryOptions:{attempts:1}}});
  for (;;) {
    const [stats] = await db.$queryRaw`SELECT count(*)::int AS total, pg_database_size(current_database()) AS bytes FROM movie_search.plots`;
    console.log(stats);
    if (mode === "check") return;
    if (stats.bytes >= 420000000n) throw Error("Storage guard reached");
    if (!state.job) {
      if (mode === "build" && !state.pilot) throw Error("Run pilot first");
      if (mode === "pilot" && state.pilot) return;
      const size = Math.min(mode === "pilot" ? 10 : 500, 30000-stats.total, 30000-state.submitted);
      if (size <= 0) return;
      await collect(db,size);
      if (!state.pending.length) return;
      state.pending = state.pending.slice(0,size);
      state.label = "screening-"+Date.now();
      state.job = "unconfirmed";
      state.kind = mode;
      save();
      const job = await ai.batches.createEmbeddings({model:"gemini-embedding-2",
        src:{inlinedRequests:{contents:state.pending.map(m=>m.source), config:{outputDimensionality:768}}},
        config:{displayName:state.label}});
      if (!job.name) throw Error("Missing job ID");
      state.job = job.name;
      save();
    }
    if (state.job === "unconfirmed") {
      console.log("Check Google batch history before retrying",state.label);
      return;
    }
    const job = await ai.batches.get({name:state.job});
    console.log(state.job, job.state);
    if (["JOB_STATE_PENDING","JOB_STATE_RUNNING","JOB_STATE_QUEUED"].includes(job.state)) {
      await pause(60000);
      continue;
    }
    const rows = job.dest?.inlinedEmbedContentResponses ?? job.dest?.inlinedResponses;
    if (job.state !== "JOB_STATE_SUCCEEDED" || rows?.length !== state.pending.length) throw Error("Check batch status");
    for (const [i,row] of rows.entries()) {
      const vector = row.response?.embedding?.values;
      if (vector?.length !== 768 || !vector.every(Number.isFinite)) throw Error("Invalid vector");
      const {fields,source} = state.pending[i];
      const movie = await db.movie.upsert({where:{tmdbId:fields.tmdbId}, create:fields, update:{}});
      await db.$executeRaw`INSERT INTO movie_search.plots(movie_id,source,embedding)
        VALUES (${movie.id},${source},${JSON.stringify(vector)}::extensions.vector) ON CONFLICT(movie_id) DO NOTHING`;
    }
    state.submitted += rows.length;
    state.pending = [];
    state.job = null;
    state.pilot = true;
    save();
    console.log("Imported batch",rows.length);
    if (mode === "pilot" || state.kind === "pilot") return;
  }
}
main().catch(e => {
  console.error("Stopped safely", e.code ?? e.status ?? e.name, e.name === "Error" ? e.message.split("\n")[0].slice(0,100) : "Check credentials and service status.");
  process.exitCode = 1;
});
