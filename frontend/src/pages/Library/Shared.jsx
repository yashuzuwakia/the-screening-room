import { useCallback } from "react";
import { useLocation, Link } from "react-router-dom";
import { useAsync } from "../../hooks/useAsync";
import { apiFetch } from "../../services/apiClient";
import WatchlistButton from "../../components/movie/WatchlistButton";
import "./library.css";

// Render a shared selection from its public link.
export default function Shared() {
  const { hash } = useLocation();
  // Ask the library server to open the list identified by this shared link.
  const load = useCallback(signal => apiFetch("/library/open", {
    method:"POST", auth:false, signal, body:{token:hash.slice(1)}
  }), [hash]);
  const { data, error } = useAsync(load);
  return <main className="container page library">
    <span className="eyebrow">Shared movie list</span>
    <h1>{data?.name || (error ? "List unavailable" : "Loading list…")}</h1>
    {data?.badges?.map(name => <span className="chip chip--neutral" key={name}>{name}</span>)}
    {error && <p role="alert">Check your link. The owner may have revoked it.</p>}
    {data && <div className="film-grid">{data.movies.map(m =>
      <article key={m.id}>
        <Link to={"/movie/"+m.id}>
          {m.posterUrl && <img src={m.posterUrl} alt="" loading="lazy" />}
          <h3>{m.title} {m.year}</h3>
        </Link>
        {m.score != null && <p>Rated {m.score}/10</p>}
        <WatchlistButton movie={m} variant="icon" />
      </article>)}</div>}
  </main>;
}
