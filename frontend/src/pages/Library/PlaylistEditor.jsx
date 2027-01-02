import { useCallback, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowUp, ArrowDown, X, Plus, Check } from "lucide-react";
import { apiFetch } from "../../services/apiClient";
import { searchMovies } from "../../services/movieService";
import { useWatchlist } from "../../hooks/useWatchlist";
import { useAsync } from "../../hooks/useAsync";

/** Offer movie search, watchlist and history as sources without duplicating picks. */
function Sources({ movies, append }) {
  const [mode, setMode] = useState("Search");
  const [query, setQuery] = useState("");
  const { items } = useWatchlist();
  // Wait for a pause in typing before searching. Discard results that belong to an earlier query.
  const load = useCallback(
    async (signal) => {
      if (mode === "Watched") return apiFetch("/seen/history", { signal });
      if (mode === "Watchlist") return items;
      if (query.trim().length < 2) return [];
      await new Promise((resolve) => setTimeout(resolve, 350));
      if (signal.aborted) return [];
      return (await searchMovies(query, { signal })).movies;
    },
    [mode, items, query],
  );
  const { data, error } = useAsync(load);
  return (
    <section className="pl-panel">
      <h2>Add films</h2>
      <div className="pl-bar">
        {["Search", "Watchlist", "Watched"].map((m) => (
          <button type="button" key={m} aria-pressed={m === mode} onClick={() => setMode(m)}>
            {m}
          </button>
        ))}
      </div>
      {mode === "Search" && (
        <input
          type="search"
          placeholder="Search by movie title"
          aria-label="Search by movie title"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      <div className="pl-options">
        {error ? (
          <p role="alert">Couldn’t load films. Try again.</p>
        ) : !data ? (
          <p>Loading…</p>
        ) : data.length ? (
          data.map((m) => {
            const added = movies.some((x) => x.id === m.id);
            return (
              <button
                type="button"
                key={m.id}
                disabled={added || movies.length >= 100}
                onClick={() => append(m)}
              >
                {m.posterUrl && <img src={m.posterUrl} alt="" loading="lazy" />}
                <span>
                  {m.title} {m.year}
                </span>
                {added ? <Check /> : <Plus />}
              </button>
            );
          })
        ) : mode !== "Search" || query.trim().length >= 2 ? (
          <p>No movies found.</p>
        ) : null}
      </div>
    </section>
  );
}

/** Keep all edits in a local draft until the owner explicitly saves. */
export default function PlaylistEditor({ list, extra, refresh }) {
  const navigate = useNavigate();
  const [draft, set] = useState(() => ({
    ...list,
    movies: extra && !list.movies.some((m) => m.id === extra.id) ? [...list.movies, extra] : list.movies,
  }));
  const [busy, working] = useState(false);
  const [error, warn] = useState("");
  const { movies, visibility } = draft;
  // Preserve unrelated fields when an individual control changes.
  const patch = (values) => set((d) => ({ ...d, ...values }));
  // Move the entire entry so its note stays attached to the film.
  function move(i, j) {
    const next = [...movies];
    next.splice(j, 0, ...next.splice(i, 1));
    patch({ movies: next });
  }
  const rotates = list.visibility !== "private" && (draft.revoke || list.visibility !== visibility);
  // Send only movie IDs and the author's notes. The server supplies titles and posters so edited requests cannot replace them.
  async function save(e) {
    e.preventDefault();
    working(true);
    warn("");
    try {
      const { id } = await apiFetch("/playlists" + (list.id ? "/" + list.id : ""), {
        method: list.id ? "PUT" : "POST",
        body: { ...draft, movies: movies.map(({ id, note }) => ({ id, note })) },
      });
      navigate("/playlist/" + id, { replace: true });
      refresh();
    } catch (err) {
      warn(err.message);
      working(false);
    }
  }
  return (
    <form onSubmit={save}>
      <div className="pl-bar">
        <h1>{list.id ? "Edit playlist" : "Create playlist"}</h1>
      </div>
      <fieldset disabled={busy} className="pl-layout">
        <div>
          <label>
            Playlist name
            <input
              required
              maxLength={80}
              value={draft.name}
              onChange={(e) => patch({ name: e.target.value })}
              placeholder="Rainy Sunday favourites"
            />
          </label>
          <label>
            Description (optional)
            <textarea
              maxLength={400}
              value={draft.description}
              placeholder="What ties these films together?"
              onChange={(e) => patch({ description: e.target.value })}
            />
          </label>
          <label>
            Visibility
            <select value={visibility} onChange={(e) => patch({ visibility: e.target.value })}>
              <option value="private">Private · Only me</option>
              <option value="unlisted">Unlisted · Anyone with the link</option>
              <option value="public">Public · Listed in Discover</option>
            </select>
          </label>
          <details open={visibility !== "private"}>
            <summary>Curator details</summary>
            {[
              ["identity", "Show my profile name"],
              ["ratings", "Show my ratings"],
              ["stats", "Show my watched count"],
            ].map(([k, label]) => (
              <label key={k}>
                <input
                  type="checkbox"
                  checked={!!draft[k]}
                  onChange={(e) => patch({ [k]: e.target.checked })}
                />{" "}
                {label}
              </label>
            ))}
            <small>Ratings and profile details are captured when you save.</small>
          </details>
          {list.visibility !== "private" && (
            <label>
              <input
                type="checkbox"
                checked={!!draft.revoke}
                onChange={(e) => patch({ revoke: e.target.checked })}
              />{" "}
              Replace sharing link
            </label>
          )}
          {rotates && (
            <p role="alert">Saving disables the previous link and removes existing bookmarks.</p>
          )}
        </div>
        <Sources movies={movies} append={(m) => patch({ movies: [...movies, m] })} />
      </fieldset>
      <h2>Running order · {movies.length}/100</h2>
      <p>First four posters form your cover. Add a spoiler-free note to each film.</p>
      {movies.map((m, i) => (
        <div className="pl-edit" key={m.id}>
          <div className="pl-bar">
            <strong>
              {i + 1}. {m.title}
            </strong>
            <button
              type="button"
              aria-label={"Move " + m.title + " up"}
              disabled={busy || !i}
              onClick={() => move(i, i - 1)}
            >
              <ArrowUp />
            </button>
            <button
              type="button"
              aria-label={"Move " + m.title + " down"}
              disabled={busy || i === movies.length - 1}
              onClick={() => move(i, i + 1)}
            >
              <ArrowDown />
            </button>
            <button
              type="button"
              aria-label={"Remove " + m.title}
              disabled={busy}
              onClick={() => patch({ movies: movies.filter((x) => x.id !== m.id) })}
            >
              <X />
            </button>
          </div>
          <input
            disabled={busy}
            aria-label={"Note for " + m.title}
            maxLength={240}
            placeholder="Why this film?"
            value={m.note || ""}
            onChange={(e) =>
              patch({ movies: movies.map((x) => (x === m ? { ...m, note: e.target.value } : x)) })
            }
          />
        </div>
      ))}
      <div className="pl-footer">
        {error && <span role="alert">{error}</span>}
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            navigate(list.id ? "/playlist/" + list.id : "/library/playlists", { replace: true })
          }
        >
          Cancel
        </button>
        <button
          className="btn btn--primary"
          disabled={busy || !draft.name.trim() || movies.length > 100}
        >
          {busy ? "Saving…" : "Save playlist"}
        </button>
      </div>
    </form>
  );
}
