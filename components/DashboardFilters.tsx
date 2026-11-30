'use client';

import { useState, useMemo, useRef, useEffect } from 'react';
import { useAppStore } from '@/lib/store';
import { getRepoFullNameFromUrl } from '@/lib/utils';
import { useTranslations } from 'next-intl';

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ transform: open ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s ease' }}
    >
      <polyline points="6 9 12 15 18 9" />
    </svg>
  );
}

export default function DashboardFilters() {
  const {
    allPRs,
    selectedRepos,
    selectedUsers,
    toggleSelectedUser,
    clearSelectedUsers,
    activeFilters,
    setActiveFilter,
  } = useAppStore();

  const t = useTranslations('dashboard');

  const [userOpen, setUserOpen] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const userRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (userRef.current && !userRef.current.contains(e.target as Node)) setUserOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setUserOpen(false);
    }
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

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

  const filteredUsers = allUsers.filter((u) => u.toLowerCase().includes(userSearch.toLowerCase()));

  const activePill = activeFilters.label || activeFilters.status || activeFilters.author || activeFilters.build;

  return (
    <div className="flex flex-wrap items-center gap-3">
      {activePill && (
        <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-700">
          {activeFilters.author && t('filterPillAuthor', { author: activeFilters.author })}
          {activeFilters.label && t('filterPillLabel', { label: activeFilters.label })}
          {activeFilters.status && t('filterPillStatus', { status: activeFilters.status })}
          {activeFilters.build && t('filterPillBuild', { build: activeFilters.build })}
          <button
            onClick={() =>
              setActiveFilter(
                (activeFilters.label && 'label') ||
                  (activeFilters.status && 'status') ||
                  (activeFilters.author && 'author') ||
                  'build',
                null
              )
            }
            className="ml-1 inline-flex h-4 w-4 items-center justify-center rounded-full hover:bg-sky-100"
            aria-label={t('clear')}
          >
            ×
          </button>
        </span>
      )}

      <div className="relative" ref={userRef}>
        <button
          onClick={() => setUserOpen(!userOpen)}
          className="flex h-9 w-full items-center gap-2 rounded-lg border border-border-faint bg-ink-light px-3 text-sm font-medium text-text-primary hover:border-border-subtle"
        >
          <span>{t('selectUsers') || 'Select users'}</span>
          <span
            className={
              selectedUsers.length === allUsers.length || allUsers.length === 0
                ? 'text-muted-dim'
                : 'text-amber-600 font-semibold'
            }
          >
            {selectedUsers.length === allUsers.length
              ? t('all') ?? 'All'
              : `${selectedUsers.length}/${allUsers.length}`}
          </span>
          <span className="ml-auto text-muted-dim">
            <Chevron open={userOpen} />
          </span>
        </button>
        {userOpen && (
          <div
            className="absolute top-full z-50 mt-1 min-w-[260px] rounded-lg border border-border-faint bg-ink-light p-2 shadow-lg"
          >
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder={t('searchUsers')}
              className="mb-2 w-full rounded-md border border-border-faint bg-ink-light px-3 py-2 text-sm text-text-primary outline-none focus:border-cyan"
            />
            <div className="mb-1 flex gap-3 px-1">
              <button
                onClick={() => useAppStore.setState({ selectedUsers: [...allUsers] })}
                className="text-xs font-medium text-cyan-600 hover:underline"
              >
                {t('selectAll')}
              </button>
              <button onClick={clearSelectedUsers} className="text-xs font-medium text-cyan-600 hover:underline">
                {t('clear')}
              </button>
            </div>
            <div className="max-h-[220px] overflow-y-auto">
              {filteredUsers.map((user) => {
                const checked = selectedUsers.includes(user);
                return (
                  <label
                    key={user}
                    className={`flex cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-sm ${checked ? 'bg-cyan-dim text-cyan' : 'text-text-primary hover:bg-ink-mid'}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSelectedUser(user)}
                      className="accent-cyan-600"
                    />
                    {user}
                  </label>
                );
              })}
              {filteredUsers.length === 0 && (
                <div className="px-2 py-4 text-center text-xs text-muted-dim">
                  {allPRs.length === 0 ? t('loadPRsFirst') : t('noUsers')}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
