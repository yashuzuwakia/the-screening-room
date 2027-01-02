import PageLoader from "../../components/common/PageLoader";
import Cinephile from "../../components/profile/Cinephile";
import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import {
  ArrowRight,
  Bookmark,
  History,
  LayoutList,
  LogOut,
  Pencil,
  Search,
  Star,
  Trash2,
  MapPin,
} from "lucide-react";
import ProfileSecurity from "../../components/profile/ProfileSecurity";
import MovieTaste from "../../components/profile/MovieTaste";
import { PRIVACY_EMAIL } from "../../constants/privacy";
import EmptyState from "../../components/common/EmptyState";
import ProfileEditPanel from "../../components/profile/ProfileEditPanel";
import HiddenFromFindSection from "../../components/profile/HiddenFromFindSection";
import { useProfile } from "../../hooks/useProfile";
import { resolveApiMediaUrl } from "../../utils/mediaUrl";
import { useWatchlist } from "../../hooks/useWatchlist";
import { getMood } from "../../constants/moods";
import MoodIcon from "../../components/common/MoodIcon";
import { getGenreName, getGenreNames } from "../../constants/genres";
import { getPlatform } from "../../constants/platforms";
import { getRuntimeOption } from "../../constants/runtimes";
import { preferencesToSearch } from "../../utils/preferences";
import { formatRating } from "../../utils/format";
import "./Profile.css";

// Identify the most frequent genre in the selection.
function topGenre(movies) {
  const counts = {};
  movies.flatMap((m) => m.genreIds ?? []).forEach((id) => (counts[id] = (counts[id] ?? 0) + 1));
  const [id] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0] ?? [];
  return id ? getGenreName(Number(id)) : null;
}

// Calculate a summary score for the profile.
function averageRating(movies) {
  const rated = movies.filter((m) => m.rating);
  return rated.length ? rated.reduce((sum, m) => sum + m.rating, 0) / rated.length : null;
}

// Summarize a previous search by its chosen preferences.
const describeSearch = (prefs) =>
  [
    ...getGenreNames(prefs.genres),
    ...prefs.platforms.map((id) => getPlatform(id)?.name),
    getRuntimeOption(prefs.runtime)?.label,
  ]
    .filter(Boolean)
    .join(" · ");

// Format the account creation date for display.
function formatMemberSince(iso) {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(undefined, { month: "long", day: "numeric", year: "numeric" }).format(date);
}

