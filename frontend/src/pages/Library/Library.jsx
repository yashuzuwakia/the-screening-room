import { Link, Navigate, useParams } from "react-router-dom";
import { useProfile } from "../../hooks/useProfile";
import { isApiMode } from "../../services/apiClient";
import PageLoader from "../../components/common/PageLoader";
import Watchlist from "../Watchlist/Watchlist";
import Watched from "./Watched";
import { Links } from "./Sharing";
import "./library.css";

export default function Library() {
  const { tab = "" } = useParams();
  const { isSignedIn, isHydrating, email } = useProfile();
  if (isHydrating) return <PageLoader label="Loading library…" />;
  if (isApiMode() && !isSignedIn) return <Navigate to="/login" replace state={{returnTo: "/library" + (tab ? "/" + tab : "")}} />;
  return <div className="container page library" key={email}>
    <h1>Library</h1>
    <nav aria-label="Library">
      {[["","Watchlist"],["watched","Watched"],["links","Shared links"]].map(([path,label]) =>
        <Link key={path} aria-current={tab === path ? "page" : undefined} to={path ? "/library/"+path : "/library"}>{label}</Link>)}
    </nav>
    {tab === "watched" ? <Watched /> : tab === "links" ? <Links /> : <Watchlist />}
  </div>;
}
