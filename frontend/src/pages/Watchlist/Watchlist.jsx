import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { Bookmark, CheckSquare, Compass, Square, Trash2, WandSparkles, X } from "lucide-react";
import PageLoader from "../../components/common/PageLoader";
import MovieCard from "../../components/movie/MovieCard";
import EmptyState from "../../components/common/EmptyState";
import { useProfile } from "../../hooks/useProfile";
import { isApiMode } from "../../services/apiClient.js";
import { useWatchlist } from "../../hooks/useWatchlist";
import { formatRuntime } from "../../utils/format";
import "./Watchlist.css";

// Manage saved titles and bulk removal.
export default function Watchlist() {
  const { isSignedIn, isHydrating } = useProfile();
  const { items, removeMany, synced, loadError, reload } = useWatchlist();
  const [manageMode, setManageMode] = useState(false);
  const [selected, setSelected] = useState(() => new Set());
  const [busy, setBusy] = useState(false);

  const [pending, setPending] = useState(null);
  const [error, setError] = useState("");

  if (isHydrating || !synced) return <PageLoader label="Loading your watchlist…" />;
  if (isApiMode() && !isSignedIn) return <Navigate to="/login" state={{returnTo:"/watchlist"}} replace />;

  const totalMinutes = items.reduce((sum, m) => sum + (m.runtime ?? 0), 0);
  const selectedCount = selected.size;
  const allSelected = items.length > 0 && selectedCount === items.length;

  // Clear selection when leaving management mode.
  const exitManage = () => {
    setManageMode(false);
    setSelected(new Set());
  };

  // Toggle one title in the current selection.
  const toggleSelect = (id) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Select the displayed watchlist entries.
  const selectAll = () => {
    if (allSelected) setSelected(new Set());
    else setSelected(new Set(items.map((m) => m.id)));
  };

  // Apply the confirmed removal to selected titles.
  const confirmRemoval = async () => {
    if (!pending || busy) return;
    setBusy(true);
    setError("");
    try {
      await removeMany(pending.ids);
      exitManage();
      setPending(null);
    } catch {
      setError("Removal failed. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  if (loadError) return <div className="container page" role="alert">Could not load your watchlist. <button className="btn btn--secondary" onClick={reload}>Retry</button></div>;

  return (
    <div>
      <header className="watchlist__header" inert={Boolean(pending)}>
        <div>
          <h2 className="watchlist__title">Watchlist</h2>
          {items.length > 0 && (
            <p className="text-muted">
              {items.length} {items.length === 1 ? "movie" : "movies"}
              {totalMinutes > 0 && ` · about ${formatRuntime(totalMinutes)} of viewing`}
            </p>
          )}
        </div>
        {items.length > 0 && (
          <div className="watchlist__actions">
            {!manageMode ? (
              <>
                <button type="button" className="btn btn--secondary btn--sm" onClick={() => setManageMode(true)}>
                  <CheckSquare size={16} /> Select
                </button>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setPending({ids:items.map(m=>m.id), label:"all movies"})} disabled={busy}>
                  <Trash2 size={16} /> Clear all
                </button>
              </>
            ) : (
              <>
                <button type="button" className="btn btn--ghost btn--sm" onClick={exitManage} disabled={busy}>
                  Cancel
                </button>
                <button type="button" className="btn btn--secondary btn--sm" onClick={selectAll} disabled={busy}>
                  {allSelected ? <CheckSquare size={16} /> : <Square size={16} />}
                  {allSelected ? "Deselect all" : "Select all"}
                </button>
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={() => setPending({ids:[...selected], label:selectedCount + " selected"})}
                  disabled={busy || selectedCount === 0}
                >
                  <Trash2 size={16} /> Remove{selectedCount > 0 ? ` (${selectedCount})` : ""}
                </button>
              </>
            )}
          </div>
        )}
      </header>

      {pending && <div ref={node => { if (node && !busy) node.scrollIntoView({block:"center"}); }} className="watchlist-confirm" role="group" aria-label="Confirm removal">
        <span>Remove {pending.label} from your watchlist?</span>
        <button className="btn btn--ghost" disabled={busy} onClick={() => { setPending(null); setError(""); }}>Cancel</button>
        <button className="btn btn--primary" disabled={busy} onClick={confirmRemoval}>{busy ? "Removing…" : "Remove"}</button>
        {error && <p role="alert">{error}</p>}
      </div>}
      {items.length ? (
        <div className="movie-grid movie-grid--large watchlist__grid" inert={Boolean(pending)}>
          {items.map((movie, index) => {
            const isSelected = selected.has(movie.id);
            return (
              <div
                key={movie.id}
                className={`watchlist-item${isSelected ? " is-selected" : ""}${manageMode ? " watchlist-item--manage" : ""}`}
              >
                {manageMode && (
                  <button
                    type="button"
                    className="watchlist-item__select"
                    onClick={() => toggleSelect(movie.id)}
                    aria-pressed={isSelected}
                    aria-label={isSelected ? `Deselect ${movie.title}` : `Select ${movie.title}`}
                  >
                    {isSelected ? <CheckSquare size={20} /> : <Square size={20} />}
                  </button>
                )}
                <MovieCard movie={movie} index={index} hideWatchlist disableNav={manageMode} />
                {!manageMode && (
                  <button
                    type="button"
                    className="watchlist-item__remove"
                    onClick={() => setPending({ids:[movie.id], label:movie.title})}
                    disabled={busy}
                    aria-label={`Remove ${movie.title} from watchlist`}
                    title="Remove from watchlist"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <EmptyState
          icon={Bookmark}
          title="Your watchlist is empty"
          description="Tap the bookmark on any movie to save it here for later."
        >
          <Link to="/find" className="btn btn--primary">
            <WandSparkles size={16} /> Find a movie
          </Link>
          <Link to="/discover" className="btn btn--secondary">
            <Compass size={16} /> Browse
          </Link>
        </EmptyState>
      )}
    </div>
  );
}
