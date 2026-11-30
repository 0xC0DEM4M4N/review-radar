import type { PagesFunction } from '@cloudflare/workers-types';
import { encrypt } from '../lib/crypto';
import { serializeCookie } from '../lib/cookie';
import { requirePAT } from '../lib/session';

const COOKIE_NAME = 'rr_session';
const PAT_REGEX = /^(ghp_[a-zA-Z0-9]{36}|github_pat_[a-zA-Z0-9_]+)$/;

// Shorter-lived sessions reduce the window of misuse if a cookie is stolen.
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days

function cookieOpts(context: PagesFunctionContext<Env>, maxAge?: number) {
  // Allow local HTTP development (e.g. npm run dev) without breaking the
  // session cookie. Production deployments should always be HTTPS.
  const isSecure = context.request.url.startsWith('https:');
  return {
    httpOnly: true,
    secure: isSecure,
    sameSite: 'Strict',
    path: '/',
    maxAge,
  };
}

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const secret = context.env.SESSION_SECRET;
  if (!secret) {
    return new Response(JSON.stringify({ error: 'SESSION_SECRET not configured' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let body: { pat?: string };
  try {
    body = await context.request.json();
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const pat = body.pat?.trim() || '';
  if (!pat || !PAT_REGEX.test(pat)) {
    return new Response(JSON.stringify({ error: 'Invalid PAT format' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const encrypted = await encrypt(pat, secret);
    const cookie = serializeCookie(COOKIE_NAME, encrypted, cookieOpts(context, SESSION_MAX_AGE_SECONDS));

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Set-Cookie': cookie,
      },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: 'Encryption failed' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const secret = context.env.SESSION_SECRET;
  if (!secret) {
    return new Response(JSON.stringify({ active: false }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const patResult = await requirePAT(context.request, secret);
  if (patResult instanceof Response) {
    return new Response(JSON.stringify({ active: false }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  const { pat } = patResult;

  // Sliding expiration: re-issue the cookie so active users are not logged
  // out mid-use when the original Max-Age is reached.
  const renewedCookie = serializeCookie(COOKIE_NAME, await encrypt(pat, secret), cookieOpts(context, SESSION_MAX_AGE_SECONDS));
  const activeHeaders = { 'Content-Type': 'application/json', 'Set-Cookie': renewedCookie };

  // Verify the token is still valid with GitHub.
  try {
    const userRes = await fetch('https://api.github.com/user', {
      headers: {
        Authorization: `Bearer ${pat}`,
        Accept: 'application/vnd.github.v3+json',
        'User-Agent': 'ReviewRadar',
      },
    });
    if (userRes.status === 401) {
      // GitHub definitively rejected the token (expired/revoked) — kill the
      // cookie so no further calls are made with a dead token.
      const clearedCookie = serializeCookie(COOKIE_NAME, '', cookieOpts(context, 0));
      return new Response(
        JSON.stringify({
          active: false,
          error: 'token_rejected',
          message:
            'GitHub rejected your token. It may be expired, revoked, missing required scopes (read:user and repo for classic PATs; account profile read for fine-grained PATs), or not authorized for your organization\'s SAML SSO.',
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'Set-Cookie': clearedCookie },
        }
      );
    }
    if (!userRes.ok) {
      // Transient GitHub issue (rate limit, 5xx) — the session cookie is
      // valid, so keep the user signed in rather than logging them out.
      return new Response(JSON.stringify({ active: true, user: null }), {
        status: 200,
        headers: activeHeaders,
      });
    }
    const userData = (await userRes.json()) as { login?: string };
    return new Response(JSON.stringify({ active: true, user: userData.login || null }), {
      status: 200,
      headers: activeHeaders,
    });
  } catch {
    // Network failure — session validity unknown; keep the user signed in.
    return new Response(JSON.stringify({ active: true, user: null }), {
      status: 200,
      headers: activeHeaders,
    });
  }
};

export const onRequestDelete: PagesFunction<Env> = async (context) => {
  const cookie = serializeCookie(COOKIE_NAME, '', cookieOpts(context, 0));

  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Set-Cookie': cookie,
    },
  });
};
