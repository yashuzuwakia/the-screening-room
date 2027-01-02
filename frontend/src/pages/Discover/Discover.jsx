import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  Clapperboard,
  Drama,
  Flame,
  Ghost,
  Globe,
  Heart,
  Laugh,
  MapPin,
  Rocket,
  SearchX,
  Star,
  TrendingUp,
  WandSparkles,
  Calendar,
} from "lucide-react";
import MovieGrid from "../../components/movie/MovieGrid";
import EmptyState from "../../components/common/EmptyState";
import { useMovieList } from "../../hooks/useMovies";
import { useProfile } from "../../hooks/useProfile";
import DropdownSelect from "../../components/common/DropdownSelect";
import DiscoverFilters from "./DiscoverFilters";
import { readFilters } from "./filterOptions";
import DiscoverShelves from "./DiscoverShelves";
import { REGIONS } from "../../constants/regions";
import DiscoverCurateBar from "../../components/discover/DiscoverCurateBar";
import DiscoverCurateGrid from "../../components/discover/DiscoverCurateGrid";
import { sortDiscoverMovies } from "../../utils/discoverSort";
import { isSeries } from "../../utils/media";
import {
  canCurateDiscoverTab,
  discoverCurateSlot,
  isGlobalDiscoverTab,
} from "../../utils/discoverCurateSlot";
import { resetDiscoverPins } from "../../services/adminApi";
import "./Discover.css";

const SORT_OPTIONS = [
  { value: "popular", label: "Most popular", hint: "Buzz & trending", Icon: TrendingUp },
  { value: "rating", label: "Highest rated", hint: "TMDB score", Icon: Star },
  { value: "newest", label: "Newest", hint: "Release date", Icon: Calendar },
];

const REGION_OPTIONS = REGIONS.map((r) => ({
  value: r.code,
  label: r.label,
  flag: r.flag,
}));

const TABS = [
  { id: "trending", label: "Global", Icon: Globe, genreId: null, scope: "global" },
  { id: "local", label: "Your country", Icon: MapPin, genreId: null, scope: "regional" },
  { id: "action", label: "Action", Icon: Flame, genreId: 28 },
  { id: "comedy", label: "Comedy", Icon: Laugh, genreId: 35 },
  { id: "drama", label: "Drama", Icon: Drama, genreId: 18 },
  { id: "horror", label: "Horror", Icon: Ghost, genreId: 27 },
  { id: "romance", label: "Romance", Icon: Heart, genreId: 10749 },
  { id: "scifi", label: "Sci-Fi", Icon: Rocket, genreId: 878 },
  { id: "documentary", label: "Documentary", Icon: Clapperboard, genreId: 99 },
];

const SORTS = {
  // Order by descending TMDB popularity.
  popular: { label: "Most popular", compare: (a, b) => (b.popularity ?? 0) - (a.popularity ?? 0) },
  rating: {
    label: "Highest rated",
    // Break rating ties using vote count.
    compare: (a, b) => (b.rating ?? 0) - (a.rating ?? 0) || (b.voteCount ?? 0) - (a.voteCount ?? 0),
  },
  newest: {
    label: "Newest",
    // Sort ISO release dates with newest first.
    compare: (a, b) => (b.releaseDate || "").localeCompare(a.releaseDate || ""),
  },
};

