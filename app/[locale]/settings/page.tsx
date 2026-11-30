'use client';

import React, { useEffect, useRef, useState } from 'react';
import Layout from '@/components/Layout';
import { useTranslations } from 'next-intl';
import { useAppStore, ColumnKey } from '@/lib/store';
import { saveSession, clearSession, checkSession, getAPICallCount, getLatestRateLimit, fetchRateLimit, getTotalApiCalls, getSessionTotalApiCalls, getWorkerCallCounts } from '@/lib/apiClient';
import GitHubOAuthButton from '@/components/GitHubOAuthButton';
import OnboardingWizard from '@/components/OnboardingWizard';
import { isLightTheme, setThemePreference } from '@/lib/theme';
import { getRepoDefaultColor } from '@/lib/utils';
import { DEFAULT_REQUIRED_APPROVALS, MIN_REQUIRED_APPROVALS, MAX_REQUIRED_APPROVALS, clampRequiredApprovals } from '@/lib/approvals';

interface ColumnConfig {
  id: string;
  label: string;
  visible: boolean;
}

const SETTINGS_SECTIONS = [
  { id: 'auth', labelKey: 'tabAuth' },
  { id: 'repos', labelKey: 'tabRepos' },
  { id: 'refresh', labelKey: 'tabRefresh' },
  { id: 'theme', labelKey: 'tabTheme' },
  { id: 'columns', labelKey: 'tabColumns' },
  { id: 'export', labelKey: 'tabExport' },
  { id: 'data', labelKey: 'tabData' },
  { id: 'api', labelKey: 'tabAPI' },
  { id: 'share', labelKey: 'tabShare' },
] as const;

function loadJSON<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function saveJSON(key: string, value: unknown) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore
  }
}

