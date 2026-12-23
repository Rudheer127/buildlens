export type Group = {
  signature: string;
  category: string;
  sample: string;
  first_seen: string;
  last_seen: string;
  occurrences: number;
  repos: number;
};
export type Occurrence = {
  id: number;
  line: string;
  created_at: string;
  repo: string;
  branch: string;
  commit_sha: string;
  job: string;
  duration_ms: number;
};
export type RepoStat = { repo: string; builds: number; failed: number };

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(path, { signal });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json();
}

export const api = {
  groups: (q: string, repo: string, signal?: AbortSignal) =>
    get<Group[]>(`/api/groups?${new URLSearchParams({ q, repo })}`, signal),
  group: (sig: string, signal?: AbortSignal) =>
    get<{ group: Group; occurrences: Occurrence[] }>(`/api/groups/${sig}`, signal),
  stats: (signal?: AbortSignal) => get<RepoStat[]>("/api/stats", signal),
};
