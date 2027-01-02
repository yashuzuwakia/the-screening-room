import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMovieSuggest } from "../../hooks/useMovies";
import { apiFetch } from "../../services/apiClient";

const blank = { title: "", category: "Opinion", summary: "", body: "", movies: [], source: "", spoilers: false, poll: null };

// Search the existing catalog and keep film order under editorial control.
function FilmPicker({ movies, onChange }) {
  const [query, setQuery] = useState("");
  const { data, error } = useMovieSuggest(query, { limit: 5 });
  // Shift a selected title by one position.
  function move(index, offset) {
    const next = [...movies];
    const [film] = next.splice(index, 1);
    next.splice(index + offset, 0, film);
    onChange(next);
  }
  return <section>
    <h3>Featured films</h3>
    <p>The first movie supplies the cover when artwork is available.</p>
    {movies.map((film, i) => <div key={film.id} className="spot-panel">
      <strong>{i + 1}. {film.title} ({film.year})</strong>
      <div className="spot-actions">
        <button disabled={!i} onClick={() => move(i, -1)}>Move up</button>
        <button disabled={i === movies.length - 1} onClick={() => move(i, 1)}>Move down</button>
        <button onClick={() => onChange(movies.filter(m => m.id !== film.id))}>Remove</button>
      </div>
      <textarea aria-label={`Note for ${film.title}`} placeholder="Your take on this film" maxLength={1200}
        value={film.note} onChange={e => onChange(movies.map(m => m.id === film.id ? { ...m, note: e.target.value } : m))} />
    </div>)}
    {movies.length < 20 && <input aria-label="Search movies" placeholder="Search movies to add" value={query} onChange={e => setQuery(e.target.value)} />}
    {error && <p role="alert">{error.message}</p>}
    {data?.suggestions?.map(movie => <button className="btn btn--secondary" key={movie.id}
      disabled={movies.some(m => m.id === movie.id)} onClick={() => {
        onChange([...movies, { ...movie, note: "" }]);
        setQuery("");
      }}>+ {movie.title} ({movie.year})</button>)}
  </section>;
}

// Keep the same article ID on retries and require explicit publication.
export default function Editor({ article, categories, renderPreview, onSaved }) {
  const [id] = useState(() => article?.id ?? crypto.randomUUID());
  const [content, setContent] = useState(article?.content ?? blank);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const poll = content.poll;
  const locked = article?.votes.some(count => count > 0);
  // Merge partial edits into the article draft.
  const update = patch => setContent(current => ({ ...current, ...patch }));

  // Send the draft, publish action or removal request.
  async function save(publish, remove = false) {
    if (remove && !window.confirm("Permanently delete this article and its discussion?")) return;
    if (!remove && !publish && article?.published && !window.confirm("Withdraw this article from public view?")) return;
    setBusy(true);
    setError("");
    try {
      await apiFetch("/spotlight/" + id, {
        method: remove ? "DELETE" : "PUT",
        body: { content, publish, revision: article?.revision ?? 0 },
      });
      if (remove) navigate("/spotlight", { replace: true });
      else onSaved(id);
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
    }
  }

  return <div className="spot-reader">
    <fieldset className="spot-editor" disabled={busy}>
      <div className="spot-line">
        <h2>{article ? "Edit article" : "New article"}</h2>
        <button className="btn btn--secondary" onClick={() => setPreview(!preview)}>{preview ? "Back to editor" : "Preview"}</button>
      </div>
      {preview ? <>
        {renderPreview(content)}
        {poll && <div className="spot-panel"><strong>{poll.question}</strong>{poll.options.map((option, i) => <p key={i}>{option}</p>)}</div>}
      </> : <>
        <label>Headline<input maxLength={150} value={content.title} onChange={e => update({ title: e.target.value })} /></label>
        <label>Category<select value={content.category} onChange={e => update({ category: e.target.value })}>
          {categories.map(category => <option key={category}>{category}</option>)}</select></label>
        <label>Summary<textarea maxLength={300} value={content.summary} onChange={e => update({ summary: e.target.value })} /></label>
        <label>Article<textarea rows={12} maxLength={30000} value={content.body} onChange={e => update({ body: e.target.value })} /></label>
        <label>Source URL {content.category === "Buzz" && "(required for unconfirmed stories)"}
          <input type="url" maxLength={1000} value={content.source} onChange={e => update({ source: e.target.value })} /></label>
        <label><input type="checkbox" checked={content.spoilers} onChange={e => update({ spoilers: e.target.checked })} /> Contains spoilers</label>
        <FilmPicker movies={content.movies} onChange={movies => update({ movies })} />
        <fieldset className="spot-panel" disabled={locked}>
          <label><input type="checkbox" checked={!!poll} onChange={e => update({ poll: e.target.checked ? { question: "", options: ["", ""] } : null })} /> Reader poll</label>
          {locked && <p>Voting has started. The question and choices are locked.</p>}
          {poll && <>
            <input aria-label="Poll question" maxLength={150} placeholder="Question" value={poll.question}
              onChange={e => update({ poll: { ...poll, question: e.target.value } })} />
            {poll.options.map((option, i) => <input key={i} maxLength={80} aria-label={`Choice ${i+1}`} placeholder={`Choice ${i+1}`}
              value={option} onChange={e => update({ poll: { ...poll, options: poll.options.map((v, j) => i === j ? e.target.value : v) } })} />)}
            {poll.options.length < 4 && <button onClick={() => update({ poll: { ...poll, options: [...poll.options, ""] } })}>Add choice</button>}
            {poll.options.length > 2 && <button onClick={() => update({ poll: { ...poll, options: poll.options.slice(0, -1) } })}>Remove last choice</button>}
          </>}
        </fieldset>
      </>}
      {error && <p role="alert">{error}</p>}
      <div className="spot-actions">
        <button disabled={!content.title.trim()} onClick={() => save(true)}>{article?.published ? "Publish changes" : "Publish"}</button>
        <button disabled={!content.title.trim()} onClick={() => save(false)}>{article?.published ? "Unpublish" : "Save draft"}</button>
        {article && <button onClick={() => save(false, true)}>Delete article</button>}
        <Link to={article ? "/spotlight/" + id : "/spotlight"}>Cancel</Link>
      </div>
    </fieldset>
  </div>;
}
