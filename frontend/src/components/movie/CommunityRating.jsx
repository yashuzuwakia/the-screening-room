import { useRef, useState } from "react";
import { useProfile } from "../../hooks/useProfile";
import { deleteMovieRating, submitMovieVerdict } from "../../services/movieService";
import { isApiMode } from "../../services/apiClient.js";
import { useMovieActionLogin } from "../../hooks/useMovieActionLogin";
import {
  VERDICTS,
  communityVerdictLabel,
  verdictFromRating,
} from "../../constants/verdicts.js";
import VerdictIcon from "../common/VerdictIcon.jsx";
import "./CommunityRating.css";

// Display the crowd score alongside the viewer's verdict.
export default function CommunityRating({
  movieId,
  communityRating,
  communityCount,
  initialUserRating,
  onCommunityChange,
}) {
  const { isSignedIn, isHydrating } = useProfile();
  const requestLogin = useMovieActionLogin();
  const pending = useRef(false);
  const initialVerdict = verdictFromRating(initialUserRating)?.id ?? null;
  const [userVerdictId, setUserVerdictId] = useState(initialVerdict);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  if (!isApiMode()) return null;

  // Update the parent page with the new community rating so the card and details agree.
  const applyCrowd = (rating, count) => {
    onCommunityChange?.({ communityRating: rating, communityCount: count ?? 0 });
  };

  const crowdLabel = communityVerdictLabel(communityRating);
  const crowdVerdict = verdictFromRating({ score: communityRating });

  // Save a verdict selection and reflect the result.
  const handlePick = async (verdictId) => {
    if (!isSignedIn) return requestLogin("verdict");
    if (pending.current || verdictId === userVerdictId) return;
    pending.current = true;
    const previous = userVerdictId;
    setUserVerdictId(verdictId);
    setBusy(true);
    setMessage("");
    try {
      const result = verdictId ? await submitMovieVerdict(movieId, verdictId) : await deleteMovieRating(movieId);
      if (result?.movie) {
        applyCrowd(result.movie.communityRating, result.movie.communityCount);
      }
      setMessage(verdictId ? "Verdict saved." : "Verdict removed.");
    } catch (err) {
      setUserVerdictId(previous);
      setMessage(err.message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="community-rating">
      <p className="details__label">Watcher verdicts</p>
      <p className="community-rating__crowd">
        {crowdLabel && crowdVerdict ? (
          <>
            Most say: <strong>{crowdVerdict.label}</strong>{" "}
            <VerdictIcon verdict={crowdVerdict} size={18} className="community-rating__crowd-icon" />
            <span className="text-muted"> · {communityCount ?? 0} verdicts</span>
          </>
        ) : (
          <span className="text-muted">No verdicts yet — pick one below.</span>
        )}
      </p>
      <p className="community-rating__legend text-muted">
        How did it land with you?{!isSignedIn && " Sign in to save your verdict."}
      </p>

      <div className="verdict-picker" role="group" aria-label="Your verdict" aria-busy={busy}>
        {VERDICTS.map((v) => (
          <button
            key={v.id}
            type="button"
            className={`verdict-picker__btn verdict-picker__btn--${v.tone}${
              userVerdictId === v.id ? " is-selected" : ""
            }`}
            onClick={() => handlePick(v.id)}
            disabled={busy || isHydrating}
            aria-pressed={userVerdictId === v.id}
          >
            <VerdictIcon verdict={v} size={22} className="verdict-picker__icon" />
            <span className="verdict-picker__label">{v.label}</span>
            <span className="verdict-picker__hint">{v.hint}</span>
          </button>
        ))}
      </div>
      <div className="community-rating__feedback">
        {isSignedIn && userVerdictId && (
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => handlePick(null)} disabled={busy}>
            Clear my verdict
          </button>
        )}
        <p className="community-rating__message" role="status">{busy ? "Saving verdict…" : message}</p>
      </div>
    </div>
  );
}