// Coordinate country, genre and editorial controls.
export default function Discover() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { watchRegion, watchRegionMeta, setWatchRegion, isAdmin } = useProfile();
  const [listEpoch, setListEpoch] = useState(0);
  const [curateMode, setCurateMode] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [curateNotice, setCurateNotice] = useState("");
  const activeTab = TABS.find((t) => t.id === searchParams.get("tab")) ?? TABS[0];
  const sortKey = SORTS[searchParams.get("sort")] ? searchParams.get("sort") : "popular";

  const scope =
    activeTab.scope === "regional" || activeTab.genreId != null ? "regional" : "global";
  const canCurate = canCurateDiscoverTab(activeTab, { isAdmin });
  const filters = readFilters(searchParams, activeTab.genreId);
  const filtered = !curateMode && Object.keys(filters).length > 0;
  const page = Math.min(500, Math.max(1, parseInt(searchParams.get("page"), 10) || 1));
  const query = new URLSearchParams({ ...filters, scope, sort: sortKey, region: watchRegion, page });
  if (activeTab.genreId) query.set("category", activeTab.genreId);
  const { data, isLoading, error, preview, pages } = useMovieList(activeTab.genreId, scope, listEpoch, filtered ? query.toString() : "");
  const compare = SORTS[sortKey].compare;
  // Leave featured movies in the admin's order. Apply popularity, rating or release date only to the remaining movies.
  const ordered = useMemo(() => sortDiscoverMovies(data, compare), [data, compare]);
  // Show only films to Discover visitors. Keep the complete list for the editor so admins can remove old series pins without losing their order.
  const movies = ordered.filter(movie => !isSeries(movie.id));
  // Request a fresh list after a save so the admin sees the same order as visitors.
  const reloadList = () => setListEpoch((n) => n + 1);

  const heroImage = movies[0]?.backdropUrl ?? movies[0]?.posterUrl;

  // Preserve unrelated URL filters when changing one control.
  const updateParams = (changes) => {
    const next = new URLSearchParams(searchParams);
    next.delete("page");
    Object.entries(changes).forEach(([key, value]) => value ? next.set(key, value) : next.delete(key));
    setSearchParams(next, { replace: true });
  };

  // Move back to the grid after paging so the first row is visible on a phone.
  function changePage(target) {
    updateParams({ page: target });
    document.getElementById("filtered-movies")?.scrollIntoView({ block: "start" });
  }

  // Switch to local picks when changing country from worldwide.
  const handleWatchRegion = (code) => {
    const prev = watchRegion;
    setWatchRegion(code);
    if (code !== prev && filtered) updateParams({});
    else if (code !== prev && activeTab.id === "trending") {
      updateParams({ tab: "local" });
    }
  };

  // Leave editing mode before switching lists.
  const handleTab = (tabId) => {
    setCurateNotice("");
    setCurateMode(false);
    updateParams({ tab: tabId, genre: "" });
  };

  // Clear custom rankings while keeping hidden titles excluded.
  const resetDefaultOrder = async () => {
    const ok = window.confirm(
      "Clear your custom featured order for this tab and country? The list goes back to TMDB + your sort setting. Hidden titles stay hidden.",
    );
    if (!ok) return;
    const slot = discoverCurateSlot(activeTab, watchRegion);
    setResetBusy(true);
    setCurateNotice("");
    try {
      await resetDiscoverPins({
        region: slot.region,
        listKind: slot.listKind,
        genreId: slot.listKind === "genre" ? slot.genreId : null,
      });
      setCurateNotice("Featured order reset to default.");
      reloadList();
    } catch (err) {
      setCurateNotice(err.message || "Could not reset order.");
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <div className="discover">
      <section className="discover__hero">
        <AnimatePresence>
          {heroImage && (
            <motion.div
              key={heroImage}
              className="discover__hero-image"
              style={{ backgroundImage: `url(${heroImage})` }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.7, ease: [0.33, 1, 0.45, 1] }}
              aria-hidden="true"
            />
          )}
        </AnimatePresence>
        <div className="discover__hero-shade" aria-hidden="true" />
        <div className="container discover__hero-content">
          <span className="eyebrow">Browse popular picks</span>
          <AnimatePresence mode="wait">
            <motion.h1
              key={activeTab.id}
              className="discover__title"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            >
              <activeTab.Icon size={36} className="discover__title-icon" />
              {activeTab.label}
            </motion.h1>
          </AnimatePresence>
          <p className="text-muted">
            {isLoading
              ? "Loading picks…"
              : filtered ? "Filtered movies · Page " + page
              : preview ? `${movies.length} saved picks · waiting for live titles` : activeTab.genreId || activeTab.scope === "regional"
                ? `${movies.length} picks for ${watchRegionMeta.label} ${watchRegionMeta.flag}`
                : `${movies.length} worldwide picks · change country to browse ${watchRegionMeta.flag} titles in other tabs`}
          </p>
        </div>
      </section>

      <div className="discover__toolbar">
        <div className="container">
          <div className="discover__tabs-track">
            <div className="discover__tabs" role="tablist" aria-label="Categories">
              {TABS.map((tab) => {
                const isActive = tab.id === activeTab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    className={`discover__tab${isActive ? " is-active" : ""}`}
                    onClick={() => handleTab(tab.id)}
                  >
                    <tab.Icon size={15} aria-hidden />
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="container discover__body">
        <div className="discover__controls">
          <p className="discover__region-note text-muted">
            Country setting: <strong>{watchRegionMeta.label}</strong> {watchRegionMeta.flag} — affects{" "}
            <button type="button" className="discover__region-link" onClick={() => updateParams({ tab: "local" })}>
              Your country
            </button>, genre tabs and Coming Soon.
          </p>
          <div className="discover__controls-bar" role="group" aria-label="Refine results">
            <DropdownSelect
              id="discover-region"
              label="Country"
              compact
              value={watchRegion}
              onChange={handleWatchRegion}
              options={REGION_OPTIONS}
            />
            <span className="discover__controls-divider" aria-hidden="true" />
            <DropdownSelect
              id="discover-sort"
              label="Sort by"
              compact
              value={sortKey}
              onChange={(key) => updateParams({ sort: key })}
              options={SORT_OPTIONS}
              menuAlign="end"
            />
          </div>
        </div>
        {!curateMode && <DiscoverFilters values={filters} category={activeTab.genreId} country={watchRegionMeta.label} update={updateParams} />}
        {canCurate && (
          <DiscoverCurateBar
            enabled={curateMode}
            onToggle={enabled => { setCurateNotice(""); setCurateMode(enabled); }}
            busy={!filtered && (isLoading || preview || !!error)}
            resetBusy={resetBusy}
            onResetDefault={resetDefaultOrder}
            hint={isGlobalDiscoverTab(activeTab) ? "Worldwide" : activeTab.label + " · " + watchRegionMeta.label}
          />
        )}
        {curateNotice && canCurate && <p className="discover-curate-grid__feedback">{curateNotice}</p>}
        {filtered ? <h2 id="filtered-movies" className="discover-shelf__grid-title">Filtered movies</h2> : activeTab.id === "trending" && !curateMode && (
          <h2 className="discover-shelf__grid-title">Global picks</h2>
        )}
        {error ? (
          <EmptyState icon={SearchX} tone="error" title="Couldn’t load titles" description="Try again shortly." />
        ) : curateMode && canCurate ? (
          <DiscoverCurateGrid
            key={activeTab.id + watchRegion}
            movies={ordered}
            activeTab={activeTab}
            watchRegion={watchRegion}
            isLoading={isLoading || preview || resetBusy}
            onReload={reloadList}
          />
        ) : !isLoading && !movies.length ? (
          <EmptyState icon={SearchX} title="No matching movies" description={filtered ? "Remove a filter or try another page." : "Try another category."} />
        ) : (
          <MovieGrid
            key={`${activeTab.id}-${watchRegion}-${sortKey}`}
            movies={movies}
            isLoading={isLoading}
            skeletonCount={18}
          />
        )}

        {filtered && (page > 1 || pages > 1) && <nav className="discover-pages" aria-label="Filtered movie pages">
          <button className="btn btn--secondary btn--sm" disabled={page <= 1 || isLoading}
            onClick={() => changePage(page - 1)}>Previous</button>
          <span>Page {page}{pages >= page ? " of " + pages : ""}</span>
          <button className="btn btn--secondary btn--sm" disabled={!pages || page >= pages || isLoading}
            onClick={() => changePage(page + 1)}>Next</button>
        </nav>}
        {activeTab.id === "trending" && !curateMode && !filtered && (
          <DiscoverShelves region={watchRegion} country={watchRegionMeta.label} />
        )}

        <Link className="btn btn--secondary" to="/playlists">Explore public playlists →</Link>
        <div className="discover__cta">
          <div>
            <h2 className="discover__cta-title">Can't decide? Let us choose for you.</h2>
            <p className="text-muted">Answer 4 quick questions and get a personalized match in under 60 seconds.</p>
          </div>
          <Link to="/find" className="btn btn--primary btn--lg">
            <WandSparkles size={18} /> Find a match
          </Link>
        </div>
      </div>
    </div>
  );
}
