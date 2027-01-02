import { ListOrdered, RotateCcw } from "lucide-react";
import "./DiscoverCurate.css";

// Expose edit and reset actions for the current country and tab.
export default function DiscoverCurateBar({ enabled, onToggle, busy, hint, onResetDefault, resetBusy }) {
  return <div className="discover-curate-bar">
    <div className="discover-curate-bar__main">
      <strong>{enabled ? "Editing" : "Manage Discover"} · {hint}</strong>
      <div className="discover-curate-bar__actions">
        {enabled && <button className="btn btn--ghost btn--sm" disabled={busy || resetBusy} onClick={onResetDefault}>
          <RotateCcw size={15} /> Reset order
        </button>}
        <button className="btn btn--secondary btn--sm" disabled={(!enabled && busy) || resetBusy}
          onClick={() => onToggle(!enabled)}>
          <ListOrdered size={17} /> {enabled ? "Done" : "Edit list"}
        </button>
      </div>
    </div>
  </div>;
}
