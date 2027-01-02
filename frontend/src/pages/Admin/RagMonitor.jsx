import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { RefreshCw, Search } from "lucide-react";
import { useAsync } from "../../hooks/useAsync";
import { apiFetch } from "../../services/apiClient";
import { isSeries } from "../../utils/media";
import "./RagMonitor.css";

const path = "/admin/dashboard/rag";
// Read the plot search totals without downloading individual titles or their plots.
const snapshot = signal => apiFetch(path, { signal });
// Group large catalog counts for display.
const number = value => value.toLocaleString("en-US");
// Show server timestamps in the admin's local time zone.
const time = value => new Date(value).toLocaleString();
// Use decimal megabytes to match the indexer's byte limit.
const mb = bytes => (bytes / 1e6).toFixed(1) + " MB";

// Display the raw values alongside a bounded progress bar.
function Meter({ title, value, max, note, format = number }) {
  return <div className="rag-meter">
    <span>{title}</span>
    <div><strong>{format(value)}</strong> / {format(max)}</div>
    <progress aria-label={title} value={value} max={max || 1} />
    <small>{note}</small>
  </div>;
}

// Refresh on demand only. Changing a filter never runs the storage check.
export default function RagMonitor() {
  const [revision, refresh] = useState(0);
  const { data, error, isLoading } = useAsync(snapshot, revision);
  return <section className="rag">
    <header>
      <div><h2>Plot search index</h2>
        <small>{data?.checked ? "Checked " + time(data.checked) : "Movies and web series"}</small>
      </div>
      <button className="btn btn--secondary btn--sm" disabled={isLoading} onClick={() => refresh(n => n + 1)}>
        <RefreshCw size={16} /> Refresh
      </button>
    </header>
    {isLoading && <p role="status">Checking the index…</p>}
    {error && <p role="alert">Couldn’t read the index. Try refreshing.</p>}
    {data?.unavailable && <p role="status">The plot search tables haven’t been set up in this database.</p>}
    {data?.limits && <>
      <div className="rag-meters">
        <Meter title="Catalog coverage" value={data.indexed} max={data.catalog}
          note={number(data.indexed - data.series) + " movies · " + number(data.series) + " web series indexed"} />
        <Meter title="Daily reservations" value={data.used} max={data.limits.daily}
          note="Scheduled indexer only · resets at midnight Pacific time" />
        <Meter title="Database storage" value={data.bytes} max={data.limits.bytes} format={mb}
          note="Entire database against the indexing safety limit" />
      </div>
      <div className="rag-info">
        <strong>{data.capacity ? "Scheduled batch capacity · " + number(data.capacity) + " titles maximum" :
          "Indexing paused · " + (data.bytes >= data.limits.bytes ? "storage limit" :
            data.indexed >= data.limits.titles ? "title limit" : "daily budget reached")}</strong>
        <p>{number(data.pending)} awaiting indexing · {number(data.missing)} without a plot summary · {number(data.limits.titles)} title limit</p>
        <small>Last scheduled batch start · {data.started ? time(data.started) : "No recorded start"}</small>
      </div>
    </>}
    {!data?.unavailable && <Titles revision={revision} ready={Boolean(data?.limits)} />}
  </section>;
}

// Changing a title filter or moving to another page should not repeat the database size check.
function Titles({ revision, ready }) {
  const [input, setInput] = useState("");
  const [filters, setFilters] = useState({ search: "", page: 1, format: "all", status: "indexed" });
  // Skip title queries until the optional index schema is available.
  const load = useCallback(signal => ready ? apiFetch(path + "/titles", {
    method: "POST", body: filters, signal,
  }) : Promise.resolve(null), [filters, ready]);
  const { data, isLoading, error } = useAsync(load, revision);
  // Return to page one when a filter changes. The previous page might not exist in the shorter results.
  function update(changes) {
    setFilters({ ...filters, page: 1, ...changes });
  }
  return <section hidden={!ready}>
    <h3>Browse titles</h3>
    <form className="dashboard__tools" onSubmit={event => {
      event.preventDefault();
      update({ search: input.trim() });
    }}>
      <input type="search" aria-label="Title" placeholder="Search by title" value={input} maxLength={120}
        onChange={event => { setInput(event.target.value); if (!event.target.value) update({ search: "" }); }} />
      <select aria-label="Index status" value={filters.status} onChange={event => update({ status: event.target.value })}>
        <option value="indexed">Indexed</option><option value="pending">Awaiting indexing</option>
        <option value="missing">No plot summary</option>
      </select>
      <select aria-label="Format" value={filters.format} onChange={event => update({ format: event.target.value })}>
        <option value="all">All formats</option><option value="movie">Movies</option><option value="series">Web series</option>
      </select>
      <button className="btn btn--primary btn--sm"><Search size={16} /> Search</button>
    </form>
    {error && <p role="alert">Couldn’t load titles. Try searching again.</p>}
    {isLoading && <p role="status">Loading titles…</p>}
    {data && <>
      {!data.titles.length && <p>No titles match these filters.</p>}
      <ul className="dashboard__list">{data.titles.map(item => <li key={item.id}>
        <Link to={"/movie/" + item.id}>{item.title}</Link>
        <small>{isSeries(item.id) ? "Web series" : "Movie"} · {item.year || "Unknown year"}</small>
      </li>)}</ul>
      {(filters.page > 1 || data.more) && <div className="dashboard__pages">
        <button className="btn btn--secondary btn--sm" disabled={filters.page === 1}
          onClick={() => update({ page: filters.page - 1 })}>Previous</button>
        Page {filters.page}
        <button className="btn btn--secondary btn--sm" disabled={!data.more}
          onClick={() => update({ page: filters.page + 1 })}>Next</button>
      </div>}
    </>}
  </section>;
}
