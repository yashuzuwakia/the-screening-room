import { Link, Navigate, useParams } from "react-router-dom";
import { useProfile } from "../../hooks/useProfile";
import { isApiMode } from "../../services/apiClient";
import PageLoader from "../../components/common/PageLoader";
import Watchlist from "../Watchlist/Watchlist";
import Watched from "./Watched";
import { Links } from "./Sharing";
import Playlists from "./Playlists";
import { useLocation } from "react-router-dom";
import "./library.css";

// Switch between the viewer's library collections.
export default function Library() {
  const { tab = "" } = useParams();
  const { pathname, search } = useLocation();
  const { isSignedIn, isHydrating, email } = useProfile();
  if (isHydrating) return <PageLoader label="Loading library…" />;
  if (isApiMode() && !isSignedIn) return <Navigate to="/login" replace state={{returnTo: pathname + search}} />;
  return <div className="container page library" key={email}>
    <h1>Library</h1>
    <nav aria-label="Library">
      {[["","Watchlist"],["watched","Watched"],["playlists","Playlists"],["links","Shared links"]].map(([path,label]) =>
        <Link key={path} aria-current={tab === path ? "page" : undefined} to={path ? "/library/"+path : "/library"}>{label}</Link>)}
    </nav>
    {tab === "playlists" ? <Playlists /> : tab === "watched" ? <Watched /> : tab === "links" ? <Links /> : <Watchlist />}
  </div>;
}
