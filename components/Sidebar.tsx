"use client";

import Link from "next/link";
import { usePathname, useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { isLightTheme, setThemePreference } from "@/lib/theme";

const SIDEBAR_BG = '#0F1526';
const ACCENT = '#22d3ee';

function LogoIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 40 40" fill="none">
      <circle cx="20" cy="20" r="16" stroke={ACCENT} strokeWidth="1" opacity="0.35" />
      <circle cx="20" cy="20" r="10" stroke={ACCENT} strokeWidth="1.2" opacity="0.55" />
      <line x1="20" y1="4" x2="20" y2="10" stroke={ACCENT} strokeWidth="1" opacity="0.4" strokeLinecap="round" />
      <line x1="20" y1="30" x2="20" y2="36" stroke={ACCENT} strokeWidth="1" opacity="0.4" strokeLinecap="round" />
      <line x1="4" y1="20" x2="10" y2="20" stroke={ACCENT} strokeWidth="1" opacity="0.4" strokeLinecap="round" />
      <line x1="30" y1="20" x2="36" y2="20" stroke={ACCENT} strokeWidth="1" opacity="0.4" strokeLinecap="round" />
      <path d="M20 20 L36 6" stroke={ACCENT} strokeWidth="1.8" strokeLinecap="round" opacity="0.9" />
      <circle cx="28" cy="12" r="2.2" fill={ACCENT} />
      <circle cx="20" cy="20" r="2" fill={ACCENT} opacity="0.7" />
    </svg>
  );
}

function HomeIcon({ className }: { className?: string }) {
  return (
    <svg className={className} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <polyline points="9 22 9 12 15 12 15 22" />
    </svg>
  );
}

function GitMergeIcon({ className }: { className?: string }) {
  return (
    <svg className={className} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="18" cy="18" r="3" />
      <circle cx="6" cy="6" r="3" />
      <path d="M6 21V9a9 9 0 0 0 9 9" />
    </svg>
  );
}

function ChartBarIcon({ className }: { className?: string }) {
  return (
    <svg className={className} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="12" width="4" height="9" rx="1" />
      <rect x="10" y="7" width="4" height="14" rx="1" />
      <rect x="17" y="3" width="4" height="18" rx="1" />
    </svg>
  );
}

function ClockHistoryIcon({ className }: { className?: string }) {
  return (
    <svg className={className} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="13" r="6" />
      <line x1="12" y1="13" x2="12" y2="9" />
      <line x1="12" y1="13" x2="14.5" y2="13" />
      <path d="M12 3a9 9 0 0 0-9 9" />
      <polyline points="5 7 3 12 8 10" />
    </svg>
  );
}

function UserStatsIcon({ className }: { className?: string }) {
  return (
    <svg className={className} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="9" cy="7" r="4" />
      <path d="M2 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2" />
      <line x1="19" y1="8" x2="19" y2="14" />
      <line x1="22" y1="11" x2="22" y2="14" />
      <line x1="16" y1="11" x2="16" y2="14" />
    </svg>
  );
}

function GuideIcon({ className }: { className?: string }) {
  return (
    <svg className={className} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="16" x2="12" y2="12" />
      <line x1="12" y1="8" x2="12.01" y2="8" />
    </svg>
  );
}

function RadarIcon({ className }: { className?: string }) {
  return (
    <svg className={className} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <circle cx="12" cy="12" r="4" />
      <line x1="12" y1="2" x2="12" y2="6" />
      <line x1="12" y1="18" x2="12" y2="22" />
      <line x1="2" y1="12" x2="6" y2="12" />
      <line x1="18" y1="12" x2="22" y2="12" />
      <line x1="12" y1="12" x2="22" y2="4" strokeWidth="2.5" opacity="0.9" />
    </svg>
  );
}

