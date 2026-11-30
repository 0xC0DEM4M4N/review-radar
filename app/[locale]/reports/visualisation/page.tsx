'use client';

import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import Layout from '@/components/Layout';
import { useTranslations } from 'next-intl';
import { useAppStore, type PR } from '@/lib/store';
import { hasEnoughApprovals } from '@/lib/approvals';
import { checkSession, proxyGitHub } from '@/lib/apiClient';
import { computeComplexity } from '@/lib/complexity';
import GitHubOAuthButton from '@/components/GitHubOAuthButton';
import DashboardRepoSelector from '@/components/DashboardRepoSelector';
import styles from './visualisation.module.css';

/* ------------------------------------------------------------------ */
/*  Types                                                             */
/* ------------------------------------------------------------------ */

type Review = { state: string; user?: { login: string }; submitted_at?: string; created_at?: string };
type BuildStatus = { state: string; conclusion: string | null };
type PRFile = { filename: string; additions: number; deletions: number; changes: number; status: string };

/* ------------------------------------------------------------------ */
/*  Utility / fetch helpers                                           */
/* ------------------------------------------------------------------ */

function loadJSON<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function getStoredRepos(): string[] {
  return loadJSON<string[]>('github-repos', []);
}

function getSelectedRepos(): string[] {
  return loadJSON<string[]>('selected-repos', []);
}

function getCachedPRs(): PR[] {
  return loadJSON<PR[]>('reviewradar-prs', []);
}

async function fetchRepoPRs(repo: string): Promise<{ prs: PR[]; error: string | null }> {
  const prs: PR[] = [];
  for (let page = 1; page <= 5; page++) {
    try {
      const data = await proxyGitHub(
        `repos/${repo}/pulls?state=open&per_page=100&page=${page}&sort=updated&direction=desc`
      );
      if (!Array.isArray(data) || data.length === 0) break;
      prs.push(...data);
      if (data.length < 100) break;
    } catch (e) {
      return { prs, error: (e as Error).message };
    }
  }
  return { prs, error: null };
}

async function fetchUserSearchPRs(): Promise<PR[]> {
  try {
    const q = encodeURIComponent('is:open is:pr author:@me review-requested:@me');
    const data = await proxyGitHub(`search/issues?q=${q}&per_page=100`);
    if (data && data.items) return data.items;
    return [];
  } catch {
    return [];
  }
}

