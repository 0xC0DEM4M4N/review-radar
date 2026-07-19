'use client';

import { useMemo } from 'react';
import { useAppStore } from '@/lib/store';
import { getRepoFullNameFromUrl } from '@/lib/utils';
import { useTranslations } from 'next-intl';
import { computeStats } from '@/lib/dashboardStats';

export default function DashboardFilterPills() {
  const {
    allPRs,
    currentUser,
    selectedRepos,
    selectedUsers,
    searchQuery,
    activeFilters,
    currentFilter,
    setFilter,
  } = useAppStore();

  const t = useTranslations('dashboard');
  const ts = useTranslations('components.statsbar');

  const visiblePRs = useMemo(() => {
    return allPRs.filter((pr) => {
      const repoUrl = pr.repository_url || pr.url;
      if (!repoUrl || typeof repoUrl !== 'string') return false;
      return selectedRepos.has(getRepoFullNameFromUrl(repoUrl));
    });
  }, [allPRs, selectedRepos]);

  const candidatePRs = useMemo(() => {
    let prs = visiblePRs;

    if (activeFilters.label) {
      prs = prs.filter((pr) => pr.labels?.some((l) => l.name === activeFilters.label));
    }
    if (activeFilters.author) {
      prs = prs.filter((pr) => (pr.user?.login || '') === activeFilters.author);
    }
    if (activeFilters.build) {
      prs = prs.filter((pr) => {
        const needsRebase = pr.mergeable_state === 'dirty';
        const bKey = needsRebase
          ? 'rebase'
          : pr.buildStatus?.state === 'success'
            ? 'pass'
            : pr.buildStatus?.state === 'failure'
              ? 'fail'
              : pr.buildStatus?.state === 'in_progress'
                ? 'running'
                : pr.buildStatus?.state === 'pending'
                  ? 'pending'
                  : 'na';
        return bKey === activeFilters.build;
      });
    }

    if (selectedUsers.length > 0) {
      prs = prs.filter((pr) => selectedUsers.includes(pr.user?.login || ''));
    } else {
      prs = [];
    }

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      prs = prs.filter(
        (pr) =>
          (pr.title || '').toLowerCase().includes(q) ||
          String(pr.number || '').includes(q)
      );
    }

    return prs;
  }, [visiblePRs, activeFilters, selectedUsers, searchQuery]);

  const stats = useMemo(() => computeStats(candidatePRs, currentUser), [candidatePRs, currentUser]);

  const pills = [
    { key: 'all', label: t('all') ?? 'All', count: stats.total, color: '#0891b2' },
    { key: 'owned', label: ts('mine'), count: stats.mine, color: '#0891b2' },
    { key: 'needs-attention', label: ts('needsAttention'), count: stats.needsAttention, color: '#d97706' },
    { key: 'approved', label: ts('approved'), count: stats.approved, color: '#16a34a' },
    { key: 'blocked', label: ts('blocked'), count: stats.blocked, color: '#dc2626' },
  ] as const;

  return (
    <div className="flex flex-wrap gap-2">
      {pills.map((pill) => {
        const active = currentFilter === pill.key;
        return (
          <button
            key={pill.key}
            onClick={() => setFilter(active ? 'all' : pill.key)}
            className="rounded-full px-4 py-1.5 text-[13px] font-medium transition"
            style={
              active
                ? { background: 'var(--cyan)', color: 'var(--ink-light)' }
                : {
                    background: 'var(--ink-light)',
                    color: pill.color,
                    border: `1px solid ${pill.color}40`,
                  }
            }
          >
            {pill.label} · {pill.count}
          </button>
        );
      })}
    </div>
  );
}
