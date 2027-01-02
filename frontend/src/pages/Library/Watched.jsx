import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { VERDICTS, verdictFromRating } from "../../constants/verdicts";
import { apiFetch } from "../../services/apiClient";
import { markMovieSeen, unmarkMovieSeen } from "../../utils/resultsPasses";
import { useAsync } from "../../hooks/useAsync";
import { CreateList } from "./Sharing";

// Load watched titles for the current account.
const load = signal => apiFetch("/seen/history",{signal});
// Convert a stored score to a compact verdict.
const rating = movie => verdictFromRating(movie)?.short ?? "Unrated";
// Prepare sorted nonempty choices without duplicates.
const unique = values => [...new Set(values.filter(Boolean))].sort();
const language = new Intl.DisplayNames(["en"],{type:"language"});
const country = new Intl.DisplayNames(["en"],{type:"region"});

// Offer origin filters for viewing history.
function Origins({ filters, update }) {
  const [state,set] = useState("Loading languages and countries…");
  useEffect(()=>{
    const controller = new AbortController();
    // Resolve country information for the filter controls.
    async function fetchOrigins() {
      let more;
      do {
        const result = await apiFetch("/library/origins",{signal:controller.signal});
        more = result.more;
        update(Object.fromEntries(result.rows.map(row=>[row.id,row])));
      } while (more && !controller.signal.aborted);
      set("");
    }
    fetchOrigins().catch(()=>{if (!controller.signal.aborted) set("Some origins are unavailable.");});
    return ()=>controller.abort();
  },[update]);
  return <>{filters}{state && <small role="status">{state}</small>}</>;
}

