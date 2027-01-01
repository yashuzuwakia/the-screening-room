import { writeFile } from "node:fs/promises";

// Only public, unauthenticated feeds. Keep the last snapshot if Render is asleep.
await Promise.all(["global","IN","US"].map(async region => {
  try {
    const query = region === "global" ? "scope=global" : "region="+region;
    const response = await fetch("https://the-screening-room-api.onrender.com/api/movies/trending?"+query,
      {signal:AbortSignal.timeout(8000)});
    if (!response.ok) throw Error(String(response.status));
    const {movies} = await response.json();
    if (!movies?.length || !movies.every(m=>Number.isInteger(m.id) && m.title)) throw Error("empty feed");
    await writeFile(new URL("../public/picks-"+region+".json",import.meta.url),
      JSON.stringify(movies));
    console.log(region, movies.length, "public picks");
  } catch (error) {
    console.warn("Keeping bundled picks for",region,error.message);
  }
}));
