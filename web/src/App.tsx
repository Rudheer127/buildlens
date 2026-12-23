import { useEffect, useState } from "react";
import { api, type Group, type Occurrence, type RepoStat } from "./api";

// Hash routes: "#/" = group list, "#/g/<signature>" = one group's occurrences.
function useHash() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const on = () => setHash(location.hash);
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return hash;
}

function useDebounced<T>(value: T, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

const ago = (iso: string) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
};

function Stats({ stats, repo, onRepo }: { stats: RepoStat[]; repo: string; onRepo: (r: string) => void }) {
  return (
    <section className="stats" aria-label="Failure rate by repository, last 24 hours">
      {stats.map((s) => (
        <button key={s.repo} className={`stat ${repo === s.repo ? "active" : ""}`} onClick={() => onRepo(repo === s.repo ? "" : s.repo)}>
          <span className="repo">{s.repo}</span>
          <span className="rate">{s.builds ? Math.round((100 * s.failed) / s.builds) : 0}%</span>
          <span className="muted">{s.failed}/{s.builds} builds failed (24h)</span>
        </button>
      ))}
    </section>
  );
}

function GroupList() {
  const [q, setQ] = useState("");
  const [repo, setRepo] = useState("");
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [stats, setStats] = useState<RepoStat[]>([]);
  const [error, setError] = useState("");
  const query = useDebounced(q);

  useEffect(() => {
    const ac = new AbortController();
    api.stats(ac.signal).then(setStats).catch(() => {});
    return () => ac.abort();
  }, []);

  useEffect(() => {
    const ac = new AbortController();
    api.groups(query, repo, ac.signal)
      .then((g) => { setGroups(g); setError(""); })
      .catch((e) => e.name !== "AbortError" && setError(String(e.message)));
    return () => ac.abort();
  }, [query, repo]);

  return (
    <>
      <Stats stats={stats} repo={repo} onRepo={setRepo} />
      <div className="toolbar">
        <input type="search" placeholder="Search failure text…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search failures" />
        {repo && <button className="chip" onClick={() => setRepo("")}>{repo} ✕</button>}
      </div>
      {error && <p className="error">Could not load failures: {error}</p>}
      {groups === null ? (
        <p className="muted">Loading…</p>
      ) : groups.length === 0 ? (
        <p className="muted">No failure groups match.</p>
      ) : (
        <table>
          <thead>
            <tr><th>Category</th><th>Failure</th><th className="num">Hits</th><th className="num">Repos</th><th>Last seen</th></tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <tr key={g.signature} onClick={() => (location.hash = `#/g/${g.signature}`)} tabIndex={0}
                  onKeyDown={(e) => e.key === "Enter" && (location.hash = `#/g/${g.signature}`)}>
                <td><span className={`badge ${g.category}`}>{g.category}</span></td>
                <td className="mono clip" title={g.sample}>{g.sample}</td>
                <td className="num">{g.occurrences}</td>
                <td className="num">{g.repos}</td>
                <td title={g.last_seen}>{ago(g.last_seen)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function GroupDetail({ sig }: { sig: string }) {
  const [data, setData] = useState<{ group: Group; occurrences: Occurrence[] } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const ac = new AbortController();
    api.group(sig, ac.signal).then(setData).catch((e) => e.name !== "AbortError" && setError(String(e.message)));
    return () => ac.abort();
  }, [sig]);

  if (error) return <p className="error">Could not load group: {error}</p>;
  if (!data) return <p className="muted">Loading…</p>;
  const { group, occurrences } = data;
  return (
    <>
      <a href="#/" className="back">← All failures</a>
      <h2><span className={`badge ${group.category}`}>{group.category}</span> <code>{group.signature}</code></h2>
      <pre className="sample">{group.sample}</pre>
      <p className="muted">
        {group.occurrences} occurrences · first seen {ago(group.first_seen)} · last seen {ago(group.last_seen)}
      </p>
      <table>
        <thead>
          <tr><th>When</th><th>Repo</th><th>Branch</th><th>Commit</th><th>Job</th><th className="num">Duration</th></tr>
        </thead>
        <tbody>
          {occurrences.map((o) => (
            <tr key={o.id}>
              <td title={o.created_at}>{ago(o.created_at)}</td>
              <td>{o.repo}</td>
              <td className="mono">{o.branch}</td>
              <td className="mono">{o.commit_sha.slice(0, 7)}</td>
              <td>{o.job}</td>
              <td className="num">{(o.duration_ms / 1000).toFixed(1)}s</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

export default function App() {
  const hash = useHash();
  const sig = hash.match(/^#\/g\/([0-9a-f]{16})$/)?.[1];
  return (
    <main>
      <header>
        <h1><a href="#/">BuildLens</a></h1>
        <span className="muted">CI failures, grouped by root signature</span>
      </header>
      {sig ? <GroupDetail sig={sig} /> : <GroupList />}
    </main>
  );
}
