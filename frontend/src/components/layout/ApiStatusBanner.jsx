import { AlertCircle, Info, RefreshCw } from "lucide-react";
import { useApiHealth } from "../../hooks/useApiHealth";
import { isTmdbConfigured } from "../../services/tmdbClient";
import "./ApiStatusBanner.css";

export default function ApiStatusBanner() {
  const { enabled, checked, ok } = useApiHealth();
  const retry = () => window.location.reload();
  const tmdbOk = isTmdbConfigured;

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
        We couldn’t connect to the movie service. You’re seeing sample movies. Reload to reconnect and sign in.
      </p>
      <button type="button" className="btn btn--ghost btn--sm" onClick={retry}>
        <RefreshCw size={14} /> Reload
      </button>
    </div>
  );
}
