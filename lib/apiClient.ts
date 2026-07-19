const API_BASE = '';

/** Error thrown when the session/token is missing or rejected (HTTP 401). */
export class AuthError extends Error {}

/** Detect auth-failure messages that have crossed worker/thread boundaries as plain strings. */
export function isAuthErrorMessage(message: string): boolean {
  return /unauthorized|session has expired|re-enter your pat|rejected your token|log in again/i.test(message);
}

export let requestCount = 0;
export function resetRequestCount() { requestCount = 0; }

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

export async function checkSession(): Promise<{ active: boolean; user: string | null }> {
  const res = await fetchWithRetry(`${API_BASE}/api/session`, {
    method: 'GET',
    credentials: 'include',
  });
  if (!res.ok) return { active: false, user: null };
  const data = await res.json().catch(() => ({ active: false, user: null }));
  return { active: !!data.active, user: data.user || null };
}

export async function clearSession(): Promise<void> {
  await fetchWithRetry(`${API_BASE}/api/session`, {
    method: 'DELETE',
    credentials: 'include',
  });
}

export async function proxyGitHub(path: string): Promise<any> {
  requestCount++;
  const res = await fetchWithRetry(`${API_BASE}/api/github/${path}`, {
    method: 'GET',
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });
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
  return res.json();
}
