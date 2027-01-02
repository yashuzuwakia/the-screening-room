import { Eye } from "lucide-react";
import { isSeries } from "../../utils/media";

// Keep excluded entries available for restoration even when the catalog is empty.
export default function DiscoverCurateHidden({ rows, disabled, onRestore }) {
  if (!rows.length) return null;
  return <details>
    <summary>Hidden titles ({rows.length})</summary>

    <ul>{rows.map(row => <li key={row.id}>
      <div className="curation-title">{row.title ?? "Title " + row.tmdbId}
        <small>{isSeries(row.tmdbId) ? "Web series" : "Movie"} {row.year}</small>
      </div>
      <button disabled={disabled} onClick={() => onRestore(row.id)}><Eye size={16} /> Restore</button>
    </li>)}</ul>
  </details>;
}
