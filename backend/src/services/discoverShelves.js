import { tmdbFetch } from "../lib/tmdb.js";
import { fromTmdbListItem } from "../utils/movieDto.js";

const minimumVotes = 100;
const dayMs = 86400000;
const requests = new Map();
let cacheDay;

// Share in-flight TMDB requests across visitors, with bounded memory on Render.
function dailyFetch(path, params) {
  const day = Math.floor(Date.now() / dayMs);
  if (day !== cacheDay) {
    requests.clear();
    cacheDay = day;
  }
  if (requests.size >= 256) requests.delete(requests.keys().next().value);
  return tmdbFetch(path, params, requests);
}

// Rank worldwide primary releases before taking the first page of matching films.
export async function getLastYear({ language, genre }) {
  const year = new Date().getUTCFullYear() - 1;
  const { results } = await dailyFetch("/discover/movie", {
    primary_release_year: year,
    "vote_count.gte": minimumVotes,
    sort_by: "vote_average.desc",
    with_original_language: language,
    with_genres: genre,
    include_adult: false,
  });
  const movies = results.filter(movie => movie.poster_path && movie.vote_count >= minimumVotes)
    .map(fromTmdbListItem);
  return { year, minimumVotes, movies };
}

// The primary release can differ from the local cinema date. Verify each event.
async function localRelease(movie, region, start, end) {
  const details = await dailyFetch(`/movie/${movie.id}`, { append_to_response: "release_dates,videos" });
  const country = details.release_dates?.results.find(item => item.iso_3166_1 === region);
  const [date] = (country?.release_dates ?? [])
    .filter(event => event.type === 2 || event.type === 3)
    .map(event => event.release_date?.slice(0, 10))
    .filter(value => value >= start && value <= end)
    .sort();
  if (!date) return null;
  const trailer = details.videos?.results.find(video => video.site === "YouTube" && video.type === "Trailer");
  return {
    ...fromTmdbListItem(movie),
    localDate: date,
    trailerUrl: trailer ? `https://www.youtube.com/watch?v=${encodeURIComponent(trailer.key)}` : null,
  };
}

// Limit enrichment to one popular page and four concurrent lookups per batch.
export async function getComingSoon(region) {
  const now = Date.now();
  const start = new Date(now + dayMs).toISOString().slice(0, 10);
  const end = new Date(now + 90 * dayMs).toISOString().slice(0, 10);
  const { results } = await dailyFetch("/discover/movie", {
    region,
    "release_date.gte": start,
    "release_date.lte": end,
    with_release_type: "2|3",
    sort_by: "popularity.desc",
    include_adult: false,
  });
  const candidates = results.filter(movie => movie.poster_path).slice(0, 12);
  const movies = [];
  for (let i = 0; i < candidates.length; i += 4) {
    const batch = await Promise.allSettled(candidates.slice(i, i + 4)
      .map(movie => localRelease(movie, region, start, end)));
    for (const result of batch) {
      if (result.status === "fulfilled" && result.value) movies.push(result.value);
    }
  }
  return { movies: movies.sort((a, b) => a.localDate.localeCompare(b.localDate)) };
}
