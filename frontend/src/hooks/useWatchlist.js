import { useContext } from "react";
import { WatchlistContext } from "../store/watchlistContext";

// Read saved-title state inside the watchlist provider.
export function useWatchlist() {
  const context = useContext(WatchlistContext);
  if (!context) throw new Error("useWatchlist must be used inside <WatchlistProvider>");
  return context;
}