// Combine watch history filters, selection and bulk operations.
export default function Watched() {
  const [rev,reload] = useState(0);
  const {data,error} = useAsync(load,rev);
  const [filters,setFilters] = useState({});
  const [origins,setOrigins] = useState({});
  const [expanded,expand] = useState(false);
  const [limit,setLimit] = useState(24);
  const [selection,select] = useState([]);
  const [modal,setModal] = useState(null);
  const dialog = useRef(null);
  const [undo,setUndo] = useState(null);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  useEffect(()=>{
    if (modal) dialog.current.showModal();
    else dialog.current.close();
  },[modal]);
  useEffect(()=>{
    if (!undo) return;
    const timer = setTimeout(()=>setUndo(null), 290000);
    return ()=>clearTimeout(timer);
  },[undo]);

  const all = data ?? [];
  const {query="",genre,year,score,sort,lang,region} = filters;
  const matches = all.filter(m=>
    m.title.toLowerCase().includes(query.trim().toLowerCase()) &&
    (!genre || m.genres.includes(genre)) && (!year || m.year === year) &&
    (!score || rating(m) === score) && (!lang || origins[m.id]?.language === lang) &&
    (!region || origins[m.id]?.countries.includes(region)));
  if (sort === "Title") matches.sort((a,b)=>a.title.localeCompare(b.title));
  if (sort === "Highest rated") matches.sort((a,b)=>(b.score ?? 0)-(a.score ?? 0));
  if (sort === "Oldest watched") matches.reverse();
  const chosen = selection.length ? all.filter(m=>selection.includes(m.id)) : matches;

  // Apply one filter change to the history view.
  function update(key,value) {
    setFilters({...filters,[key]:value});
    setLimit(24);
    select([]);
  }
  // Build a selector from the available history values.
  function dropdown(key,label,options,display) {
    return <select aria-label={label} value={filters[key] || ""} onChange={e=>update(key,e.target.value)}>
      <option value="">{label}</option>
      {options.map(option=><option key={option} value={option}>{display ? display.of(option) : option}</option>)}
    </select>;
  }
  // Clear previous feedback before opening a dialog.
  function open(value) { setMessage(""); setModal(value); }
  // Apply a history operation and update undo feedback.
  async function change(action,m) {
    setBusy(true);
    setMessage("");
    try {
      if (action === "undo") {
        await apiFetch("/library/undo",{method:"POST",body:{token:undo.token}});
        markMovieSeen(undo.movie.id,{sync:false});
        setUndo(null);
      } else {
        const result = await apiFetch("/library/change",{method:"POST",body:{id:m.id,expected:m.score,action}});
        if (action === "remove") {
          unmarkMovieSeen(m.id);
          setUndo({token:result.token,movie:m});
        }
      }
      select([]);
      setModal(null);
      reload(n=>n+1);
    } catch (e) {setMessage(e.message);}
    finally {setBusy(false);}
  }
  const movie = modal?.movie;
  return <>
    <div className="lib-row">
      <h2>Watch history {data && "· "+all.length}</h2>
      <button className="btn btn--primary" disabled={!chosen.length || busy}
        onClick={()=>open({movies:chosen})}>{selection.length ? "Share selected" : matches.length === all.length ? "Share all" : "Share results"} ({chosen.length})</button>
      {!!selection.length && <button className="btn btn--secondary" onClick={()=>select([])}>Clear selection</button>}
    </div>
    <p>Private by default. Select posters to build a list, or share all matching movies.</p>
    <div className="lib-row">
      <input type="search" placeholder="Search watch history" aria-label="Search watch history" value={query} onChange={e=>update("query",e.target.value)}/>
      {dropdown("score","All ratings",[...VERDICTS.map(v=>v.short),"Unrated"])}
      {dropdown("genre","All genres",unique(all.flatMap(m=>m.genres)))}
      {dropdown("year","Release year",unique(all.map(m=>m.year)).reverse())}
      {dropdown("sort","Recently watched",["Highest rated","Title","Oldest watched"])}
      {!expanded ? <button className="btn btn--ghost" onClick={()=>expand(true)}>Language & country</button> :
        <Origins update={setOrigins} filters={<>
          {dropdown("lang","All languages",unique(Object.values(origins).map(o=>o.language)),language)}
          {dropdown("region","All countries",unique(Object.values(origins).flatMap(o=>o.countries)),country)}
        </>}/>}
      <button className="btn btn--ghost" onClick={()=>{setFilters({});select([]);setLimit(24);}}>Reset</button>
    </div>
    {undo && <div className="lib-undo" role="status">{undo.movie.title} removed
      <button disabled={busy} className="btn btn--primary" onClick={()=>change("undo")}>Undo</button></div>}
    {!modal && message && <p role="alert">{message}</p>}
    {error ? <button className="btn btn--secondary" onClick={()=>reload(n=>n+1)}>Retry loading history</button> :
      !data ? <p role="status">Loading watch history…</p> : !all.length ? <p>Rate a movie or mark it Already watched to see it here.</p> :
      !matches.length && <p>No matching movies.</p>}
    <div className="film-grid">
      {matches.slice(0,limit).map(m=><article key={m.id}>
        <label>
          <input type="checkbox" aria-label={"Select "+m.title} checked={selection.includes(m.id)}
            onChange={e=>select(e.target.checked ? [...selection,m.id] : selection.filter(id=>id!==m.id))}/>
          {m.posterUrl ? <img loading="lazy" src={m.posterUrl} alt=""/> : <span className="lib-placeholder">{m.title}</span>}
        </label>
        <Link to={"/movie/"+m.id}><h3>{m.title}</h3></Link>
        <small>{m.year} {m.genres.slice(0,2).join(" · ")}</small>
        <button className="btn btn--secondary" disabled={busy} aria-label={"Edit "+m.title} onClick={()=>open({movie:m})}>
          {rating(m)} · Edit
        </button>
      </article>)}
    </div>
    {limit < matches.length && <button className="btn btn--secondary" onClick={()=>setLimit(limit+24)}>Show more ({limit} of {matches.length})</button>}
    <dialog ref={dialog} aria-label="Library options" onCancel={e=>{e.preventDefault();if (!busy) open(null);}}>
      {modal?.movies && <CreateList movies={modal.movies} close={()=>open(null)}/>}
      {movie && <>
        <h2>{movie.title}</h2>
        {modal.confirm ? <>
          <p>Remove this movie and its rating from watch history? It can appear in recommendations again.</p>
          <button className="btn btn--primary" disabled={busy} onClick={()=>change("remove",movie)}>Remove movie</button>
        </> : <>
          <p>{movie.score == null ? "Choose a rating" : "Your rating · "+movie.score+"/10"}</p>
          <div className="lib-row">{VERDICTS.map(({id,short,Icon,score})=>
            <button className="btn btn--secondary" key={id} disabled={busy} aria-pressed={score===movie.score}
              onClick={()=>change(id,movie)}><Icon size={16}/> {short}</button>)}</div>
          {movie.reviewed ? <p>Your written review is protected. Clear it before removing the rating or movie.</p> : <>
            {movie.score != null && <button className="btn btn--ghost" disabled={busy} onClick={()=>change("clear",movie)}>Clear rating</button>}
            <button className="btn btn--ghost" disabled={busy} onClick={()=>open({movie,confirm:true})}>Remove from history</button>
          </>}
        </>}
        {message && <p role="alert">{message}</p>}
        <button className="btn btn--secondary" disabled={busy} onClick={()=>open(null)}>Cancel</button>
      </>}
    </dialog>
  </>;
}
