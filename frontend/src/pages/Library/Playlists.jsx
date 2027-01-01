import { Link, useSearchParams } from "react-router-dom";
import { apiFetch } from "../../services/apiClient";
import { useAsync } from "../../hooks/useAsync";
import Covers from "./Covers";

// Fetch owned and bookmarked lists together to keep Library to one request.
const load = (signal) => apiFetch("/playlists", { signal });
/** Separate editable lists from bookmarks and support the movie selection flow. */
export default function Playlists() {
  const { data, error } = useAsync(load);
  const [params] = useSearchParams();
  const add = Number(params.get("add"));
  const mine = data?.filter((p) => p.mine);
  const saved = data?.filter((p) => !p.mine);
  return (
    <section className="pl">
      <div className="pl-bar">
        <h2>{add ? "Choose a playlist" : "My playlists"}</h2>
        <Link className="btn btn--primary" to={"/playlist/new" + (add ? "?add=" + add : "")}>
          + Create playlist
        </Link>
      </div>
      {error ? (
        <p role="alert">Couldn’t load playlists. Refresh to try again.</p>
      ) : !data ? (
        <p>Loading playlists…</p>
      ) : (
        <>
          {mine.length ? (
            <Covers lists={mine} add={add} />
          ) : (
            <p>
              Start a collection for your next movie night. Only you can see it until you choose to
              share.
            </p>
          )}
          {!add && (
            <>
              <div className="pl-bar">
                <h2>Saved playlists</h2>
                <Link to="/playlists">Explore public playlists →</Link>
              </div>
              {saved.length ? (
                <Covers lists={saved} />
              ) : (
                <p>Save a friend’s playlist to see their latest picks here.</p>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
