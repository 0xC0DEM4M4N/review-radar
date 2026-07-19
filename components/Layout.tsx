'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import Sidebar from './Sidebar';

export default function Layout({
  children,
  headerLabel,
  headerRight,
  loading,
  progress,
}: {
  children: React.ReactNode;
  headerLabel?: string;
  headerRight?: React.ReactNode;
  loading?: boolean;
  progress?: number;
}) {
  const params = useParams();
  const locale = (params?.locale as string) || 'en';

  const progressPct = Math.max(0, Math.min(100, Math.round(progress ?? 0)));

  return (
    <div className="rr-layout-shell flex h-screen w-full" style={{ background: 'var(--ink)' }}>
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col" style={{ marginLeft: 60 }}>
        <header className="relative sticky top-0 z-50 flex h-14 items-center border-b border-border-faint bg-ink-light px-4">
          {/* Top-of-page loading bar */}
          <div className="absolute left-0 right-0 top-0 h-[3px] overflow-hidden bg-ink-mid">
            <div
              className="h-full bg-cyan shadow-[0_0_8px_rgba(8,145,178,0.5)] transition-all duration-200"
              style={{
                width: `${progressPct}%`,
                opacity: loading ? 1 : 0,
              }}
            />
          </div>

          <Link href={`/${locale}`} className="no-underline">
            <span className="rr-topnav-logo font-mono text-[15px] font-bold tracking-tight text-text-primary">
              Review<span style={{ color: 'var(--cyan)' }}>Radar</span>
            </span>
          </Link>
          {headerLabel && (
            <>
              <div className="mx-3 h-[22px] w-px shrink-0" style={{ background: 'var(--border)' }} />
              <span className="text-[18px] font-bold tracking-tight text-text-primary">{headerLabel}</span>
            </>
          )}
          <div className="flex-1" />
          {headerRight}
        </header>
        <main className="rr-layout-main relative flex-1 overflow-auto bg-ink">
          {children}
        </main>
      </div>
    </div>
  );
}
