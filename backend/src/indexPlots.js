import { embed, rank } from "./services/plotSearch.js";
import { prisma } from "./lib/prisma.js";
import { setTimeout as pause } from "node:timers/promises";

if (process.argv.includes("--check")) {
  await embed("A detective searches for a missing painting");
  const results = await rank("stolen painting", [{ id: 1, title: "Example", overview: "A detective investigates a stolen painting." }]);
  if (!results.length) throw new Error("No valid ranking");
  console.log("Embedding and ranking succeeded");
} else {
  const rows = await prisma.$queryRaw`
    SELECT m.id, m.title || E'\\n' || m.overview AS source
    FROM public.movies m LEFT JOIN movie_search.plots p ON p.movie_id = m.id
    WHERE trim(m.overview) <> '' AND p.source IS DISTINCT FROM (m.title || E'\\n' || m.overview)
    ORDER BY m.popularity DESC NULLS LAST LIMIT 100`;
  for (const row of rows) {
    const vector = await embed(row.source);
    await prisma.$executeRaw`INSERT INTO movie_search.plots VALUES (${row.id}, ${row.source}, ${vector}::extensions.vector)
      ON CONFLICT (movie_id) DO UPDATE SET source=excluded.source, embedding=excluded.embedding`;
    await pause(800);
  }
  console.log("Indexed", rows.length, "movies");
}
