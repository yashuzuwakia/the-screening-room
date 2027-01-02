import { useState } from "react";
import { Aperture, Award, Check, Compass, Eye, Film, Gem, Library, Lock, PenTool, Ticket, Zap } from "lucide-react";
import { apiFetch } from "../../services/apiClient";
import { useAsync } from "../../hooks/useAsync";
import QuizRoom from "./QuizRoom";
import "./Cinephile.css";

const medals = {
  debut: [Ticket, "#ffce66"], critic: [PenTool, "#ed9dff"], explorer: [Compass, "#6ce0cf"],
  maker: [Library, "#89baff"], variety: [Aperture, "#ff9983"], perfect: [Gem, "#ffda78"],
  thriller: [Zap, "#f593aa"], buff: [Film, "#a9a2ff"], curator: [Award, "#7eeab7"],
};

// Loading Profile reads saved totals. Starting a round is always a separate action.
const load = signal => apiFetch("/quiz", { signal });

// Keep the gallery private unless the viewer deliberately shares a specific achievement.
export default function Cinephile() {
  const [revision, setRevision] = useState(0);
  const { data, error } = useAsync(load, revision);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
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
  return <section className="cinephile" aria-label="Quiz and badges">
    <QuizRoom games={data.games ?? []} refresh={refresh} />
    <div className="cine-heading"><h2>Badge collection</h2><span>{earned.length} of {data.badges.length} earned</span></div>
    <p className="text-muted">Only badges you choose to share appear on your shared lists and playlists.</p>
    <div className="cine-tabs">{Object.keys(groups).map(label =>
      <button key={label} aria-pressed={filter === label} onClick={() => setFilter(label)}>{label} · {groups[label].length}</button>)}</div>
    {message && <p role="alert">{message}</p>}
    <div className="cine-medals">
      {groups[filter].map(badge => <Medal key={badge.id} badge={badge} busy={busy} toggle={toggle} />)}
    </div>
    {!groups[filter].length && <p>{filter === "Earned" ? "Mark a title watched to earn Opening Night." : "You’ve earned the entire set!"}</p>}
  </section>;
}

// Show the number still needed alongside each progress bar. Color alone should never explain whether a badge is earned.
function Medal({ badge, busy, toggle }) {
  const [Icon, color] = medals[badge.id] ?? [Award, "#ffce66"];
  const earned = badge.count >= badge.goal;
  return <article className={"cine-medal" + (earned ? " earned" : "")} style={{ "--ink": color }}>
    <div className="cine-seal" aria-hidden="true"><Icon size={28} /><span>{earned ? <Check size={13}/> : <Lock size={12}/>}</span></div>
    <div><h3>{badge.name}</h3><p>{badge.description}</p></div>
    <footer>
      {earned || badge.visible ? <button disabled={busy} aria-pressed={badge.visible} onClick={() => toggle(badge)}>
        <Eye size={15} />{badge.visible ? earned ? "Shared · Hide" : "Cancel auto-share" : "Share badge"}
      </button> : <progress aria-label={badge.name} max={badge.goal} value={badge.count} />}
      <small>{earned ? "Earned" : badge.count + " / " + badge.goal}</small>
    </footer>
  </article>;
}
