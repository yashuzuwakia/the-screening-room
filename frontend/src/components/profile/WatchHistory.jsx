import { useState } from "react";
import { Link } from "react-router-dom";
import { History } from "lucide-react";
import { useAsync } from "../../hooks/useAsync";
import { apiFetch } from "../../services/apiClient";
import { unmarkMovieSeen } from "../../utils/resultsPasses";

// Fetch the viewer's watch history.
const fetchHistory = signal => apiFetch("/seen/history", { signal });

// Show watched titles and actions that affect future picks.
export default function WatchHistory({ revision, refresh }) {
  const { data, error, isLoading } = useAsync(fetchHistory, revision);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(6);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const matches = data?.filter(movie => movie.title.toLowerCase().includes(query.trim().toLowerCase())) ?? [];

  // Allow a watched title to appear in searches again.
  async function restore(id) {
    setBusy(true);
    setFailed(false);
    try {
      await apiFetch("/seen/" + id, { method: "DELETE" });
      unmarkMovieSeen(id);
      refresh();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return <section className="profile__section" aria-labelledby="history-heading">
    <div className="profile__section-head">
      <h2 id="history-heading" className="profile__section-title"><History size={20} /> Watch history</h2>
      {data && <span className="text-muted">{data.length} watched</span>}
    </div>
    {isLoading && <p role="status">Loading watch history…</p>}
    {error && <p role="alert">Couldn’t load watch history. <button className="btn btn--ghost" onClick={refresh}>Retry</button></p>}
    {failed && <p role="alert">Couldn’t update history. Please try again.</p>}
    {data?.length === 0 && <p>Movies you rate or mark as Already watched will appear here.</p>}
    {data?.length > 0 && <>
      <p className="profile__hidden-note text-muted">Movies you rated or marked as watched, newest first. Select a title to see where to watch it.</p>
      <input type="search" className="history-search" placeholder="Search watch history" aria-label="Search watch history"
        value={query} onChange={event => { setQuery(event.target.value); setLimit(6); }} />
      {!matches.length && <p role="status">No matching movies.</p>}
      <ul className="hidden-find-list">
        {matches.slice(0, limit).map(movie => <li key={movie.id} className="hidden-find-list__item">
          <Link to={"/movie/" + movie.id} className="hidden-find-list__link">
            {movie.posterUrl && <img src={movie.posterUrl} alt="" loading="lazy" />}
            <span className="hidden-find-list__title">{movie.title}</span>
          </Link>
          {movie.score != null ? <span className="hidden-find-list__rating">You rated {movie.score}/10</span> :
            <button className="btn btn--ghost btn--sm hidden-find-list__undo" disabled={busy}
              aria-label={"Suggest " + movie.title + " again"} onClick={() => restore(movie.id)}>Suggest again</button>}
        </li>)}
      </ul>
      {matches.length > limit && <button className="btn btn--ghost" onClick={() => setLimit(limit + 20)}>
        Show more ({limit} of {matches.length})
      </button>}
    </>}
  </section>;
}
