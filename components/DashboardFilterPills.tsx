'use client';

import { useMemo } from 'react';
import { useAppStore } from '@/lib/store';
import { getRepoFullNameFromUrl } from '@/lib/utils';
import { useTranslations } from 'next-intl';
import { computeStats } from '@/lib/dashboardStats';
import { hasEnoughApprovals } from '@/lib/approvals';

function getStatusKey(pr: any) {
  const reviews = pr.reviews || [];
  const byUser: Record<string, any> = {};
  reviews.forEach((review: any) => {
    const userName = review.user?.login;
    if (!userName) return;
    if (review.state !== 'APPROVED' && review.state !== 'CHANGES_REQUESTED') return;
    const existing = byUser[userName];
    const newDate = new Date(review.submitted_at || review.created_at || 0);
    if (!existing || newDate > new Date(existing.submitted_at || existing.created_at || 0)) {
      byUser[userName] = review;
    }
  });
  const consolidated = Object.values(byUser);
  const approvalCount = consolidated.filter((r: any) => r.state === 'APPROVED').length;
  const hasChanges = consolidated.some((r: any) => r.state === 'CHANGES_REQUESTED');
  if (hasChanges || pr.buildStatus?.state === 'failure') return 'changesRequested';
  if (hasEnoughApprovals(pr, approvalCount)) return 'approved';
  if (consolidated.length > 0) return 'awaitingApproval';
  if (pr.draft) return 'draft';
  return 'open';
}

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

  const basePRs = useMemo(() => {
    const selectedRepoSet = new Set(Array.from(selectedRepos).map((r) => r.toLowerCase()));
    return allPRs.filter((pr) => {
      const repoUrl = pr.repository_url || pr.url;
      if (!repoUrl || typeof repoUrl !== 'string') return false;
      return selectedRepoSet.has(getRepoFullNameFromUrl(repoUrl).toLowerCase());
    });
  }, [allPRs, selectedRepos]);

  const allUsers = useMemo(() => {
    const set = new Set<string>();
    basePRs.forEach((pr) => {
      const login = pr.user?.login;
      if (login) set.add(login);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [basePRs]);

  const hasExtraFilters =
    activeFilters.label ||
    activeFilters.status ||
    activeFilters.author ||
    activeFilters.build ||
    searchQuery.trim() ||
    (selectedUsers.length > 0 && selectedUsers.length < allUsers.length);

  const candidatePRs = useMemo(() => {
    let prs = basePRs;

    if (activeFilters.label) {
      prs = prs.filter((pr) => pr.labels?.some((l) => l.name === activeFilters.label));
    }
    if (activeFilters.status) {
      prs = prs.filter((pr) => getStatusKey(pr) === activeFilters.status);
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
  }, [basePRs, activeFilters, selectedUsers, searchQuery]);

  const baseStats = useMemo(() => computeStats(basePRs, currentUser), [basePRs, currentUser]);

  const clearFilters = () => {
    useAppStore.setState({
      selectedUsers: [...allUsers],
      activeFilters: { label: null, status: null, author: null, build: null },
      searchQuery: '',
    });
    setFilter('all');
  };

  const applyViewFilter = (prs: typeof basePRs, key: string) => {
    if (key === 'all') return prs;
    if (key === 'owned') return prs.filter((pr) => (pr.user?.login || '') === currentUser);
    if (key === 'approved') {
      return prs.filter((pr) => {
        const reviews = pr.reviews || [];
        const byUser: Record<string, any> = {};
        reviews.forEach((review: any) => {
          const userName = review.user?.login;
          if (!userName) return;
          if (review.state !== 'APPROVED') return;
          const existing = byUser[userName];
          const newDate = new Date(review.submitted_at || review.created_at || 0);
          if (!existing || newDate > new Date(existing.submitted_at || existing.created_at || 0)) {
            byUser[userName] = review;
          }
        });
        return hasEnoughApprovals(pr, Object.values(byUser).length);
      });
    }
    if (key === 'blocked') {
      return prs.filter((pr) => pr.buildStatus?.state === 'failure' || pr.mergeable_state === 'dirty');
    }
    if (key === 'needs-attention') {
      return prs.filter((pr) => {
        const isNotByMe = (pr.user?.login || '') !== currentUser;
        const isNotDraft = !pr.draft;
        const hasNotReviewedByMe = !pr.reviews?.some((r) => r.user?.login === currentUser);
        const reviews = pr.reviews || [];
        const byUser: Record<string, any> = {};
        reviews.forEach((review: any) => {
          const userName = review.user?.login;
          if (!userName) return;
          if (review.state !== 'APPROVED' && review.state !== 'CHANGES_REQUESTED') return;
          const existing = byUser[userName];
          const newDate = new Date(review.submitted_at || review.created_at || 0);
          if (!existing || newDate > new Date(existing.submitted_at || existing.created_at || 0)) {
            byUser[userName] = review;
          }
        });
        const approvalCount = Object.values(byUser).filter((r: any) => r.state === 'APPROVED').length;
        const needsMoreApprovals = !hasEnoughApprovals(pr, approvalCount);
        return isNotByMe && isNotDraft && hasNotReviewedByMe && needsMoreApprovals;
      });
    }
    return prs;
  };

  const pillDefs = [
    { key: 'all', label: t('all') ?? 'All' },
    { key: 'owned', label: ts('mine') },
    { key: 'needs-attention', label: ts('needsAttention') },
    { key: 'approved', label: ts('approved') },
    { key: 'blocked', label: ts('blocked') },
  ] as const;

  const pills = useMemo(() => {
    return pillDefs.map((pill) => {
      const count =
        pill.key === 'all'
          ? basePRs.length
          : applyViewFilter(candidatePRs, pill.key).length;
      const color =
        pill.key === 'all'
          ? '#0891b2'
          : pill.key === 'owned'
            ? '#0891b2'
            : pill.key === 'needs-attention'
              ? '#d97706'
              : pill.key === 'approved'
                ? '#16a34a'
                : '#dc2626';
      return { ...pill, count, color };
    });
  }, [basePRs, candidatePRs, currentUser]);

  return (
    <div className="flex flex-wrap items-center gap-2">
      {pills.map((pill) => {
        const active = currentFilter === pill.key;
        return (
          <button
            key={pill.key}
            onClick={() => {
              if (pill.key === 'all') {
                clearFilters();
              } else {
                setFilter(active ? 'all' : pill.key);
              }
            }}
            className={`rounded-full px-4 py-1.5 text-[13px] font-medium transition ${
              pill.key === 'all' && !active ? 'ring-1 ring-cyan-400/50' : ''
            }`}
            style={
              active
                ? { background: 'var(--cyan)', color: 'var(--ink-light)' }
                : pill.key === 'all'
                  ? {
                      background: 'var(--cyan-dim)',
                      color: 'var(--cyan)',
                      border: '1px solid var(--cyan)',
                    }
                  : {
                      background: 'var(--ink-light)',
                      color: pill.color,
                      border: `1px solid ${pill.color}40`,
                    }
            }
          >
            {pill.key === 'all' && (
              <span
                className="mr-1 inline-block h-1.5 w-1.5 rounded-full"
                style={{ background: active ? 'var(--ink-light)' : 'var(--cyan)' }}
              />
            )}
            {pill.label} · {pill.count}
          </button>
        );
      })}
      {hasExtraFilters && (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-700">
          Showing {candidatePRs.length}
          <button
            onClick={clearFilters}
            className="ml-1 inline-flex h-4 w-4 items-center justify-center rounded-full hover:bg-amber-100"
            aria-label={t('clear')}
          >
            ×
          </button>
        </span>
      )}
    </div>
  );
}
