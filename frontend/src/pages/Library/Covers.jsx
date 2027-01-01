import { Link } from "react-router-dom";
import { Clapperboard } from "lucide-react";
import "./playlists.css";

/** Arrange up to four available posters, falling back to an empty film slate. */
export function Collage({ posters = [] }) {
  const images = (posters || []).filter(Boolean).slice(0, 4);
  return (
    <div aria-hidden="true" className={"pl-cover n" + images.length}>
      {images.length ? (
        images.map((src, i) => <img key={i} src={src} alt="" loading="lazy" />)
      ) : (
        <Clapperboard size={42} />
      )}
    </div>
  );
}

/** Open the chosen collection, or its draft when adding from movie details. */
export default function Covers({ lists, add }) {
  return (
    <div className="pl-grid">
      {lists.map((p) => (
        <Link
          key={p.id}
          className="pl-tile"
          to={"/playlist/" + p.id + (add ? "?edit=1&add=" + add : "")}
        >
          <Collage posters={p.posters || [p.poster]} />
          <div>
            <small>{p.mine ? p.visibility : p.creator || "Community pick"}</small>
            <h3>{p.name}</h3>
            <span>
              {p.count} {p.count === 1 ? "film" : "films"}
              {p.saves != null ? " · " + p.saves + " saves" : ""}
            </span>
          </div>
        </Link>
      ))}
    </div>
  );
}
