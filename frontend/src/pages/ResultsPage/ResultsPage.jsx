import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { motion } from "framer-motion";
import { Clock, Info, RotateCcw, SearchX, Sparkles, Star } from "lucide-react";
import { isSeries } from "../../utils/media";
import Poster from "../../components/movie/Poster";
import VerdictBadge from "../../components/movie/VerdictBadge";
import MovieGrid from "../../components/movie/MovieGrid";
import WatchlistButton from "../../components/movie/WatchlistButton";
import ScoreBar from "../../components/common/ScoreBar";
import EmptyState from "../../components/common/EmptyState";
import PageLoader from "../../components/common/PageLoader";
import { useResultsRecommendations } from "../../hooks/useResultsRecommendations";
import { useMovieDetails } from "../../hooks/useMovies";
import { fetchSeenTmdbIds } from "../../services/seenApi";
import { useProfile } from "../../hooks/useProfile";
import { apiFetch } from "../../services/apiClient";
import { VERDICTS } from "../../constants/verdicts";
import { explainMatch } from "../../services/recommendationEngine";
import { preferencesFromSearch } from "../../utils/preferences";
import { loadResultsSession, saveResultsSession, sessionMatchesSearch } from "../../utils/resultsSession";
import {
  loadPassedIds,
  loadSeenMovieIds,
  markMovieSeen,
  unmarkMovieSeen,
  mergeSeenMovieIds,
  savePassedIds,
} from "../../utils/resultsPasses";
import { recentPickIdsForPrefs, recordPrefsPick } from "../../utils/recentFindPicks";
import { formatRating, formatRuntime } from "../../utils/format";
import { getMood } from "../../constants/moods";
import MoodIcon from "../../components/common/MoodIcon";
import { getGenreNames } from "../../constants/genres";
import { getPlatform } from "../../constants/platforms";
import { getRuntimeOption } from "../../constants/runtimes";
import { fadeUp } from "../../constants/motion";
import "./ResultsPage.css";

const SCORE_LABELS = { mood: "Mood match", genre: "Genre match", runtime: "Runtime match", platform: "Platform match" };

// Summarize the choices driving this recommendation session.
function PreferenceSummary({ prefs }) {
  const mood = getMood(prefs.mood);
  const chips = [
    { key: "mood", label: mood?.label, moodId: prefs.mood },
    ...getGenreNames(prefs.genres).map((name) => ({ key: `genre-${name}`, label: name })),
    ...prefs.platforms.map((id) => ({ key: `platform-${id}`, label: getPlatform(id).name })),
    { key: "runtime", label: getRuntimeOption(prefs.runtime).label },
  ];
  return (
    <ul className="results__prefs" aria-label="Your preferences">
      {chips.map((chip) => (
        <li key={chip.key} className={`chip chip--neutral${chip.moodId ? " chip--with-icon" : ""}`}>
          {chip.moodId ? <MoodIcon moodId={chip.moodId} size={15} className="chip__mood-icon" /> : null}
          {chip.label}
        </li>
      ))}
    </ul>
  );
}

// Indicate that candidates are being prepared.
function ResultsLoader() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  return <PageLoader label={`${seconds < 6 ? "Finding movies and series" : "Still waiting for the movie service"} · ${seconds}s elapsed`} />;
}