async function fetchReviews(pr: PR): Promise<Review[]> {
  try {
    const repoMatch = (pr.repository_url || pr.url || '').match(/repos\/([^/]+\/[^/]+)/);
    if (!repoMatch || !pr.number) return [];
    const data = await proxyGitHub(`repos/${repoMatch[1]}/pulls/${pr.number}/reviews`);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

async function fetchBuildStatus(pr: PR): Promise<BuildStatus> {
  try {
    if (!pr.head || !pr.head.sha) return { state: 'unknown', conclusion: null };
    const repoMatch = (pr.repository_url || pr.url || '').match(/repos\/([^/]+\/[^/]+)/);
    if (!repoMatch) return { state: 'unknown', conclusion: null };
    const checksData = await proxyGitHub(`repos/${repoMatch[1]}/commits/${pr.head.sha}/check-runs`);
    const bs: BuildStatus = { state: 'unknown', conclusion: null };
    if (checksData.check_runs && checksData.check_runs.length > 0) {
      const statuses: string[] = checksData.check_runs.map((run: any) => run.status);
      const conclusions: string[] = checksData.check_runs.map((run: any) => run.conclusion).filter(Boolean);
      if (statuses.includes('in_progress') || statuses.includes('queued')) {
        bs.state = 'in_progress';
      } else if (statuses.every((s) => s === 'completed')) {
        if (conclusions.includes('failure') || conclusions.includes('cancelled')) {
          bs.state = 'failure';
        } else if (conclusions.every((c) => c === 'success' || c === 'neutral' || c === 'skipped')) {
          bs.state = 'success';
        } else {
          bs.state = 'pending';
        }
      } else {
        bs.state = 'in_progress';
      }
      bs.conclusion = conclusions[0] || null;
    }
    return bs;
  } catch {
    return { state: 'unknown', conclusion: null };
  }
}

async function fetchPRFiles(pr: PR): Promise<{ files: PRFile[]; additions: number; deletions: number; changed_files: number }> {
  try {
    const repoMatch = (pr.repository_url || pr.url || '').match(/repos\/([^/]+\/[^/]+)/);
    if (!repoMatch || !pr.number) return { files: [], additions: 0, deletions: 0, changed_files: 0 };
    const allFiles: PRFile[] = [];
    let page = 1;
    while (page <= 5) {
      const data = await proxyGitHub(`repos/${repoMatch[1]}/pulls/${pr.number}/files?per_page=100&page=${page}`);
      if (!Array.isArray(data) || data.length === 0) break;
      allFiles.push(...data);
      if (data.length < 100) break;
      page++;
    }
    let additions = 0;
    let deletions = 0;
    for (const f of allFiles) {
      additions += f.additions || 0;
      deletions += f.deletions || 0;
    }
    return {
      files: allFiles.map((f: any) => ({
        filename: f.filename,
        additions: f.additions,
        deletions: f.deletions,
        changes: f.changes,
        status: f.status,
      })),
      additions,
      deletions,
      changed_files: allFiles.length,
    };
  } catch {
    return { files: [], additions: 0, deletions: 0, changed_files: 0 };
  }
}

async function fetchLivePRs(
  repos: string[],
  setStatusMsg: (msg: string) => void,
  t: any
): Promise<{ prs: PR[]; errors: string[] }> {
  let rawPRs: PR[] = [];
  const errors: string[] = [];

  if (repos.length > 0) {
    setStatusMsg(t('fetchingPRs', { count: repos.length }));
    const results = await Promise.all(repos.map((r) => fetchRepoPRs(r).then((res) => ({ repo: r, ...res }))));
    for (const r of results) {
      rawPRs.push(...r.prs);
      if (r.error) errors.push(`${r.repo}: ${r.error}`);
    }
  } else {
    setStatusMsg(t('fetchingYourPRs'));
    rawPRs = await fetchUserSearchPRs();
  }
  if (rawPRs.length === 0) return { prs: [], errors };

  setStatusMsg(t('fetchingReviews', { count: rawPRs.length }));
  const withReviews: PR[] = [];
  for (let i = 0; i < rawPRs.length; i += 10) {
    const batch = rawPRs.slice(i, i + 10);
    const resolved = await Promise.all(batch.map((pr) => fetchReviews(pr).then((r) => ({ ...pr, reviews: r }))));
    withReviews.push(...resolved);
  }

  setStatusMsg(t('fetchingBuildStatus', { count: withReviews.length }));
  const withBuild: PR[] = [];
  for (let i = 0; i < withReviews.length; i += 10) {
    const batch = withReviews.slice(i, i + 10);
    const resolved = await Promise.all(batch.map((pr) => fetchBuildStatus(pr).then((bs) => ({ ...pr, buildStatus: bs as any }))));
    withBuild.push(...resolved);
  }

  setStatusMsg(t('fetchingFileSizes', { count: withBuild.length }));
  const withFiles: PR[] = [];
  for (let i = 0; i < withBuild.length; i += 10) {
    const batch = withBuild.slice(i, i + 10);
    const resolved = await Promise.all(batch.map((pr) => fetchPRFiles(pr).then((fd) => ({ ...pr, ...fd }))));
    withFiles.push(...resolved);
  }

  return { prs: withFiles, errors };
}

/* ------------------------------------------------------------------ */
/*  Radar math                                                        */
/* ------------------------------------------------------------------ */

const CX = 300;
const CY = 300;
const MAX_R = 260;
const MIN_R = 32;

const SECTORS = [
  { key: 'low', label: 'Low', start: -90, end: 30, color: 'var(--green)' },
  { key: 'medium', label: 'Medium', start: 30, end: 150, color: 'var(--amber)' },
  { key: 'high', label: 'High', start: 150, end: 270, color: 'var(--red)' },
];

function polar(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function ageToRadius(ageDays: number, maxAgeDays: number) {
  const max = Math.max(1, maxAgeDays);
  const t = Math.min(1, Math.log(1 + ageDays) / Math.log(1 + max));
  return MAX_R - t * (MAX_R - MIN_R);
}

function hashJitter(id: number, spread: number) {
  const h = ((id * 2654435761) % 1000) / 1000;
  return (h - 0.5) * spread;
}

function getComplexitySector(complexity: number) {
  if (complexity < 34) return SECTORS[0];
  if (complexity < 67) return SECTORS[1];
  return SECTORS[2];
}

function complexityAngle(pr: PR) {
  const cpx = pr.complexity ?? (pr.files ? computeComplexity(pr.files) : 0);
  const sector = getComplexitySector(cpx);
  const mid = (sector.start + sector.end) / 2;
  const jitter = hashJitter(pr.id, sector.end - sector.start - 24);
  return mid + jitter;
}

function getAgeDays(pr: PR) {
  const hours = (Date.now() - new Date(pr.created_at).getTime()) / 36e5;
  return hours / 24;
}

function formatAge(ageDays: number) {
  if (ageDays < 1) return '< 1d';
  if (ageDays < 7) return `${Math.round(ageDays)}d`;
  const weeks = Math.floor(ageDays / 7);
  const days = Math.round(ageDays % 7);
  return days > 0 ? `${weeks}w ${days}d` : `${weeks}w`;
}

function getRepoName(pr: PR) {
  const url = pr.repository_url || pr.url || '';
  const m = url.match(/repos\/([^/]+\/[^/]+)/);
  return m ? m[1] : 'unknown';
}

function getConsolidatedReviews(pr: PR) {
  const reviews = pr.reviews || [];
  const byUser: Record<string, Review> = {};
  reviews.forEach((review) => {
    const userName = review.user?.login;
    if (!userName) return;
    if (review.state !== 'APPROVED' && review.state !== 'CHANGES_REQUESTED') return;
    const existing = byUser[userName];
    const newDate = new Date(review.submitted_at || review.created_at || 0);
    if (!existing || newDate > new Date(existing.submitted_at || existing.created_at || 0)) {
      byUser[userName] = review;
    }
  });
  return Object.values(byUser);
}

function isBlocked(pr: PR) {
  const consolidated = getConsolidatedReviews(pr);
  const hasChangesRequested = consolidated.some((r) => r.state === 'CHANGES_REQUESTED');
  const buildFailed = pr.buildStatus?.state === 'failure';
  const needsRebase = pr.mergeable_state === 'dirty';
  return hasChangesRequested || buildFailed || needsRebase;
}

function isApproved(pr: PR) {
  return hasEnoughApprovals(pr, getConsolidatedReviews(pr).filter((r) => r.state === 'APPROVED').length);
}

function needsMyReview(pr: PR, currentUser: string | null) {
  if (!currentUser) return false;
  const isNotByMe = (pr.user?.login || '').toLowerCase() !== currentUser.toLowerCase();
  const isNotDraft = !pr.draft;
  const hasNotReviewedByMe = !pr.reviews?.some((r) => r.user?.login?.toLowerCase() === currentUser.toLowerCase());
  const needsMoreApprovals = !hasEnoughApprovals(pr, getConsolidatedReviews(pr).filter((r) => r.state === 'APPROVED').length);
  return isNotByMe && isNotDraft && hasNotReviewedByMe && needsMoreApprovals;
}

function getDotSize(pr: PR) {
  const totalLines = (pr.additions || 0) + (pr.deletions || 0);
  const fileBoost = Math.min(5, (pr.changed_files || 0) * 0.15);
  return Math.max(4, Math.min(18, 4 + Math.sqrt(totalLines) * 0.1 + fileBoost));
}

/* ------------------------------------------------------------------ */
/*  Sector wedge path                                                 */
/* ------------------------------------------------------------------ */

function sectorPath(cx: number, cy: number, r: number, startDeg: number, endDeg: number) {
  const start = polar(cx, cy, r, startDeg);
  const end = polar(cx, cy, r, endDeg);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y} Z`;
}

/* ------------------------------------------------------------------ */
/*  Reference rings relative to data                                  */
/* ------------------------------------------------------------------ */

function buildReferenceRings(maxAgeDays: number) {
  const rings: { days: number; label: string }[] = [];
  if (maxAgeDays >= 1) rings.push({ days: 1, label: '1d' });
  if (maxAgeDays >= 7) rings.push({ days: 7, label: '1wk' });
  if (maxAgeDays >= 14) rings.push({ days: 14, label: '2wk' });
  // Anchor the outer edge to the actual data range.
  const last = rings[rings.length - 1];
  if (!last || last.days < maxAgeDays) {
    rings.push({ days: maxAgeDays, label: formatAge(maxAgeDays) });
  }
  return rings;
}

/* ------------------------------------------------------------------ */
/*  Page                                                              */
/* ------------------------------------------------------------------ */

export default function VisualisationPage() {
  const params = useParams();
  const locale = (params?.locale as string) || 'en';
  const t = useTranslations('reports');
  const currentUser = useAppStore((s) => s.currentUser);
  const { selectedRepos } = useAppStore();

  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'radar' | 'noPat' | 'noRepos' | 'noData'>('radar');
  const [prs, setPRs] = useState<PR[]>([]);
  const [savedRepos, setSavedRepos] = useState<string[]>(() => getStoredRepos());
  const [statusMsg, setStatusMsg] = useState('');
  const [filter, setFilter] = useState('all');
  const [repoErrors, setRepoErrors] = useState<string[]>([]);
  const [selectedPR, setSelectedPR] = useState<PR | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  /* ---------- active repo list (reacts to settings/selector changes) ---------- */

  const activeRepos = useMemo(() => {
    const validSelected = Array.from(selectedRepos).filter((r) => savedRepos.includes(r));
    return validSelected.length > 0 ? validSelected : savedRepos;
  }, [selectedRepos, savedRepos]);

  // Hide PRs from repos that are no longer selected/saved without fetching again.
  const visiblePRs = useMemo(() => {
    const repoSet = new Set(activeRepos);
    return prs.filter((pr) => repoSet.has(getRepoName(pr)));
  }, [prs, activeRepos]);

  /* ---------- data loading ---------- */

  const loadData = useCallback(async () => {
    const repos = activeRepos;
    if (repos.length === 0) {
      setLoading(false);
      setView('noRepos');
      return;
    }
    const session = await checkSession();
    if (!session.active) {
      setLoading(false);
      setView('noPat');
      return;
    }
    setLoading(true);
    setRepoErrors([]);

    try {
      const { prs: fetched, errors } = await fetchLivePRs(activeRepos, setStatusMsg, t);
      setRepoErrors(errors);
      if (fetched.length > 0) {
        setPRs(fetched);
        setView('radar');
      } else {
        setView('noData');
      }
    } catch {
      setView('noData');
    }
    setLoading(false);
    setStatusMsg('');
  }, [t, activeRepos]);

  const loadDataRef = useRef(loadData);
  loadDataRef.current = loadData;

  // One-time initial load. We use a ref for loadData so this effect doesn't
  // re-fire when activeRepos changes (e.g. after removing a repo in Settings),
  // which would trigger an unnecessary re-fetch.
  useEffect(() => {
    setSavedRepos(getStoredRepos());
    const cached = getCachedPRs();
    if (cached.length > 0) {
      setPRs(cached);
      setView('radar');
      setSelectedPR(cached[0]);
    }
    loadDataRef.current();
  }, []);

  // Keep the repo list in sync when the user changes it on the Settings page
  // in another tab, or returns to this tab after changing it.
  useEffect(() => {
    const refresh = () => setSavedRepos(getStoredRepos());
    window.addEventListener('storage', refresh);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('storage', refresh);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);



  /* ---------- PR metadata (independent of scale) ---------- */

  const prMeta = useMemo(() => {
    return visiblePRs.map((pr) => {
      const angleDeg = complexityAngle(pr);
      const cpx = pr.complexity ?? (pr.files ? computeComplexity(pr.files) : 0);
      const sector = getComplexitySector(cpx);
      const dotR = getDotSize(pr);
      const blocked = isBlocked(pr);
      const approved = isApproved(pr);
      const needsReview = needsMyReview(pr, currentUser);
      const ageDays = getAgeDays(pr);
      return {
        pr,
        angleDeg,
        cpx,
        sector,
        dotR,
        blocked,
        approved,
        needsReview,
        ageDays,
      };
    });
  }, [visiblePRs, currentUser]);

  /* ---------- filters ---------- */

  const FILTER_DEFS = useMemo(() => [
    { key: 'all', label: t('visualisationFilterAll'), test: () => true },
    { key: 'mine', label: t('visualisationFilterMine'), test: (m: any) => m.pr.user?.login?.toLowerCase() === currentUser?.toLowerCase() },
    { key: 'needsAttention', label: t('visualisationFilterNeedsAttention'), test: (m: any) => m.needsReview || m.blocked },
    { key: 'needsReview', label: t('visualisationFilterNeedsReview'), test: (m: any) => m.needsReview },
    { key: 'approved', label: t('approved'), test: (m: any) => m.approved },
    { key: 'blocked', label: t('statusLabel.blocked'), test: (m: any) => m.blocked },
    { key: 'notBlocked', label: t('visualisationFilterNotBlocked'), test: (m: any) => !m.blocked },
    { key: 'olderThanWeek', label: t('visualisationFilterOlderThanWeek'), test: (m: any) => m.ageDays > 7 },
    { key: 'highComplexity', label: t('visualisationFilterHighComplexity'), test: (m: any) => m.cpx >= 67 },
  ], [currentUser, t]);

  const activeFilter = useMemo(() => FILTER_DEFS.find((f) => f.key === filter) || FILTER_DEFS[0], [FILTER_DEFS, filter]);

  const filteredMeta = useMemo(() => {
    return prMeta.filter((m) => activeFilter.test(m));
  }, [prMeta, activeFilter]);

  const filters = useMemo(() => {
    return FILTER_DEFS.map((f) => ({
      key: f.key,
      label: f.label,
      count: prMeta.filter((m) => f.test(m)).length,
    }));
  }, [FILTER_DEFS, prMeta]);

  const repoErrorsFiltered = useMemo(() => {
    const activeSet = new Set(activeRepos);
    return repoErrors.filter((err) => {
      const repo = err.split(':')[0];
      return activeSet.has(repo);
    });
  }, [repoErrors, activeRepos]);

  /* ---------- displayed blips (scale relative to filtered data) ---------- */

  const { displayedBlips, displayMaxAge, referenceRings } = useMemo(() => {
    const dataMaxAge = filteredMeta.length > 0 ? Math.max(...filteredMeta.map((m) => m.ageDays)) : 0;
    const maxAge = Math.max(dataMaxAge, 1);
    const rings = buildReferenceRings(maxAge);
    const blips = filteredMeta.map((m) => {
      const radius = ageToRadius(m.ageDays, maxAge) + hashJitter(m.pr.id, 10);
      const pos = polar(CX, CY, radius, m.angleDeg);
      return { ...m, x: pos.x, y: pos.y, radius };
    });
    return { displayedBlips: blips, displayMaxAge: maxAge, referenceRings: rings };
  }, [filteredMeta]);

  /* ---------- render helpers ---------- */

  const selectedBlip = useMemo(() => {
    if (!selectedPR) return null;
    return displayedBlips.find((b) => b.pr.id === selectedPR.id) || null;
  }, [selectedPR, displayedBlips]);

  /* ---------------------------------------------------------------- */
  /*  JSX                                                             */
  /* ---------------------------------------------------------------- */

  return (
    <Layout
      headerLabel={t('visualisationTitle')}
      loading={loading}
      headerRight={
        <div className="flex items-center gap-3">
          {statusMsg && (
            <span className="hidden max-w-[200px] truncate text-xs text-muted sm:inline">
              {statusMsg}
            </span>
          )}
          <button onClick={loadData} className="rr-btn-primary text-xs">
            {t('refresh')}
          </button>
        </div>
      }
    >
      <div className="mx-auto max-w-[1200px] px-6 pt-5 pb-20">
        {/* no PAT */}
        {view === 'noPat' && (
          <div className="py-20 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-amber/10">
              <svg className="text-amber" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            </div>
            <p className="mb-2 font-sans text-sm font-semibold text-text-primary">{t('noPatTitle')}</p>
            <p className="mb-5 text-sm text-muted">{t('noPatDescription')}</p>
            <div className="flex flex-col items-center gap-3">
              <GitHubOAuthButton />
              <Link href={`/${locale}/settings`} className="rr-btn-primary" style={{ textDecoration: 'none' }}>
                {t('goToSettings')}
              </Link>
            </div>
          </div>
        )}

        {/* no repos */}
        {view === 'noRepos' && (
          <div className="py-20 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full" style={{ background: 'var(--cyan-dim)' }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--cyan)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" /><circle cx="12" cy="12" r="4" />
                <line x1="12" y1="2" x2="12" y2="6" /><line x1="12" y1="18" x2="12" y2="22" />
                <line x1="2" y1="12" x2="6" y2="12" /><line x1="18" y1="12" x2="22" y2="12" />
              </svg>
            </div>
            <p className="mb-2 font-sans text-sm font-semibold text-text-primary">{t('noReposTitle')}</p>
            <p className="mb-5 text-sm text-muted">{t('noReposDescription')}</p>
            <Link href={`/${locale}/settings`} className="rr-btn-primary" style={{ textDecoration: 'none' }}>
              {t('addRepos')}
            </Link>
          </div>
        )}

        {/* no data */}
        {view === 'noData' && (
          <div className="py-20 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full" style={{ background: 'var(--cyan-dim)' }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--cyan)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" /><circle cx="12" cy="12" r="4" />
                <line x1="12" y1="2" x2="12" y2="6" /><line x1="12" y1="18" x2="12" y2="22" />
                <line x1="2" y1="12" x2="6" y2="12" /><line x1="18" y1="12" x2="22" y2="12" />
              </svg>
            </div>
            <p className="mb-2 font-sans text-sm font-semibold text-text-primary">{t('noOpenPRs')}</p>
          </div>
        )}

        {/* radar */}
        {view === 'radar' && (
          <>
            {/* repo errors */}
            {repoErrorsFiltered.length > 0 && (
              <div className="mb-4 rounded-lg border border-red/30 bg-red/5 px-4 py-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-red">{t('repoErrors')}</p>
                <ul className="space-y-1">
                  {repoErrorsFiltered.map((err, i) => (
                    <li key={i} className="text-xs text-red/80">{err}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* repo selector */}
            <div className="mb-4">
              <DashboardRepoSelector savedRepos={savedRepos} />
            </div>

            {/* how-to link */}
            <div className="mb-2 flex items-center justify-end">
              <Link
                href={`/${locale}/guide#step11`}
                className="text-xs font-medium text-muted-dim underline-offset-2 hover:text-cyan hover:underline"
              >
                How to Read the Radar →
              </Link>
            </div>

            {/* filter tabs */}
            <div className="mb-3 flex flex-wrap items-center gap-2">
              {filters.map((f) => (
                <button
                  key={f.key}
                  onClick={() => setFilter(f.key)}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold tracking-wide transition-all ${
                    filter === f.key
                      ? 'bg-cyan text-ink-light'
                      : 'border border-border-faint bg-transparent text-muted hover:border-cyan/40 hover:text-text-primary'
                  }`}
                >
                  {f.label}
                  <span className="ml-1.5 opacity-70">{f.count}</span>
                </button>
              ))}
              <span className="ml-auto text-xs text-muted">
                {displayedBlips.length} / {prMeta.length}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
              {/* SVG radar */}
              <div className="relative mx-auto w-full" style={{ maxWidth: 640 }}>
                <svg
                  ref={svgRef}
                  viewBox="0 0 600 600"
                  className="block h-auto w-full"
                  style={{ overflow: 'visible' }}
                >
                  <defs>
                    <radialGradient id="sweepRadial" cx={CX} cy={CY} r={MAX_R} gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stopColor="var(--cyan)" stopOpacity="0.55" />
                      <stop offset="100%" stopColor="var(--cyan)" stopOpacity="0" />
                    </radialGradient>
                    <filter id="blipGlow">
                      <feGaussianBlur stdDeviation="2.5" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>

                  {/* sector wedges */}
                  {SECTORS.map((s) => (
                    <path
                      key={s.key}
                      d={sectorPath(CX, CY, MAX_R, s.start, s.end)}
                      fill={s.color}
                      fillOpacity="0.08"
                      stroke={s.color}
                      strokeWidth="1"
                      strokeOpacity="0.25"
                    />
                  ))}

                  {/* divider lines between sectors */}
                  {SECTORS.map((s) => {
                    const p = polar(CX, CY, MAX_R, s.start);
                    return (
                      <line
                        key={`line-${s.key}`}
                        x1={CX}
                        y1={CY}
                        x2={p.x}
                        y2={p.y}
                        stroke="var(--muted-dim)"
                        strokeOpacity="0.4"
                        strokeWidth="1"
                      />
                    );
                  })}

                  {/* reference rings */}
                  {referenceRings.map((r) => {
                    const rad = ageToRadius(r.days, displayMaxAge);
                    return (
                      <g key={r.days}>
                        <circle
                          cx={CX}
                          cy={CY}
                          r={rad}
                          fill="none"
                          stroke="var(--muted-dim)"
                          strokeWidth="1"
                          strokeOpacity="0.4"
                          strokeDasharray="4 4"
                        />
                        <text
                          x={CX + 6}
                          y={CY - rad + 4}
                          fill="var(--muted-dim)"
                          fontSize="10"
                          fontFamily="'Space Mono', 'JetBrains Mono', monospace"
                        >
                          {r.label}
                        </text>
                      </g>
                    );
                  })}

                  {/* sector labels */}
                  {SECTORS.map((s) => {
                    const mid = (s.start + s.end) / 2;
                    const pos = polar(CX, CY, MAX_R + 20, mid);
                    return (
                      <text
                        key={`label-${s.key}`}
                        x={pos.x}
                        y={pos.y}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill={s.color}
                        fontSize="11"
                        fontWeight="700"
                        fontFamily="'Space Mono', 'JetBrains Mono', monospace"
                        letterSpacing="0.06em"
                      >
                        {s.label.toUpperCase()}
                      </text>
                    );
                  })}

                  {/* sweep line */}
                  <path
                    className={styles.sweepLine}
                    d={`M${CX},${CY} L${CX + MAX_R},${CY - 1.5} L${CX + MAX_R},${CY + 1.5} Z`}
                    fill="url(#sweepRadial)"
                  />

                  {/* centre marker */}
                  <circle cx={CX} cy={CY} r="3.5" fill="var(--muted-dim)" opacity="0.5" />

                  {/* blips */}
                  {displayedBlips.map((b) => {
                    const isSelected = selectedPR?.id === b.pr.id;
                    return (
                      <g
                        key={b.pr.id}
                        className={styles.blipGroup}
                        style={{ cursor: 'pointer' }}
                        onMouseEnter={() => setSelectedPR(b.pr)}
                        onClick={() => window.open(b.pr.html_url, '_blank', 'noopener,noreferrer')}
                      >
                        {/* blocked outline */}
                        {b.blocked && (
                          <circle
                            cx={b.x}
                            cy={b.y}
                            r={b.dotR + 5}
                            fill="none"
                            stroke="var(--red)"
                            strokeWidth="2"
                            strokeDasharray="4 3"
                            opacity="0.9"
                          />
                        )}

                        {/* selected halo */}
                        {isSelected && (
                          <circle
                            cx={b.x}
                            cy={b.y}
                            r={b.dotR + (b.blocked ? 9 : 7)}
                            fill="none"
                            stroke="var(--text-primary)"
                            strokeOpacity="0.35"
                            strokeWidth="1"
                          />
                        )}

                        {/* glow backing for needs-review dots */}
                        {b.needsReview && (
                          <circle
                            cx={b.x}
                            cy={b.y}
                            r={b.dotR + 3}
                            fill="var(--cyan)"
                            fillOpacity="0.18"
                          />
                        )}

                        {/* ripple ring for needs-review dots */}
                        {b.needsReview && (
                          <circle
                            cx={b.x}
                            cy={b.y}
                            r={b.dotR}
                            fill="none"
                            stroke="var(--cyan)"
                            strokeWidth="1"
                            opacity="0.5"
                            vectorEffect="non-scaling-stroke"
                            className={styles.ripple}
                          />
                        )}

                        {/* core dot */}
                        <circle
                          cx={b.x}
                          cy={b.y}
                          r={b.dotR}
                          fill={b.needsReview ? 'var(--cyan)' : 'transparent'}
                          stroke={b.needsReview ? 'var(--cyan)' : 'var(--muted-dim)'}
                          strokeWidth={b.needsReview ? 0 : 1.5}
                          opacity={b.needsReview ? 0.95 : 0.7}
                        />

                        {/* invisible hit area */}
                        <circle cx={b.x} cy={b.y} r={Math.max(b.dotR + 8, 14)} fill="transparent">
                          <title>{`${b.pr.title} · #${b.pr.number}\n${getRepoName(b.pr)}\nComplexity: ${b.cpx} · Age: ${formatAge(b.ageDays)} · ${b.blocked ? 'Blocked' : b.needsReview ? 'Needs your review' : b.approved ? 'Approved' : 'Open'}`}</title>
                        </circle>
                      </g>
                    );
                  })}


                </svg>

                {/* inline legend */}
                <div className="mt-4 grid grid-cols-2 gap-3 text-xs text-muted sm:grid-cols-3">
                  <div className="flex items-center gap-2">
                    <span className="relative inline-flex h-3 w-3 rounded-full bg-cyan shadow-[0_0_8px_var(--cyan)]" />
                    <span>Needs your review</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-3 w-3 rounded-full border-[1.5px] border-muted-dim bg-transparent" />
                    <span>No action needed</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-3 w-3 rounded-full border-2 border-dashed border-red bg-transparent" />
                    <span>Blocked</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-muted" />
                    <span className="inline-block h-3 w-3 rounded-full bg-muted" />
                    <span>Size = diff</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="inline-block h-2 w-2 rounded-full bg-green/60" />
                    <span className="inline-block h-2 w-2 rounded-full bg-amber/60" />
                    <span className="inline-block h-2 w-2 rounded-full bg-red/60" />
                    <span>Sector = complexity</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="inline-block h-2 w-2 rounded-full border border-muted-dim" />
                    <span>Older → centre</span>
                  </div>
                </div>
              </div>

              {/* details panel */}
              <div className="h-fit rounded-xl border border-border-faint bg-ink-light p-5">
                {!selectedBlip ? (
                  <div className="text-sm text-muted">
                    Hover a dot on the radar to inspect a pull request.
                  </div>
                ) : (
                  <div>
                    <div className="mb-1 text-[10px] font-bold uppercase tracking-widest text-muted-dim">
                      Pull Request
                    </div>
                    <a
                      href={selectedBlip.pr.html_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mb-1 block font-mono text-base font-bold text-text-primary hover:text-cyan"
                    >
                      {getRepoName(selectedBlip.pr)} #{selectedBlip.pr.number}
                    </a>
                    <p className="mb-4 text-sm leading-snug text-muted">{selectedBlip.pr.title}</p>

                    <div className="mb-4 flex flex-wrap gap-2">
                      {selectedBlip.blocked ? (
                        <span className="rounded-md border border-red/40 bg-red/10 px-2 py-1 text-xs font-semibold text-red">
                          Blocked
                        </span>
                      ) : selectedBlip.needsReview ? (
                        <span className="rounded-md border border-cyan/40 bg-cyan/10 px-2 py-1 text-xs font-semibold text-cyan">
                          Needs your review
                        </span>
                      ) : selectedBlip.approved ? (
                        <span className="rounded-md border border-green/40 bg-green/10 px-2 py-1 text-xs font-semibold text-green">
                          Approved
                        </span>
                      ) : (
                        <span className="rounded-md border border-border-faint bg-ink-mid px-2 py-1 text-xs font-semibold text-muted">
                          Open
                        </span>
                      )}
                      <span
                        className="rounded-md px-2 py-1 text-xs font-semibold"
                        style={{
                          background: `color-mix(in srgb, ${selectedBlip.sector.color} 10%, transparent)`,
                          color: selectedBlip.sector.color,
                          border: `1px solid ${selectedBlip.sector.color}`,
                        }}
                      >
                        {selectedBlip.sector.label} complexity
                      </span>
                    </div>

                    <div className="space-y-2 text-sm">
                      <div className="flex justify-between border-b border-border-faint pb-2">
                        <span className="text-muted">Author</span>
                        <span className="font-medium text-text-primary">{selectedBlip.pr.user?.login || 'unknown'}</span>
                      </div>
                      <div className="flex justify-between border-b border-border-faint pb-2">
                        <span className="text-muted">Complexity</span>
                        <span className="font-mono font-semibold" style={{ color: selectedBlip.sector.color }}>
                          {selectedBlip.cpx}/100
                        </span>
                      </div>
                      <div className="flex justify-between border-b border-border-faint pb-2">
                        <span className="text-muted">Open for</span>
                        <span className="font-medium text-text-primary">{formatAge(selectedBlip.ageDays)}</span>
                      </div>
                      <div className="flex justify-between border-b border-border-faint pb-2">
                        <span className="text-muted">Diff size</span>
                        <span className="font-mono font-medium text-text-primary">
                          +{selectedBlip.pr.additions || 0} / -{selectedBlip.pr.deletions || 0} · {selectedBlip.pr.changed_files || 0} files
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted">Reviews</span>
                        <span className="font-medium text-text-primary">
                          {getConsolidatedReviews(selectedBlip.pr).filter((r) => r.state === 'APPROVED').length} approvals
                        </span>
                      </div>
                    </div>

                    <a
                      href={selectedBlip.pr.html_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rr-btn-primary mt-5 block w-full text-center text-xs"
                      style={{ textDecoration: 'none' }}
                    >
                      Open on GitHub →
                    </a>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </Layout>
  );
}
