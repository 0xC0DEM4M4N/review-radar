'use client';

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useAppStore, PR, DEFAULT_COLUMNS, ColumnKey } from '@/lib/store';
import { getRepoFullNameFromUrl, uniqueRepos } from '@/lib/utils';
import { filterPRs } from '@/lib/dashboardFilters';
import { usePRLoader, type RepoPageState } from '@/workers/usePRLoader';
import PRTable from '@/components/PRTable';
import PRDrawer from '@/components/PRDrawer';
import DashboardShell from '@/components/DashboardShell';
import DashboardFilterPills from '@/components/DashboardFilterPills';
import DashboardFilters from '@/components/DashboardFilters';
import DashboardRepoSelector from '@/components/DashboardRepoSelector';
import DashboardSummaryBar from '@/components/DashboardSummaryBar';
import GitHubOAuthButton from '@/components/GitHubOAuthButton';
import Link from 'next/link';
import { useTranslations, useLocale } from 'next-intl';
import { checkSession, isAuthErrorMessage, setWorkerRateLimit, setWorkerCallCounts, addWorkerApiCalls, setWorkerApiCalls } from '@/lib/apiClient';
import { computeStats } from '@/lib/dashboardStats';

export default function DashboardPage() {
  const store = useAppStore();
  const {
    allPRs,
    currentUser,
    selectedRepos,
    setAllPRs,
    setCurrentUser,
    setSelectedRepos,
    setLastLoadedRepos,
  } = store;

  const t = useTranslations('dashboard');
  const tc = useTranslations('common');
  const locale = useLocale();

  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<{ phase: 'repos' | 'prs'; current: number; total: number } | null>(null);
  const [drawerPR, setDrawerPR] = useState<PR | null>(null);
  const [message, setMessage] = useState<{ text: string; type: string } | null>(null);

  const [savedRepos, setSavedRepos] = useState<string[]>([]);
  const hasAutoLoaded = useRef(false);
  const refreshTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isFirstRepoChangeRef = useRef(true);

  const { load: loadPRsInWorker, loadMore: loadMorePRsInWorker } = usePRLoader();
  const lastWorkerApiCallsRef = useRef(0);

  const [repoPageState, setRepoPageState] = useState<Record<string, RepoPageState>>({});
  const [loadingMore, setLoadingMore] = useState(false);

  const [lastRefreshAt, setLastRefreshAt] = useState<number | null>(null);
  const [timeAgo, setTimeAgo] = useState('');
  const [autoRefreshEnabled, setAutoRefreshEnabled] = useState(false);
  const [apiCalls, setApiCalls] = useState(0);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [debugEnabled, setDebugEnabled] = useState(false);

  // Restore cached PRs on mount so filters (users) are available immediately
  useEffect(() => {
    try {
      const cached = localStorage.getItem('reviewradar-prs');
      if (cached) {
        let parsed = JSON.parse(cached) as PR[];
        if (parsed.length > 0 && allPRs.length === 0) {
          parsed = parsed.map((pr) => {
            if ((pr.additions === undefined || pr.additions === 0) && pr.files?.length) {
              const additions = pr.files.reduce((sum, f) => sum + (f.additions || 0), 0);
              const deletions = pr.files.reduce((sum, f) => sum + (f.deletions || 0), 0);
              return { ...pr, additions, deletions };
            }
            return pr;
          });
          setAllPRs(parsed);
        }
      }
    } catch {
      // ignore parse errors
    }
  }, []);

  // Check session on mount to show user immediately without waiting for the worker
  useEffect(() => {
    checkSession()
      .then((session) => {
        if (session.active && session.user) {
          setCurrentUser(session.user);
        } else if (!session.active) {
          // Session cookie is gone/invalid — clear the persisted login flag so
          // no API calls are fired with a dead session.
          setCurrentUser(null);
          if (session.error === 'token_rejected') {
            setSessionError(session.message || 'GitHub rejected your token. It may be expired, revoked, or missing required scopes.');
          }
        }
        setSessionChecked(true);
      })
      .catch(() => {
        setSessionChecked(true);
      });
  }, []);

  // Migrate column order to include any new default columns
  useEffect(() => {
    const state = useAppStore.getState();
    const currentOrder = state.columnOrder;
    const missing = DEFAULT_COLUMNS.filter((k: ColumnKey) => !currentOrder.includes(k));
    if (missing.length > 0) {
      const newOrder = [...currentOrder];
      for (const key of missing) {
        const defaultIndex = DEFAULT_COLUMNS.indexOf(key);
        let insertIndex = newOrder.length;
        for (let i = defaultIndex - 1; i >= 0; i--) {
          const idx = newOrder.indexOf(DEFAULT_COLUMNS[i]);
          if (idx !== -1) {
            insertIndex = idx + 1;
            break;
          }
        }
        newOrder.splice(insertIndex, 0, key);
      }
      state.setColumnOrder(newOrder);
    }
  }, []);

  useEffect(() => {
    setSavedRepos(JSON.parse(localStorage.getItem('github-repos') || '[]'));
    setDebugEnabled(typeof window !== 'undefined' && window.location.search.includes('debug=true'));
  }, []);

  useEffect(() => {
    const savedSelections = JSON.parse(localStorage.getItem('selected-repos') || '[]');
    setSelectedRepos(new Set(savedSelections));
  }, [setSelectedRepos]);

  // If only one repo is configured and nothing is selected, auto-select it
  useEffect(() => {
    if (savedRepos.length === 1 && selectedRepos.size === 0) {
      const onlyRepo = savedRepos[0];
      setSelectedRepos(new Set([onlyRepo]));
      localStorage.setItem('selected-repos', JSON.stringify([onlyRepo]));
    }
  }, [savedRepos, selectedRepos, setSelectedRepos]);

  const showMsg = useCallback((text: string, type: string) => {
    setMessage({ text, type });
    if (type === 'success') setTimeout(() => setMessage(null), 3000);
  }, []);

  const loadPRs = useCallback(
    ({ silent = false }: { silent?: boolean } = {}) => {
      if (!currentUser) return;
      if (!silent) setLoading(true);

      const repos = uniqueRepos(Array.from(selectedRepos));
      if (repos.length === 0) {
        if (!silent) setLoading(false);
        return;
      }

      const t0 = Date.now();
      setRepoPageState({});
      setLoadingMore(false);
      lastWorkerApiCallsRef.current = 0;
      setWorkerApiCalls(0);

      loadPRsInWorker(repos, {
        onProgress: (phase, current, total) => {
          setProgress({ phase, current, total });
        },
        onResult: (prs, errors, user, complete, apiCalls, pageState, callCounts, rateLimit) => {
          setCurrentUser(user);
          if (apiCalls !== undefined) {
            setApiCalls(apiCalls);
            const delta = apiCalls - lastWorkerApiCallsRef.current;
            if (delta > 0) addWorkerApiCalls(delta);
            lastWorkerApiCallsRef.current = apiCalls;
            setWorkerApiCalls(apiCalls);
          }
          if (pageState) setRepoPageState(pageState);
          if (rateLimit) setWorkerRateLimit(rateLimit);
          if (callCounts) setWorkerCallCounts(callCounts);

          if (silent && prs.length === 0) {
            let hasCachedData = false;
            try {
              const cached = localStorage.getItem('reviewradar-prs');
              if (cached) {
                const parsed = JSON.parse(cached);
                hasCachedData = Array.isArray(parsed) && parsed.length > 0;
              }
            } catch {}
            if (hasCachedData) {
              if (!silent) setLoading(false);
              return;
            }
          }

          setAllPRs(prs);

          if (complete) {
            setProgress(null);

            const elapsed = Date.now() - t0;
            const elapsedStr =
              elapsed < 60000
                ? `${Math.round(elapsed / 1000)}s`
                : `${Math.floor(elapsed / 60000)}m ${Math.round((elapsed % 60000) / 1000)}s`;

            const stripped = prs.map((pr) => {
              const { body, comments, reviews, buildStatus, files, complexityBreakdown, ...rest } = pr as any;
              return {
                ...rest,
                body: body ? body.substring(0, 200) : undefined,
                comments: [],
                reviews: (reviews || []).map((r: any) => ({
                  state: r.state,
                  user: r.user ? { login: r.user.login, avatar_url: r.user.avatar_url } : undefined,
                  submitted_at: r.submitted_at,
                  created_at: r.created_at,
                })),
                buildStatus: buildStatus
                  ? { state: buildStatus.state, conclusion: buildStatus.conclusion }
                  : undefined,
                files: (files || []).map((f: any) => ({
                  filename: f.filename,
                  additions: f.additions,
                  deletions: f.deletions,
                  changes: f.changes,
                  status: f.status,
                })),
                additions: pr.additions,
                deletions: pr.deletions,
                changed_files: pr.changed_files,
                complexity: pr.complexity,
                effort: pr.effort,
                complexityBreakdown: complexityBreakdown
                  ? {
                      score: complexityBreakdown.score,
                      label: complexityBreakdown.label,
                      totalFiles: complexityBreakdown.totalFiles,
                      relevantFiles: complexityBreakdown.relevantFiles,
                      ignoredFiles: complexityBreakdown.ignoredFiles,
                      totalAdditions: complexityBreakdown.totalAdditions,
                      totalDeletions: complexityBreakdown.totalDeletions,
                      weightedChurn: complexityBreakdown.weightedChurn,
                      fileSpread: complexityBreakdown.fileSpread,
                      intensity: complexityBreakdown.intensity,
                      topFiles: (complexityBreakdown.topFiles || []).slice(0, 3).map((f: any) => ({
                        filename: f.filename,
                        weight: f.weight,
                        churn: f.churn,
                        contribution: f.contribution,
                      })),
                    }
                  : undefined,
              };
            });
            try {
              localStorage.setItem('reviewradar-prs', JSON.stringify(stripped));
            } catch (e) {
              console.warn('Failed to cache PRs to localStorage (quota exceeded):', e);
            }

            const discoveredRepos = new Set<string>();
            prs.forEach((pr) => {
              const repoUrl = pr.repository_url || pr.url || '';
              const repoName = getRepoFullNameFromUrl(repoUrl);
              if (repoName && repoName !== 'unknown/unknown') {
                discoveredRepos.add(repoName);
              }
            });

            setLastLoadedRepos(new Set(Array.from(discoveredRepos)));
            setLastRefreshAt(Date.now());

            if (!silent) {
              showMsg(
                t('loadedMessage', { count: prs.length, repoCount: discoveredRepos.size, time: elapsedStr }),
                'success'
              );
            }

            if (errors.length > 0) {
              // Auth failure: clear the login flag so auto-refresh stops
              // hammering the API with a dead session.
              if (errors.some(isAuthErrorMessage)) setCurrentUser(null);
              setTimeout(() => {
                showMsg(
                  `Some repos failed to load:\n${errors.map((e) => `• ${e}`).join('\n')}`,
                  'error'
                );
              }, 100);
            }

            if (!silent) setLoading(false);
          }
        },
        onError: (message) => {
          setProgress(null);
          if (isAuthErrorMessage(message)) setCurrentUser(null);
          showMsg(tc('errorWithMessage', { message }), 'error');
          if (!silent) setLoading(false);
        },
      });
    },
    [selectedRepos, setAllPRs, setCurrentUser, setLastLoadedRepos, showMsg, t, tc, loadPRsInWorker, currentUser]
  );

  const loadMorePRs = useCallback(() => {
    if (loadingMore) return;
    const reposToLoad = uniqueRepos(Object.entries(repoPageState)
      .filter(([, state]) => state.hasMore)
      .map(([repo]) => repo))
      .map((repo) => ({ repo, page: repoPageState[repo].nextPage }));
    if (reposToLoad.length === 0) return;

    setLoadingMore(true);
    loadMorePRsInWorker(reposToLoad, {
      onProgress: (phase, current, total) => {
        setProgress({ phase, current, total });
      },
      onResult: (prs, errors, user, complete, apiCalls, pageState, callCounts, rateLimit) => {
        setCurrentUser(user);
        if (apiCalls !== undefined) {
          setApiCalls(apiCalls);
          const delta = apiCalls - lastWorkerApiCallsRef.current;
          if (delta > 0) addWorkerApiCalls(delta);
          lastWorkerApiCallsRef.current = apiCalls;
          setWorkerApiCalls(apiCalls);
        }
        if (pageState) setRepoPageState(pageState);
        if (rateLimit) setWorkerRateLimit(rateLimit);
        if (callCounts) setWorkerCallCounts(callCounts);
        setAllPRs(prs);

        if (complete) {
          setProgress(null);
          setLoadingMore(false);
        }

        if (errors.length > 0) {
          if (errors.some(isAuthErrorMessage)) setCurrentUser(null);
          setTimeout(() => {
            showMsg(
              `Some repos failed to load more PRs:\n${errors.map((e) => `• ${e}`).join('\n')}`,
              'error'
            );
          }, 100);
        }
      },
      onError: (message) => {
        setProgress(null);
        setLoadingMore(false);
        if (isAuthErrorMessage(message)) setCurrentUser(null);
        showMsg(tc('errorWithMessage', { message }), 'error');
      },
    });
  }, [repoPageState, loadingMore, loadMorePRsInWorker, setAllPRs, setCurrentUser, showMsg, tc]);

  const setupAutoRefresh = useCallback(() => {
    if (refreshTimerRef.current) {
      clearInterval(refreshTimerRef.current);
      refreshTimerRef.current = null;
    }
    const enabled = localStorage.getItem('reviewradar-auto-refresh') === 'true';
    setAutoRefreshEnabled(enabled);
    if (!enabled) return;

    const intervalMinutes = parseInt(localStorage.getItem('reviewradar-refresh-interval') || '5', 10);
    const intervalMs = Math.max(intervalMinutes, 1) * 60 * 1000;

    refreshTimerRef.current = setInterval(() => {
      if (selectedRepos.size === 0) return;
      loadPRs({ silent: true });
    }, intervalMs);
  }, [selectedRepos.size, loadPRs]);

  // Auto-load PRs when selected repos change (only if authenticated)
  useEffect(() => {
    if (selectedRepos.size === 0) return;
    if (!sessionChecked) return;
    if (!currentUser) return;

    const isFirstLoad = !hasAutoLoaded.current;
    hasAutoLoaded.current = true;

    let hasCachedData = false;
    if (isFirstLoad) {
      try {
        const cached = localStorage.getItem('reviewradar-prs');
        if (cached) {
          const parsed = JSON.parse(cached);
          hasCachedData = Array.isArray(parsed) && parsed.length > 0;
        }
      } catch {}
    }

    loadPRs({ silent: isFirstLoad && hasCachedData });
  }, [selectedRepos, loadPRs, sessionChecked, currentUser]);

  // Auto-refresh timer
  useEffect(() => {
    setupAutoRefresh();
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        setupAutoRefresh();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      if (refreshTimerRef.current) clearInterval(refreshTimerRef.current);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [setupAutoRefresh]);

  // Time-since-last-refresh updater
  useEffect(() => {
    if (!lastRefreshAt) return;
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
    const update = () => {
      const diffSec = Math.floor((Date.now() - lastRefreshAt) / 1000);
      if (diffSec < 60) setTimeAgo(rtf.format(-diffSec, 'seconds'));
      else if (diffSec < 3600) setTimeAgo(rtf.format(-Math.floor(diffSec / 60), 'minutes'));
      else setTimeAgo(rtf.format(-Math.floor(diffSec / 3600), 'hours'));
    };
    update();
    const id = setInterval(update, 30000);
    return () => clearInterval(id);
  }, [lastRefreshAt, locale]);

  const filteredPRs = useMemo(
    () =>
      filterPRs(
        allPRs,
        currentUser,
        store.currentFilter,
        store.activeFilters,
        selectedRepos,
        store.selectedUsers,
        store.searchQuery
      ),
    [allPRs, currentUser, store.currentFilter, store.activeFilters, selectedRepos, store.selectedUsers, store.searchQuery]
  );

  const stats = useMemo(() => computeStats(filteredPRs, currentUser), [filteredPRs, currentUser]);

  const unfilteredPRs = useMemo(() => {
    if (selectedRepos.size === 0) return allPRs;
    const selectedRepoSet = new Set(Array.from(selectedRepos).map((r) => r.toLowerCase()));
    return allPRs.filter((pr) => {
      const repo = getRepoFullNameFromUrl(pr.repository_url || pr.url || '');
      return selectedRepoSet.has(repo.toLowerCase());
    });
  }, [allPRs, selectedRepos]);

  const unfilteredCount = unfilteredPRs.length;

  const hasMorePages = useMemo(
    () => Object.values(repoPageState).some((state) => state.hasMore),
    [repoPageState]
  );

  const remainingCount = useMemo(() => {
    let total = 0;
    let allKnown = true;
    for (const state of Object.values(repoPageState)) {
      if (state.totalAvailable == null) { allKnown = false; break; }
      total += state.totalAvailable;
    }
    return allKnown ? Math.max(0, total - allPRs.length) : undefined;
  }, [repoPageState, allPRs.length]);

  const allUsers = useMemo(() => {
    const selectedRepoSet = new Set(Array.from(selectedRepos).map((r) => r.toLowerCase()));
    const set = new Set<string>();
    allPRs.forEach((pr) => {
      if (selectedRepos.size > 0) {
        const repo = getRepoFullNameFromUrl(pr.repository_url || pr.url || '');
        if (!selectedRepoSet.has(repo.toLowerCase())) return;
      }
      const login = pr.user?.login;
      if (login) set.add(login);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allPRs, selectedRepos]);

  // Clear filters whenever the selected repos change. Skip the initial mount
  // so we don't wipe filters restored from the persisted store.
  useEffect(() => {
    if (isFirstRepoChangeRef.current) {
      isFirstRepoChangeRef.current = false;
      return;
    }
    useAppStore.setState({
      currentFilter: 'all',
      activeFilters: { label: null, status: null, author: null, build: null },
      searchQuery: '',
      selectedUsers: [],
    });
  }, [selectedRepos]);

  // Auto-select every author on first load. If the persisted selection only
  // contains users that no longer exist (e.g. from a previous session), reset
  // it so the table doesn't stay empty. Otherwise preserve manual selections.
  useEffect(() => {
    const current = useAppStore.getState().selectedUsers;
    if (allUsers.length === 0) return;

    if (current.length === 0) {
      useAppStore.setState({ selectedUsers: [...allUsers] });
      return;
    }

    const valid = current.filter((u) => allUsers.includes(u));
    if (valid.length === 0) {
      useAppStore.setState({ selectedUsers: [...allUsers] });
    }
  }, [allUsers]);

  return (
    <DashboardShell
      loading={loading}
      onRefresh={() => loadPRs({ silent: false })}
      currentUser={currentUser}
      lastRefreshAt={lastRefreshAt}
      timeAgo={timeAgo}
      autoRefreshEnabled={autoRefreshEnabled}
      progress={progress}
    >
      <div className="mx-auto max-w-[1400px] px-6 pt-5 pb-28">
        {debugEnabled && (
          <div
            style={{
              display: 'flex',
              gap: 16,
              marginBottom: 8,
              fontSize: 11,
              fontFamily: "'Inter', system-ui, sans-serif",
              color: 'var(--muted)',
            }}
          >
            <span>
              PRs: <strong style={{ color: 'var(--text-primary)' }}>{allPRs.length}</strong>
            </span>
            <span>
              User:{" "}
              <strong style={{ color: currentUser ? '#16a34a' : '#dc2626' }}>
                {currentUser || 'none'}
              </strong>
            </span>
            <span>
              Repos: <strong style={{ color: 'var(--text-primary)' }}>{selectedRepos.size}</strong>
            </span>
            <span>
              API: <strong style={{ color: 'var(--text-primary)' }}>{apiCalls}</strong>
            </span>
            {message?.type === 'error' && (
              <span style={{ color: '#dc2626' }}>Error: {message.text.slice(0, 60)}</span>
            )}
          </div>
        )}

        {sessionChecked && currentUser && savedRepos.length === 0 && (
          <div
            style={{
              background: 'rgba(245,158,11,0.12)',
              border: '1px solid rgba(245,158,11,0.25)',
              borderRadius: 8,
              padding: '12px 16px',
              marginBottom: 16,
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap',
              fontSize: 13,
              color: 'var(--amber)',
            }}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ flexShrink: 0 }}
            >
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
              <line x1="9" y1="9" x2="15" y2="15" />
              <line x1="15" y1="9" x2="9" y2="15" />
            </svg>
            <span style={{ flex: 1 }}>
              No repositories configured — add some in{' '}
              <Link href={`/${locale}/settings`} style={{ textDecoration: 'underline', fontWeight: 600 }}>
                Settings
              </Link>{' '}
              to start tracking PRs.
            </span>
          </div>
        )}

        {sessionChecked && !currentUser && (
          <div
            style={{
              background: sessionError ? 'rgba(220,38,38,0.08)' : 'rgba(245,158,11,0.12)',
              border: sessionError ? '1px solid rgba(220,38,38,0.25)' : '1px solid rgba(245,158,11,0.25)',
              borderRadius: 8,
              padding: '12px 16px',
              marginBottom: 16,
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap',
              fontSize: 13,
              color: sessionError ? '#dc2626' : 'var(--amber)',
            }}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ flexShrink: 0 }}
            >
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
            <span style={{ flex: 1 }}>
              {sessionError ? (
                <>
                  {sessionError} Go to{' '}
                  <Link href={`/${locale}/settings`} style={{ textDecoration: 'underline', fontWeight: 600 }}>
                    Settings
                  </Link>{' '}
                  to re-enter your PAT.
                </>
              ) : (
                <>
                  Not signed in — set a <strong>PAT</strong> in{' '}
                  <Link href={`/${locale}/settings`} style={{ textDecoration: 'underline', fontWeight: 600 }}>
                    Settings
                  </Link>{' '}
                  or sign in with GitHub to load PRs. Unauthenticated requests fail and waste your API quota.
                </>
              )}
            </span>
            <GitHubOAuthButton label="Log in with GitHub" className="text-xs py-1.5 px-3" />
          </div>
        )}

        {/* Page header */}
        <div className="mb-5">
          <DashboardRepoSelector savedRepos={savedRepos} />
        </div>

        {/* Filter pills + secondary filters */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <DashboardFilterPills />
          <DashboardFilters />
        </div>

        {/* Table */}
        <PRTable
          onOpenDrawer={setDrawerPR}
          loading={loading}
          variant="dashboard"
          prData={filteredPRs}
          onLoadMore={loadMorePRs}
          hasMoreData={hasMorePages}
          unfilteredCount={unfilteredCount}
          loadingMore={loadingMore}
        />

        {/* Fixed bottom summary bar */}
        <DashboardSummaryBar prData={filteredPRs} unfilteredPRs={unfilteredPRs} currentUser={currentUser} remainingCount={remainingCount} onLoadMore={loadMorePRs} hasMorePages={hasMorePages} />

        {/* Drawer */}
        <PRDrawer pr={drawerPR} onClose={() => setDrawerPR(null)} />

        {/* Toast */}
        <div aria-live="polite" aria-atomic="true" className="sr-only">
          {message?.text}
        </div>
        {message && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-6 right-6 z-[100] max-w-[420px] rounded-lg border-l-[3px] px-4 py-3.5 text-[13px] shadow-md backdrop-blur-sm animate-slide-in"
            style={{
              borderLeftColor:
                message.type === 'error' ? '#dc2626' : message.type === 'success' ? '#16a34a' : '#0891b2',
              background:
                message.type === 'error'
                  ? 'rgba(220,38,38,0.06)'
                  : message.type === 'success'
                    ? 'rgba(22,163,74,0.06)'
                    : 'rgba(8,145,178,0.06)',
              color:
                message.type === 'error' ? '#dc2626' : message.type === 'success' ? '#16a34a' : '#0891b2',
            }}
          >
            <div className="mb-2">{message.text}</div>
            {message.type === 'error' && isAuthErrorMessage(message.text) && (
              <GitHubOAuthButton label="Log in with GitHub" className="text-xs py-1.5 px-3" />
            )}
          </div>
        )}

        {/* Debug panel */}
        {debugEnabled && (
          <DebugPanel
            loading={loading}
            message={message}
            lastRefreshAt={lastRefreshAt}
            allPRs={allPRs}
            currentUser={currentUser}
            selectedReposSize={selectedRepos.size}
            apiCalls={apiCalls}
          />
        )}
      </div>
    </DashboardShell>
  );
}