function SettingsIcon({ className }: { className?: string }) {
  return (
    <svg className={className} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

function SunIcon({ className }: { className?: string }) {
  return (
    <svg className={className} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="5" />
      <line x1="12" y1="1" x2="12" y2="3" />
      <line x1="12" y1="21" x2="12" y2="23" />
      <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
      <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
      <line x1="1" y1="12" x2="3" y2="12" />
      <line x1="21" y1="12" x2="23" y2="12" />
      <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
      <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
    </svg>
  );
}

function MoonIcon({ className }: { className?: string }) {
  return (
    <svg className={className} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  );
}

export default function Sidebar() {
  const pathname = usePathname();
  const params = useParams();
  const locale = (params?.locale as string) || 'en';
  const t = useTranslations('components.sidebar');
  const [isLight, setIsLight] = useState(false);

  useEffect(() => {
    setIsLight(isLightTheme());
    const handler = () => setIsLight(isLightTheme());
    window.addEventListener('themechange', handler);
    return () => window.removeEventListener('themechange', handler);
  }, []);

  const toggleTheme = () => {
    const next = !isLight;
    setIsLight(next);
    setThemePreference(next ? 'light' : 'dark');
  };

  const localeRegex = new RegExp(`^/${locale}(?=/|$)`);
  const pathnameWithoutLocale = pathname?.replace(localeRegex, '') || '/';

  const topItems = [
    { label: t('dashboard'), href: `/${locale}/dashboard`, icon: HomeIcon },
    { label: t('workflows'), href: `/${locale}/workflows`, icon: GitMergeIcon },
    { label: t('reports'), href: `/${locale}/reports`, icon: ChartBarIcon },
    { label: t('visualisation'), href: `/${locale}/reports/visualisation`, icon: RadarIcon },
    { label: t('historicalData'), href: `/${locale}/historical-data`, icon: ClockHistoryIcon },
    { label: t('userStats'), href: `/${locale}/user-stats`, icon: UserStatsIcon },
  ];

  const activeHref = useMemo(() => {
    const candidates = [...topItems.map((i) => i.href), `/${locale}/settings`, `/${locale}/guide`];
    let bestHref: string | null = null;
    let bestPath = '';
    for (const href of candidates) {
      const itemPath = href.replace(localeRegex, '');
      const match = pathnameWithoutLocale === itemPath || pathnameWithoutLocale?.startsWith(itemPath + '/');
      if (match && itemPath.length >= bestPath.length) {
        bestPath = itemPath;
        bestHref = href;
      }
    }
    return bestHref;
  }, [topItems, pathnameWithoutLocale, locale, localeRegex]);

  const isActive = (href: string) => activeHref === href;

  return (
    <aside
      className="rr-app-sidebar fixed left-0 top-0 bottom-0 z-[100] flex w-[60px] flex-col items-center overflow-y-auto overflow-x-hidden py-5"
      style={{ background: SIDEBAR_BG }}
    >
      <Link
        href={`/${locale}/`}
        className="mb-6 flex h-[26px] w-[26px] items-center justify-center rounded-[6px]"
        style={{ background: '#1B2440' }}
        title="ReviewRadar — Home"
      >
        <LogoIcon />
      </Link>

      <nav className="flex w-full flex-1 flex-col items-center gap-3 overflow-y-auto min-h-0">
        {topItems.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className="group relative flex h-9 w-full items-center justify-center transition"
              title={item.label}
              aria-current={active ? 'page' : undefined}
            >
              {active && (
                <>
                  <span
                    className="absolute left-0 top-1/2 z-10 h-7 w-1 -translate-y-1/2 rounded-r"
                    style={{
                      background: ACCENT,
                      boxShadow: '0 0 12px rgba(34, 211, 238, 0.7)',
                    }}
                  />
                  <span
                    className="absolute inset-x-2 inset-y-0 rounded-lg"
                    style={{ background: 'rgba(255,255,255,0.12)' }}
                  />
                </>
              )}
              <Icon
                className={`relative z-10 transition ${
                  active
                    ? 'text-[#fff] drop-shadow-[0_0_6px_rgba(34,211,238,0.6)]'
                    : 'text-[#fff] opacity-90 group-hover:opacity-100'
                }`}
              />
            </Link>
          );
        })}
      </nav>

      <div className="flex w-full flex-col items-center gap-3 pb-1 pt-3 flex-shrink-0">
        <button
          onClick={toggleTheme}
          className="flex h-8 w-8 items-center justify-center rounded-lg transition hover:bg-[rgba(255,255,255,0.1)]"
          style={{ color: 'rgba(255,255,255,0.9)' }}
          title={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
          aria-label={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
        >
          {isLight ? (
            <MoonIcon className="text-[#fff] opacity-90 transition group-hover:opacity-100" />
          ) : (
            <SunIcon className="text-[#fff] opacity-90 transition group-hover:opacity-100" />
          )}
        </button>

        {(() => {
          const guideHref = `/${locale}/guide`;
          const guideActive = activeHref === guideHref;
          return (
            <Link
              href={guideHref}
              className="group relative flex h-9 w-full items-center justify-center transition"
              title={t('guide')}
              aria-current={guideActive ? 'page' : undefined}
            >
              {guideActive && (
                <>
                  <span
                    className="absolute left-0 top-1/2 z-10 h-7 w-1 -translate-y-1/2 rounded-r"
                    style={{
                      background: ACCENT,
                      boxShadow: '0 0 12px rgba(34, 211, 238, 0.7)',
                    }}
                  />
                  <span
                    className="absolute inset-x-2 inset-y-0 rounded-lg"
                    style={{ background: 'rgba(255,255,255,0.12)' }}
                  />
                </>
              )}
              <GuideIcon
                className={`relative z-10 transition ${
                  guideActive
                    ? 'text-[#fff] drop-shadow-[0_0_6px_rgba(34,211,238,0.6)]'
                    : 'text-[#fff] opacity-90 group-hover:opacity-100'
                }`}
              />
            </Link>
          );
        })()}

        {(() => {
          const settingsHref = `/${locale}/settings`;
          const active = activeHref === settingsHref;
          return (
            <Link
              href={settingsHref}
              className="group relative flex h-9 w-full items-center justify-center transition"
              title={t('settings')}
              aria-current={active ? 'page' : undefined}
            >
              {active && (
                <>
                  <span
                    className="absolute left-0 top-1/2 z-10 h-7 w-1 -translate-y-1/2 rounded-r"
                    style={{
                      background: ACCENT,
                      boxShadow: '0 0 12px rgba(34, 211, 238, 0.7)',
                    }}
                  />
                  <span
                    className="absolute inset-x-2 inset-y-0 rounded-lg"
                    style={{ background: 'rgba(255,255,255,0.12)' }}
                  />
                </>
              )}
              <SettingsIcon
                className={`relative z-10 transition ${
                  active
                    ? 'text-[#fff] drop-shadow-[0_0_6px_rgba(34,211,238,0.6)]'
                    : 'text-[#fff] opacity-90 group-hover:opacity-100'
                }`}
              />
            </Link>
          );
        })()}
      </div>
    </aside>
  );
}
