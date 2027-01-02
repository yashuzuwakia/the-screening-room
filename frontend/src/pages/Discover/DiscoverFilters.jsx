import { SlidersHorizontal, X } from "lucide-react";
import { fields } from "./filterOptions";

// Keep form changes local until Apply so trying several choices makes a single catalog request.
export default function DiscoverFilters({ values, category, country, update }) {
  const selected = Object.entries(values);
  // Clear all six URL fields together while preserving the country, tab and sort.
  function reset() {
    update(Object.fromEntries(Object.keys(fields).map(key => [key, ""])));
  }
  return <section className="discover-filters" aria-label="Movie filters">
    <details>
      <summary><SlidersHorizontal size={17}/> Filters {selected.length ? "· " + selected.length : ""}</summary>
      <form key={JSON.stringify(values) + category} onSubmit={event => {
        event.preventDefault();
        update(Object.fromEntries(new FormData(event.currentTarget)));
        event.currentTarget.closest("details").open = false;
      }}>
        {Object.entries(fields).map(([key,[label,options]]) =>
          <label key={key}>{label}
            <select name={key} defaultValue={key === "genre" && category ? category : values[key] ?? ""}
              disabled={key === "genre" && !!category}>
              <option value="">Any</option>
              {options.map(([id,text]) => <option key={id} value={id}>{text}</option>)}
            </select>
          </label>)}
        <small>Streaming availability in {country} · JustWatch via TMDB. Rating filters require at least 10 votes.
          {category ? " Choose Global or Your country to change genre." : ""}</small>
        <button className="btn btn--primary btn--sm">Apply filters</button>
      </form>
    </details>
    {selected.length > 0 && <div className="discover-chips">
      {selected.map(([key,value]) => {
        const [label, options] = fields[key];
        const text = options.find(([id]) => id === value)[1];
        return <button key={key} aria-label={"Remove " + label + " " + text} onClick={() => update({[key]:""})}>
          {text}<X size={14}/>
        </button>;
      })}
      <button onClick={reset}>Clear all</button>
    </div>}
  </section>;
}
