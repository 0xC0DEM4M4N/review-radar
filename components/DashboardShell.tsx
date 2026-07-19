'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useAppStore } from '@/lib/store';
import Sidebar from './Sidebar';

function SearchIcon({ className }: { className?: string }) {
  return (
    <svg className={className} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="11" cy="11" r="8" />
      <path d="M21 21l-4.35-4.35" />
    </svg>
  );
}

export type DashboardProgress = {
  phase: 'repos' | 'prs';
  current: number;
  total: number;
};

function TopBar({
  loading,
  onRefresh,
  currentUser,
  lastRefreshAt,
  timeAgo,
  autoRefreshEnabled,
  progress,
}: {
  loading: boolean;
  onRefresh: () => void;
  currentUser: string | null;
  lastRefreshAt: number | null;
  timeAgo: string;
  autoRefreshEnabled: boolean;
  progress: DashboardProgress | null;
}) {
  const params = useParams();
  const locale = (params?.locale as string) || 'en';
  const t = useTranslations('dashboard');
  const { searchQuery, setSearchQuery } = useAppStore();

  const progressPct =
    progress && progress.total > 0
      ? Math.round((progress.current / progress.total) * 100)
      : 0;

  return (
    <header
      className="relative sticky top-0 z-50 flex h-14 items-center border-b border-border-faint bg-ink-light px-4"
    >
      <Link href={`/${locale}`} className="absolute inset-y-0 left-0 z-10 flex items-center px-4 no-underline">
        <span className="rr-topnav-logo font-mono text-[15px] font-bold tracking-tight text-text-primary">
          Review<span style={{ color: 'var(--cyan)' }}>Radar</span>
        </span>
      </Link>
      {/* Top-of-page loading bar */}
      <div className="absolute left-0 right-0 top-0 h-[3px] overflow-hidden bg-ink-mid">
        <div
          className="h-full bg-cyan shadow-[0_0_8px_rgba(8,145,178,0.5)] transition-all duration-200"
          style={{
            width: `${progressPct}%`,
            opacity: loading && progress ? 1 : 0,
          }}
        />
      </div>

      <div className="flex flex-1 justify-center px-4">
        <div
          id="tour-search"
          className="flex w-full max-w-md items-center gap-2 rounded-lg bg-ink-mid px-3 py-2"
        >
          <SearchIcon className="text-muted-dim" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('searchPlaceholder')}
            className="w-full bg-transparent text-sm text-text-primary outline-none placeholder:text-muted-dim"
          />
        </div>
      </div>

      <div className="absolute inset-y-0 right-0 flex items-center gap-4 px-4">
        {loading && progress ? (
          <span className="hidden text-xs text-muted sm:inline">
            {progress.phase === 'repos'
              ? t('progressRepos', { current: progress.current, total: progress.total })
              : t('progressPRs', { current: progress.current, total: progress.total })}
            {' · '}
            {progressPct}%
          </span>
        ) : (
          lastRefreshAt && (
            <span className="text-xs text-muted">
              {t('lastRefreshed')} {timeAgo}
              {autoRefreshEnabled && (
                <span className="ml-2 inline-block h-1.5 w-1.5 rounded-full bg-green-500" />
              )}
            </span>
          )
        )}
        <button
          onClick={onRefresh}
          disabled={loading || !currentUser}
          className="rounded-lg px-4 py-2 text-sm font-medium transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          style={{ background: 'var(--cyan)', color: 'var(--ink)' }}
        >
          {loading ? t('refreshing') : t('loadPRs')}
        </button>
      </div>
    </header>
  );
}

export default function DashboardShell({
  children,
  loading,
  onRefresh,
  currentUser,
  lastRefreshAt,
  timeAgo,
  autoRefreshEnabled,
  progress,
}: {
  children: React.ReactNode;
  loading: boolean;
  onRefresh: () => void;
  currentUser: string | null;
  lastRefreshAt: number | null;
  timeAgo: string;
  autoRefreshEnabled: boolean;
  progress?: DashboardProgress | null;
}) {
  return (
    <div className="rr-dashboard-shell flex h-screen w-full bg-ink text-text-primary">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col" style={{ marginLeft: 60 }}>
        <TopBar
          loading={loading}
          onRefresh={onRefresh}
          currentUser={currentUser}
          lastRefreshAt={lastRefreshAt}
          timeAgo={timeAgo}
          autoRefreshEnabled={autoRefreshEnabled}
          progress={progress ?? null}
        />
        <main className="relative flex-1 overflow-auto bg-ink text-text-primary">
          {children}
        </main>
      </div>
    </div>
  );
}
