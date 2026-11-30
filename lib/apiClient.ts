const API_BASE = '';

/** Error thrown when the session/token is missing or rejected (HTTP 401). */
export class AuthError extends Error {}

/** Detect auth-failure messages that have crossed worker/thread boundaries as plain strings. */
export function isAuthErrorMessage(message: string): boolean {
  return /unauthorized|session has expired|re-enter your pat|rejected your token|log in again/i.test(message);
}

export let requestCount = 0;
export function resetRequestCount() { requestCount = 0; }

const callLog: number[] = [];
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
let latestRateLimit: { limit: number; remaining: number; reset: number } | null = null;

// Workers run in their own module scope, so the dashboard copies the worker's
// counters back to the main thread.
let workerApiCallsSession = 0; // cumulative across loads in this page session
let workerApiCallsCurrentLoad = 0; // current load only (for dashboard debug)
let workerCallCounts = { total: 0, last1m: 0, last5m: 0, last1h: 0 };

// Persistent daily total so users can see how many GitHub calls ReviewRadar has
// made today, even after a page reload.
const SESSION_TOTAL_KEY = 'reviewradar-api-session-total';
function loadSessionTotal(): number {
  if (typeof localStorage === 'undefined') return 0;
  try {
    const raw = localStorage.getItem(SESSION_TOTAL_KEY);
    if (!raw) return 0;
    const { total, date } = JSON.parse(raw);
    const today = new Date().toISOString().slice(0, 10);
    return date === today ? (total || 0) : 0;
  } catch {
    return 0;
  }
}
function saveSessionTotal() {
  if (typeof localStorage === 'undefined') return;
  try {
    const today = new Date().toISOString().slice(0, 10);
    localStorage.setItem(SESSION_TOTAL_KEY, JSON.stringify({ total: sessionTotal, date: today }));
  } catch {}
}
let sessionTotal = loadSessionTotal();

export function getAPICallCount(windowMs = RATE_LIMIT_WINDOW_MS): number {
  const cutoff = Date.now() - windowMs;
  while (callLog.length > 0 && callLog[0] < cutoff) callLog.shift();
  return callLog.length;
}

export function getLatestRateLimit() { return latestRateLimit; }

/** Store rate-limit data received from the web worker (which has its own module scope). */
export function setWorkerRateLimit(rl: { limit: number; remaining: number; reset: number } | null) {
  if (rl) latestRateLimit = rl;
}

export function setWorkerCallCounts(counts: { total: number; last1m: number; last5m: number; last1h: number }) {
  workerCallCounts = counts;
}

export function getWorkerCallCounts() { return workerCallCounts; }

/** Copy the worker's current-load call count to the main thread (for the dashboard debug UI). */
export function setWorkerApiCalls(n: number) {
  workerApiCallsCurrentLoad = n;
}

/** Total API calls made by the main thread + worker since the page loaded. */
export function getTotalApiCalls() {
  return requestCount + workerApiCallsSession;
}

/** Total API calls made today (persistent). Worker calls are added via addWorkerApiCalls(). */
export function getSessionTotalApiCalls() {
  return sessionTotal;
}

/** Add worker calls that happened between two RESULT messages without double counting. */
export function addWorkerApiCalls(delta: number) {
  if (delta > 0) {
    workerApiCallsSession += delta;
    sessionTotal += delta;
    saveSessionTotal();
  }
}

function logAPICall() {
  const now = Date.now();
  callLog.push(now);
  if (callLog.length > 5000) callLog.shift();
  requestCount++;
  sessionTotal++;
  saveSessionTotal();
}

function captureRateLimitHeaders(headers: Headers) {
  const limit = headers.get('X-RateLimit-Limit');
  const remaining = headers.get('X-RateLimit-Remaining');
  const reset = headers.get('X-RateLimit-Reset');
  if (limit && remaining && reset) {
    latestRateLimit = {
      limit: parseInt(limit, 10),
      remaining: parseInt(remaining, 10),
      reset: parseInt(reset, 10),
    };
  }
}

