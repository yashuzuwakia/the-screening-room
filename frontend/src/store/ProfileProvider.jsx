import { useEffect, useState } from "react";
import { ProfileContext } from "./profileContext";
import { useLocalStorage } from "../hooks/useLocalStorage";
import {
  fetchMe,
  loginUser,
  loginWithGoogle,
  logoutUser,
  registerUser,
  updateUserProfile,
  updateUserWatchRegion,
} from "../services/authApi.js";
import { getAuthToken, isApiMode } from "../services/apiClient.js";
import { DEFAULT_WATCH_REGION, getRegion, isValidRegion } from "../constants/regions.js";

const STORAGE_KEY = "moviematch:profile";
const MAX_RECENT_SEARCHES = 5;
const EMPTY_PROFILE = {
  name: "",
  email: "",
  avatarUrl: null,
  userId: null,
  googleLinked: false,
  hasPassword: false,
  role: "user",
  createdAt: null,
  recentSearches: [],
  watchRegion: DEFAULT_WATCH_REGION,
  /** Remember a manual country selection so a slower profile request cannot overwrite it. */
  watchRegionTouched: false,
};

// Coordinate local profile data with signed-in account state.
export default function ProfileProvider({ children }) {
  const [profile, setProfile] = useLocalStorage(STORAGE_KEY, EMPTY_PROFILE);
  const [initialToken] = useState(() => isApiMode() && getAuthToken());
  const apiAuth = Boolean(initialToken);
  const [hydrating, setHydrating] = useState(apiAuth);

  useEffect(() => {
    if (!apiAuth) return;

    let cancelled = false;
    fetchMe()
      .then((user) => {
        if (cancelled || getAuthToken() !== initialToken) return;
        setProfile((current) => {
          const serverRegion = isValidRegion(user.watchRegion) ? user.watchRegion.toUpperCase() : null;
          const keepLocal = current.watchRegionTouched && isValidRegion(current.watchRegion);
          return {
            ...current,
            name: user.displayName,
            email: user.email,
            avatarUrl: user.avatarUrl ?? null,
            userId: user.id,
            googleLinked: Boolean(user.googleLinked),
            hasPassword: user.hasPassword ?? true,
            role: user.role ?? "user",
            createdAt: user.createdAt ?? current.createdAt,
            watchRegion: keepLocal ? current.watchRegion.toUpperCase() : serverRegion ?? current.watchRegion,
          };
        });
      })
      .catch(error => {
        if (!cancelled && getAuthToken() === initialToken && error.status === 401) {
          logoutUser();
          setProfile(EMPTY_PROFILE);
        }
      })
      .finally(() => {
        if (!cancelled) setHydrating(false);
      });

    return () => {
      cancelled = true;
    };
  }, [apiAuth, initialToken, setProfile]);

  // Initialize a browser-only profile.
  const signInLocal = (name, watchRegion = DEFAULT_WATCH_REGION) => {
    const next = isValidRegion(watchRegion) ? watchRegion.toUpperCase() : DEFAULT_WATCH_REGION;
    setProfile((current) => ({ ...current, name: name.trim(), watchRegion: next }));
  };

  // Update the profile after the server confirms sign-in.
  const signInWithApi = async (credentials, mode) => {
    if (mode === "register") return registerUser(credentials);
    const result = mode === "google" ? await loginWithGoogle(credentials) : await loginUser(credentials);
    if (!result.user) return result;
    const { user } = result;
    setHydrating(false);
    setProfile((current) => ({
      ...current,
      name: user.displayName,
      email: user.email,
      avatarUrl: user.avatarUrl ?? null,
      userId: user.id,
      googleLinked: Boolean(user.googleLinked),
      hasPassword: user.hasPassword ?? true,
      role: user.role ?? "user",
      createdAt: user.createdAt ?? null,
      watchRegion: isValidRegion(user.watchRegion) ? user.watchRegion.toUpperCase() : current.watchRegion,
      watchRegionTouched: false,
    }));
    return result;
  };

  // Clear active account state when leaving a session.
  const signOut = () => {
    setHydrating(false);
    if (isApiMode()) logoutUser();
    setProfile((current) => ({
      ...EMPTY_PROFILE,
      recentSearches: current.recentSearches,
      watchRegion: current.watchRegion ?? DEFAULT_WATCH_REGION,
    }));
  };

  // Remember a recommendation search in profile history.
  const saveSearch = (prefs) =>
    setProfile((current) => {
      const key = JSON.stringify(prefs);
      const others = current.recentSearches.filter((s) => JSON.stringify(s.prefs) !== key);
      return {
        ...current,
        recentSearches: [{ prefs, searchedAt: Date.now() }, ...others].slice(0, MAX_RECENT_SEARCHES),
      };
    });

  // Remove previous search records.
  const clearHistory = () => setProfile((current) => ({ ...current, recentSearches: [] }));

  const watchRegion = isValidRegion(profile.watchRegion) ? profile.watchRegion.toUpperCase() : DEFAULT_WATCH_REGION;
  const watchRegionMeta = getRegion(watchRegion);

  // Update the country used by catalog and provider requests.
  const setWatchRegion = (code) => {
    const next = code?.toUpperCase();
    if (!isValidRegion(next)) return;
    setProfile((current) => ({
      ...current,
      watchRegion: next,
      watchRegionTouched: true,
    }));
    if (isApiMode() && getAuthToken()) {
      updateUserWatchRegion(next)
        .then((user) => {
          if (isValidRegion(user.watchRegion)) {
            setProfile((current) => ({
              ...current,
              watchRegion: user.watchRegion.toUpperCase(),
            }));
          }
        })
        .catch((err) => console.warn("[profile] Could not save country", err));
    }
  };

  // Apply account fields to the current profile.
  const applyUser = (user) => {
    if (!user) return;
    setProfile((current) => ({
      ...current,
      name: user.displayName ?? current.name,
      email: user.email ?? current.email,
      googleLinked: user.googleLinked ?? current.googleLinked,
      hasPassword: user.hasPassword ?? current.hasPassword,
      avatarUrl: user.avatarUrl ?? null,
      role: user.role ?? current.role,
      createdAt: user.createdAt ?? current.createdAt,
      watchRegion: isValidRegion(user.watchRegion) ? user.watchRegion.toUpperCase() : current.watchRegion,
    }));
  };

  // Merge the fields returned by the server without dropping local preferences that were missing from the response.
  const mergeUser = (user) => applyUser(user);

  // Save edits using the current local or online account settings.
  const saveProfile = async (patch) => {
    if (isApiMode() && getAuthToken()) {
      const user = await updateUserProfile(patch);
      if (patch.newPassword) signOut();
      else applyUser(user);
      return user;
    }
    setProfile((current) => ({
      ...current,
      ...(patch.displayName !== undefined ? { name: patch.displayName.trim() } : {}),
      ...(patch.avatarUrl !== undefined ? { avatarUrl: patch.avatarUrl } : {}),
      ...(patch.watchRegion && isValidRegion(patch.watchRegion)
        ? { watchRegion: patch.watchRegion.toUpperCase(), watchRegionTouched: true }
        : {}),
    }));
    return null;
  };

  const isSignedIn = isApiMode() ? Boolean(getAuthToken() && profile.userId) : Boolean(profile.name);
  const isAdmin = isSignedIn && profile.role === "admin";

  const value = {
    name: profile.name,
    email: profile.email,
    avatarUrl: profile.avatarUrl,
    userId: profile.userId,
    googleLinked: Boolean(profile.googleLinked),
    hasPassword: profile.hasPassword ?? true,
    createdAt: profile.createdAt,
    isSignedIn,
    isAdmin,
    role: profile.role ?? "user",
    isHydrating: hydrating,
    watchRegion,
    watchRegionMeta,
    setWatchRegion,
    recentSearches: profile.recentSearches,
    signIn: signInLocal,
    signInWithApi,
    saveProfile,
    mergeUser,
    signOut,
    saveSearch,
    clearHistory,
    useApi: isApiMode(),
  };

  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}
