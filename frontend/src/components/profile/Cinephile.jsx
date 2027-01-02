import { useState } from "react";
import { Award, Check, ChevronDown, Clapperboard } from "lucide-react";
import { apiFetch } from "../../services/apiClient";
import { useAsync } from "../../hooks/useAsync";
import QuizRoom from "./QuizRoom";
import "./Cinephile.css";

// Loading Profile reads saved totals. Starting a round is always a separate action.
const load = signal => apiFetch("/quiz", { signal });

// Keep the gallery private unless the viewer deliberately shares a specific achievement.
export default function Cinephile() {
  const [revision, setRevision] = useState(0);
  const { data, error } = useAsync(load, revision);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [panel, setPanel] = useState("");
  const [filter, setFilter] = useState("All");
  // Fetch fresh progress after a round or a visibility change.
  const refresh = () => setRevision(value => value + 1);

  // The server checks that the badge is still earned before making it public.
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

  if (error) return <p role="alert">Couldn’t load quizzes and badges. <button onClick={refresh}>Retry</button></p>;
  if (!data) return <p role="status">Loading your collection…</p>;
  const earned = data.badges.filter(badge => badge.count >= badge.goal);
  const locked = data.badges.filter(badge => badge.count < badge.goal).sort((a,b) => b.count/b.goal - a.count/a.goal);
  const groups = { All: [...earned, ...locked], Earned: earned, Locked: locked };
  // Opening one panel closes the other. Keep the account's movies close to the top.
  function expand(key) {
    setPanel(current => current === key ? "" : key);
  }
  return <section className="cinephile" aria-label="Quiz and badges">
    <div className="cine-bar">
      <button aria-expanded={panel === "quiz"} onClick={() => expand("quiz")}>
        <Clapperboard size={17}/> Movie quiz <ChevronDown size={15}/>
      </button>
      <button aria-expanded={panel === "badges"} onClick={() => expand("badges")}>
        <Award size={17}/> Badges <small>{earned.length}/{data.badges.length}</small><ChevronDown size={15}/>
      </button>
    </div>
    {panel === "quiz" && <QuizRoom games={data.games ?? []} refresh={refresh} />}
    {panel === "badges" && <div className="cine-list">
    <p className="text-muted">Only badges you choose to share appear on your shared lists and playlists.</p>
    <div className="cine-tabs">{Object.keys(groups).map(label =>
      <button key={label} aria-pressed={filter === label} onClick={() => setFilter(label)}>{label} · {groups[label].length}</button>)}</div>
    {message && <p role="alert">{message}</p>}
    <div className="cine-medals">
      {groups[filter].map(badge => <Medal key={badge.id} badge={badge} busy={busy} toggle={toggle} />)}
    </div>
    {!groups[filter].length && <p>{filter === "Earned" ? "Mark a title watched to earn Opening Night." : "You’ve earned the entire set!"}</p>}
    </div>}
  </section>;
}

// State the requirement and progress in text so the distinction does not depend on color.
function Medal({ badge, busy, toggle }) {
  const earned = badge.count >= badge.goal;
  return <article className="cine-medal">
    <div><h3>{badge.name}</h3><p>{badge.description}</p></div>
    <footer>
      {earned || badge.visible ? <button disabled={busy} aria-pressed={badge.visible} onClick={() => toggle(badge)}>
        {badge.visible ? earned ? "Shared · Hide" : "Cancel auto-share" : "Share badge"}
      </button> : null}
      <small>{earned ? <><Check size={14}/> Earned</> : badge.count + " / " + badge.goal}</small>
    </footer>
  </article>;
}
