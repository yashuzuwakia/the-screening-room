import { useCallback, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Bookmark, Heart, MessageCircle, Share2 } from "lucide-react";
import { useProfile } from "../../hooks/useProfile";
import { useAsync } from "../../hooks/useAsync";
import { useMovieActionLogin } from "../../hooks/useMovieActionLogin";
import { apiFetch } from "../../services/apiClient";
import WatchlistButton from "../../components/movie/WatchlistButton";
import Poster from "../../components/movie/Poster";
import Editor from "./Editor";
import "./Spotlight.css";

const categories = ["Top 10", "News", "Buzz", "Hidden gems", "Opinion", "Behind the scenes"];
// Format article timestamps for display.
const date = value => new Date(value).toLocaleDateString("en-GB", { dateStyle: "medium" });

// Clear private activity and editor state whenever the viewer changes.
export default function Spotlight() {
  const { userId, isHydrating, isAdmin } = useProfile();
  const { id } = useParams();
  if (isHydrating) return <p className="container page">Loading The Spotlight…</p>;
  return <Page key={`${userId}-${id}-${isAdmin}`} id={id} admin={isAdmin} />;
}

// Keep article links independent of feed filters and editor state.
function Page({ id, admin }) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [revision, setRevision] = useState(0);
  // Fetch the selected Spotlight feed.
  const fetchFeed = useCallback(signal => apiFetch("/spotlight", { signal }), []);
  // Load a single article for its route.
  const fetchArticle = useCallback(signal => id && id !== "new"
    ? apiFetch("/spotlight/" + id, { signal }) : Promise.resolve(null), [id]);
  const feed = useAsync(fetchFeed);
  const article = useAsync(fetchArticle, revision);
  const editing = admin && (id === "new" || params.has("edit"));
  const error = id ? article.error : feed.error;
  const loading = id ? article.isLoading : feed.isLoading;
  const rows = feed.data ?? [];
  const current = article.data;
  const related = rows.filter(row => row.published && row.id !== id)
    .sort((a, b) => Number(b.category === current?.content.category) - Number(a.category === current?.content.category));
  return (
    <div className="container page spotlight">
      {id && <Link className="spot-back" to="/spotlight">← The Spotlight</Link>}
      {error ? <p role="alert">{error.message} <button onClick={() => window.location.reload()}>Retry</button></p>
        : loading ? <p role="status">Loading The Spotlight…</p>
        : !id ? <Feed rows={rows} admin={admin} />
        : editing ? <Editor article={current} categories={categories} renderPreview={content => <Story content={content} preview />}
            onSaved={savedId => {
              navigate("/spotlight/" + savedId, { replace: true });
              setRevision(value => value + 1);
            }} />
        : current ? <>
            <Reader item={current} admin={admin} />
            {related.length > 0 && <><h2>More from The Spotlight</h2><Cards rows={related.slice(0, 3)} /></>}
          </> : <p>Article unavailable.</p>}
    </div>
  );
}

// Use the lead film as artwork and a typographic cover when no image is available.
function Cards({ rows, feature }) {
  return <div className={`spot-cards${feature ? " spot-feature" : ""}`}>
    {rows.map(row => <Link className="spot-card" key={row.id} to={"/spotlight/" + row.id}>
      <div className="spot-art">{row.cover || row.poster
        ? <img src={row.cover || row.poster} alt="" loading="lazy" /> : <em>{row.category}</em>}</div>
      <div className="spot-copy">
        <small>{row.published ? date(row.published) : "Draft"} · {row.category}{row.spoilers && " · Spoilers"}</small>
        <h2>{row.title}</h2>
        <p>{row.summary}</p>
        <span>{row.author} · <Heart size={14} /> {row.likes} · <MessageCircle size={14} /> {row.comments}</span>
      </div>
    </Link>)}
  </div>;
}

// Popularity uses visible reactions and comments on recent stories.
function Feed({ rows, admin }) {
  const { isSignedIn } = useProfile();
  const [params, setParams] = useSearchParams();
  const tabs = ["Latest", "Popular", ...categories.filter(category => rows.some(r => r.published && r.category === category))];
  if (isSignedIn) tabs.push("Saved");
  if (admin) tabs.push("Drafts");
  const tab = tabs.includes(params.get("view")) ? params.get("view") : "Latest";
  const published = rows.filter(row => row.published);
  let list = published;
  if (tab === "Drafts") list = rows.filter(row => !row.published);
  if (tab === "Saved") list = published.filter(row => row.saved);
  if (categories.includes(tab)) list = published.filter(row => row.category === tab);
  if (tab === "Popular") list = published.slice(0, 30).sort((a, b) => b.likes + b.comments - a.likes - a.comments);
  return <>
    <header className="spot-line">
      <h1>The Spotlight</h1>
      {admin && <Link className="btn btn--primary" to="/spotlight/new">Write an article</Link>}
    </header>
    <nav aria-label="Spotlight sections" className="spot-tabs">{tabs.map(name =>
      <button key={name} aria-pressed={name === tab} onClick={() => setParams(name === "Latest" ? {} : { view: name })}>{name}</button>)}</nav>
    {list.length ? <Cards rows={list} feature={tab === "Latest"} /> : <p>No articles here yet.</p>}
  </>;
}