// Coordinate account details, preferences and personal activity.
export default function Profile() {
  const {
    name,
    email,
    isHydrating,
    userId,
    avatarUrl,
    createdAt,
    useApi,
    isSignedIn,
    isAdmin,
    recentSearches,
    signOut,
    clearHistory,
    watchRegionMeta,
  } = useProfile();
  const { items } = useWatchlist();
  const [editing, setEditing] = useState(false);
  const avatarSrc = resolveApiMediaUrl(avatarUrl);
  const memberSince = formatMemberSince(createdAt);

  if (isHydrating) return <PageLoader label="Checking your session…" />;
  if (!isSignedIn) return <Navigate to="/login" replace />;

  const stats = [
    { label: "In watchlist", value: items.length },
    { label: "Favorite genre", value: topGenre(items) ?? "—" },
    { label: "Avg. rating saved", value: formatRating(averageRating(items)) },
    { label: "Searches", value: recentSearches.length },
  ];

  return (
    <div className="container page profile">
      <header className="profile__header">
        <span className={`profile__avatar${avatarSrc ? " profile__avatar--image" : ""}`}>
          {avatarSrc ? <img src={avatarSrc} alt="" /> : name.charAt(0).toUpperCase()}
        </span>
        <div className="profile__identity">
          <h1 className="profile__name">{name}</h1>
          {email && <p className="text-muted profile__email">{email}</p>}
          <div className="profile__summary text-muted">
            <span><MapPin size={15} aria-hidden /> {watchRegionMeta.label} {watchRegionMeta.flag}</span>
            {memberSince && <span>Member since {memberSince}</span>}
            {isAdmin && <span>Administrator</span>}
          </div>
        </div>
        <div className="profile__header-actions">
          <button type="button" className="btn btn--secondary" onClick={() => setEditing((v) => !v)}>
            <Pencil size={16} /> {editing ? "Done" : "Edit profile"}
          </button>
          <button type="button" className="btn btn--secondary" onClick={signOut}>
            <LogOut size={16} /> Sign out
          </button>
        </div>
      </header>

      {editing && <ProfileEditPanel onClose={() => setEditing(false)} />}

      {isAdmin && (
        <section className="profile__admin" aria-labelledby="profile-admin-heading">
          <div className="profile__admin-icon" aria-hidden="true">
            <LayoutList size={22} strokeWidth={2} />
          </div>
          <div className="profile__admin-body">
            <span className="eyebrow">Admin</span>
            <h2 id="profile-admin-heading" className="profile__admin-title">
              Admin dashboard
            </h2>
            <p className="profile__admin-desc text-muted">
              Manage user roles, moderate discussions and curate Discover.
            </p>
            <div className="profile__admin-actions">
              <Link to="/admin" className="btn btn--primary btn--sm">
                <LayoutList size={15} /> Open dashboard
              </Link>
              <Link to="/admin/discover" className="btn btn--secondary btn--sm">
                <Search size={15} /> Search &amp; hide titles
              </Link>
            </div>
          </div>
        </section>
      )}

      <ul className="profile__stats">
        {stats.map((stat) => (
          <li key={stat.label} className="profile__stat">
            <span className="profile__stat-value">{stat.value}</span>
            <span className="profile__stat-label">{stat.label}</span>
          </li>
        ))}
      </ul>

      {useApi && <Cinephile key={userId} />}
      {useApi ? <AccountMovies key={email} /> : <HiddenFromFindSection />}
      <section className="profile__section">
        <div className="profile__section-head">
          <h2 className="profile__section-title">
            <History size={20} /> Recent searches
          </h2>
          {recentSearches.length > 0 && (
            <button type="button" className="btn btn--ghost btn--sm" onClick={clearHistory}>
              <Trash2 size={14} /> Clear
            </button>
          )}
        </div>

        {recentSearches.length ? (
          <ul className="search-history">
            {recentSearches.map(({ prefs, searchedAt }) => {
              const mood = getMood(prefs.mood);
              return (
                <li key={searchedAt}>
                  <Link to={`/results${preferencesToSearch(prefs)}`} className="search-history__item">
                    <span className="search-history__glyph" aria-hidden="true">
                      <MoodIcon moodId={prefs.mood} size={20} />
                    </span>
                    <span className="search-history__text">
                      <strong>{mood?.label}</strong>
                      <span>{describeSearch(prefs)}</span>
                    </span>
                    <ArrowRight size={18} className="search-history__arrow" />
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState icon={History} title="No searches yet" description="Your recent matches will show up here.">
            <Link to="/find" className="btn btn--primary">
              Find a movie
            </Link>
          </EmptyState>
        )}
      </section>

      {items.length > 0 && (
        <section className="profile__section">
          <div className="profile__section-head">
            <h2 className="profile__section-title">
              <Bookmark size={20} /> Recently saved
            </h2>
            <Link to="/watchlist" className="btn btn--ghost btn--sm">
              View all <ArrowRight size={14} />
            </Link>
          </div>
          <ul className="saved-strip">
            {items.slice(0, 6).map((movie) => (
              <li key={movie.id}>
                <Link to={`/movie/${movie.id}`} className="saved-strip__item">
                  {movie.posterUrl && <img src={movie.posterUrl} alt="" loading="lazy" />}
                  <span className="saved-strip__title">{movie.title}</span>
                  {movie.rating && (
                    <span className="saved-strip__rating">
                      <Star size={12} fill="currentColor" /> {formatRating(movie.rating)}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}



      {useApi && (
        <div className="profile__settings">
          <ProfileSecurity />
          <section className="profile__settings-card" aria-labelledby="profile-privacy-heading">
            <h2 className="profile__section-title" id="profile-privacy-heading">Privacy &amp; data</h2>
            <div className="profile__settings-row"><Link to="/privacy">Privacy Policy</Link></div>
            <details className="profile__deletion">
              <summary>Request account deletion</summary>
              <p className="text-muted">Email us from the address on your account. After confirming ownership, we aim to remove your profile, watchlist, verdicts, and posts within 30 days.</p>
              <a className="btn btn--secondary btn--sm" href={"mailto:" + PRIVACY_EMAIL + "?subject=Screening%20Room%20account%20deletion"}>Email a deletion request</a>
            </details>
          </section>
        </div>
      )}
    </div>
  );
}

// Render the account's title collection.
function AccountMovies() {
  return <>
    <MovieTaste />
    <Link className="btn btn--secondary" to="/library/watched">View watch history</Link>
  </>;
}