const MAX_RETRIES = 3;
const INITIAL_RETRY_DELAY_MS = 1000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 502 || status === 503 || status === 504;
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  options: { maxRetries?: number; initialDelayMs?: number } = {}
): Promise<Response> {
  const maxRetries = options.maxRetries ?? MAX_RETRIES;
  const initialDelayMs = options.initialDelayMs ?? INITIAL_RETRY_DELAY_MS;

  let lastError: Error | null = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(url, init);
      if (!res.ok && isRetryableStatus(res.status) && attempt < maxRetries) {
        const retryAfter = res.headers.get('Retry-After');
        const delayMs = retryAfter
          ? Math.max(parseInt(retryAfter, 10) * 1000, initialDelayMs)
          : initialDelayMs * 2 ** attempt;
        await sleep(delayMs);
        continue;
      }
      return res;
    } catch (e) {
      lastError = e instanceof Error ? e : new Error(String(e));
      if (attempt < maxRetries) {
        const delayMs = initialDelayMs * 2 ** attempt;
        await sleep(delayMs);
      }
    }
  }
  throw lastError || new Error(`Request failed after ${maxRetries} retries: ${url}`);
}

export async function saveSession(pat: string): Promise<void> {
  const res = await fetchWithRetry(`${API_BASE}/api/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pat }),
    credentials: 'include',
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `Session save failed: ${res.status}`);
  }
}

export async function checkSession(): Promise<{ active: boolean; user: string | null; error?: string; message?: string }> {
  const res = await fetchWithRetry(`${API_BASE}/api/session`, {
    method: 'GET',
    credentials: 'include',
  });
  if (!res.ok) return { active: false, user: null };
  const data = await res.json().catch(() => ({ active: false, user: null }));
  return {
    active: !!data.active,
    user: data.user || null,
    error: data.error || undefined,
    message: data.message || undefined,
  };
}

export async function clearSession(): Promise<void> {
  await fetchWithRetry(`${API_BASE}/api/session`, {
    method: 'DELETE',
    credentials: 'include',
  });
}

// Deduplicate identical in-flight requests so multiple callers share one network
// call (e.g. Reports and Visualisation fetching the same repo PRs).
const inFlight = new Map<string, Promise<Response>>();

async function githubFetch(path: string): Promise<Response> {
  const url = `${API_BASE}/api/github/${path}`;

  const existing = inFlight.get(url);
  if (existing) {
    const res = await existing;
    return res.clone();
  }

  logAPICall();

  const promise = fetchWithRetry(url, {
    method: 'GET',
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });
  inFlight.set(url, promise);

  try {
    const res = await promise;
    captureRateLimitHeaders(res.headers);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        const serverMsg = typeof data.error === 'string' ? data.error : '';
        const knownGeneric = /^(No session|Invalid session|No PAT configured)$/i.test(serverMsg);
        throw new AuthError(
          serverMsg && !knownGeneric
            ? serverMsg
            : 'Your session has expired. Please log in again or re-enter your PAT in Settings.'
        );
      }
      throw new Error(data.error || `GitHub proxy error ${res.status} for: ${path}`);
    }
    return res.clone();
  } finally {
    inFlight.delete(url);
  }
}

export async function fetchRateLimit(): Promise<{ limit: number; remaining: number; reset: number }> {
  const res = await githubFetch('rate_limit');
  const data = await res.json();
  const core = data.resources?.core;
  if (core) {
    latestRateLimit = { limit: core.limit, remaining: core.remaining, reset: core.reset };
  }
  return latestRateLimit!;
}

export async function proxyGitHub(path: string): Promise<any> {
  const res = await githubFetch(path);
  return res.json();
}

export async function proxyGitHubWithHeaders(path: string): Promise<{ data: any; headers: Headers }> {
  const res = await githubFetch(path);
  return { data: await res.json(), headers: res.headers };
}
