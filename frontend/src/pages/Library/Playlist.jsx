import { useCallback, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Sparkles, Share2, Bookmark } from "lucide-react";
import { useProfile } from "../../hooks/useProfile";
import { useAsync } from "../../hooks/useAsync";
import { apiFetch } from "../../services/apiClient";
import { getMovieDetails } from "../../services/movieService";
import WatchlistButton from "../../components/movie/WatchlistButton";
import { Collage } from "./Covers";
import PlaylistEditor from "./PlaylistEditor";

const blank = { name: "", description: "", visibility: "private", movies: [] };
const moods = {
  "Any mood": [],
  Lighthearted: [35, 10751, 16],
  "On edge": [53, 27, 9648],
  Adventurous: [12, 28, 878, 14],
  Emotional: [18, 10749],
};
// Load the viewer’s own history only when they open the picker.
const history = (signal) => apiFetch("/seen/history", { signal });
// Guests have no account history to exclude.
const guest = async () => [];

/** Match the viewer’s mood and time budget against unseen films in this list only. */
function Picker({ movies, signed }) {
  const { data, error } = useAsync(signed ? history : guest);
  const [mood, choose] = useState("Any mood");
  const [limit, time] = useState(0);
  const [picked, pick] = useState([]);
  const seen = new Set(data?.map((m) => m.id));
  const available = movies.filter(
    (m) =>
      !seen.has(m.id) &&
      (!limit || (m.runtime && m.runtime <= limit)) &&
      (!moods[mood].length || m.genreIds.some((id) => moods[mood].includes(id))),
  );
  const current = picked.at(-1);
  // Draw without replacement until the viewer resets the round or changes filters.
  function draw() {
    const remaining = available.filter((m) => !picked.includes(m));
    if (!remaining.length) return pick([]);
    pick([...picked, remaining[Math.floor(Math.random() * remaining.length)]]);
  }
  return (
    <div className="pl-panel">
      <h2>What fits tonight?</h2>
      <p>
        {signed
          ? "Films in your watched history are excluded."
          : "Sign in to skip movies you’ve already watched."}
      </p>
      <div className="pl-bar">
        <select
          aria-label="Mood"
          value={mood}
          onChange={(e) => {
            choose(e.target.value);
            pick([]);
          }}
        >
          {Object.keys(moods).map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <select
          aria-label="Maximum runtime"
          value={limit}
          onChange={(e) => {
            time(Number(e.target.value));
            pick([]);
          }}
        >
          <option value="0">Any length</option>
          {[90, 120, 150, 180].map((n) => (
            <option key={n} value={n}>
              Up to {n} min
            </option>
          ))}
        </select>
        {available.length > 0 && data && (
          <button className="btn btn--primary" onClick={draw}>
            {!current
              ? "Pick for me"
              : picked.length === available.length
                ? "Start over"
                : "Another pick"}
          </button>
        )}
      </div>
      <div role="status">
        {error ? (
          "Couldn’t check watch history. Reopen the picker to retry."
        ) : !data ? (
          "Checking history…"
        ) : current ? (
          <Link to={"/movie/" + current.id}>
            <strong>{current.title}</strong> {current.runtime ? current.runtime + " min · " : ""}View
            movie details →
          </Link>
        ) : !available.length ? (
          movies.every((m) => seen.has(m.id)) ? (
            "You’ve seen every film in this playlist."
          ) : (
            "No matching films. Try another mood or length."
          )
        ) : null}
      </div>
    </div>
  );
}

/** Share the preview URL so supported apps can show the public poster collage. */
function Share({ list }) {
  const ref = useRef(null);
  const [message, set] = useState("");
  const url = location.origin + "/p/" + list.id;
  // Leave a selectable link as a fallback when clipboard access is blocked.
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      set("Link copied");
    } catch {
      set("Select the link below to copy it.");
    }
  }
  return (
    <>
      <button onClick={() => ref.current.showModal()}>
        <Share2 size={17} /> Share
      </button>
      <dialog ref={ref} className="pl-panel">
        <h2>Share playlist</h2>
        <p>
          {list.visibility === "public"
            ? "Public previews include your cover and title."
            : "Anyone with this link can view your playlist."}
        </p>
        <input readOnly aria-label="Playlist link" onFocus={(e) => e.target.select()} value={url} />
        <div className="pl-bar">
          <button onClick={copy}>Copy link</button>
          <a target="_blank" rel="noreferrer" href={"https://wa.me/?text=" + encodeURIComponent(url)}>
            WhatsApp
          </a>
          {navigator.share && (
            <button
              onClick={() =>
                navigator.share({ url }).catch((err) => {
                  if (err.name !== "AbortError") set("Try copying the link.");
                })
              }
            >
              More apps
            </button>
          )}
          <button onClick={() => ref.current.close()}>Done</button>
        </div>
        <span role="status">{message}</span>
      </dialog>
    </>
  );
}

