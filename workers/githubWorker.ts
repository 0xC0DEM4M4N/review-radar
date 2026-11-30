import { fetchCurrentUser, fetchReposPRsPage, fetchReposPRsPageWithTotal, fetchPRReviews } from '../lib/githubApi';
import { requestCount, resetRequestCount, getLatestRateLimit, getAPICallCount } from '../lib/apiClient';
import { uniqueRepos } from '../lib/utils';
import type { PR } from '../lib/store';

interface LoadPRsMessage {
  type: 'LOAD_PRS';
  repos: string[];
}

interface LoadMoreMessage {
  type: 'LOAD_MORE';
  repos: { repo: string; page: number }[];
}

interface AbortMessage {
  type: 'ABORT';
}

interface ProgressMessage {
  type: 'PROGRESS';
  phase: 'repos' | 'prs';
  current: number;
  total: number;
}

interface ResultMessage {
  type: 'RESULT';
  prs: PR[];
  errors: string[];
  user: string;
  complete: boolean;
  apiCalls: number;
  repoPageState?: Record<string, RepoPageState>;
  rateLimit?: { limit: number; remaining: number; reset: number } | null;
  callCounts?: { total: number; last1m: number; last5m: number; last1h: number };
}

interface ErrorMessage {
  type: 'ERROR';
  message: string;
}

type WorkerMessage = LoadPRsMessage | LoadMoreMessage | AbortMessage;

type RepoPageState = { nextPage: number; hasMore: boolean; totalAvailable?: number };

const PER_PAGE = 40;
const ENRICH_BATCH_SIZE = 20;

let aborted = false;
let allPRsData: PR[] = [];
let enrichedMap = new Map<number, PR>();
let repoPageState: Record<string, RepoPageState> = {};
let cachedUser: string | null = null;

function checkAborted(): boolean {
  return aborted;
}

function sortPRs(prs: PR[]): PR[] {
  return prs.sort(
    (a, b) =>
      new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime()
  );
}

function buildMergedPRs(): PR[] {
  const seen = new Set<number>();
  return allPRsData
    .map((pr) => enrichedMap.get(pr.id) || pr)
    .filter((pr) => {
      if (seen.has(pr.id)) return false;
      seen.add(pr.id);
      return true;
    });
}

function postResult(
  user: string,
  errors: string[],
  complete: boolean
): void {
  self.postMessage({
    type: 'RESULT',
    prs: buildMergedPRs(),
    errors: [...errors],
    user,
    complete,
    apiCalls: requestCount,
    repoPageState: { ...repoPageState },
    rateLimit: getLatestRateLimit(),
    callCounts: {
      total: requestCount,
      last1m: getAPICallCount(60_000),
      last5m: getAPICallCount(300_000),
      last1h: getAPICallCount(3_600_000),
    },
  } satisfies ResultMessage);
}

async function fetchRepoPage(
  repo: string,
  page: number,
  fetchTotal?: boolean
): Promise<{ repo: string; prs: PR[]; error: string | null; totalPages?: number | null }> {
  if (checkAborted()) return { repo, prs: [] as PR[], error: null };
  try {
    if (fetchTotal) {
      const { prs, totalPages } = await fetchReposPRsPageWithTotal(repo, page, PER_PAGE);
      return { repo, prs, error: null, totalPages };
    }
    const prs = await fetchReposPRsPage(repo, page, PER_PAGE);
    return { repo, prs, error: null };
  } catch (e: any) {
    const message = e?.message || String(e);
    return { repo, prs: [] as PR[], error: message };
  }
}

async function enrichPRs(
  user: string,
  errors: string[]
): Promise<void> {
  // Identify indices that still need enrichment.
  const pendingIndices: number[] = [];
  for (let i = 0; i < allPRsData.length; i++) {
    if (!enrichedMap.has(allPRsData[i].id)) {
      pendingIndices.push(i);
    }
  }

  if (pendingIndices.length === 0) {
    postResult(user, errors, true);
    self.postMessage({
      type: 'PROGRESS',
      phase: 'prs',
      current: allPRsData.length,
      total: allPRsData.length,
    } satisfies ProgressMessage);
    return;
  }

  for (let i = 0; i < pendingIndices.length; i += ENRICH_BATCH_SIZE) {
    if (checkAborted()) return;

    const batchIndices = pendingIndices.slice(
      i,
      Math.min(i + ENRICH_BATCH_SIZE, pendingIndices.length)
    );
    const batch = batchIndices.map((idx) => allPRsData[idx]);

    const batchResults = await Promise.all(
      batch.map((pr) =>
        fetchPRReviews(pr).catch((e) => {
          errors.push(`PR #${pr.number}: ${e?.message || String(e)}`);
          return pr;
        })
      )
    );

    if (checkAborted()) return;

    for (let j = 0; j < batchResults.length; j++) {
      enrichedMap.set(batchResults[j].id, batchResults[j]);
    }

    const batchEnd = Math.min(i + ENRICH_BATCH_SIZE, pendingIndices.length);
    const isComplete = batchEnd >= pendingIndices.length;

    postResult(user, errors, isComplete);

    self.postMessage({
      type: 'PROGRESS',
      phase: 'prs',
      current: batchEnd,
      total: pendingIndices.length,
    } satisfies ProgressMessage);
  }
}