export default function SettingsPage() {
  const [mounted, setMounted] = useState(false);
  const [activeSection, setActiveSection] = useState<string>(SETTINGS_SECTIONS[0].id);
  const t = useTranslations('settings');

  const scrollToSection = (id: string) => {
    setActiveSection(id);
    document.getElementById(`settings-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    window.history.replaceState(null, '', `#${id}`);
  };

  // GitHub PAT
  const [pat, setPat] = useState('');
  const [patSaved, setPatSaved] = useState(false);
  const [patError, setPatError] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<string | null>(null);
  const [hasPat, setHasPat] = useState(false);

  // Repositories
  const [repoInput, setRepoInput] = useState('');
  const [repos, setRepos] = useState<string[]>([]);
  const [repoBranches, setRepoBranches] = useState<Record<string, string>>({});

  // Auto refresh & notifications
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [refreshInterval, setRefreshInterval] = useState(5);
  const [browserNotifs, setBrowserNotifs] = useState(false);

  // Theme
  const [isLight, setIsLight] = useState(false);

  // Columns
  const [columns, setColumns] = useState<ColumnConfig[]>([]);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const dragOverIdRef = useRef<string | null>(null);

  // API Usage
  const [rateLimit, setRateLimit] = useState<{ limit: number; remaining: number; reset: number } | null>(null);
  const [callCount1m, setCallCount1m] = useState(0);
  const [callCount5m, setCallCount5m] = useState(0);
  const [callCount1h, setCallCount1h] = useState(0);
  const [totalApiCalls, setTotalApiCalls] = useState(0);
  const [sessionApiCalls, setSessionApiCalls] = useState(0);
  const storeColumnOrder = useAppStore((s) => s.columnOrder);
  const setStoreColumnOrder = useAppStore((s) => s.setColumnOrder);
  const repoColors = useAppStore((s) => s.repoColors);
  const setRepoColor = useAppStore((s) => s.setRepoColor);
  const setRepoColors = useAppStore((s) => s.setRepoColors);
  const repoApprovalThresholds = useAppStore((s) => s.repoApprovalThresholds);
  const setRepoApprovalThreshold = useAppStore((s) => s.setRepoApprovalThreshold);
  const setRepoApprovalThresholds = useAppStore((s) => s.setRepoApprovalThresholds);

  const SETTINGS_TO_STORE_KEY: Record<string, ColumnKey> = {
    'pull-request': 'title',
    'author': 'author',
    'status': 'status',
    'my-action': 'myaction',
    'approvals': 'approvals',
    'comments': 'comments',
    'labels': 'labels',
    'build': 'build',
    'files': 'files',
    'size': 'size',
    'complexity': 'complexity',
    'effort': 'effort',
    'created': 'created',
    'updated': 'updated',
    'details': 'details',
  };

  const STORE_TO_SETTINGS_KEY: Record<ColumnKey, string> = {
    'title': 'pull-request',
    'author': 'author',
    'status': 'status',
    'myaction': 'my-action',
    'approvals': 'approvals',
    'comments': 'comments',
    'labels': 'labels',
    'build': 'build',
    'files': 'files',
    'size': 'size',
    'complexity': 'complexity',
    'effort': 'effort',
    'created': 'created',
    'updated': 'updated',
    'details': 'details',
  };

  // Build default columns with translated labels
  useEffect(() => {
    const defaultColumns: ColumnConfig[] = [
      { id: 'pull-request', label: t('colPullRequest'), visible: true },
      { id: 'author', label: t('colAuthor'), visible: true },
      { id: 'status', label: t('colStatus'), visible: true },
      { id: 'my-action', label: t('colMyAction'), visible: true },
      { id: 'approvals', label: t('colApprovals'), visible: true },
      { id: 'comments', label: t('colComments'), visible: true },
      { id: 'labels', label: t('colLabels'), visible: true },
      { id: 'build', label: t('colBuild'), visible: true },
      { id: 'files', label: t('colFiles'), visible: true },
      { id: 'size', label: t('colSize'), visible: true },
      { id: 'complexity', label: t('colComplexity'), visible: true },
      { id: 'effort', label: t('colEffort'), visible: false },
      { id: 'created', label: t('colCreated'), visible: true },
      { id: 'updated', label: t('colUpdated'), visible: true },
      { id: 'details', label: t('colDetails'), visible: true },
    ];

    // Load saved visibility from localStorage, but sync order from Zustand store
    const saved = loadJSON<ColumnConfig[]>('reviewradar-columns', defaultColumns);

    // Reorder to match store's columnOrder
    const ordered: ColumnConfig[] = [];
    const seen = new Set<string>();
    for (const key of storeColumnOrder) {
      const settingsId = STORE_TO_SETTINGS_KEY[key];
      const found = saved.find((c) => c.id === settingsId);
      if (found) {
        ordered.push({ ...found, id: settingsId });
        seen.add(settingsId);
      }
    }
    // Append any missing columns
    for (const col of saved) {
      if (!seen.has(col.id)) {
        ordered.push(col);
      }
    }

    setColumns(ordered);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t]);

  // Load from localStorage
  useEffect(() => {
    setMounted(true);

    checkSession().then(({ active, user, error, message }) => {
      setHasPat(active);
      setPatSaved(active);
      setCurrentUser(user);
      if (error === 'token_rejected') {
        setPatError(message || 'GitHub rejected your token. It may be expired, revoked, or missing required scopes.');
      }
    });

    setRepos(loadJSON<string[]>('github-repos', []));
    setRepoBranches(loadJSON<Record<string, string>>('reviewradar-repo-branches', {}));

    setAutoRefresh(loadJSON('reviewradar-auto-refresh', false));
    setRefreshInterval(loadJSON('reviewradar-refresh-interval', 5));
    setBrowserNotifs(loadJSON('reviewradar-browser-notifs', false));

    setIsLight(isLightTheme());

    fetchRateLimit().then(setRateLimit).catch(() => {});
    const cached = getLatestRateLimit();
    if (cached) setRateLimit(cached);

    const tick = () => {
      const main1m = getAPICallCount(60_000);
      const main5m = getAPICallCount(300_000);
      const main1h = getAPICallCount(3_600_000);
      const w = getWorkerCallCounts();
      setCallCount1m(main1m + w.last1m);
      setCallCount5m(main5m + w.last5m);
      setCallCount1h(main1h + w.last1h);
      setTotalApiCalls(getTotalApiCalls());
      setSessionApiCalls(getSessionTotalApiCalls());
    };
    tick();
    const iv = setInterval(tick, 5_000);
    return () => clearInterval(iv);
  }, []);

  // Highlight the tab of the section currently in view
  useEffect(() => {
    if (!mounted) return;

    // If URL has a hash, scroll to that section
    const hash = window.location.hash.replace('#', '');
    if (hash && SETTINGS_SECTIONS.some((s) => s.id === hash)) {
      const el = document.getElementById(`settings-${hash}`);
      if (el) {
        setActiveSection(hash);
        el.scrollIntoView({ block: 'start' });
      }
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const id = entry.target.id.replace('settings-', '');
            setActiveSection(id);
            window.history.replaceState(null, '', `#${id}`);
          }
        }
      },
      { rootMargin: '-80px 0px -70% 0px' }
    );
    for (const { id } of SETTINGS_SECTIONS) {
      const el = document.getElementById(`settings-${id}`);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [mounted]);

  // Save handlers
  const savePat = async () => {
    setPatError(null);
    try {
      await saveSession(pat);
      const { active, user, error, message } = await checkSession();
      setHasPat(active);
      if (user) setCurrentUser(user);
      if (error === 'token_rejected') {
        setPatError(message || 'GitHub rejected your token. It may be expired, revoked, or missing required scopes.');
      } else {
        setPatSaved(true);
        setPat('');
        setTimeout(() => setPatSaved(false), 2000);
      }
    } catch (e: any) {
      setPatError(e.message || t('patError'));
    }
  };

  const clearPat = async () => {
    try {
      await clearSession();
      setHasPat(false);
      setCurrentUser(null);
      setPat('');
    } catch (e: any) {
      setPatError(e.message || t('patError'));
    }
  };

  const addRepo = () => {
    const trimmed = repoInput.trim();
    if (!trimmed) return;
    if (!trimmed.includes('/')) return;
    if (repos.includes(trimmed)) return;
    const next = [...repos, trimmed];
    setRepos(next);
    saveJSON('github-repos', next);
    // Also auto-select the newly added repo
    const selected = loadJSON<string[]>('selected-repos', []);
    if (!selected.includes(trimmed)) {
      const nextSelected = [...selected, trimmed];
      saveJSON('selected-repos', nextSelected);
    }
    setRepoInput('');
  };

  const removeRepo = (repo: string) => {
    const next = repos.filter((r) => r !== repo);
    setRepos(next);
    saveJSON('github-repos', next);
    // Also deselect the removed repo
    const selected = loadJSON<string[]>('selected-repos', []);
    const nextSelected = selected.filter((r) => r !== repo);
    saveJSON('selected-repos', nextSelected);
    // Clear any custom colour and branch config for the removed repo
    setRepoColor(repo, null);
    setRepoApprovalThreshold(repo, null);
    const nextBranches = { ...repoBranches };
    delete nextBranches[repo];
    setRepoBranches(nextBranches);
    saveJSON('reviewradar-repo-branches', nextBranches);
  };

  const handleAutoRefreshChange = (v: boolean) => {
    setAutoRefresh(v);
    saveJSON('reviewradar-auto-refresh', v);
  };

  const handleRefreshIntervalChange = (v: number) => {
    const clamped = Math.min(60, Math.max(1, v));
    setRefreshInterval(clamped);
    saveJSON('reviewradar-refresh-interval', clamped);
  };

  const handleBrowserNotifsChange = async (v: boolean) => {
    if (v && typeof window !== 'undefined' && 'Notification' in window) {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        setBrowserNotifs(false);
        saveJSON('reviewradar-browser-notifs', false);
        return;
      }
    }
    setBrowserNotifs(v);
    saveJSON('reviewradar-browser-notifs', v);
  };

  const toggleTheme = (light: boolean) => {
    setIsLight(light);
    setThemePreference(light ? 'light' : 'dark');
  };

  // Column drag and drop
  const handleDragStart = (e: React.DragEvent, id: string) => {
    setDraggingId(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id);
  };

  const handleDragOver = (e: React.DragEvent, id: string) => {
    e.preventDefault();
    dragOverIdRef.current = id;
  };

  const handleDrop = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    const sourceId = e.dataTransfer.getData('text/plain') || draggingId;
    if (!sourceId || sourceId === targetId) {
      setDraggingId(null);
      dragOverIdRef.current = null;
      return;
    }
    setColumns((prev) => {
      const fromIndex = prev.findIndex((c) => c.id === sourceId);
      const toIndex = prev.findIndex((c) => c.id === targetId);
      if (fromIndex === -1 || toIndex === -1) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
    setDraggingId(null);
    dragOverIdRef.current = null;
  };

  const handleDragEnd = () => {
    setDraggingId(null);
    dragOverIdRef.current = null;
  };

  const toggleColumnVisibility = (id: string) => {
    setColumns((prev) => {
      const next = prev.map((c) => (c.id === id ? { ...c, visible: !c.visible } : c));
      saveJSON('reviewradar-columns', next);
      applyColumnsToStore(next);
      return next;
    });
  };

  const applyColumnsToStore = (next: ColumnConfig[]) => {
    const visibleKeys: ColumnKey[] = [];
    for (const col of next) {
      if (col.visible) {
        const key = SETTINGS_TO_STORE_KEY[col.id];
        if (key) visibleKeys.push(key);
      }
    }
    setStoreColumnOrder(visibleKeys);
  };

  const saveColumns = () => {
    saveJSON('reviewradar-columns', columns);
    applyColumnsToStore(columns);
  };

  const resetColumns = () => {
    const defaultColumns: ColumnConfig[] = [
      { id: 'pull-request', label: t('colPullRequest'), visible: true },
      { id: 'author', label: t('colAuthor'), visible: true },
      { id: 'status', label: t('colStatus'), visible: true },
      { id: 'my-action', label: t('colMyAction'), visible: true },
      { id: 'approvals', label: t('colApprovals'), visible: true },
      { id: 'comments', label: t('colComments'), visible: true },
      { id: 'labels', label: t('colLabels'), visible: true },
      { id: 'build', label: t('colBuild'), visible: true },
      { id: 'files', label: t('colFiles'), visible: true },
      { id: 'size', label: t('colSize'), visible: true },
      { id: 'complexity', label: t('colComplexity'), visible: true },
      { id: 'effort', label: t('colEffort'), visible: false },
      { id: 'created', label: t('colCreated'), visible: true },
      { id: 'updated', label: t('colUpdated'), visible: true },
      { id: 'details', label: t('colDetails'), visible: true },
    ];
    setColumns(defaultColumns);
    saveJSON('reviewradar-columns', defaultColumns);
    applyColumnsToStore(defaultColumns);
  };

  // Data management
  const clearRepos = () => {
    if (!window.confirm(t('confirmClearRepos'))) return;
    setRepos([]);
    localStorage.removeItem('github-repos');
    setRepoBranches({});
    localStorage.removeItem('reviewradar-repo-branches');
  };

  const setOnboardingStep = useAppStore((s) => s.setOnboardingStep);
  const setSelectedRepos = useAppStore((s) => s.setSelectedRepos);
  const setNotificationsEnabled = useAppStore((s) => s.setNotificationsEnabled);
  const storeRefreshInterval = useAppStore((s) => s.setRefreshInterval);

  const restartSetup = () => setOnboardingStep(0);

  // ── Export / Import ──

  const [importText, setImportText] = useState('');
  const [importStatus, setImportStatus] = useState<{ type: 'ok' | 'error'; msg: string } | null>(null);

  const gatherConfig = () => ({
    repositories: loadJSON<string[]>('github-repos', []),
    selectedRepositories: loadJSON<string[]>('selected-repos', []),
    repoBranches: loadJSON<Record<string, string>>('reviewradar-repo-branches', {}),
    dashboard: {
      columns: loadJSON('reviewradar-columns', []),
      columnOrder: storeColumnOrder,
      columnWidths: loadJSON<Record<string, number>>('reviewradar-column-widths', {}),
    },
    notifications: {
      autoRefresh: loadJSON('reviewradar-auto-refresh', false),
      browserNotifs: loadJSON('reviewradar-browser-notifs', false),
      refreshInterval: loadJSON('reviewradar-refresh-interval', 5),
    },
    repoColors,
    repoApprovalThresholds,
    theme: localStorage.getItem('reviewradar-theme') || (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'),
    locale: localStorage.getItem('reviewradar-locale') || 'en',
  });

  const exportConfig = () => {
    const config = { version: '1.0', exportDate: new Date().toISOString(), settings: gatherConfig() };
    const json = JSON.stringify(config, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `reviewradar-config-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyConfig = async () => {
    const config = { version: '1.0', exportDate: new Date().toISOString(), settings: gatherConfig() };
    try {
      await navigator.clipboard.writeText(JSON.stringify(config, null, 2));
      setImportStatus({ type: 'ok', msg: t('exportCopySuccess') });
    } catch {
      setImportStatus({ type: 'error', msg: t('exportCopyError') });
    }
  };

  const applyConfig = (s: ReturnType<typeof gatherConfig>) => {
    if (s.repositories) {
      saveJSON('github-repos', s.repositories);
      saveJSON('selected-repos', s.selectedRepositories);
      setSelectedRepos(new Set(s.selectedRepositories));
      setRepos(s.repositories);
    }
    if (s.repoBranches) {
      saveJSON('reviewradar-repo-branches', s.repoBranches);
      setRepoBranches(s.repoBranches);
    }
    if (s.dashboard) {
      if (s.dashboard.columns) saveJSON('reviewradar-columns', s.dashboard.columns);
      if (s.dashboard.columnOrder) setStoreColumnOrder(s.dashboard.columnOrder);
      if (s.dashboard.columnWidths) saveJSON('reviewradar-column-widths', s.dashboard.columnWidths);
    }
    if (s.notifications) {
      saveJSON('reviewradar-auto-refresh', s.notifications.autoRefresh ?? false);
      setAutoRefresh(s.notifications.autoRefresh ?? false);
      saveJSON('reviewradar-browser-notifs', s.notifications.browserNotifs ?? false);
      setBrowserNotifs(s.notifications.browserNotifs ?? false);
      const interval = Math.min(60, Math.max(1, s.notifications.refreshInterval ?? 5));
      saveJSON('reviewradar-refresh-interval', interval);
      setRefreshInterval(interval);
      storeRefreshInterval(interval);
    }
    if (s.theme) {
      setThemePreference(s.theme as 'light' | 'dark');
      setIsLight(s.theme === 'light');
    }
    if (s.locale) localStorage.setItem('reviewradar-locale', s.locale);
    if (s.repoColors && typeof s.repoColors === 'object') {
      setRepoColors(s.repoColors);
    }
    if (s.repoApprovalThresholds && typeof s.repoApprovalThresholds === 'object') {
      const clean: Record<string, number> = {};
      Object.entries(s.repoApprovalThresholds).forEach(([repo, count]) => {
        if (typeof count === 'number' && Number.isFinite(count)) clean[repo] = clampRequiredApprovals(count);
      });
      setRepoApprovalThresholds(clean);
    }
  };

  const importConfig = (parsed: any) => {
    if (parsed.version !== '1.0') throw new Error('Incompatible configuration version');
    if (!parsed.settings || !parsed.settings.repositories) throw new Error('Invalid configuration format');
    if (!window.confirm(`Import Configuration?\n\nThis will update ${parsed.settings.repositories.length} repositories and overwrite your dashboard settings.`)) return false;
    applyConfig(parsed.settings);
    return true;
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.endsWith('.json')) { setImportStatus({ type: 'error', msg: t('importErrorBadFile') }); return; }
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (importConfig(parsed)) {
        setImportStatus({ type: 'ok', msg: t('importSuccess') });
        setTimeout(() => location.reload(), 1200);
      }
    } catch (err: any) {
      setImportStatus({ type: 'error', msg: t('importErrorGeneric', { message: err.message }) });
    }
  };

  const handleImportPaste = () => {
    if (!importText.trim()) return;
    try {
      const parsed = JSON.parse(importText);
      if (importConfig(parsed)) {
        setImportStatus({ type: 'ok', msg: t('importSuccess') });
        setTimeout(() => location.reload(), 1200);
      }
    } catch (err: any) {
      setImportStatus({ type: 'error', msg: t('importErrorGeneric', { message: err.message }) });
    }
  };

  const clearAllData = async () => {
    if (!window.confirm(t('confirmClearAll'))) return;
    localStorage.clear();
    await clearSession();
    setRepos([]);
    setPat('');
    setPatSaved(false);
    setCurrentUser(null);
    setAutoRefresh(false);
    setRefreshInterval(5);
    setBrowserNotifs(false);
    resetColumns();
  };

  if (!mounted) {
    return (
      <Layout headerLabel={t('title')}>
        <div className="flex items-center justify-center h-full">
          <div className="text-muted">{t('loading')}</div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout headerLabel={t('title')}>
    <div className="px-6 py-8">
      {/* Section tabs — sticky horizontal menu that scrolls to each section */}
      <div className="sticky top-0 z-40 -mx-6 -mt-8 border-b border-border-faint bg-ink px-6">
        <nav className="mx-auto flex max-w-3xl gap-1 overflow-x-auto py-2" aria-label={t('title')}>
          {SETTINGS_SECTIONS.map(({ id, labelKey }) => (
            <button
              key={id}
              onClick={() => scrollToSection(id)}
              aria-current={activeSection === id}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-[13px] font-medium transition ${
                activeSection === id
                  ? 'bg-cyan-dim text-cyan'
                  : 'text-muted hover:bg-ink-light hover:text-text-primary'
              }`}
            >
              {t(labelKey)}
            </button>
          ))}
        </nav>
      </div>

      <div className="mx-auto max-w-3xl space-y-6 pt-6">
      
        {/* GitHub Authentication */}
        <section id="settings-auth" className="scroll-mt-24 rounded-xl border border-border-faint bg-surface p-5">
          <p className="mb-4 text-sm text-text-secondary">{t('patDesc')}</p>
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted">
            {t('patTitle')}
          </h2>

          <div className="flex flex-col gap-3">
            {hasPat && (
              <div className="flex items-center justify-between rounded-lg bg-green-50 px-3 py-2">
                <p className="text-xs text-green-700 flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-green-600" />
                  {currentUser
                    ? t('signedInAs', { user: currentUser })
                    : t('authenticatedViaPAT')}
                </p>
                <button
                  onClick={clearPat}
                  className="text-xs font-medium text-red-600 hover:underline"
                >
                  {t('clearToken')}
                </button>
              </div>
            )}
            <GitHubOAuthButton returnTo={typeof window !== 'undefined' ? window.location.pathname : '/'} />

            <div className="flex items-center gap-3 py-1">
              <div className="h-px flex-1 bg-border-faint" />
              <span className="text-xs text-muted-dim">or enter token manually</span>
              <div className="h-px flex-1 bg-border-faint" />
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <input
                type="password"
                value={pat}
                onChange={(e) => {
                  setPat(e.target.value);
                  setPatSaved(false);
                }}
                placeholder={t('patPlaceholder')}
                className="w-full flex-1 rounded-lg border border-border-faint bg-ink-light px-3 py-2 text-sm text-text-primary outline-none placeholder:text-muted-dim focus:border-cyan focus:ring-1 focus:ring-cyan"
              />
              <button
                onClick={savePat}
                className="shrink-0 rounded-lg bg-cyan-dim px-4 py-2 text-sm font-medium text-cyan transition hover:bg-cyan-mid"
              >
                {t('save')}
              </button>
            </div>
          </div>
          {patSaved && (
            <p className="mt-2 text-xs text-green">{t('patSaved')}</p>
          )}
          {patError && (
            <p className="mt-2 text-xs text-red">{patError}</p>
          )}
          <p className="mt-3 text-xs text-muted-dim">
            If your repos belong to a GitHub organization that uses SAML SSO, remember to{' '}
            <a
              href="https://docs.github.com/en/enterprise-cloud@latest/authentication/authenticating-with-saml-single-sign-on/authorizing-a-personal-access-token-for-use-with-saml-single-sign-on"
              target="_blank"
              rel="noopener noreferrer"
              className="text-cyan hover:underline"
            >
              authorize the PAT for SSO access
            </a>{' '}
            after creating it.
          </p>
        </section>

        <hr className="border-border-faint" />

        {/* Saved Repositories */}
        <section id="settings-repos" className="scroll-mt-24 rounded-xl border border-border-faint bg-surface p-5">
          <p className="mb-4 text-sm text-text-secondary">{t('reposDesc')}</p>
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted">
            {t('reposTitle')}
          </h2>
          <div className="flex gap-2">
            <input
              type="text"
              value={repoInput}
              onChange={(e) => setRepoInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addRepo()}
              placeholder={t('repoPlaceholder')}
              className="w-full flex-1 rounded-lg border border-border-faint bg-ink-light px-3 py-2 text-sm text-text-primary outline-none placeholder:text-muted-dim focus:border-cyan focus:ring-1 focus:ring-cyan"
            />
            <button
              onClick={addRepo}
              className="shrink-0 rounded-lg bg-cyan-dim px-4 py-2 text-sm font-medium text-cyan transition hover:bg-cyan-mid"
            >
              {t('add')}
            </button>
          </div>
          <div className="mt-3 space-y-2">
            {repos.length === 0 && (
              <p className="text-sm text-muted-dim">{t('noRepos')}</p>
            )}
            {repos.map((repo) => {
              const customColor = repoColors[repo];
              const color = customColor || getRepoDefaultColor(repo);
              const customApprovals = repoApprovalThresholds[repo];
              const requiredApprovals = customApprovals ?? DEFAULT_REQUIRED_APPROVALS;
              return (
                <div
                  key={repo}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border-faint bg-ink-light px-3 py-2"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <span className="truncate text-sm text-text-primary" title={repo}>
                      {repo}
                    </span>
                    <input
                      type="text"
                      value={repoBranches[repo] || ''}
                      onChange={(e) => {
                        const next = { ...repoBranches, [repo]: e.target.value };
                        setRepoBranches(next);
                        saveJSON('reviewradar-repo-branches', next);
                      }}
                      className="w-16 shrink-0 rounded border border-border-faint bg-ink px-1.5 py-0.5 text-xs text-muted outline-none placeholder:text-muted-dim focus:border-cyan"
                      placeholder="main"
                      title="Default branch"
                    />
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <label
                      className="flex items-center gap-1.5 text-xs text-muted"
                      title={t('repoApprovalsHint', { count: DEFAULT_REQUIRED_APPROVALS })}
                    >
                      <input
                        type="number"
                        min={MIN_REQUIRED_APPROVALS}
                        max={MAX_REQUIRED_APPROVALS}
                        step={1}
                        value={requiredApprovals}
                        onChange={(e) => {
                          const parsed = parseInt(e.target.value, 10);
                          if (Number.isNaN(parsed)) return;
                          const next = clampRequiredApprovals(parsed);
                          setRepoApprovalThreshold(repo, next === DEFAULT_REQUIRED_APPROVALS ? null : next);
                        }}
                        aria-label={`${t('repoApprovalsHint', { count: DEFAULT_REQUIRED_APPROVALS })} ${repo}`}
                        className={`w-12 rounded border border-border-faint bg-ink px-1.5 py-0.5 text-xs outline-none focus:border-cyan ${customApprovals != null ? 'text-text-primary' : 'text-muted'}`}
                      />
                      <span>{t('repoApprovalsLabel')}</span>
                    </label>
                    <input
                      type="color"
                      value={color}
                      onChange={(e) => setRepoColor(repo, e.target.value)}
                      aria-label={`${t('repoColorsTitle')} ${repo}`}
                      className="h-8 w-8 cursor-pointer rounded border-0 bg-transparent p-0"
                    />
                    {customColor ? (
                      <button
                        onClick={() => setRepoColor(repo, null)}
                        className="rounded-md px-2 py-1 text-xs font-medium text-muted transition hover:bg-ink hover:text-text-primary"
                        aria-label={`${t('repoColorReset')} ${repo}`}
                        title={t('repoColorReset')}
                      >
                        {t('repoColorReset')}
                      </button>
                    ) : (
                      <span className="text-xs text-muted-dim">{t('repoColorDefault')}</span>
                    )}
                    <button
                      onClick={() => removeRepo(repo)}
                      className="rounded-md px-2 py-1 text-xs font-medium text-red transition hover:bg-red/10"
                      aria-label={`Remove ${repo}`}
                      title="Remove"
                    >
                      {t('remove')}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <hr className="border-border-faint" />

        {/* Auto Refresh & Notifications */}
        <section id="settings-refresh" className="scroll-mt-24 rounded-xl border border-border-faint bg-surface p-5">
          <p className="mb-4 text-sm text-text-secondary">{t('refreshDesc')}</p>
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted">
            {t('autoRefreshTitle')}
          </h2>
          <div className="space-y-4">
            <label className="flex items-center gap-3">
              <input
                type="checkbox"
                checked={autoRefresh}
                onChange={(e) => handleAutoRefreshChange(e.target.checked)}
                className="h-4 w-4 accent-cyan"
              />
              <span className="text-sm text-text-primary">{t('enableAutoRefresh')}</span>
            </label>

            <div className="flex items-center gap-3">
              <span className="text-sm text-muted">{t('refreshInterval')}</span>
              <input
                type="number"
                min={1}
                max={60}
                value={refreshInterval}
                onChange={(e) => handleRefreshIntervalChange(Number(e.target.value))}
                className="w-20 rounded-lg border border-border-faint bg-ink-light px-3 py-2 text-sm text-text-primary outline-none focus:border-cyan focus:ring-1 focus:ring-cyan"
              />
              <span className="text-sm text-muted">{t('minutes')}</span>
            </div>

            <label className="flex items-center gap-3">
              <input
                type="checkbox"
                checked={browserNotifs}
                onChange={(e) => handleBrowserNotifsChange(e.target.checked)}
                className="h-4 w-4 accent-cyan"
              />
              <span className="text-sm text-text-primary">{t('browserNotifications')}</span>
            </label>
          </div>
        </section>

        <hr className="border-border-faint" />

        {/* Theme */}
        <section id="settings-theme" className="scroll-mt-24 rounded-xl border border-border-faint bg-surface p-5">
          <p className="mb-4 text-sm text-text-secondary">{t('themeDesc')}</p>
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted">{t('themeTitle')}</h2>
          <div className="flex gap-2">
            <button
              onClick={() => toggleTheme(false)}
              className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
                !isLight
                  ? 'bg-cyan-dim text-cyan'
                  : 'border border-border-faint text-muted hover:text-text-primary'
              }`}
            >
              {t('dark')}
            </button>
            <button
              onClick={() => toggleTheme(true)}
              className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
                isLight
                  ? 'bg-cyan-dim text-cyan'
                  : 'border border-border-faint text-muted hover:text-text-primary'
              }`}
            >
              {t('light')}
            </button>
          </div>
        </section>

        <hr className="border-border-faint" />

        {/* Table Columns */}
        <section id="settings-columns" className="scroll-mt-24 rounded-xl border border-border-faint bg-surface p-5">
          <p className="mb-4 text-sm text-text-secondary">{t('columnsDesc')}</p>
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted">
            {t('columnsTitle')}
          </h2>
          <div className="space-y-1">
            {columns.map((col) => (
              <div
                key={col.id}
                draggable
                onDragStart={(e) => handleDragStart(e, col.id)}
                onDragOver={(e) => handleDragOver(e, col.id)}
                onDrop={(e) => handleDrop(e, col.id)}
                onDragEnd={handleDragEnd}
                className={`flex cursor-move items-center gap-3 rounded-lg border px-3 py-2 transition ${
                  draggingId === col.id
                    ? 'border-cyan bg-cyan-dim opacity-70'
                    : 'border-border-faint bg-ink-light hover:border-border-subtle'
                }`}
              >
                <span className="select-none text-muted" title={t('dragHandleTitle')}>
                  {t('dragHandle')}
                </span>
                <input
                  type="checkbox"
                  checked={col.visible}
                  onChange={() => toggleColumnVisibility(col.id)}
                  className="h-4 w-4 accent-cyan"
                />
                <span className="text-sm text-text-primary">{col.label}</span>
              </div>
            ))}
          </div>
          <div className="mt-4 flex gap-2">
            <button
              onClick={saveColumns}
              className="rounded-lg bg-cyan-dim px-4 py-2 text-sm font-medium text-cyan transition hover:bg-cyan-mid"
            >
              {t('saveColumns')}
            </button>
            <button
              onClick={resetColumns}
              className="rounded-lg border border-border-faint px-4 py-2 text-sm font-medium text-muted transition hover:text-text-primary"
            >
              {t('resetColumns')}
            </button>
          </div>
        </section>

        <hr className="border-border-faint" />

        {/* Export / Import Configuration */}
        <section id="settings-export" className="scroll-mt-24 rounded-xl border border-border-faint bg-surface p-5">
          <p className="mb-4 text-sm text-text-secondary">{t('exportSectionDesc')}</p>
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted">
            {t('exportTitle')}
          </h2>

          <div className="mb-6">
            <p className="mb-3 text-sm text-text-secondary">
              {t('exportDesc')}
            </p>
            <div className="flex gap-2">
              <button onClick={exportConfig}
                className="rounded-lg bg-cyan-dim px-4 py-2 text-sm font-medium text-cyan transition hover:bg-cyan-mid">
                {t('exportDownload')}
              </button>
              <button onClick={copyConfig}
                className="rounded-lg border border-border-faint px-4 py-2 text-sm font-medium text-muted transition hover:text-text-primary">
                {t('exportCopy')}
              </button>
            </div>
          </div>

          <div className="h-px bg-border-faint my-5" />

          <div>
            <p className="mb-3 text-sm text-text-secondary">
              {t('importDesc')}
            </p>
            <div className="space-y-3">
              <label className="flex items-center gap-3 cursor-pointer">
                <span className="rounded-lg border border-border-faint px-4 py-2 text-sm font-medium text-muted transition hover:text-text-primary">
                  {t('importChooseFile')}
                </span>
                <input type="file" accept=".json" onChange={handleImportFile} className="hidden" />
                <span className="text-xs text-muted-dim">{t('importFileHint')}</span>
              </label>

              <div className="flex items-center gap-3 py-1">
                <div className="h-px flex-1 bg-border-faint" />
                <span className="text-xs text-muted-dim">{t('importDivider')}</span>
                <div className="h-px flex-1 bg-border-faint" />
              </div>

              <div className="flex gap-2">
                <textarea
                  value={importText}
                  onChange={(e) => { setImportText(e.target.value); setImportStatus(null); }}
                  placeholder={t('importPlaceholder')}
                  rows={3}
                  className="flex-1 rounded-lg border border-border-faint bg-ink-light px-3 py-2 text-xs font-mono text-text-primary outline-none placeholder:text-muted-dim focus:border-cyan resize-none"
                />
                <button onClick={handleImportPaste}
                  disabled={!importText.trim()}
                  className="shrink-0 self-start rounded-lg bg-cyan-dim px-4 py-2 text-sm font-medium text-cyan transition hover:bg-cyan-mid disabled:opacity-40">
                  {t('importButton')}
                </button>
              </div>

              {importStatus && (
                <p className={`text-xs ${importStatus.type === 'ok' ? 'text-green' : 'text-red'}`}>
                  {importStatus.msg}
                </p>
              )}

              <p className="text-xs text-muted-dim">
                {t('importWarning')}
              </p>
            </div>
          </div>
        </section>

        <hr className="border-border-faint" />

        {/* Data Management */}
        <section id="settings-data" className="scroll-mt-24 rounded-xl border border-border-faint bg-surface p-5">
          <p className="mb-4 text-sm text-text-secondary">{t('dataDesc')}</p>
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted">
            {t('dataManagementTitle')}
          </h2>
          <div className="flex flex-wrap gap-3">
            <button
              onClick={restartSetup}
              className="rounded-lg border border-border-faint px-4 py-2 text-sm font-medium text-muted transition hover:text-text-primary"
            >
              {t('restartSetup')}
            </button>
            <button
              onClick={clearRepos}
              className="rounded-lg border border-border-faint px-4 py-2 text-sm font-medium text-muted transition hover:text-text-primary"
            >
              {t('clearRepos')}
            </button>
            <button
              onClick={clearAllData}
              className="rounded-lg bg-red/10 px-4 py-2 text-sm font-medium text-red transition hover:bg-red/20"
            >
              {t('clearAllData')}
            </button>
          </div>
        </section>

        <hr className="border-border-faint" />

        {/* API Usage */}
        <section id="settings-api" className="scroll-mt-24 rounded-xl border border-border-faint bg-surface p-5">
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted">
            {t('APITitle')}
          </h2>
          <div className="space-y-3">
            <div className="rounded-lg bg-ink-light p-3">
              <p className="mb-2 text-xs font-medium text-muted">GitHub API Rate Limit</p>
              {rateLimit ? (
                <div className="space-y-1.5 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-text-secondary">Remaining</span>
                    <span className={`font-medium tabular-nums ${rateLimit.remaining < 100 ? 'text-red' : rateLimit.remaining < 500 ? 'text-amber' : 'text-green'}`}>
                      {rateLimit.remaining} / {rateLimit.limit}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-ink-mid overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        rateLimit.remaining / rateLimit.limit < 0.1
                          ? 'bg-red'
                          : rateLimit.remaining / rateLimit.limit < 0.3
                          ? 'bg-amber'
                          : 'bg-green'
                      }`}
                      style={{ width: `${(rateLimit.remaining / rateLimit.limit) * 100}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted-dim">
                    <span>Resets at</span>
                    <span>{new Date(rateLimit.reset * 1000).toLocaleTimeString()}</span>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted-dim">No data yet — make a request first</p>
              )}
            </div>

            {rateLimit && rateLimit.remaining < 500 && (
              <div className={`rounded-lg p-3 text-xs ${rateLimit.remaining < 100 ? 'bg-red/10 text-red' : 'bg-amber/10 text-amber'}`}>
                <p className="font-medium">You are close to the GitHub API limit.</p>
                <p className="mt-1 opacity-90">
                  Consider increasing the auto-refresh interval, loading fewer repos, or waiting until the limit resets at{' '}
                  {new Date(rateLimit.reset * 1000).toLocaleTimeString()}.
                </p>
              </div>
            )}

            <div className="rounded-lg bg-ink-light p-3">
              <p className="mb-2 text-xs font-medium text-muted">API Calls This Session</p>
              <div className="space-y-1.5 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-text-secondary">Last minute</span>
                  <span className="font-medium tabular-nums">{callCount1m}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-text-secondary">Last 5 minutes</span>
                  <span className="font-medium tabular-nums">{callCount5m}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-text-secondary">Last hour</span>
                  <span className="font-medium tabular-nums">{callCount1h}</span>
                </div>
                <div className="flex items-center justify-between border-t border-border-faint pt-1.5">
                  <span className="text-text-secondary">Total since page load</span>
                  <span className="font-medium tabular-nums">{totalApiCalls}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-text-secondary">Total today</span>
                  <span className="font-medium tabular-nums">{sessionApiCalls}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <hr className="border-border-faint" />

        {/* Share */}
        <section id="settings-share" className="scroll-mt-24 rounded-xl border border-border-faint bg-surface p-5">
          <p className="mb-4 text-sm text-text-secondary">{t('shareDesc')}</p>
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted">
            {t('shareTitle')}
          </h2>
          <div className="flex flex-wrap gap-2.5">
            <a href={`https://wa.me/?text=${encodeURIComponent('Check out ReviewRadar - a GitHub PR dashboard: https://reviewradar.tech')}`}
              target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg px-[18px] py-[10px] text-[13px] font-medium no-underline"
              style={{ background: '#25D366', color: '#fff' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
              {t('shareWhatsApp')}
            </a>
            <a href={`https://twitter.com/intent/tweet?text=${encodeURIComponent('Check out ReviewRadar - a GitHub PR dashboard: https://reviewradar.tech')}`}
              target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg px-[18px] py-[10px] text-[13px] font-medium no-underline"
              style={{ background: '#000', color: '#fff' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
              {t('shareTwitter')}
            </a>
            <a href={`mailto:?subject=${encodeURIComponent('ReviewRadar - GitHub PR Dashboard')}&body=${encodeURIComponent('Check out ReviewRadar, a GitHub PR dashboard: https://reviewradar.tech')}`}
              className="inline-flex items-center gap-1.5 rounded-lg px-[18px] py-[10px] text-[13px] font-medium no-underline"
              style={{ background: '#EA4335', color: '#fff' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/></svg>
              {t('shareEmail')}
            </a>
            <button onClick={() => { navigator.clipboard.writeText('https://reviewradar.tech'); }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-faint bg-ink-mid px-[18px] py-[10px] text-[13px] font-medium text-text-primary no-underline">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>
              {t('shareCopyLink')}
            </button>
          </div>
        </section>

        <a href="https://buymeacoffee.com/hannahredmond"
          className="inline-flex items-center gap-2 rounded-lg px-6 py-3 text-[15px] font-medium no-underline"
          style={{ background: '#FFDD00', color: '#000' }}
          target="_blank" rel="noopener noreferrer">
          {t('shareBuyCoffee')}
        </a>
      </div>
    </div>
      <OnboardingWizard />
    </Layout>
  );
}
