import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { Award, Clapperboard, Film, ListMusic, Lock, Zap } from "lucide-react";
import { apiFetch } from "../../services/apiClient";
import { useAsync } from "../../hooks/useAsync";
import "./Cinephile.css";

const icons = { thriller: Zap, buff: Film, curator: ListMusic };

// Keep quiz playback independent from badge refreshes, including after the final answer.
export default function Cinephile() {
  const [revision, setRevision] = useState(0);
  // Request the signed-in viewer's quiz state.
  const load = useCallback(signal => apiFetch("/quiz", { signal }), []);
  const { data, error } = useAsync(load, revision);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  // Advance the revision to reload quiz progress.
  const refresh = () => setRevision(value => value + 1);

  // Persist each switch separately so two tabs can't overwrite unrelated selections.
  async function toggle(badge) {
    setBusy(true);
    setMessage("");
    try {
      await apiFetch("/quiz/badges/" + badge.id, { method: "PUT", body: { visible: !badge.visible } });
      refresh();
    } catch (failure) {
      setMessage(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="cinephile" aria-label="Quiz and badges">
    <WeeklyQuiz answered={data?.answered} onFinish={refresh} />
    <h2 className="section-title">Cinephile badges</h2>
    <p className="text-muted">Choose which earned badges appear on all your shared lists and playlists.</p>
    {error && <p role="alert">Couldn’t load your badges. <button onClick={refresh}>Retry</button></p>}
    {message && <p role="alert">{message}</p>}
    <div className="cinephile__badges">
      {data?.badges.map(badge => {
        const earned = badge.count >= badge.goal;
        const Icon = icons[badge.id] ?? Award;
        return <article className={earned ? "earned" : ""} key={badge.id}>
          <h3><Icon size={20} /> {badge.name}</h3>
          <p>{badge.description}</p>
          <progress aria-label={badge.name} max={badge.goal} value={Math.min(badge.count, badge.goal)} />
          {earned || badge.visible ? <label>
            <input type="checkbox" checked={badge.visible} disabled={busy} onChange={() => toggle(badge)} />
            {earned ? "Show on shared lists" : "Show again when earned"}
          </label> : <small><Lock size={14} /> {badge.count} of {badge.goal}</small>}
        </article>;
      })}
    </div>
  </section>;
}

// A member can leave between questions. Only the server decides which answer counts.
function WeeklyQuiz({ answered, onFinish }) {
  const [round, setRound] = useState(null);
  const [feedback, setFeedback] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Submit the selected answer and handle the next quiz state.
  async function play(choice) {
    if (busy) return;
    setBusy(true);
    setError("");
    const answering = choice !== undefined;
    try {
      const result = await apiFetch(answering ? "/quiz/answer" : "/quiz/start", {
        method: "POST",
        body: answering ? { week: round.week, index: round.review.length, choice } : undefined,
      });
      setRound(result);
      setFeedback(answering);
      if (!result.next) onFinish();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  const count = round?.review.length ?? answered ?? 0;
  const last = round?.review.at(-1);
  return <div className="weekly">
    <header>
      <h2><Clapperboard size={23} /> Weekly movie quiz</h2>
      {round && <button disabled={busy} onClick={() => setRound(null)}>Close</button>}
    </header>
    {!round ? <>
      <p>Five questions on film credits and release years. A new round starts Monday at 00:00 UTC.</p>
      <button className="btn btn--primary" disabled={busy} onClick={() => play()}>
        {busy ? "Opening quiz…" : count === 5 ? "Review my score" : count ? `Resume quiz · ${count}/5` : "Start quiz"}
      </button>
    </> : !round.next ? <>
      <h3>Your score · {round.score} / {round.total}</h3>
      <p>Only you can see this result. Come back Monday for another round.</p>
      {feedback && <Answer question={last} />}
      <details>
        <summary>Review all answers</summary>
        {round.review.map((question, i) => <Answer key={i} question={question} />)}
      </details>
    </> : feedback ? <>
      <Answer question={last} />
      <button className="btn btn--primary" onClick={() => setFeedback(false)}>Next question →</button>
    </> : <>
      <small>Question {count + 1} of {round.total}</small>
      <h3>{round.next.prompt}</h3>
      <div className="weekly__options">
        {round.next.options.map((option, index) => <button key={option} className="btn btn--secondary"
          disabled={busy} onClick={() => play(index)}>{option}</button>)}
      </div>
    </>}
    {error && <p role="alert">{error}</p>}
  </div>;
}

// Review links lead to another credit by the director when one is available.
function Answer({ question }) {
  const { prompt, correct, choice, options, link } = question;
  return <div className="weekly__answer">
    <strong>{prompt}</strong>
    <p>{correct === choice ? "Correct!" : `You chose ${options[choice]}. The correct answer is`} {options[correct]}</p>
    <Link to={`/movie/${link.id}`}>{link.related ? "Same director" : "View details"} · {link.title} →</Link>
  </div>;
}