/** Render the curator’s ordered picks with controls appropriate to the viewer. */
function Detail({ list, signed }) {
  const navigate = useNavigate();
  const [busy, work] = useState(false);
  const [error, warn] = useState("");
  const [saved, save] = useState(list.saved);
  const [picker, toggle] = useState(false);
  const { movies, mine, id } = list;
  const total = movies.reduce((s, m) => s + (m.runtime || 0), 0);
  const path = "/playlist/" + id;
  // Only owners can delete a list. Other members can toggle their own bookmark.
  async function act(remove) {
    if (!signed) return navigate("/login", { state: { returnTo: path } });
    if (
      remove &&
      !window.confirm("Delete this playlist and disable its shared link? This cannot be undone.")
    )
      return;
    work(true);
    warn("");
    try {
      if (remove) {
        await apiFetch("/playlists/" + id, { method: "DELETE" });
        navigate("/library/playlists", { replace: true });
      } else {
        await apiFetch("/playlists/" + id + "/bookmark", { method: "PUT", body: { saved: !saved } });
        save(!saved);
      }
    } catch (err) {
      warn(err.message);
    } finally {
      work(false);
    }
  }
  return (
    <>
      <div className="pl-hero">
        <Collage posters={movies.map((m) => m.posterUrl)} />
        <div>
          <span className="eyebrow">{list.visibility} playlist</span>
          <h1>{list.name}</h1>
          {list.badges?.map(name => <span className="chip chip--neutral" key={name}>{name}</span>)}
          {list.creator && <strong>By {list.creator}</strong>}{" "}
          {list.stats && <span> · {list.watched} films watched</span>}
          {list.description && <p>{list.description}</p>}
          <small>
            {movies.length} {movies.length === 1 ? "film" : "films"}
            {total && movies.every((m) => m.runtime)
              ? " · " + Math.floor(total / 60) + "h " + (total % 60) + "m"
              : ""}{" "}
            · {list.saves + Number(saved) - Number(list.saved)} saves · Updated{" "}
            {new Date(list.updated).toLocaleDateString()}
          </small>
          <div className="pl-bar">
            {movies.length > 0 && (
              <button
                className="btn btn--primary"
                aria-expanded={picker}
                onClick={() => toggle(!picker)}
              >
                <Sparkles size={18} /> Pick a movie from this playlist
              </button>
            )}
            {mine ? (
              <Link className="btn btn--secondary" to={path + "?edit=1"}>
                Edit playlist
              </Link>
            ) : (
              <button aria-pressed={saved} disabled={busy} onClick={() => act(false)}>
                <Bookmark size={17} />
                {saved ? "Saved" : "Save playlist"}
              </button>
            )}
            {list.visibility !== "private" && <Share list={list} />}
          </div>
          {error && <p role="alert">{error}</p>}
        </div>
      </div>
      {picker && <Picker movies={movies} signed={signed} />}
      {!movies.length && <p>No films yet.{mine ? " Edit this playlist to add your first pick." : ""}</p>}
      {movies.map((m, i) => (
        <article key={m.id} className="pl-film">
          <small>{String(i + 1).padStart(2, "0")}</small>
          <Link to={"/movie/" + m.id}>
            {m.posterUrl && <img src={m.posterUrl} loading="lazy" alt="" />}
            <div>
              <h3>{m.title}</h3>
              <small>
                {[
                  m.year,
                  m.runtime && m.runtime + " min",
                  m.score != null && "Curator rating " + m.score + "/10",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
              {m.note && <p>{m.note}</p>}
            </div>
          </Link>
          <WatchlistButton movie={m} variant="icon" />
        </article>
      ))}
      {mine && (
        <button className="pl-delete" disabled={busy} onClick={() => act(true)}>
          Delete playlist
        </button>
      )}
    </>
  );
}

/** Resolve new, edit and view URLs, including the Add to playlist shortcut. */
export default function Playlist() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const add = Number(params.get("add"));
  const editing = id === "new" || params.has("edit");
  const { isSignedIn, isHydrating, email } = useProfile();
  const [version, update] = useState(0);
  // Wait until the app knows who is signed in before deciding whether this playlist is private to someone else.
  const load = useCallback(
    async (signal) => {
      if (isHydrating) return null;
      const list = id === "new" ? blank : await apiFetch("/playlists/" + id, { signal });
      const extra = editing && add && isSignedIn ? await getMovieDetails(add) : null;
      return { list, extra };
    },
    [id, isHydrating, isSignedIn, editing, add],
  );
  const { data, error } = useAsync(load, email + ":" + version);
  if (editing && !isHydrating && !isSignedIn)
    return <Navigate to="/login" replace state={{ returnTo: location.pathname + location.search }} />;
  return (
    <section className="container page pl" key={id + ":" + email}>
      <Link to={isSignedIn ? "/library/playlists" : "/playlists"}>
        ← {isSignedIn ? "My playlists" : "Public playlists"}
      </Link>
      {error ? (
        <p role="alert">
          {error.status === 404
            ? "Playlist unavailable. It may be private or the link has changed."
            : "Couldn’t load playlist."}{" "}
          <button onClick={() => update((n) => n + 1)}>Retry</button>
        </p>
      ) : !data ? (
        <p role="status">Loading playlist…</p>
      ) : editing && (data.list.mine || id === "new") ? (
        <PlaylistEditor {...data} refresh={() => update((n) => n + 1)} />
      ) : (
        <Detail list={data.list} signed={isSignedIn} />
      )}
    </section>
  );
}
