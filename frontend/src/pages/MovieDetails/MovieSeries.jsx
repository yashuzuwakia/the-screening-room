import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { BookmarkPlus, Check } from "lucide-react";
import Poster from "../../components/movie/Poster";
import { useAsync } from "../../hooks/useAsync";
import { useMovieActionLogin } from "../../hooks/useMovieActionLogin";
import { useProfile } from "../../hooks/useProfile";
import { useWatchlist } from "../../hooks/useWatchlist";
import { apiFetch } from "../../services/apiClient";
import "./MovieSeries.css";

// Explicit TMDB IDs keep chronology independent of translated titles.
const timelines = [
  // Skywalker saga, episodes I–IX. https://www.starwars.com/news/skywalker-saga-marathon
  [1893, 1894, 1895, 11, 1891, 1892, 140607, 181808, 181812],
  // Temple of Doom precedes Raiders. https://www.lucasfilm.com/news/history-in-objects-doom-display/
  [87, 85, 89, 217, 335977],
];
const prequels = new Set([87, 1893, 1894, 1895, 62211]);
const spinOffs = new Set([330459, 348350, 211672, 315162, 417859]);

// Show a story order only when the entire reviewed lineup is present.
export default function MovieSeries({ movie, revision }) {
  const { collectionId } = movie;
  // Fetch collection membership and viewing order for this title.
  const fetchSeries = useCallback(signal => apiFetch(`/movies/series/${collectionId}`, { signal }), [collectionId]);
  const { data } = useAsync(fetchSeries, revision);
  const { isSignedIn, isHydrating } = useProfile();
  const requestLogin = useMovieActionLogin();
  const { has, reload, synced, loadError } = useWatchlist();
  const [story, setStory] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const row = useRef(null);
  // Center the current poster without moving the page away from the synopsis.
  useEffect(() => {
    const active = row.current?.querySelector('[aria-current="page"]');
    if (active) row.current.scrollLeft = active.offsetLeft - (row.current.clientWidth - active.offsetWidth) / 2;
  }, [data, story]);
  if (!data || data.movies.length < 2) return null;

  const byId = new Map(data.movies.map(film => [film.id, film]));
  const timeline = timelines.find(ids => ids.length === byId.size && ids.every(id => byId.has(id)));
  const films = story && timeline ? timeline.map(id => byId.get(id)) : data.movies;
  const current = films.findIndex(film => film.id === movie.id);
  const dated = current >= 0 && films.every(film => film.releaseDate);
  const caughtUp = isSignedIn && synced && !loadError && films.every(film => film.watched || has(film.id));
  const name = data.name.replace(/ Collection$/i, "");

  // Refresh from the authoritative watchlist even if the response was interrupted.
  async function save() {
    if (!isSignedIn) return requestLogin("watchlist");
    setSaving(true);
    setMessage("");
    try {
      const { count } = await apiFetch(`/watchlist/series/${collectionId}`, { method: "POST" });
      setMessage(count ? `Added ${count} ${count === 1 ? "film" : "films"} to your watchlist.` : "Nothing new to add.");
    } catch {
      setMessage("Couldn’t confirm the save. Check your watchlist and try again.");
    } finally {
      reload();
      setSaving(false);
    }
  }

  return (
    <section className="details__section series" aria-label="Movie series">
      <div className="series__header">
        <div>
          <h2 className="section-title">Part of {name}</h2>
          <a href={`https://www.themoviedb.org/collection/${collectionId}`} target="_blank" rel="noreferrer">
            View full collection on TMDB ↗
          </a>
        </div>
        <button className="btn btn--secondary" onClick={save}
          disabled={saving || isHydrating || !synced || caughtUp || current < 0}>
          <BookmarkPlus size={17} />
          {saving ? "Saving…" : caughtUp ? "All watched or saved" : "Save entire series"}
        </button>
      </div>
      {message && <p role="status">{message}</p>}
      <div className="series__order">
        {timeline && dated ? (
          ["Release order", "Story timeline"].map((label, index) => (
            <button key={label} aria-pressed={story === Boolean(index)} onClick={() => setStory(Boolean(index))}>
              {label}
            </button>
          ))
        ) : <span>{dated ? "Known films in release order" : "Related films · Collection details incomplete"}</span>}
      </div>
      <ol className="series__films" ref={row}>
        {films.map((film, index) => (
          <li key={film.id}>
            <Link to={`/movie/${film.id}`} aria-current={index === current ? "page" : undefined}>
              <div className="series__poster">
                <Poster src={film.posterUrl} title={film.title} />
                {dated && <span>{index + 1}</span>}
              </div>
              <strong>{film.title}</strong>
              <small>{film.year || "Date unknown"}{prequels.has(film.id) && " · Prequel"}{spinOffs.has(film.id) && " · Spin-off"}</small>
              {index === current && <b>Current film</b>}
              {film.watched && <b><Check size={14} /> Watched</b>}
            </Link>
          </li>
        ))}
      </ol>
      {dated && (
        <nav aria-label="Series navigation">
          {current > 0 && <Link to={`/movie/${films[current - 1].id}`}>← Previous · {films[current - 1].title}</Link>}
          {current < films.length - 1 && <Link to={`/movie/${films[current + 1].id}`}>Next · {films[current + 1].title} →</Link>}
        </nav>
      )}
    </section>
  );
}
