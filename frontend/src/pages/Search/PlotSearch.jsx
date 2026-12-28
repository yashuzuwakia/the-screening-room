import { useState } from "react";
import { Link } from "react-router-dom";
import { apiFetch, getAuthToken } from "../../services/apiClient";

export default function PlotSearch() {
  const [query, setQuery] = useState("");
  const [personalize, setPersonalize] = useState(false);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState([]);
  const [message, setMessage] = useState("");

  async function submit(event) {
    event.preventDefault();
    if (busy || query.trim().length < 8) return;
    setBusy(true);
    setResults([]);
    setMessage("");
    try {
      const data = await apiFetch("/describe", { method: "POST", body: { query, personalize } });
      setResults(data.results);
      if (!data.results.length) setMessage("No close matches. Try a different scene or mood.");
    } catch (error) {
      setMessage(error.status === 429 ? error.message : "AI search is unavailable. Try searching by title.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container search__header">
      <h1 className="search__title">Describe a movie</h1>
      <form className="plot-form" onSubmit={submit}>
        <label htmlFor="plot">What story or mood do you have in mind?</label>
        <textarea id="plot" rows={4} maxLength={500} disabled={busy} value={query}
          onChange={event => setQuery(event.target.value)}
          placeholder="A small-town mystery with a clever twist and no jump scares…" />
        {getAuthToken() && <label><input type="checkbox" checked={personalize} disabled={busy}
          onChange={event => setPersonalize(event.target.checked)} /> Use my ratings and skip movies I’ve rated</label>}
        <small className="text-muted">Your description goes to Google Gemini. Leave out personal details.</small>
        <button className="btn btn--primary" disabled={busy || query.trim().length < 8}>
          {busy ? "Finding matches…" : "Find movies"}
        </button>
        <p role="status">{message}</p>
      </form>
      {results.map(movie => (
        <article className="plot-result" key={movie.id}>
          <h2><Link to={`/movie/${movie.id}`}>{movie.title}</Link></h2>
          <p>{movie.reason}</p>
          <Link className="btn btn--ghost" to={`/movie/${movie.id}`}>View movie details</Link>
        </article>
      ))}
    </div>
  );
}
