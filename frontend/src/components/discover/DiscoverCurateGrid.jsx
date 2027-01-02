import { useCallback, useState } from "react";
import { EyeOff, GripVertical, Pin, Search, X } from "lucide-react";
import { adminSearchMovies, deleteDiscoverExclusion, listDiscoverExclusions, createDiscoverExclusion, reorderDiscoverPins } from "../../services/adminApi";
import { useAsync } from "../../hooks/useAsync";
import { useMovieSuggest } from "../../hooks/useMovies";
import { discoverCurateSlot } from "../../utils/discoverCurateSlot";
import { isSeries } from "../../utils/media";
import DiscoverCurateHidden from "./DiscoverCurateHidden";
import "./DiscoverCurate.css";

const limit = 20;

// Save basic title details during admin search so the hidden list can display a name instead of just a number.
async function lookupTitles(query, count, signal) {
  const { movies } = await adminSearchMovies(query, undefined, signal);
  return { suggestions: movies.slice(0, count) };
}

// Only explicitly featured titles are pinned. The remaining catalog stays dynamic.
export default function DiscoverCurateGrid({ movies, activeTab, watchRegion, isLoading, onReload }) {
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [drag, setDrag] = useState(null);
  const [over, setOver] = useState(null);
  const [revision, setRevision] = useState(0);
  const slot = discoverCurateSlot(activeTab, watchRegion);
  const featured = movies.filter(movie => movie.pinnedRank > 0);
  const ids = featured.map(movie => movie.id);
  const searching = query.trim().length >= 2;
  const search = useMovieSuggest(query, { lookup: lookupTitles, limit: 40 });
  const results = searching ? search.data?.suggestions ?? [] : movies;
  // Fetch exclusions only for the active list.
  const loadHidden = useCallback(() => listDiscoverExclusions(discoverCurateSlot(activeTab, watchRegion)), [activeTab, watchRegion]);
  const hidden = useAsync(loadHidden, revision);
  const rows = hidden.data?.exclusions.filter(row => row.active) ?? [];
  const available = results.filter(movie => !isSeries(movie.id) && !ids.includes(movie.id) && !rows.some(row => row.tmdbId === movie.id));
  const disabled = busy || isLoading;

  // Keep the last published state on failure. Refresh both lists after a successful write.
  async function save(write, success) {
    if (disabled) return;
    setBusy(true);
    setMessage("");
    try {
      await write();
      setMessage(success);
      setRevision(value => value + 1);
      onReload();
    } catch (error) {
      if (error.status === 409) {
        setRevision(value => value + 1);
        onReload();
      }
      setMessage(error.message || "Could not save changes.");
    } finally {
      setBusy(false);
    }
  }

  // Drag, keyboard and touch all use the same position update.
  function place(movie, position) {
    const next = ids.filter(id => id !== movie.id);
    if (position !== null) next.splice(position, 0, movie.id);
    if (next.length > limit) {
      setMessage("Remove a featured title to make room first.");
      return;
    }
    save(() => reorderDiscoverPins({ ...slot, expected: ids, orderedTmdbIds: next }),
      position === null ? "Removed from featured." : "Featured order saved.");
  }

  // Remove this title from the public list and its pins.
  function hide(movie) {
    save(() => createDiscoverExclusion({ ...slot, tmdbId: movie.id }), "Hidden from this list. Restore it under Hidden titles.");
  }

  // Render rank controls for pins and a feature action for other titles.
  function row(movie, index, pinned) {
    return <li key={movie.id} className={over === movie.id ? "is-target" : ""}
      draggable={!disabled && pinned}
      onDragStart={event => {
        event.dataTransfer.setData("text/plain", String(movie.id));
        setDrag(movie);
      }}
      onDragOver={event => {
        if (!drag || !pinned) return;
        event.preventDefault();
        setOver(movie.id);
      }}
      onDragEnd={() => { setDrag(null); setOver(null); }}
      onDrop={event => {
        event.preventDefault();
        if (drag && pinned && drag.id !== movie.id) place(drag, index);
        setDrag(null);
        setOver(null);
      }}>
      {pinned && <GripVertical size={16} aria-hidden />}
      {movie.posterUrl && <img src={movie.posterUrl} alt="" loading="lazy" draggable={false} />}
      <div className="curation-title">
        <strong>{movie.title}</strong>
        <small>{isSeries(movie.id) ? "Series · hidden from Discover" : "Movie"} · {movie.year || "Year unknown"}</small>
      </div>
      <div className="curation-actions">
        {pinned ? <>
          <select aria-label={`Position for ${movie.title}`} value={index} disabled={disabled}
            onChange={event => place(movie, Number(event.target.value))}>
            {ids.map((id, rank) => <option key={id} value={rank}>#{rank + 1}</option>)}
          </select>
          <button aria-label={`Unpin ${movie.title}`} title="Remove from featured" disabled={disabled}
            onClick={() => place(movie, null)}><X size={17} /> Unpin</button>
        </> : <button disabled={disabled || ids.length >= limit} onClick={() => place(movie, ids.length)}>
          <Pin size={16} /> Feature
        </button>}
        <button disabled={disabled} onClick={() => hide(movie)}><EyeOff size={16} /> Hide</button>
      </div>
    </li>;
  }

  return <section className="curation" aria-label="Edit Discover">
    <p role="status">{busy ? "Saving…" : isLoading ? "Refreshing list…" : message}</p>
    {hidden.error && <p role="alert">{hidden.error.message} <button onClick={() => setRevision(revision + 1)}>Retry</button></p>}
    <DiscoverCurateHidden rows={rows} disabled={disabled}
      onRestore={id => save(() => deleteDiscoverExclusion(id), "Title restored to the catalog.")} />
    <div className="curation-columns">
      <section>
        <h2>Featured <small>{featured.length} / {limit}</small></h2>
        <p>Drag to reorder or choose a position. Changes save automatically.</p>
        {!featured.length && !disabled && <p className="curation-empty">Choose Feature on a movie to place it first.</p>}
        <ol>{featured.map((movie, index) => row(movie, index, true))}</ol>
      </section>
      <section>
        <h2>Catalog</h2>
        <label><Search size={17} /><input type="search" placeholder="Search movies" aria-label="Search movies"
          value={query} onChange={event => setQuery(event.target.value)} /></label>
        {searching && search.error && <p role="alert">{search.error.message}</p>}
        {searching && search.isLoading && <p>Searching…</p>}
        {!disabled && !search.isLoading && !available.length && <p>No more matching titles.</p>}
        <ul>{available.map((movie, index) => row(movie, index, false))}</ul>
      </section>
    </div>
  </section>;
}