function DebugPanel({
  loading,
  message,
  lastRefreshAt,
  allPRs,
  currentUser,
  selectedReposSize,
  apiCalls,
}: {
  loading: boolean;
  message: { type: string; text: string } | null;
  lastRefreshAt: number | null;
  allPRs: any[];
  currentUser: string | null;
  selectedReposSize: number;
  apiCalls: number;
}) {
  const [open, setOpen] = useState(false);
  const [netInfo, setNetInfo] = useState({ online: true, type: 'unknown' });

  useEffect(() => {
    setNetInfo({
      online: navigator.onLine,
      type: (navigator as any).connection?.effectiveType || 'unknown',
    });
    const onOnline = () => setNetInfo((p) => ({ ...p, online: true }));
    const onOffline = () => setNetInfo((p) => ({ ...p, online: false }));
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return (
    <div style={{ position: 'fixed', bottom: 80, right: 16, zIndex: 99999 }}>
      <button
        onClick={() => setOpen(!open)}
        style={{
          background: 'var(--ink-light)',
          border: '1px solid var(--border-faint)',
          borderRadius: 8,
          padding: '6px 12px',
          fontSize: 11,
          color: 'var(--muted)',
          cursor: 'pointer',
        }}
      >
        {open ? 'Close Debug' : 'Debug'}
      </button>
      {open && (
        <div
          style={{
            position: 'absolute',
            bottom: '100%',
            right: 0,
            marginBottom: 8,
            width: 320,
            maxHeight: 400,
            overflowY: 'auto',
            background: 'var(--ink-light)',
            border: '1px solid var(--border-faint)',
            borderRadius: 8,
            padding: 12,
            fontSize: 11,
            fontFamily: "'Inter', system-ui, sans-serif",
            color: 'var(--text-primary)',
            boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
          }}
        >
          <div
            style={{
              fontWeight: 700,
              marginBottom: 8,
              fontSize: 12,
              textTransform: 'uppercase',
              letterSpacing: '0.5px',
            }}
          >
            Debug
          </div>
          <div className="flex flex-col gap-1.5">
            <div>
              <span style={{ color: 'var(--muted)' }}>Network:</span> {netInfo.online ? '✅ Online' : '❌ Offline'} ({netInfo.type})
            </div>
            <div>
              <span style={{ color: 'var(--muted)' }}>UA:</span>{' '}
              {typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 60) : 'N/A'}
            </div>
            <div>
              <span style={{ color: 'var(--muted)' }}>Auth User:</span> {currentUser || 'Not signed in'}
            </div>
            <div>
              <span style={{ color: 'var(--muted)' }}>PRs in store:</span> {allPRs.length}
            </div>
            <div>
              <span style={{ color: 'var(--muted)' }}>Selected repos:</span> {selectedReposSize}
            </div>
            <div>
              <span style={{ color: 'var(--muted)' }}>API calls:</span> {apiCalls}
            </div>
            <div>
              <span style={{ color: 'var(--muted)' }}>Loading:</span> {loading ? 'Yes' : 'No'}
            </div>
            <div>
              <span style={{ color: 'var(--muted)' }}>Last Refresh:</span>{' '}
              {lastRefreshAt ? new Date(lastRefreshAt).toLocaleTimeString() : 'Never'}
            </div>
            <div>
              <span style={{ color: 'var(--muted)' }}>Last Error:</span>{' '}
              {message?.type === 'error' ? message.text : 'None'}
            </div>
            <div>
              <span style={{ color: 'var(--muted)' }}>Sample PRs (first 3):</span>
            </div>
            <div style={{ paddingLeft: 8, maxHeight: 120, overflowY: 'auto', fontSize: 10 }}>
              {allPRs.slice(0, 3).map((pr, i) => (
                <div
                  key={i}
                  style={{
                    marginBottom: 4,
                    borderBottom: '1px solid var(--border-faint)',
                    paddingBottom: 4,
                  }}
                >
                  <div>
                    #{pr.number} {pr.title?.slice(0, 40)}
                  </div>
                  <div style={{ color: 'var(--muted)' }}>
                    repo: {pr.repository_url?.slice(0, 40)} user: {pr.user?.login}
                  </div>
                </div>
              ))}
              {allPRs.length === 0 && <div style={{ color: 'var(--muted)' }}>No PRs in store</div>}
            </div>
            <div>
              <span style={{ color: 'var(--muted)' }}>Local Storage keys:</span>
            </div>
            <div style={{ paddingLeft: 8, maxHeight: 80, overflowY: 'auto' }}>
              {(() => {
                const keys: string[] = [];
                for (let i = 0; i < localStorage.length; i++) {
                  const k = localStorage.key(i);
                  if (k) keys.push(k);
                }
                return keys.length > 0
                  ? keys.map((k) => <div key={k} style={{ color: 'var(--muted)' }}>{k}</div>)
                  : <div style={{ color: 'var(--muted)' }}>Empty</div>;
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
