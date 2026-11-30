import { proxyGitHub } from './apiClient';

/** One PR as returned by the /api/github/stats/user-prs endpoint. */
interface StatsPRNode {
  url: string;
  additions: number;
  deletions: number;
  repository: { name: string; nameWithOwner: string };
}

interface SearchPage {
  issueCount: number;
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
  nodes: (StatsPRNode | null)[];
}

export interface RepoStats {
  repo: string;
  prs: number;
  additions: number;
  deletions: number;
}

export interface UserPRStats {
  user: string;
  prs: number;
  additions: number;
  deletions: number;
  /** Sorted by PR count, then lines added (descending), like pr-stats.py. */
  repos: RepoStats[];
}

/** GitHub's search API returns at most 1000 results per query. */
const SEARCH_RESULT_CAP = 1000;
const MAX_PAGES = SEARCH_RESULT_CAP / 100;
const CHUNK_CONCURRENCY = 4;

const LOGIN_REGEX = /^[A-Za-z0-9](?:[A-Za-z0-9_-]{0,59})(?:\[bot\])?$/;

export function isValidLogin(login: string): boolean {
  return LOGIN_REGEX.test(login);
}

/** Split a comma-separated list of logins, trimming, stripping a leading @, and de-duplicating (case-insensitive). */
export function parseUserList(input: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input.split(',')) {
    const login = raw.trim().replace(/^@/, '');
    if (!login) continue;
    const key = login.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(login);
  }
  return out;
}

// Dates are handled as UTC calendar days, matching GitHub's `created:` qualifier.
function toDate(s: string): Date {
  return new Date(`${s}T00:00:00Z`);
}
function toISO(d: Date): string {
  return d.toISOString().slice(0, 10);
}
function addDays(d: Date, n: number): Date {
  return new Date(d.getTime() + n * 86_400_000);
}

/** Split [from, to] into calendar-month chunks so each search stays well under the 1000-result cap. */
export function monthlyChunks(from: string, to: string): [string, string][] {
  const chunks: [string, string][] = [];
  const end = toDate(to);
  let s = toDate(from);
  while (s <= end) {
    const monthEnd = new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + 1, 0));
    const e = monthEnd < end ? monthEnd : end;
    chunks.push([toISO(s), toISO(e)]);
    s = addDays(e, 1);
  }
  return chunks;
}

async function searchPage(user: string, from: string, to: string, org: string, cursor?: string): Promise<SearchPage> {
  const qs = new URLSearchParams({ user, from, to });
  if (org) qs.set('org', org);
  if (cursor) qs.set('cursor', cursor);
  return proxyGitHub(`stats/user-prs?${qs.toString()}`);
}

/** Fetch PRs created in [from, to]; split the range if it exceeds the search result cap. */
async function fetchRange(user: string, from: string, to: string, org: string): Promise<StatsPRNode[]> {
  const first = await searchPage(user, from, to, org);
  if (first.issueCount > SEARCH_RESULT_CAP && from < to) {
    const a = toDate(from);
    const b = toDate(to);
    const mid = new Date(a.getTime() + Math.floor((b.getTime() - a.getTime()) / 86_400_000 / 2) * 86_400_000);
    const [left, right] = await Promise.all([
      fetchRange(user, from, toISO(mid), org),
      fetchRange(user, toISO(addDays(mid, 1)), to, org),
    ]);
    return [...left, ...right];
  }
  const nodes = [...first.nodes];
  let page = first;
  let pages = 1;
  while (page.pageInfo.hasNextPage && page.pageInfo.endCursor && pages < MAX_PAGES) {
    page = await searchPage(user, from, to, org, page.pageInfo.endCursor);
    nodes.push(...page.nodes);
    pages++;
  }
  return nodes.filter((n): n is StatsPRNode => !!n && !!n.url);
}

async function mapWithConcurrency<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return results;
}

export function aggregate(user: string, prs: Iterable<StatsPRNode>): UserPRStats {
  const byRepo = new Map<string, RepoStats>();
  let count = 0;
  let additions = 0;
  let deletions = 0;
  for (const pr of prs) {
    const key = pr.repository.nameWithOwner;
    const r = byRepo.get(key) || { repo: key, prs: 0, additions: 0, deletions: 0 };
    r.prs += 1;
    r.additions += pr.additions || 0;
    r.deletions += pr.deletions || 0;
    byRepo.set(key, r);
    count += 1;
    additions += pr.additions || 0;
    deletions += pr.deletions || 0;
  }
  const repos = [...byRepo.values()].sort((a, b) => b.prs - a.prs || b.additions - a.additions);
  return { user, prs: count, additions, deletions, repos };
}

/**
 * Count PRs a user opened in [from, to] (any state: open, merged, closed, draft)
 * and the lines they added and removed, overall and per repo.
 */
export async function fetchUserPRStats(
  user: string,
  from: string,
  to: string,
  org = ''
): Promise<UserPRStats> {
  const chunks = monthlyChunks(from, to);
  const results = await mapWithConcurrency(chunks, CHUNK_CONCURRENCY, ([s, e]) => fetchRange(user, s, e, org));
  // De-duplicate by URL in case a PR lands in two chunks.
  const byUrl = new Map<string, StatsPRNode>();
  for (const list of results) for (const pr of list) byUrl.set(pr.url, pr);
  return aggregate(user, byUrl.values());
}
