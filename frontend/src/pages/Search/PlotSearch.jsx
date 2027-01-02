import { useState } from "react";
import { Link } from "react-router-dom";
import { Sparkles, Star } from "lucide-react";
import { apiFetch } from "../../services/apiClient";
import { useProfile } from "../../hooks/useProfile";
import { useMovieDetails } from "../../hooks/useMovies";
import { isSeries } from "../../utils/media";
import Poster from "../../components/movie/Poster";
import WatchlistButton from "../../components/movie/WatchlistButton";

const examples = [
  ["Mind games", "A psychological thriller where the hero can't trust their own memories."],
  ["Feel-good comedy", "A warm comedy about strangers who become unlikely friends."],
  ["Space survival", "An astronaut stranded far from Earth must find a way home."],
  ["Forgotten title", "I remember a train, a snowy landscape and a detective interviewing passengers."],
];

// Show one plot match with its explanation.
function PlotResult({ match }) {
  const { data } = useMovieDetails(match.id);
  const movie = data && String(data.id) === String(match.id) ? data : match;
  const path = `/movie/${match.id}`;
  return (
    <article className="plot-result">
      <Link to={path} className="plot-cover"><Poster src={movie.posterUrl} title={movie.title} /></Link>
      <div className="plot-info">
        <h2><Link to={path}>{movie.title}</Link></h2>
        <div className="plot-meta">
          {isSeries(movie.id) ? "Series" : "Movie"} · {movie.year}
          {movie.rating > 0 && <><Star size={14} fill="currentColor" /> {Number(movie.rating).toFixed(1)}</>}
        </div>
        <p>{match.reason}</p>
        <div className="plot-actions">
          <Link className="btn btn--secondary btn--sm" to={path}>View details</Link>
          <WatchlistButton movie={movie} variant="icon" />
        </div>
      </div>
    </article>
  );
}

// Manage plot description input and match results.
export default function PlotSearch() {
  const { isSignedIn } = useProfile();
  const [query, setQuery] = useState("");
  const [personalize, setPersonalize] = useState(false);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState([]);
  const [message, setMessage] = useState("");

  // Request matches for the submitted description.
  async function submit(event) {
    event.preventDefault();
    if (busy || query.trim().length < 8) return;
    setBusy(true);
    setResults([]);
    setMessage("");
    try {
      const data = await apiFetch("/describe", { method: "POST", body: { query, personalize: isSignedIn && personalize } });
      setResults(data.results);
      if (!data.results.length) setMessage("No close matches. Try a different scene or mood.");
    } catch (error) {
      setMessage(error.status === 429 ? error.message : "AI search is unavailable. Try searching by title.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container search__header plot-page">
      <h1 className="search__title"><Sparkles size={26} /> Describe a movie or series</h1>
      <form className="plot-form" onSubmit={submit}>
        <label htmlFor="plot">What story or mood do you have in mind?</label>
        <textarea id="plot" rows={4} maxLength={500} disabled={busy} value={query}
          onChange={event => setQuery(event.target.value)}
          placeholder="A small-town mystery with a clever twist and no jump scares…" />
        <div className="plot-examples" aria-label="Example descriptions">
          {examples.map(([label, prompt]) => (
            <button className="search__recent-chip" key={label} type="button" disabled={busy}
              onClick={() => { setQuery(prompt); document.getElementById("plot").focus(); }}>{label}</button>
          ))}
        </div>
        {isSignedIn && <label><input type="checkbox" checked={personalize} disabled={busy}
          onChange={event => setPersonalize(event.target.checked)} /> Use my ratings and skip titles I’ve rated</label>}
        <small className="text-muted">Your description goes to Google Gemini. Leave out personal details.</small>
        <button className="btn btn--primary" disabled={busy || query.trim().length < 8}>
          <Sparkles size={17} /> {busy ? "Finding matches…" : "Find matches"}
        </button>
        <p role="status">{message}</p>
      </form>
      {results.length > 0 && <h2 className="eyebrow">Your matches</h2>}
      {results.map(movie => <PlotResult key={movie.id} match={movie} />)}
    </div>
  );
}
