import { decrypt } from './crypto';
import { parseCookies } from './cookie';

const COOKIE_NAME = 'rr_session';

export async function requirePAT(
  request: Request,
  secret: string
): Promise<{ pat: string } | Response> {
  const cookies = parseCookies(request.headers.get('cookie'));
  const session = cookies[COOKIE_NAME];
  if (!session) {
    return new Response(JSON.stringify({ error: 'No session' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let pat: string;
  try {
    pat = await decrypt(session, secret);
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid session' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (!pat || pat.trim() === '') {
    return new Response(JSON.stringify({ error: 'No PAT configured' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  return { pat };
}
