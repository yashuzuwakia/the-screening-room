import { useAsync } from "../../hooks/useAsync";
import { apiFetch } from "../../services/apiClient";

// Fetch the viewer's private preference summary.
const fetchTaste = signal => apiFetch("/recommendations/taste", { signal });

// Display taste signals derived from viewing activity.
export default function MovieTaste() {
  const { data, error } = useAsync(fetchTaste);
  return <section className="profile__section" aria-labelledby="taste-title">
    <h2 className="profile__section-title" id="taste-title">Your movie taste</h2>
    {data ? <>
      <p>{data.watched} watched · {data.rated} rated · {data.loved} loved</p>
      <div style={{display:"flex", flexWrap:"wrap", gap:"0.5rem", marginBlock:"0.75rem"}}>
        {data.genres.map(name => <span className="chip chip--neutral" key={name}>{name}</span>)}
      </div>
      <p className="text-muted">{data.genres.length
        ? "Top genres from your ratings, watchlist and recent picks. Your current mood comes first."
        : "Rate movies or save a few to start discovering your favorite genres."}</p>
    </> : <p role="status">{error ? "Movie taste is temporarily unavailable." : "Loading your taste…"}</p>}
  </section>;
}
