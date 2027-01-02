import { useCallback, useState } from "react";
import { Play } from "lucide-react";
import MovieCard from "../../components/movie/MovieCard";
import DropdownSelect from "../../components/common/DropdownSelect";
import { GENRES } from "../../constants/genres";
import { useAsync } from "../../hooks/useAsync";
import { apiFetch } from "../../services/apiClient";

const languageNames = new Intl.DisplayNames(["en"], { type: "language" });
const languages = [
  { value: "", label: "All languages" },
  ..."ar bn de en es fr hi it ja kn ko ml mr pa pt ta te zh".split(" ")
    .map(value => ({ value, label: languageNames.of(value) }))
    .sort((a, b) => a.label.localeCompare(b.label)),
];
const genres = [
  { value: "", label: "All genres" },
  ...GENRES.map(({ id, name }) => ({ value: String(id), label: name })),
];
const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

// Cancel obsolete requests when a country or filter changes.
function useShelf(path) {
  // Load release and previous-year shelves for the active region.
  const load = useCallback(signal => apiFetch(`/movies/shelves/${path}`, { auth: false, signal }), [path]);
  return useAsync(load);
}

// Keep release dates outside the poster so they remain visible on touch screens.
function ShelfRow({ movies, label }) {
  return (
    <div className="discover-shelf__row" role="group" aria-label={label} tabIndex={0}>
      {movies.map(movie => (
        <div key={movie.id}>
          <MovieCard movie={movie} />
          {movie.localDate && (
            <div className="discover-shelf__release">
              <time dateTime={movie.localDate}>{dateFormat.format(new Date(movie.localDate))}</time>
              {movie.trailerUrl && (
                <a href={movie.trailerUrl} target="_blank" rel="noreferrer" aria-label={`Watch ${movie.title} trailer`}>
                  <Play size={13} /> Trailer
                </a>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

// Preserve the filters when a combination has no results so visitors can reset it.
export default function DiscoverShelves({ region, country }) {
  const [language, setLanguage] = useState("");
  const [genre, setGenre] = useState("");
  const params = new URLSearchParams();
  if (language) params.set("language", language);
  if (genre) params.set("genre", genre);
  const upcoming = useShelf(`upcoming?region=${region}`);
  const best = useShelf(`best?${params}`);
  const bestLabel = "Best of " + (best.data?.year ?? new Date().getUTCFullYear() - 1);
  const releases = upcoming.data?.movies ?? [];
  const ranked = best.data?.movies ?? [];
  if (!releases.length && !ranked.length && !language && !genre) return null;

  return (
    <>
      {(ranked.length > 0 || language || genre) && (
        <section className="discover-shelf">
          <h2>{bestLabel}</h2>
          {best.data && (
            <p className="text-muted">
              {best.data.year} releases worldwide · Ranked by TMDB rating · At least {best.data.minimumVotes} votes
            </p>
          )}
          <div className="discover-shelf__filters">
            <DropdownSelect compact id="best-language" label="Original language" options={languages}
              value={language} onChange={setLanguage} />
            <DropdownSelect compact id="best-genre" label="Genre" options={genres}
              value={genre} onChange={setGenre} />
          </div>
          {ranked.length ? <ShelfRow movies={ranked} label={bestLabel} /> : (
            <p role="status">{best.isLoading ? "Loading movies…" : best.error
              ? "Couldn’t load movies. Try again." : "No matches. Try another language or genre."}</p>
          )}
        </section>
      )}
      {releases.length > 0 && (
        <section className="discover-shelf">
          <h2>Coming Soon</h2>
          <p className="text-muted">In cinemas in {country} over the next 90 days</p>
          <ShelfRow movies={releases} label="Coming Soon" />
        </section>
      )}
    </>
  );
}
