import { MotionConfig } from "framer-motion";
import { EASE_SMOOTH } from "../constants/motion";
import WatchlistProvider from "../store/WatchlistProvider";
import ProfileProvider from "../store/ProfileProvider";

// Compose shared state above routes so navigation preserves the session.
export default function AppProviders({ children }) {
  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.55, ease: EASE_SMOOTH }}>
      <ProfileProvider>
        <WatchlistProvider>{children}</WatchlistProvider>
      </ProfileProvider>
    </MotionConfig>
  );
}
