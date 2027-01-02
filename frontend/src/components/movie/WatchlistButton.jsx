import { useRef, useState } from "react";
import { useMovieActionLogin } from "../../hooks/useMovieActionLogin";
import { useProfile } from "../../hooks/useProfile";
import { isApiMode } from "../../services/apiClient.js";
import { Bookmark, BookmarkCheck } from "lucide-react";
import { useWatchlist } from "../../hooks/useWatchlist";
import "./movie.css";

// Reflect whether the current title is saved.
export default function WatchlistButton({ movie, variant = "full", className = "" }) {
  const { has, toggle, synced } = useWatchlist();
  const { isSignedIn, isHydrating } = useProfile();
  const requestLogin = useMovieActionLogin();
  const pendingRef = useRef(false);
  const [pending, setPending] = useState(null);
  const [error, setError] = useState("");
  const saved = pending ?? has(movie.id);
  // Handle sign-in and update the watchlist selection.
  const handleToggle = async () => {
    if (isApiMode() && !isSignedIn) return requestLogin("watchlist");
    if (pendingRef.current || !synced) return;
    pendingRef.current = true;
    setPending(!saved);
    setError("");
    try {
      await toggle(movie);
    } catch (failure) {
      setError(failure.message || "Could not update your watchlist.");
    } finally {
      pendingRef.current = false;
      setPending(null);
    }
  };
  const disabled = isHydrating || pending !== null || !synced;
  const Icon = saved ? BookmarkCheck : Bookmark;
  const label = saved ? "Saved to watchlist" : "Add to watchlist";

  if (variant === "icon") {
    return (
      <button
        type="button"
        className={`watchlist-icon-btn${saved ? " is-saved" : ""} ${className}`}
        onClick={handleToggle}
        disabled={disabled}
        aria-busy={pending !== null}
        aria-pressed={saved}
        aria-label={saved ? `Remove ${movie.title} from watchlist` : `Add ${movie.title} to watchlist`}
        title={error || label}
      >
        <Icon size={18} />
        {error && <span className="sr-only" role="status">{error}</span>}
      </button>
    );
  }

  return (
    <button
      type="button"
      className={`btn btn--secondary btn--lg${saved ? " is-active" : ""} ${className}`}
      onClick={handleToggle}
      disabled={disabled}
      aria-busy={pending !== null}
      aria-pressed={saved}
    >
      <Icon size={20} />
      <span>{error ? "Try again" : saved ? "Saved" : "Save to watchlist"}</span>
      {error && <span className="sr-only" role="status">{error}</span>}
    </button>
  );
}
