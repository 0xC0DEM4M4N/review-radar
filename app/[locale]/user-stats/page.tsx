'use client';

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import Layout from '@/components/Layout';
import LoadingIllustration from '@/components/LoadingIllustration';
import GitHubOAuthButton from '@/components/GitHubOAuthButton';
import { checkSession, isAuthErrorMessage } from '@/lib/apiClient';
import { fetchCurrentUser } from '@/lib/githubApi';
import {
  fetchUserPRStats,
  isValidLogin,
  parseUserList,
  type UserPRStats,
} from '@/lib/userStats';

type RowState =
  | { user: string; status: 'loading' }
  | { user: string; status: 'done'; stats: UserPRStats }
  | { user: string; status: 'error'; error: string };

const MAX_COMPARE_USERS = 20;

const FONT = "'Inter', system-ui, sans-serif";
const CARD_STYLE: React.CSSProperties = {
  background: 'var(--ink-light)',
  border: '0.5px solid var(--border-faint)',
  borderRadius: '12px',
  padding: '20px',
  overflowX: 'auto',
};
const LABEL_STYLE: React.CSSProperties = {
  display: 'block',
  fontFamily: FONT,
  fontSize: '10px',
  textTransform: 'uppercase',
  letterSpacing: '0.06em',
  color: 'var(--muted)',
  marginBottom: '6px',
};
const TH = 'px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-muted-dim';
const TD: React.CSSProperties = { padding: '10px 12px', fontFamily: FONT, fontSize: '12px', color: 'var(--text-primary)' };

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function startOfYearISO(): string {
  return `${new Date().getUTCFullYear()}-01-01`;
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export default function UserStatsPage() {
  const params = useParams();
  const locale = (params?.locale as string) || 'en';
  const t = useTranslations('userStats');

  const [dateFrom, setDateFrom] = useState(startOfYearISO);
  const [dateTo, setDateTo] = useState(todayISO);
  const [org, setOrg] = useState('');

  const [sessionChecked, setSessionChecked] = useState(false);
  const [noPat, setNoPat] = useState(false);
  const [me, setMe] = useState<string | null>(null);
  const [myRow, setMyRow] = useState<RowState | null>(null);

  const [compareInput, setCompareInput] = useState('');
  const [compareRows, setCompareRows] = useState<RowState[]>([]);
  const [compareNote, setCompareNote] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  // Each load gets an id so results from a superseded load are ignored.
  const loadIdRef = useRef(0);

  const nf = useMemo(() => new Intl.NumberFormat(locale), [locale]);
  const fmtSigned = useCallback(
    (n: number, sign: '+' | '−') => `${sign}${nf.format(Math.abs(n))}`,
    [nf]
  );
  const fmtNet = useCallback((n: number) => fmtSigned(n, n >= 0 ? '+' : '−'), [fmtSigned]);

  const rangeLabel = useMemo(() => {
    const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' };
    const df = new Intl.DateTimeFormat(locale, opts);
    const a = new Date(`${dateFrom}T00:00:00Z`);
    const b = new Date(`${dateTo}T00:00:00Z`);
    if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return '';
    return `${df.format(a)} – ${df.format(b)}`;
  }, [dateFrom, dateTo, locale]);

  const rangeValid = !!dateFrom && !!dateTo && dateFrom <= dateTo;
  const orgValid = !org.trim() || isValidLogin(org.trim());

  const loadUser = useCallback(
    async (user: string, loadId: number, set: (row: RowState) => void) => {
      set({ user, status: 'loading' });
      try {
        const stats = await fetchUserPRStats(user, dateFrom, dateTo, org.trim());
        if (loadIdRef.current === loadId) set({ user, status: 'done', stats });
      } catch (e) {
        const msg = errorMessage(e);
        if (isAuthErrorMessage(msg)) setNoPat(true);
        if (loadIdRef.current === loadId) set({ user, status: 'error', error: msg });
      }
    },
    [dateFrom, dateTo, org]
  );

  const runCompare = useCallback(
    (users: string[], loadId: number) => {
      setCompareRows(users.map((user) => ({ user, status: 'loading' })));
      // Users load in parallel; each row fills in as soon as its data arrives.
      users.forEach((user) =>
        loadUser(user, loadId, (row) =>
          setCompareRows((rows) => rows.map((r) => (r.user === user ? row : r)))
        )
      );
    },
    [loadUser]
  );

  const loadAll = useCallback(
    async (opts: { compareUsers?: string[] } = {}) => {
      if (!rangeValid || !orgValid) return;
      const loadId = ++loadIdRef.current;

      let login = me;
      if (!login) {
        const session = await checkSession().catch(() => ({ active: false, user: null }));
        setSessionChecked(true);
        if (!session.active) {
          setNoPat(true);
          return;
        }
        login = session.user || (await fetchCurrentUser().catch(() => null));
        if (!login) {
          setMyRow({ user: '', status: 'error', error: t('couldNotIdentify') });
          return;
        }
        setMe(login);
      }
      setNoPat(false);

      loadUser(login, loadId, setMyRow);
      const users = opts.compareUsers ?? compareRows.map((r) => r.user);
      if (users.length > 0) runCompare(users, loadId);
    },
    [compareRows, loadUser, me, orgValid, rangeValid, runCompare, t]
  );

  // Load the signed-in user's stats on first visit.
  const initialLoadRef = useRef(false);
  useEffect(() => {
    if (initialLoadRef.current) return;
    initialLoadRef.current = true;
    loadAll();
  }, [loadAll]);

  const onCompare = (e?: React.FormEvent) => {
    e?.preventDefault();
    const all = parseUserList(compareInput);
    const invalid = all.filter((u) => !isValidLogin(u));
    // The signed-in user is always shown first in the table, so don't fetch them twice.
    let users = all.filter((u) => isValidLogin(u) && u.toLowerCase() !== me?.toLowerCase());
    const notes: string[] = [];
    if (invalid.length) notes.push(t('invalidUsers', { users: invalid.join(', ') }));
    if (users.length > MAX_COMPARE_USERS) {
      notes.push(t('tooManyUsers', { max: MAX_COMPARE_USERS }));
      users = users.slice(0, MAX_COMPARE_USERS);
    }
    setCompareNote(notes.join(' '));
    setExpanded(new Set());
    if (users.length === 0) {
      setCompareRows([]);
      return;
    }
    runCompare(users, loadIdRef.current);
  };

  const toggleExpanded = (user: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(user)) next.delete(user);
      else next.add(user);
      return next;
    });

  const anyLoading = myRow?.status === 'loading' || compareRows.some((r) => r.status === 'loading');
  const totalRows = compareRows.length + (myRow ? 1 : 0);
  const doneRows =
    compareRows.filter((r) => r.status !== 'loading').length + (myRow && myRow.status !== 'loading' ? 1 : 0);
  const progress = anyLoading && totalRows > 0 ? Math.max(10, (doneRows / totalRows) * 100) : 0;

  const myStats = myRow?.status === 'done' ? myRow.stats : null;
  const myNet = myStats ? myStats.additions - myStats.deletions : 0;

  return (
    <Layout
      headerLabel={t('title')}
      loading={anyLoading}
      progress={progress}
      headerRight={
        <button
          onClick={() => loadAll()}
          disabled={anyLoading || !rangeValid || !orgValid || noPat}
          className="rounded-lg px-4 py-2 text-sm font-medium transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          style={{ background: 'var(--cyan)', color: 'var(--ink)' }}
        >
          {t('loadData')}
        </button>
      }
    >
      <div className="mx-auto max-w-[1400px] px-6 pt-5 pb-28">
        {noPat ? (
          <div style={{ textAlign: 'center', padding: '80px 32px' }}>
            <p style={{ fontFamily: FONT, fontSize: '14px', color: 'var(--text-primary)', marginBottom: '8px' }}>
              {t('noPatTitle')}
            </p>
            <p style={{ fontSize: '13px', color: 'var(--muted)', marginBottom: '20px' }}>{t('noPatDescription')}</p>
            <div className="flex flex-col items-center gap-3">
              <GitHubOAuthButton />
              <a href={`/${locale}/settings`} className="rr-btn-primary" style={{ textDecoration: 'none' }}>
                {t('goToSettings')}
              </a>
            </div>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '16px' }}>
            <p className="text-sm text-muted">{t('subtitle')}</p>

            {/* Filters */}
            <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <div>
                <label htmlFor="us-from" style={LABEL_STYLE}>{t('from')}</label>
                <input
                  id="us-from"
                  type="date"
                  value={dateFrom}
                  max={dateTo || undefined}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="rounded-lg border border-border-subtle bg-ink-light px-3 py-2 text-[13px] text-text-primary focus:border-cyan focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="us-to" style={LABEL_STYLE}>{t('to')}</label>
                <input
                  id="us-to"
                  type="date"
                  value={dateTo}
                  min={dateFrom || undefined}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="rounded-lg border border-border-subtle bg-ink-light px-3 py-2 text-[13px] text-text-primary focus:border-cyan focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="us-org" style={LABEL_STYLE}>{t('org')}</label>
                <input
                  id="us-org"
                  type="text"
                  value={org}
                  placeholder={t('orgPlaceholder')}
                  onChange={(e) => setOrg(e.target.value)}
                  aria-invalid={!orgValid}
                  className="w-[200px] rounded-lg border border-border-subtle bg-ink-light px-3 py-2 text-[13px] text-text-primary focus:border-cyan focus:outline-none"
                />
              </div>
              {!rangeValid && <p className="pb-2 text-xs text-red">{t('invalidRange')}</p>}
              {!orgValid && <p className="pb-2 text-xs text-red">{t('invalidOrg')}</p>}
            </div>

            {/* Signed-in user */}
            <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-muted">
              {me ? t('yourStats', { user: me }) : t('yourStatsAnon')}
            </h3>

            {(!sessionChecked || myRow?.status === 'loading') && (
              <div style={{ display: 'flex', justifyContent: 'center', padding: '40px 0' }}>
                <LoadingIllustration width={200} height={130} />
              </div>
            )}

            {myRow?.status === 'error' && (
              <div className="rounded-lg border border-red/30 bg-red/5 px-4 py-3 text-xs text-red">{myRow.error}</div>
            )}

            {myStats && (
              <>
                <p style={{ fontFamily: FONT, fontSize: '14px', color: 'var(--text-primary)' }}>
                  {t('summary', {
                    count: myStats.prs,
                    range: rangeLabel,
                    added: fmtSigned(myStats.additions, '+'),
                    removed: fmtSigned(myStats.deletions, '−'),
                    net: fmtNet(myNet),
                  })}
                </p>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '16px' }}>
                  {[
                    { label: t('prsOpened'), value: nf.format(myStats.prs), color: 'var(--cyan)' },
                    { label: t('linesAdded'), value: fmtSigned(myStats.additions, '+'), color: 'var(--green)' },
                    { label: t('linesRemoved'), value: fmtSigned(myStats.deletions, '−'), color: 'var(--red)' },
                    { label: t('net'), value: fmtNet(myNet), color: 'var(--purple)' },
                  ].map((tile) => (
                    <div
                      key={tile.label}
                      className="rr-stat"
                      style={{
                        background: 'var(--ink-light)',
                        border: '0.5px solid var(--border-faint)',
                        borderRadius: '10px',
                        padding: '16px',
                        textAlign: 'center',
                        borderTop: `3px solid ${tile.color}`,
                      }}
                    >
                      <div style={{ fontFamily: FONT, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--muted)', marginBottom: '8px' }}>
                        {tile.label}
                      </div>
                      <div style={{ fontFamily: FONT, fontSize: '28px', fontWeight: 700, color: tile.color }}>{tile.value}</div>
                    </div>
                  ))}
                </div>

                <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-muted">{t('byRepo')}</h3>
                <div className="rr-stat" style={CARD_STYLE}>
                  <RepoTable stats={myStats} t={t} nf={nf} fmtSigned={fmtSigned} />
                </div>
              </>
            )}

            {/* Compare other users */}
            <h3 className="mb-1 mt-4 text-xs font-bold uppercase tracking-wider text-muted">{t('compareTitle')}</h3>
            <form onSubmit={onCompare} style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 360px', maxWidth: '640px' }}>
                <label htmlFor="us-users" style={LABEL_STYLE}>{t('compareLabel')}</label>
                <input
                  id="us-users"
                  type="text"
                  value={compareInput}
                  placeholder={t('comparePlaceholder')}
                  onChange={(e) => setCompareInput(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full rounded-lg border border-border-subtle bg-ink-light px-3 py-2 text-[13px] text-text-primary focus:border-cyan focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={!compareInput.trim() || !rangeValid || !orgValid || !me}
                className="rounded-lg px-4 py-2 text-sm font-medium transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                style={{ background: 'var(--cyan)', color: 'var(--ink)' }}
              >
                {t('compareButton')}
              </button>
            </form>
            {compareNote && <p className="text-xs text-amber">{compareNote}</p>}

            {compareRows.length > 0 && (
              <div className="rr-stat" style={CARD_STYLE}>
                <table className="w-full border-collapse text-[13px]">
                  <thead className="border-b border-border-faint">
                    <tr>
                      <th className={`${TH} text-left`}>{t('colUser')}</th>
                      <th className={`${TH} text-right`}>{t('colPRs')}</th>
                      <th className={`${TH} text-right`}>{t('colAdded')}</th>
                      <th className={`${TH} text-right`}>{t('colRemoved')}</th>
                      <th className={`${TH} text-right`}>{t('colNet')}</th>
                      <th className={`${TH} text-right`}>{t('colRepos')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...(myRow ? [myRow] : []), ...compareRows]
                      .filter((r, i, all) => all.findIndex((x) => x.user.toLowerCase() === r.user.toLowerCase()) === i)
                      .map((row) => {
                        const isMe = !!me && row.user.toLowerCase() === me.toLowerCase();
                        const isOpen = expanded.has(row.user);
                        return (
                          <Fragment key={row.user}>
                            <tr
                              style={{
                                borderBottom: '0.5px solid var(--border-faint)',
                                background: isMe ? 'var(--cyan-dim)' : undefined,
                              }}
                            >
                              <td style={TD}>
                                {row.status === 'done' && row.stats.repos.length > 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => toggleExpanded(row.user)}
                                    aria-expanded={isOpen}
                                    className="inline-flex items-center gap-1.5 text-left hover:opacity-80"
                                    style={{ color: 'var(--cyan)' }}
                                  >
                                    <span aria-hidden="true" style={{ display: 'inline-block', width: '10px' }}>{isOpen ? '▾' : '▸'}</span>
                                    {row.user}
                                  </button>
                                ) : (
                                  <span style={{ paddingLeft: '16px' }}>{row.user}</span>
                                )}
                                {isMe && <span className="ml-2 text-[10px] uppercase tracking-wider text-muted">{t('you')}</span>}
                              </td>
                              {row.status === 'loading' && (
                                <td colSpan={5} style={{ ...TD, textAlign: 'right', color: 'var(--muted)' }}>{t('loading')}</td>
                              )}
                              {row.status === 'error' && (
                                <td colSpan={5} style={{ ...TD, textAlign: 'right', color: 'var(--red)' }}>{row.error}</td>
                              )}
                              {row.status === 'done' && (
                                <>
                                  <td style={{ ...TD, textAlign: 'right' }}>{nf.format(row.stats.prs)}</td>
                                  <td style={{ ...TD, textAlign: 'right', color: 'var(--green)' }}>{fmtSigned(row.stats.additions, '+')}</td>
                                  <td style={{ ...TD, textAlign: 'right', color: 'var(--red)' }}>{fmtSigned(row.stats.deletions, '−')}</td>
                                  <td style={{ ...TD, textAlign: 'right' }}>{fmtNet(row.stats.additions - row.stats.deletions)}</td>
                                  <td style={{ ...TD, textAlign: 'right', color: 'var(--muted)' }}>{nf.format(row.stats.repos.length)}</td>
                                </>
                              )}
                            </tr>
                            {row.status === 'done' && isOpen && (
                              <tr style={{ borderBottom: '0.5px solid var(--border-faint)' }}>
                                <td colSpan={6} style={{ padding: '4px 12px 12px 28px' }}>
                                  <RepoTable stats={row.stats} t={t} nf={nf} fmtSigned={fmtSigned} compact />
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </Layout>
  );
}

function RepoTable({
  stats,
  t,
  nf,
  fmtSigned,
  compact,
}: {
  stats: UserPRStats;
  t: ReturnType<typeof useTranslations>;
  nf: Intl.NumberFormat;
  fmtSigned: (n: number, sign: '+' | '−') => string;
  compact?: boolean;
}) {
  const cell: React.CSSProperties = compact ? { ...TD, padding: '6px 12px' } : TD;
  return (
    <table className="w-full border-collapse text-[13px]">
      <thead className="border-b border-border-faint">
        <tr>
          <th className={`${TH} text-left`}>{t('colRepo')}</th>
          <th className={`${TH} text-right`}>{t('colPRs')}</th>
          <th className={`${TH} text-right`}>{t('colAdded')}</th>
          <th className={`${TH} text-right`}>{t('colRemoved')}</th>
        </tr>
      </thead>
      <tbody>
        {stats.repos.length === 0 ? (
          <tr>
            <td colSpan={4} style={{ padding: '32px', textAlign: 'center', color: 'var(--muted-dim)' }}>
              {t('noPRs')}
            </td>
          </tr>
        ) : (
          stats.repos.map((r) => (
            <tr key={r.repo} style={{ borderBottom: '0.5px solid var(--border-faint)' }}>
              <td style={cell}>
                <a
                  href={`https://github.com/${r.repo}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: 'var(--cyan)', textDecoration: 'none' }}
                >
                  {r.repo}
                </a>
              </td>
              <td style={{ ...cell, textAlign: 'right' }}>{nf.format(r.prs)}</td>
              <td style={{ ...cell, textAlign: 'right', color: 'var(--green)' }}>{fmtSigned(r.additions, '+')}</td>
              <td style={{ ...cell, textAlign: 'right', color: 'var(--red)' }}>{fmtSigned(r.deletions, '−')}</td>
            </tr>
          ))
        )}
      </tbody>
    </table>
  );
}
