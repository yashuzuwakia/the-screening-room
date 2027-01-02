import { useCallback, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, Search, ShieldCheck } from "lucide-react";
import PageLoader from "../../components/common/PageLoader";
import { useAsync } from "../../hooks/useAsync";
import { useProfile } from "../../hooks/useProfile";
import { apiFetch } from "../../services/apiClient";
import RagMonitor from "./RagMonitor";
import "./Dashboard.css";

const sections = {
  rag: "RAG monitoring",
  users: "Users",
  posts: "Community posts",
  replies: "Replies",
  comments: "Spotlight comments",
};
const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });

// Wait for sign-in checks to finish before showing admin data. Switching accounts discards the previous person's results.
export default function Dashboard() {
  const { isAdmin, isHydrating, userId } = useProfile();
  const [section, setSection] = useState("users");
  if (isHydrating) return <PageLoader />;
  if (!isAdmin) return <Navigate to="/profile" replace />;

  return <div className="container page dashboard">
    <Link className="dashboard__back" to="/profile">← Profile</Link>
    <header className="dashboard__header">
      <h1>Admin dashboard</h1>
      <nav aria-label="Publishing and curation">
        <Link to="/spotlight/new">Write an article</Link>
        <Link to="/spotlight?view=Drafts">Drafts</Link>
        <Link to="/discover">Curate Discover</Link>
        <Link to="/admin/discover">Manage hidden titles</Link>
      </nav>
    </header>
    <nav className="dashboard__tabs" aria-label="Admin sections">
      {Object.entries(sections).map(([key, label]) =>
        <button key={key} aria-pressed={section === key} onClick={() => setSection(key)}>{label}</button>)}
    </nav>
    {section === "rag" ? <RagMonitor key={userId} /> :
      <Directory key={userId + section} section={section} userId={userId} />}
  </div>;
}

// Send submitted searches in the body and reload the current page after each action.
function Directory({ section, userId }) {
  const users = section === "users";
  const [input, setInput] = useState("");
  const [filters, setFilters] = useState({ page: 1, search: "" });
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  // Request one page using the submitted filters.
  const load = useCallback(signal => apiFetch("/admin/dashboard/list", {
    method: "POST", body: { section, ...filters }, signal,
  }), [section, filters]);
  const { data, error, isLoading } = useAsync(load, revision);

  // Return to page one when a filter changes.
  function update(changes) {
    setNotice("");
    setFilters({ ...filters, page: 1, ...changes });
  }

  // Confirm the moderation action and refresh the affected page.
  async function apply(action) {
    if (busy || !window.confirm(action.confirm)) return;
    setBusy(true);
    setNotice("");
    try {
      await apiFetch(action.path, { method: action.method, body: action.body });
      if (data.rows.length === 1 && filters.page > 1 && (!users || filters.role)) {
        setFilters({ ...filters, page: filters.page - 1 });
      }
      setNotice(action.success);
    } catch (failure) {
      setNotice(failure.message);
    } finally {
      setBusy(false);
      setRevision(value => value + 1);
    }
  }

  const placeholder = users ? "Name or email address" : "Author, title or text";
  return <section aria-label={sections[section]}>
    <form className="dashboard__tools" onSubmit={event => {
      event.preventDefault();
      update({ search: input.trim() });
    }}>
      <input type="search" value={input} maxLength={120} aria-label={placeholder} placeholder={placeholder}
        disabled={busy} onChange={event => setInput(event.target.value)} />
      {users && <select aria-label="Filter by role" value={filters.role ?? ""} disabled={busy}
        onChange={event => update({ role: event.target.value || undefined, search: input.trim() })}>
        <option value="">All roles</option>
        <option value="admin">Admins</option>
        <option value="user">Users</option>
      </select>}
      <button className="btn btn--primary btn--sm" disabled={busy}><Search size={16} /> Search</button>
      <button type="button" className="btn btn--secondary btn--sm" disabled={busy}
        onClick={() => { setInput(""); update({ search: "", role: undefined }); }}>Reset</button>
    </form>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error.message} <button onClick={() => setRevision(revision + 1)}>Retry</button></p>}
    {isLoading && <p role="status">Loading {sections[section].toLowerCase()}…</p>}
    {data && <>
      {!data.rows.length && <p>No matching {sections[section].toLowerCase()}.</p>}
      <ul className="dashboard__list">{data.rows.map(row => <li key={row.id}>
        {users ? <Account row={row} self={row.id === userId} apply={apply} busy={busy} />
          : <Contribution row={row} section={section} apply={apply} busy={busy} />}
      </li>)}</ul>
      {(filters.page > 1 || data.more) && <nav className="dashboard__pages" aria-label="Pagination">
        <button className="btn btn--secondary btn--sm" disabled={busy || filters.page === 1}
          onClick={() => update({ page: filters.page - 1 })}><ArrowLeft size={15} /> Previous</button>
        <span>Page {filters.page}</span>
        <button className="btn btn--secondary btn--sm" disabled={busy || !data.more}
          onClick={() => update({ page: filters.page + 1 })}>Next <ArrowRight size={15} /></button>
      </nav>}
    </>}
  </section>;
}

// Show the exact identity and privileges before granting or revoking access.
function Account({ row, self, apply, busy }) {
  const admin = row.role === "admin";
  const label = admin ? "Remove admin" : "Make admin";
  const question = admin ? "Remove admin permissions from" : "Grant full admin access, including account deletion, to";
  return <>
    <div>
      <strong>{row.displayName}{self && " (you)"}</strong>
      <p>{row.email}</p>
      <small>Joined {date.format(new Date(row.createdAt))} · {row.emailVerifiedAt ? "Verified" : "Awaiting verification"}</small>
    </div>
    <div className="dashboard__actions">
      {admin ? <span className="dashboard__role"><ShieldCheck size={16} /> Admin</span> : <span>User</span>}
      {!self && (admin || row.emailVerifiedAt) && <button className="btn btn--secondary btn--sm" disabled={busy}
        onClick={() => apply({
          path: "/admin/dashboard/users/" + row.id, method: "PATCH",
          body: { email: row.email, role: admin ? "user" : "admin" },
          confirm: `${question} ${row.displayName} (${row.email})?`,
          success: admin ? `Removed admin access for ${row.email}.` : `Granted admin access to ${row.email}.`,
        })}>{label}</button>}
    </div>
  </>;
}

// Preserve the existing removal semantics of each discussion surface.
function Contribution({ row, section, apply, busy }) {
  const comment = section === "comments";
  const post = section === "posts";
  const author = row.author ?? row.user.displayName;
  const link = comment ? "/spotlight/" + row.article : "/community/" + (row.post?.id ?? row.id);
  const path = comment ? `/spotlight/${row.article}/comments/${row.id}`
    : post ? "/community/posts/" + row.id : "/admin/dashboard/replies/" + row.id;
  const label = comment ? "Delete comment" : post ? "Hide post and replies" : "Hide reply";
  return <>
    <div>
      <Link className="dashboard__context" to={link}>{row.title || row.post?.title || "View discussion"} ↗</Link>
      <p>{row.body || "Media attachment · Open discussion to review"}</p>
      <small>{author} · {date.format(new Date(row.createdAt))}</small>
    </div>
    <button className="btn btn--secondary btn--sm" disabled={busy} onClick={() => apply({
      path, method: "DELETE",
      confirm: `${label} by ${author}?${comment ? " This permanently deletes the comment." : ""}`,
      success: comment ? "Comment deleted." : post ? "Post hidden." : "Reply hidden.",
    })}>{label}</button>
  </>;
}