async function handleLoadPRs(repos: string[]): Promise<void> {
  aborted = false;
  resetRequestCount();
  allPRsData = [];
  enrichedMap = new Map();
  repoPageState = {};
  const errors: string[] = [];

  const user = cachedUser || (await fetchCurrentUser());
  cachedUser = user;
  if (checkAborted()) return;

  const dedupedRepos = uniqueRepos(repos);

  self.postMessage({
    type: 'PROGRESS',
    phase: 'repos',
    current: 0,
    total: dedupedRepos.length,
  } satisfies ProgressMessage);

  const repoResults = await Promise.all(
    dedupedRepos.map((repo) => fetchRepoPage(repo, 1, true))
  );

  if (checkAborted()) return;

  for (const { repo, prs, error, totalPages } of repoResults) {
    if (error) {
      errors.push(`${repo}: ${error}`);
    } else {
      allPRsData.push(...prs);
      repoPageState[repo] = {
        nextPage: 2,
        hasMore: prs.length === PER_PAGE,
        totalAvailable: prs.length < PER_PAGE ? prs.length : undefined,
      };
    }
  }

  sortPRs(allPRsData);

  self.postMessage({
    type: 'PROGRESS',
    phase: 'repos',
    current: dedupedRepos.length,
    total: dedupedRepos.length,
  } satisfies ProgressMessage);

  postResult(user, errors, false);

  if (checkAborted()) return;
  await enrichPRs(user, errors);
}

async function handleLoadMore(
  repos: { repo: string; page: number }[]
): Promise<void> {
  if (checkAborted()) return;
  const errors: string[] = [];

  const user = cachedUser || (await fetchCurrentUser().catch(() => ''));
  cachedUser = user;
  if (checkAborted()) return;

  const fetchTargets = repos
    .filter(({ repo }, index, arr) => {
      const key = repo.toLowerCase();
      return arr.findIndex((r) => r.repo.toLowerCase() === key) === index;
    })
    .filter(
      ({ repo, page }) => repoPageState[repo]?.hasMore && repoPageState[repo]?.nextPage === page
    );

  if (fetchTargets.length === 0) {
    postResult(user, errors, true);
    return;
  }

  self.postMessage({
    type: 'PROGRESS',
    phase: 'repos',
    current: 0,
    total: fetchTargets.length,
  } satisfies ProgressMessage);

  const results = await Promise.all(
    fetchTargets.map(({ repo, page }) => fetchRepoPage(repo, page))
  );

  if (checkAborted()) return;

  const newPRs: PR[] = [];
  for (const { repo, prs, error } of results) {
    if (error) {
      errors.push(`${repo}: ${error}`);
      continue;
    }
    newPRs.push(...prs);
    const state = repoPageState[repo];
    if (state) {
      const loadedPage = state.nextPage;
      state.nextPage += 1;
      state.hasMore = prs.length === PER_PAGE;
      if (!state.hasMore) {
        state.totalAvailable = (loadedPage - 1) * PER_PAGE + prs.length;
      }
    }
  }

  allPRsData = sortPRs([...allPRsData, ...newPRs]);

  self.postMessage({
    type: 'PROGRESS',
    phase: 'repos',
    current: fetchTargets.length,
    total: fetchTargets.length,
  } satisfies ProgressMessage);

  postResult(user, errors, false);

  if (checkAborted()) return;
  await enrichPRs(user, errors);
}

self.onmessage = async (e: MessageEvent<WorkerMessage>) => {
  const msg = e.data;

  if (msg.type === 'ABORT') {
    aborted = true;
    return;
  }

  try {
    if (msg.type === 'LOAD_PRS') {
      await handleLoadPRs(msg.repos);
      return;
    }

    if (msg.type === 'LOAD_MORE') {
      await handleLoadMore(msg.repos);
      return;
    }
  } catch (e: any) {
    self.postMessage({
      type: 'ERROR',
      message: e?.message || String(e),
    } satisfies ErrorMessage);
  }
};
