import { useCallback, useEffect, useState } from "react";
import { apiFetch, isApiMode } from "../services/apiClient.js";

// Probe the API without loading user data.
async function pingApi() {
  const data = await apiFetch("/health", { auth: false });
  return Boolean(data.ok);
}

// Expose connection state to components that depend on the API.
export function useApiHealth() {
  const enabled = isApiMode();
  const [state, setState] = useState({ checked: !enabled, ok: !enabled, error: null });

  // Start a fresh probe after a failure.
  const retry = useCallback(async () => {
    if (!enabled) {
      setState({ checked: true, ok: true, error: null });
      return;
    }
    try {
      const ok = await pingApi();
      setState({ checked: true, ok, error: null });
    } catch (err) {
      setState({ checked: true, ok: false, error: err.message ?? "Cannot reach API" });
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;
    const slow = setTimeout(() => {
      if (!cancelled) setState({checked:false, ok:false, slow:true});
    }, 4000);
    pingApi()
      .then((ok) => {
        if (!cancelled) setState({ checked: true, ok, error: null });
      })
      .catch((err) => {
        if (!cancelled) {
          setState({ checked: true, ok: false, error: err.message ?? "Cannot reach API" });
        }
      })
      .finally(() => clearTimeout(slow));
    return () => {
      clearTimeout(slow);
      cancelled = true;
    };
  }, [enabled]);

  return { enabled, ...state, retry };
}