// Render author text as plain paragraphs, including in the editor preview.
function Story({ content, preview = false }) {
  const [revealed, setRevealed] = useState(false);
  const { title, category, source, movies, body, spoilers, summary } = content;
  return <article className="spot-story">
    <small>{category === "Buzz" ? "Buzz · Unconfirmed" : category}</small>
    <h1>{title}</h1>
    <p className="spot-summary">{summary}</p>
    {movies[0]?.backdropUrl && <img className="spot-cover" src={movies[0].backdropUrl} alt="" />}
    {spoilers && !revealed ? <button className="btn btn--secondary" onClick={() => setRevealed(true)}>Contains spoilers · Reveal article</button>
      : <>
        {body.split(/\n\s*\n/).map((paragraph, i) => <p key={i}>{paragraph}</p>)}
        {movies.map((movie, index) => <div className="spot-film" key={movie.id}>
          <Link to={"/movie/" + movie.id}><Poster src={movie.posterUrl} title={movie.title} /></Link>
          <div>
            <h3><Link to={"/movie/" + movie.id}>{index + 1}. {movie.title} ({movie.year})</Link></h3>
            <p>{movie.note}</p>
            {!preview && <WatchlistButton movie={movie} />}
          </div>
        </div>)}
        {/^https?:\/\//i.test(source) && <a href={source} target="_blank" rel="noreferrer">Read the source ↗</a>}
      </>}
  </article>;
}

// Finish one action before accepting the next. Use the saved totals so other readers' votes are included.
function Reader({ item, admin }) {
  const [row, setRow] = useState(item);
  const [busy, setBusy] = useState(false);
  const [comment, setComment] = useState("");
  const [notice, setNotice] = useState("");
  const { isSignedIn } = useProfile();
  const login = useMovieActionLogin();
  const base = "/spotlight/" + row.id;
  const poll = row.content.poll;
  // Send the reader's action to the server and tell them whether it was saved.
  async function act(path, method, body) {
    if (!isSignedIn) return login();
    setBusy(true);
    setNotice("");
    try {
      await apiFetch(base + path, { method, body });
      if (method === "POST") setComment("");
      setRow(await apiFetch(base));
    } catch (error) {
      setNotice(error.message);
    } finally {
      setBusy(false);
    }
  }

  // Share the public permalink without editor or navigation query parameters.
  async function share() {
    const url = location.origin + base;
    try {
      if (navigator.share) await navigator.share({ title: row.content.title, url });
      else {
        await navigator.clipboard.writeText(url);
        setNotice("Link copied.");
      }
    } catch (error) {
      if (error.name !== "AbortError") setNotice(url);
    }
  }

  return <div className="spot-reader">
    <div className="spot-line">
      <span>{row.author} · {row.published ? date(row.published) : "Private draft"}</span>
      {admin && <Link className="btn btn--secondary" to="?edit">Edit article</Link>}
    </div>
    <Story content={row.content} />
    {row.published && <>
      <div className="spot-actions">
        <button disabled={busy} aria-pressed={row.liked} onClick={() => act("/reaction", "PUT", { liked: !row.liked })}>
          <Heart size={17} /> {row.liked ? "Liked" : "Like"} · {row.likes}</button>
        <button disabled={busy} aria-pressed={row.saved} onClick={() => act("/reaction", "PUT", { saved: !row.saved })}>
          <Bookmark size={17} /> {row.saved ? "Saved" : "Save"}</button>
        <button onClick={share}><Share2 size={17} /> Share</button>
      </div>
      {poll && <section className="spot-panel">
        <h3>{poll.question}</h3>
        {poll.options.map((option, vote) => <button key={vote} disabled={busy} aria-pressed={row.vote === vote}
          onClick={() => act("/reaction", "PUT", { vote, revision: row.revision })}>
          {option} · {row.votes[vote]} {row.vote === vote && "✓"}</button>)}
      </section>}
      <p role="status">{notice}</p>
      <h2>Comments</h2>
      {isSignedIn ? <form onSubmit={event => { event.preventDefault(); act("/comments", "POST", { body: comment }); }}>
        <textarea aria-label="Comment" placeholder="Join the discussion" value={comment} maxLength={1200}
          disabled={busy} onChange={event => setComment(event.target.value)} />
        <button className="btn btn--secondary" disabled={busy || !comment.trim()}>Post comment</button>
      </form> : <button className="btn btn--secondary" onClick={() => login()}>Sign in to comment</button>}
      {row.comments.map(entry => <div className="spot-comment" key={entry.id}>
        <strong>{entry.author}</strong> · {date(entry.created)}
        <p>{entry.body}</p>
        {entry.removable && <button disabled={busy} onClick={() => {
          if (window.confirm("Remove this comment?")) act("/comments/" + entry.id, "DELETE");
        }}>Remove</button>}
      </div>)}
    </>}
  </div>;
}
