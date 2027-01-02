import { AlertCircle, Info, RefreshCw } from "lucide-react";
import { useApiHealth } from "../../hooks/useApiHealth";
import { isTmdbConfigured } from "../../services/tmdbClient";
import "./ApiStatusBanner.css";

// Explain API availability and expose a retry action.
export default function ApiStatusBanner() {
  const { enabled, checked, ok, slow } = useApiHealth();
  // Run a new connectivity check on request.
  const retry = () => window.location.reload();
  const tmdbOk = isTmdbConfigured;

  if (slow) return <div className="api-status api-status--info" role="status">
    <Info size={18} aria-hidden="true" />
    <p>Connecting to the movie service. You can browse saved picks while sign-in and live results load.</p>
  </div>;

  if (!enabled || !checked || ok) return null;

  if (tmdbOk) {
    return (
      <div className="api-status api-status--info" role="status">
        <Info size={18} aria-hidden="true" />
        <p>
          Movie browsing is available. Sign-in and saved movies are temporarily unavailable.
        </p>
        <button type="button" className="btn btn--ghost btn--sm" onClick={retry}>
          <RefreshCw size={14} /> Reload
        </button>
      </div>
    );
  }

  return (
    <div className="api-status" role="status">
      <AlertCircle size={18} aria-hidden="true" />
      <p>
        We couldn’t connect to the movie service. Live updates are paused. Reload to reconnect and sign in.
      </p>
      <button type="button" className="btn btn--ghost btn--sm" onClick={retry}>
        <RefreshCw size={14} /> Reload
      </button>
    </div>
  );
}