// Manage the main pick, alternatives and undo state.
function ResultsView({ search, prefs, resumeLast }) {
  const { isSignedIn } = useProfile();
  const [ratingId, setRatingId] = useState(null);
  const [last, setLast] = useState(null);
  const [busy, setBusy] = useState(false);
  const [feedbackError, setFeedbackError] = useState("");
  const [passedIds, setPassedIds] = useState(() => loadPassedIds(search));
  const [seenIds, setSeenIds] = useState(() => loadSeenMovieIds());
  const [batchExcludeIds, setBatchExcludeIds] = useState([]);

  useEffect(() => {
    let cancelled = false;
    fetchSeenTmdbIds().then((remote) => {
      if (cancelled || !remote?.length) return;
      const merged = mergeSeenMovieIds(remote);
      setSeenIds(new Set(merged));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Recover the main title from the saved session.
  const savedResumePickId = useMemo(() => {
    if (!resumeLast) return null;
    const session = loadResultsSession();
    if (!sessionMatchesSearch(session, search)) return null;
    const id = Number(session.topPick?.id);
    return Number.isFinite(id) ? id : null;
  }, [resumeLast, search]);

  // Find previous picks for equivalent preferences.
  const recentPrefsPickIds = useMemo(() => {
    const ids = recentPickIdsForPrefs(prefs);
    if (!resumeLast || savedResumePickId == null) return ids;
    return ids.filter((id) => id !== savedResumePickId);
  }, [prefs, resumeLast, savedResumePickId]);

  // Combine exclusions for the next request.
  const excludeIds = useMemo(() => {
    const blocked = new Set([...seenIds, ...passedIds, ...batchExcludeIds, ...recentPrefsPickIds]);
    if (savedResumePickId != null && !seenIds.has(savedResumePickId) && !passedIds.has(savedResumePickId)) {
      blocked.delete(savedResumePickId);
    }
    return [...blocked];
  }, [seenIds, passedIds, batchExcludeIds, recentPrefsPickIds, savedResumePickId]);

  const { data, isLoading, error, requestFreshBatch, canRequestFreshBatch } = useResultsRecommendations(
    prefs,
    excludeIds,
  );

  const results = data?.results ?? [];
  const queue = results.filter((m) => !passedIds.has(m.id) && !seenIds.has(m.id));
  const pick =
    savedResumePickId != null
      ? queue.find((m) => m.id === savedResumePickId) ?? queue[0]
      : queue[0];
  const { data: details } = useMovieDetails(pick?.id);

  // Pass on a title for this search only.
  const skipForThisSearch = () => {
    if (!pick) return;
    recordPrefsPick(prefs, pick.id);
    const next = new Set(passedIds);
    next.add(pick.id);
    setPassedIds(next);
    savePassedIds(search, next);
  };

  // Record a watched title before advancing.
  const markSeenAndNext = async (verdict) => {
    if (!pick || busy) return;
    setBusy(true);
    setFeedbackError("");
    try {
      let receipt;
      if (verdict) receipt = await apiFetch("/recommendations/verdict", {method:"POST", body:{tmdbId:pick.id, verdict}});
      else if (isSignedIn) await apiFetch("/seen", { method: "POST", body: { tmdbIds: [pick.id] } });
      markMovieSeen(pick.id, {sync:false});
      setLast({id:pick.id, title:pick.title, verdict, receipt});
      setRatingId(null);
      setSeenIds(prev => new Set(prev).add(pick.id));
    } catch {
      setFeedbackError("Could not save. Please try again.");
    } finally { setBusy(false); }
  };

  // Reverse the last supported results action.
  const undo = async () => {
    setBusy(true);
    setFeedbackError("");
    try {
      if (last.verdict) await apiFetch("/recommendations/verdict", {method:"DELETE", body:last.receipt});
      else if (isSignedIn) await apiFetch("/seen/" + last.id, {method:"DELETE"});
      unmarkMovieSeen(last.id);
      setSeenIds(prev => new Set([...prev].filter(id => id !== last.id)));
      setLast(null);
      setRatingId(null);
    } catch { setFeedbackError("Could not undo. Please try again."); }
    finally { setBusy(false); }
  };
  const notice = <div role="status">
    {last && <div className="match__feedback">{last.title} · Watched{last.verdict ? " and rated" : ""}
      <button className="match__next" disabled={busy} onClick={undo}>Undo</button></div>}
    {feedbackError}
  </div>;

  // Move a selected alternative into the main position.
  const promoteToMain = (movie) => {
    if (!movie) return;
    const idx = queue.findIndex((m) => m.id === movie.id);
    if (idx <= 0) return;
    const next = new Set(passedIds);
    for (let i = 0; i < idx; i += 1) next.add(queue[i].id);
    setPassedIds(next);
    savePassedIds(search, next);
  };

  useEffect(() => {
    if (pick && prefs) {
      saveResultsSession({ prefs, search, topPick: pick });
    }
  }, [pick, prefs, search]);

  useEffect(() => {
    const currentPick = pick?.id;
    const currentPrefs = prefs;
    return () => {
      if (currentPick && currentPrefs) recordPrefsPick(currentPrefs, currentPick);
    };
  }, [pick?.id, prefs]);

  // Request another batch using the updated exclusions.
  const findMore = () => {
    setBatchExcludeIds((previous) => [...new Set([...previous, ...results.map((movie) => movie.id)])]);
    requestFreshBatch(results.map(movie => movie.id));
  };

  if (isLoading) return <ResultsLoader />;

  if (error) {
    return (
      <EmptyState
        icon={SearchX}
        tone="error"
        title="Something went wrong"
        description="We couldn't reach the movie database. Please try again."
      >
        <Link to="/find" className="btn btn--primary">
          <RotateCcw size={16} /> Start over
        </Link>
      </EmptyState>
    );
  }

  if (!pick) {
    const passedAll = results.length > 0 && passedIds.size > 0;
    return (
      <>
        <motion.div className="results__topbar" {...fadeUp()}>
          <Link to="/find" className="btn btn--ghost">
            <RotateCcw size={16} /> Start over
          </Link>
        </motion.div>
        <PreferenceSummary prefs={prefs} />
        {notice}
        <EmptyState
          icon={SearchX}
          title={passedAll ? "No more picks in this list" : "No matches found"}
          description={
            passedAll
              ? "You passed on every suggestion for these preferences. Try a small tweak or browse alternatives below."
              : "Try loosening your genre or platform choices."
          }
        >
          {canRequestFreshBatch && (passedIds.size > 0 || last) && (
            <button type="button" className="btn btn--secondary" onClick={findMore}>Find more picks</button>
          )}
          <Link to="/find" className="btn btn--primary">
            <RotateCcw size={16} /> Adjust preferences
          </Link>
        </EmptyState>
        {results.length > 0 && (
          <section className="results__alternatives">
            <h2 className="section-title">Still worth a look</h2>
            <MovieGrid movies={results.filter((m) => !seenIds.has(m.id))} getBadge={(m) => `${m.match}% match`} size="large" />
          </section>
        )}
      </>
    );
  }

  const movie = { ...pick, ...(details?.id === pick.id ? details : {}) };
  const alternatives = queue.filter((candidate) => candidate.id !== pick.id);
  const pickPosition = results.length - queue.length + 1;

  return (
    <>
      <motion.div className="results__topbar" {...fadeUp()}>
        <Link to="/find" className="btn btn--ghost">
          <RotateCcw size={16} /> Start over
        </Link>
        <p className="results__stats">
          Scored <strong>{data.candidateCount}</strong> titles in{" "}
          <strong>{(data.elapsedMs / 1000).toFixed(1)}s</strong>
          {recentPrefsPickIds.length > 0 && (
            <span className="chip chip--neutral" title="Titles from an earlier run with the same preferences">
              Skipped {recentPrefsPickIds.length} recent
            </span>
          )}
          {data.source === "offline" && <span className="chip chip--neutral">Offline catalog</span>}
        </p>
      </motion.div>

      <PreferenceSummary prefs={prefs} />

      <motion.article key={movie.id} className="match" {...fadeUp(0.08, 24)}>
        {movie.backdropUrl && (
          <div className="match__backdrop" style={{ backgroundImage: `url(${movie.backdropUrl})` }} aria-hidden="true" />
        )}
        <div className="match__inner">
          <Link className="match__poster" to={`/movie/${movie.id}`} aria-label={`View details for ${movie.title}`}>
            <Poster src={movie.posterUrl} title={movie.title} eager />
          </Link>

          <div className="match__details">
            <div className="match__label">
              <Sparkles size={16} /> Tonight&apos;s pick
              <span className="match__score">{pick.match}% match</span>
              {results.length > 1 && (
                <span className="match__pick-rank text-muted">
                  {pickPosition} of {results.length}
                </span>
              )}
            </div>

            <h1 className="match__title"><Link to={`/movie/${movie.id}`}>{movie.title}</Link></h1>
            {(movie.overview || movie.tagline) && <p className="match__overview">{movie.overview || movie.tagline}</p>}

            <div className="match__meta">
              {movie.rating && (
                <span className="match__rating" title="TMDB score">
                  <Star size={18} fill="currentColor" /> {formatRating(movie.rating)}
                  <span className="text-muted"> TMDB</span>
                </span>
              )}
              <VerdictBadge movie={movie} variant="inline" />
              <span>{isSeries(movie.id) ? "Series" : "Movie"}</span>
              {movie.year && <span>{movie.year}</span>}
              {movie.runtime && (
                <span className="match__meta-item">
                  <Clock size={16} /> {formatRuntime(movie.runtime)}{isSeries(movie.id) && " / episode"}
                </span>
              )}
            </div>

            <div className="match__genres">
              {getGenreNames(movie.genreIds).map((genre) => (
                <span key={genre} className="chip">
                  {genre}
                </span>
              ))}
            </div>

            {(movie.director || movie.cast?.length > 0) && (
              <dl className="match__credits">
                {movie.director && (
                  <div>
                    <dt>Director</dt>
                    <dd>{movie.director}</dd>
                  </div>
                )}
                {movie.cast?.length > 0 && (
                  <div>
                    <dt>Starring</dt>
                    <dd>{movie.cast.slice(0, 3).map((c) => c.name).join(", ")}</dd>
                  </div>
                )}
              </dl>
            )}

            <div className="match__why">
              <p className="match__why-title">
                <Sparkles size={16} /> Why we picked it
              </p>
              <p>{explainMatch(pick, prefs, details?.id === pick.id && details.availabilitySource !== "offline" ? details : null)}</p>
              {pick.tasteReason && <p>{pick.tasteReason}</p>}
            </div>

            <div className="match__actions">
              <Link to={`/movie/${movie.id}`} className="btn btn--primary btn--lg"><Info size={18} /> View details</Link>
              <WatchlistButton movie={movie} />
            </div>
            {notice}
            {ratingId === pick.id ? (
              <fieldset className="match__feedback" disabled={busy}>
                <legend>What did you think of {pick.title}?</legend>
                {isSignedIn ? VERDICTS.map(({id,short,Icon}) =>
                  <button key={id} className="btn btn--ghost btn--sm" onClick={()=>markSeenAndNext(id)}><Icon size={16}/>{short}</button>
                ) : <Link to="/login">Sign in to rate</Link>}
                <button className="match__next" onClick={()=>markSeenAndNext()}>{isSignedIn ? "Skip rating" : "Mark watched on this device"}</button>
                <button className="btn btn--ghost btn--sm" onClick={()=>setRatingId(null)}>Cancel</button>
              </fieldset>
            ) : <div className="match__feedback">
              <button disabled={busy} className="match__next" onClick={()=>setRatingId(pick.id)}>Already watched</button>
              {(alternatives.length > 0 || canRequestFreshBatch) && <button disabled={busy} className="match__next" onClick={alternatives.length ? skipForThisSearch : findMore}>Show another pick</button>}
            </div>}
          </div>
        </div>
      </motion.article>

      <motion.section className="results__scores" {...fadeUp(0.2)}>
        <h2 className="section-title">How it matches</h2>
        <div className="results__score-grid">
          {Object.entries(SCORE_LABELS).map(([key, label], i) => (
            <ScoreBar key={key} label={label} value={pick.breakdown[key]} delay={0.4 + i * 0.1} />
          ))}
        </div>
      </motion.section>

      {alternatives.length > 0 && (
        <section className="results__alternatives">
          <h2 className="section-title">You might also like</h2>
          <p className="text-muted results__alt-hint">Tap a poster to swap it to the top pick for the same search.</p>
          <MovieGrid
            movies={alternatives}
            getBadge={(m) => `${m.match}% match`}
            size="large"
            onSelectMovie={promoteToMain}
          />
        </section>
      )}
    </>
  );
}

// Resolve search preferences and mount the matching results session.
export default function ResultsPage() {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  const prefs = preferencesFromSearch(params);
  const resumeLast = params.get("resume") === "1";

  return (
    <div className="container page results">
      {prefs ? (
        <ResultsView key={search} search={search} prefs={prefs} resumeLast={resumeLast} />
      ) : (
        <EmptyState
          icon={Sparkles}
          title="Let's find something to watch"
          description="Answer four quick questions and we'll suggest movies and series."
        >
          <Link to="/find" className="btn btn--primary">
            Start matching
          </Link>
        </EmptyState>
      )}
    </div>
  );
}
