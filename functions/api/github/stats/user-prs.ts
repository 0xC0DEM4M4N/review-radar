import type { PagesFunction } from '@cloudflare/workers-types';
import { requirePAT } from '../../../lib/session';
import { checkRateLimit } from '../../../lib/rateLimit';

/**
 * PRs opened by a user in a date range, with lines added/removed.
 *
 * GitHub's REST search API does not return additions/deletions, so this runs a
 * fixed GraphQL search server-side. Only the search inputs are accepted from the
 * client, never a raw query, so the endpoint can't be used as an open GraphQL proxy.
 *
 * GET /api/github/stats/user-prs?user=<login>&from=YYYY-MM-DD&to=YYYY-MM-DD[&org=<org>][&cursor=<cursor>]
 */

const QUERY = `
query($q: String!, $cursor: String) {
  search(query: $q, type: ISSUE, first: 100, after: $cursor) {
    issueCount
    pageInfo { hasNextPage endCursor }
    nodes {
      ... on PullRequest {
        url additions deletions
        repository { name nameWithOwner }
      }
    }
  }
}
`;

// GitHub logins: letters, digits and hyphens (up to 39 chars). Enterprise Managed
// Users add an underscore + company shortcode (e.g. jdoe_acme), so allow _ and a
// longer length. No spaces, colons or quotes, so a login can't add search qualifiers.
// Allow the [bot] suffix so app accounts (e.g. dependabot[bot]) can be looked up too.
const LOGIN_REGEX = /^[A-Za-z0-9](?:[A-Za-z0-9_-]{0,59})(?:\[bot\])?$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const CURSOR_REGEX = /^[A-Za-z0-9+/=_-]{1,200}$/;

function json(body: unknown, status: number, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'X-Content-Type-Options': 'nosniff', ...extra },
  });
}

function isValidDate(s: string): boolean {
  if (!DATE_REGEX.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const rateLimit = await checkRateLimit(context.request, 'github-user-stats', {
    limit: 300,
    windowMs: 60 * 1000,
  });
  if (!rateLimit.allowed) {
    return json({ error: 'Rate limit exceeded' }, 429, rateLimit.headers);
  }

  const secret = context.env.SESSION_SECRET;
  if (!secret) return json({ error: 'SESSION_SECRET not configured' }, 500);

  const patResult = await requirePAT(context.request, secret);
  if (patResult instanceof Response) return patResult;
  const { pat } = patResult;

  const params = new URL(context.request.url).searchParams;
  const user = (params.get('user') || '').trim();
  const from = params.get('from') || '';
  const to = params.get('to') || '';
  const org = (params.get('org') || '').trim();
  const cursor = params.get('cursor') || '';

  if (!LOGIN_REGEX.test(user)) return json({ error: `Invalid GitHub username: ${user.slice(0, 50)}` }, 400);
  if (!isValidDate(from) || !isValidDate(to) || from > to) return json({ error: 'Invalid date range' }, 400);
  if (org && !LOGIN_REGEX.test(org)) return json({ error: 'Invalid org' }, 400);
  if (cursor && !CURSOR_REGEX.test(cursor)) return json({ error: 'Invalid cursor' }, 400);

  let q = `is:pr author:${user} created:${from}..${to}`;
  if (org) q += ` org:${org}`;

  let githubRes: Response;
  try {
    githubRes = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${pat}`,
        'Content-Type': 'application/json',
        'User-Agent': 'ReviewRadar',
      },
      body: JSON.stringify({ query: QUERY, variables: { q, cursor: cursor || null } }),
    });
  } catch {
    return json({ error: 'GitHub request failed' }, 502);
  }

  const rlHeaders: Record<string, string> = {};
  for (const name of ['X-RateLimit-Limit', 'X-RateLimit-Remaining', 'X-RateLimit-Reset', 'X-RateLimit-Used']) {
    const value = githubRes.headers.get(name);
    if (value) rlHeaders[name] = value;
  }

  if (githubRes.status === 401) {
    return json(
      {
        error:
          'GitHub rejected your token (it may be expired or revoked). Please re-enter your PAT in Settings or log in again.',
      },
      401
    );
  }

  const body = (await githubRes.json().catch(() => null)) as
    | { data?: { search?: unknown }; errors?: { message?: string; type?: string }[]; message?: string }
    | null;

  if (!githubRes.ok || !body) {
    const msg = body?.message || `status ${githubRes.status}`;
    return json({ error: `GitHub API error ${githubRes.status}: ${msg}` }, githubRes.status || 502, rlHeaders);
  }

  // GraphQL reports problems (e.g. an unknown author) as 200 + errors[], sometimes
  // alongside an empty search result, so treat any error as a failure.
  if (body.errors?.length || !body.data?.search) {
    if (!body.errors?.length) return json({ error: 'Unexpected GitHub response' }, 502, rlHeaders);
    const msg = body.errors.map((e) => e.message).filter(Boolean).join('; ') || 'GraphQL error';
    const status = body.errors.some((e) => e.type === 'RATE_LIMITED') ? 429 : 422;
    return json({ error: msg }, status, rlHeaders);
  }

  return json(body.data!.search, 200, { ...rlHeaders, 'Cache-Control': 'private, max-age=60' });
};
