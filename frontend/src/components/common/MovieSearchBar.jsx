import { useEffect, useId, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Search, Star } from "lucide-react";
import { useMovieSuggest } from "../../hooks/useMovies";
import { isSeries } from "../../utils/media";
import { pushRecentMovieSearch } from "../../utils/recentMovieSearches";
import { formatRating } from "../../utils/format";
import "./MovieSearchBar.css";

// Coordinate typed text, recent searches and live suggestions.
export default function MovieSearchBar({
  className = "",
  id: idProp,
  placeholder = "Search movies & series…",
  value: valueProp,
  onChange,
  onSearchSubmit,
  showSuggestions = false,
}) {
  const generatedId = useId();
  const listId = useId();
  const inputId = idProp ?? generatedId;
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const isControlled = valueProp !== undefined;
  const urlValue = !isControlled && location.pathname === "/search" ? searchParams.get("q") ?? "" : null;
  const [previousUrlValue, setPreviousUrlValue] = useState(urlValue);
  const [internalValue, setInternalValue] = useState(urlValue ?? "");
  if (urlValue !== previousUrlValue) {
    setPreviousUrlValue(urlValue);
    if (urlValue !== null) setInternalValue(urlValue);
  }
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const rootRef = useRef(null);
  const value = isControlled ? valueProp : internalValue;

  // Keep edits synchronized with the current search text.
  const setValue = (next) => {
    if (isControlled) onChange?.(next);
    else setInternalValue(next);
  };

  const trimmed = value.trim();
  const suggestEnabled = showSuggestions && trimmed.length >= 2;
  const { data: suggestData, isLoading: suggestLoading } = useMovieSuggest(trimmed, {
    enabled: suggestEnabled && open,
    limit: 8,
  });
  const suggestions = suggestEnabled && open ? (suggestData?.suggestions ?? []) : [];

  useEffect(() => {
    if (!showSuggestions) return undefined;
    // Close suggestions on outside interaction.
    const onDoc = (event) => {
      if (!rootRef.current?.contains(event.target)) {
        setOpen(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [showSuggestions]);

  const suggestionKey = JSON.stringify([trimmed, suggestions.length]);
  const [previousSuggestionKey, setPreviousSuggestionKey] = useState(suggestionKey);
  if (suggestionKey !== previousSuggestionKey) {
    setPreviousSuggestionKey(suggestionKey);
    setActiveIndex(-1);
  }

  // Remember the chosen query for later searches.
  const recordRecent = (q) => {
    if (q.length >= 2) pushRecentMovieSearch(q);
  };

  // Open the results page for a text query.
  const goToSearch = (raw) => {
    const q = raw.trim();
    if (q.length < 2) {
      navigate("/search");
      return;
    }
    navigate(`/search?q=${encodeURIComponent(q)}`);
  };

  // Open a suggested title directly.
  const goToMovie = (id) => {
    setOpen(false);
    navigate(`/movie/${id}`);
  };

  // Identify the highlighted suggestion before navigating.
  const commit = (raw) => {
    const q = raw.trim();
    setOpen(false);
    if (onSearchSubmit) {
      onSearchSubmit(q);
      return;
    }
    recordRecent(q);
    goToSearch(q);
  };

  // Prevent a page reload when confirming a query.
  const onSubmit = (event) => {
    event.preventDefault();
    if (activeIndex >= 0 && suggestions[activeIndex]) {
      goToMovie(suggestions[activeIndex].id);
      return;
    }
    commit(value);
  };

  // Move through suggestions and confirm or dismiss from the keyboard.
  const onKeyDown = (event) => {
    if (event.key === "Escape" && open) {
      setOpen(false);
      setActiveIndex(-1);
      return;
    }
    if (!showSuggestions || !open || !suggestions.length) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((i) => (i + 1) % suggestions.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
    }
  };

  return (
    <div className={`movie-search-wrap${showSuggestions ? " movie-search-wrap--suggest" : ""}`} ref={rootRef}>
      <form className={`movie-search ${className}`.trim()} role="search" onSubmit={onSubmit}>
        <label className="visually-hidden" htmlFor={inputId}>
          Search movies and series
        </label>
        <Search size={18} className="movie-search__icon" aria-hidden />
        <input
          id={inputId}
          type="search"
          name="q"
          className="movie-search__input"
          placeholder={placeholder}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            if (showSuggestions) setOpen(true);
          }}
          onFocus={() => showSuggestions && setOpen(true)}
          onKeyDown={onKeyDown}
          autoComplete="off"
          enterKeyHint="search"
          role="combobox"
          aria-expanded={showSuggestions && open && suggestions.length > 0}
          aria-controls={showSuggestions ? listId : undefined}
          aria-activedescendant={activeIndex >= 0 && suggestions[activeIndex] ? `${listId}-${activeIndex}` : undefined}
          aria-autocomplete="list"
        />
      </form>

      {showSuggestions && open && trimmed.length >= 2 && (
        <div className="movie-search-suggest" role="presentation">
          {suggestLoading && suggestions.length === 0 && (
            <p className="movie-search-suggest__status text-muted">Searching…</p>
          )}
          {!suggestLoading && suggestions.length === 0 && (
            <p className="movie-search-suggest__status text-muted">No quick matches — press Enter for full search.</p>
          )}
          {suggestions.length > 0 && (
            <ul className="movie-search-suggest__list" id={listId} role="listbox">
              {suggestions.map((movie, index) => (
                <li key={movie.id} role="presentation">
                  <button
                    id={`${listId}-${index}`}
                    type="button"
                    role="option"
                    aria-selected={index === activeIndex}
                    className={`movie-search-suggest__item${index === activeIndex ? " is-active" : ""}`}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => goToMovie(movie.id)}
                  >
                    {movie.posterUrl ? (
                      <img src={movie.posterUrl} alt="" className="movie-search-suggest__thumb" loading="lazy" />
                    ) : (
                      <span className="movie-search-suggest__thumb movie-search-suggest__thumb--empty" />
                    )}
                    <span className="movie-search-suggest__body">
                      <span className="movie-search-suggest__title">{movie.title}</span>
                      <span className="movie-search-suggest__meta text-muted">
                        {[isSeries(movie.id) ? "Series" : "Movie", movie.year, movie.rating ? `${formatRating(movie.rating)} TMDB` : null]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                    {movie.rating != null && (
                      <span className="movie-search-suggest__rating">
                        <Star size={12} fill="currentColor" aria-hidden />
                        {formatRating(movie.rating)}
                      </span>
                    )}
                  </button>
                </li>
              ))}
              <li className="movie-search-suggest__footer" role="presentation">
                <Link
                  to={`/search?q=${encodeURIComponent(trimmed)}`}
                  className="movie-search-suggest__all"
                  onClick={() => {
                    recordRecent(trimmed);
                    setOpen(false);
                  }}
                >
                  See all results for “{trimmed}”
                </Link>
              </li>
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
