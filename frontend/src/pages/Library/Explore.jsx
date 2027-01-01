import { apiFetch } from "../../services/apiClient";
import { useAsync } from "../../hooks/useAsync";
import Covers from "./Covers";
// The public directory never requires a session.
const load = (signal) => apiFetch("/playlists/public", { auth: false, signal });
/** Show recently updated public collections without exposing unlisted links. */
export default function Explore() {
  const { data, error } = useAsync(load);
  return (
    <section className="container page pl">
      <span className="eyebrow">From the community</span>
      <h1>Public playlists</h1>
      {data?.length ? (
        <Covers lists={data} />
      ) : (
        <p>
          {error
            ? "Couldn’t load playlists."
            : data
              ? "No public collections yet."
              : "Loading playlists…"}
        </p>
      )}
    </section>
  );
}
