import { useState } from "react";
import { Link } from "react-router-dom";
import { apiFetch } from "../../services/apiClient";
import { useAsync } from "../../hooks/useAsync";

// Retrieve the viewer's existing share links.
const load = signal => apiFetch("/library/lists", { signal });
// Offer sharing actions for one public token.
function ShareActions({ token }) {
  const url = window.location.origin + "/shared#" + token;
  const [message, setMessage] = useState("");
  // Copy a complete share URL to the clipboard.
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Link copied");
    } catch { setMessage("Open the list and copy its address."); }
  }
  return <div className="lib-row">
    <Link className="btn btn--secondary" to={"/shared#"+token}>Open list</Link>
    <button className="btn btn--primary" onClick={copy}>Copy link</button>
    {navigator.share && <button className="btn btn--secondary" onClick={() =>
      navigator.share({url}).catch(err => { if (err.name !== "AbortError") setMessage("Use Copy link instead."); })}>Share</button>}
    <a className="btn btn--ghost" href={"https://wa.me/?text="+encodeURIComponent(url)} target="_blank" rel="noreferrer">WhatsApp</a>
    <span role="status">{message}</span>
  </div>;
}

// Collect a list name and rating visibility preference.
export function CreateList({ movies, close }) {
  const [name,setName] = useState("My movie picks");
  const [ratings,setRatings] = useState(false);
  const [busy,setBusy] = useState(false);
  const [token,setToken] = useState("");
  const [error,setError] = useState("");
  // Submit the selected IDs and sharing options.
  async function create() {
    setBusy(true);
    try {
      const result = await apiFetch("/library/lists",{method:"POST",body:{name,ratings,ids:movies.map(m=>m.id)}});
      setToken(result.token);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <>
    <h2>{token ? "Your link is ready" : "Share " + movies.length + (movies.length === 1 ? " movie" : " movies")}</h2>
    {token ? <ShareActions token={token}/> : <>
      <label>List title<input value={name} maxLength={80} onChange={e=>setName(e.target.value)}/></label>
      <p className="lib-preview">{movies.map(m=>m.title).join(" · ")}</p>
      <label><input type="checkbox" checked={ratings} onChange={e=>setRatings(e.target.checked)}/> Include my ratings</label>
      <p>Anyone with the link can view this snapshot. Your profile and reviews stay private. Later edits won’t change this list.</p>
      <p>Revoke access under Shared links. Copies saved by others cannot be recalled.</p>
      <button className="btn btn--primary" disabled={busy || !name.trim()} onClick={create}>Create link</button>
      {error && <p role="alert">{error}</p>}
    </>}
    <button disabled={busy} className="btn btn--secondary" onClick={close}>{token ? "Done" : "Cancel"}</button>
  </>;
}

// Manage active links owned by this account.
export function Links() {
  const [rev,refresh] = useState(0);
  const {data,error} = useAsync(load,rev);
  const [failed,setFailed] = useState(false);
  // Disable future access through the selected link.
  async function revoke(list) {
    if (!window.confirm("Revoke access to “"+list.name+"” for everyone with the link?")) return;
    setFailed(false);
    try {
      await apiFetch("/library/revoke",{method:"POST",body:{token:list.token}});
      refresh(n=>n+1);
    } catch {setFailed(true);}
  }
  return <>
    <h2>Shared links</h2>
    <p>These snapshots are visible to anyone with their link. Your watch history stays private.</p>
    {failed && <p role="alert">Couldn’t revoke the link. Try again.</p>}
    {error ? <button onClick={()=>refresh(n=>n+1)}>Retry loading links</button> :
      !data ? "Loading…" : !data.length ? <Link to="/library/watched">No active links. Choose movies in Watched.</Link> :
      data.map(list=><section className="lib-box" key={list.token}>
        <h3>{list.name}</h3>
        <p>{list.count} titles · {list.ratings ? "Ratings included" : "Ratings hidden"} · {new Date(list.created).toLocaleString()}</p>
        <ShareActions token={list.token}/>
        <button className="btn btn--secondary" onClick={()=>revoke(list)}>Revoke link</button>
      </section>)}
  </>;
}
