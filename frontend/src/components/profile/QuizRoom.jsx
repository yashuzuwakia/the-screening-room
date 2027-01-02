import { useEffect, useRef, useState } from "react";
import { CalendarDays, Clapperboard, Film, ScanSearch, X } from "lucide-react";
import { apiFetch } from "../../services/apiClient";

const themes = [
  ["plot", "Name the film", "Read a plot clue", ScanSearch, "#ffcf64"],
  ["director", "Behind the lens", "Identify the director", Clapperboard, "#a9a2ff"],
  ["year", "Time machine", "Pick the release year", CalendarDays, "#6ce0cf"],
  ["india", "Indian cinema", "A mix of all three", Film, "#ff9983"],
];
const prompts = { plot: "Name the film", director: "Director", year: "Release year" };

// Each theme owns a separate saved game. Closing a game leaves the server copy intact.
export default function QuizRoom({ games, refresh }) {
  const [active, setActive] = useState(null);
  return <section className="quiz-room" aria-label="Movie quiz">
    <div className="cine-heading">
      <h2>Movie quiz</h2><span>5 questions · Play anytime</span>
    </div>
    <div className="cine-decks">
      {themes.map(theme => {
        const [id, name, hint, Icon, color] = theme;
        const game = games.find(item => item.theme === id);
        return <button key={id} className="cine-ticket" style={{ "--ink": color }} onClick={() => setActive(theme)}>
          <span><Icon size={26} />{game?.best != null ? "Best " + game.best + "/5" : "New"}</span>
          <strong>{name}</strong><small>{hint}</small>
          <b>{game?.answered === 5 ? "Play again" : game?.answered ? "Resume · " + game.answered + "/5" : "Play"} →</b>
        </button>;
      })}
    </div>
    {active && <Player theme={active} saved={games.find(g => g.theme === active[0])}
      close={() => { setActive(null); refresh(); }} />}
  </section>;
}

// The browser keeps keyboard focus inside the quiz and supports Escape. Only open the dialog once a player chooses a theme.
function Player({ theme, saved, close }) {
  const [id, name, , , color] = theme;
  const dialog = useRef(null);
  const [round, setRound] = useState(null);
  const [feedback, setFeedback] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    dialog.current.showModal();
  }, []);

  // Send the ID of the finished game when replaying. If a second tab already started a round, the server returns that round instead.
  async function play(choice, replay) {
    if (busy) return;
    setBusy(true);
    setError("");
    const answering = choice !== undefined;
    try {
      const result = await apiFetch(answering ? "/quiz/answer" : "/quiz/start", {
        method: "POST", body: answering ? { theme: id, game: round.game, index: round.review.length, choice }
          : { theme: id, replay },
      });
      setRound(result);
      setFeedback(answering);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  // After an answer, keep the old question visible until the player chooses Next.
  // On the last question this lets them see the explanation before the score screen.
  const question = feedback ? round.review.at(-1) : round?.next;
  const count = round?.review.length ?? 0;
  return <dialog ref={dialog} className="cine-player" style={{ "--ink": color }} aria-label={name}
    onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
    <header><strong>{name}</strong><button aria-label="Close quiz" disabled={busy} onClick={close}><X /></button></header>
    {!round ? <>
      <h2>{theme[2]}</h2>
      <p>Five questions, no timer. Your best score is private. Leave between questions and resume anytime.</p>
      <button className="btn btn--primary" disabled={busy} onClick={() => play(undefined, saved?.answered === 5 ? saved.game : undefined)}>
        {busy ? "Opening…" : saved?.answered && saved.answered < 5 ? "Resume round" : "Start round"}
      </button>
      {saved?.answered === 5 && <button className="btn btn--ghost" disabled={busy} onClick={() => play()}>Review last round</button>}
    </> : question ? <>
      <div className="cine-track" aria-hidden>{Array.from({ length: 5 }, (_, i) => {
        const answer = round.review[i];
        return <i key={i} className={answer ? answer.choice === answer.correct ? "right" : "wrong" : i === count && !feedback ? "current" : ""} />;
      })}</div>
      <div aria-live="polite">
        <small>{prompts[question.kind]} · {feedback ? count : count + 1} / 5</small>
        <h2>{question.prompt}</h2>
      </div>
      <div className="cine-options">
        {question.options.map((option, index) => <button key={option} disabled={busy || feedback}
          className={feedback && question.correct === index ? "right" : feedback && question.choice === index ? "wrong" : ""}
          onClick={() => play(index)}><b>{'ABCD'[index]}</b>{option}</button>)}
      </div>
      {feedback && <>
        <p role="status">{question.correct === question.choice ? "Correct!" : "Answer · " + question.options[question.correct]}<br />{question.fact}</p>
        <button className="btn btn--primary" onClick={() => setFeedback(false)}>{round.next ? "Next question →" : "See results"}</button>
      </>}
    </> : <>
      <h2 aria-live="polite">{round.score === 5 ? "Perfect round!" : "Round complete"}</h2>
      <p className="cine-score">{round.score}/5</p>
      <p>Personal best · {round.best}/5</p>
      <button className="btn btn--primary" disabled={busy} onClick={() => play(undefined, round.game)}>Play again</button>
      <button className="btn btn--ghost" disabled={busy} onClick={close}>Change theme</button>
      <details><summary>Review answers</summary>{round.review.map(item => <p key={item.title}>
        <strong>{item.prompt}</strong><br />{item.choice === item.correct ? "Correct" : "You chose " + item.options[item.choice]}
        {" · "}{item.options[item.correct]}<br />{item.fact}</p>)}</details>
    </>}
    {error && <p role="alert">{error}</p>}
  </dialog>;
}
