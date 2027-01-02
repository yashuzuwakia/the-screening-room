import { useEffect, useState } from "react";

// Run the request when its inputs change or the caller asks to reload the same data.
// Ignore an old response if the user changed filters or requested a refresh while it was loading.
export function useAsync(fetcher, revision = 0) {
  const [state, setState] = useState({ fetcher: null, data: null, error: null });

  useEffect(() => {
    const controller = new AbortController();
    fetcher(controller.signal).then(
      (data) => !controller.signal.aborted && setState({ fetcher, revision, data, error: null }),
      (error) => !controller.signal.aborted && setState({ fetcher, revision, data: null, error }),
    );
    // React cancels the old request before starting a new one or leaving this page.
    return () => {
      controller.abort();
    };
  }, [fetcher, revision]);

  const isCurrent = state.fetcher === fetcher && state.revision === revision;
  return {
    data: isCurrent ? state.data : null,
    error: isCurrent ? state.error : null,
    isLoading: !isCurrent,
  };
}
