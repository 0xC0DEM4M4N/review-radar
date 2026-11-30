'use client';

import { useMemo } from 'react';
import { PR } from '@/lib/store';
import { computeStats } from '@/lib/dashboardStats';

export default function DashboardSummaryBar({
  prData,
  unfilteredPRs,
  currentUser,
  remainingCount,
  onLoadMore,
  hasMorePages,
}: {
  prData: PR[];
  unfilteredPRs?: PR[];
  currentUser?: string | null;
  remainingCount?: number;
  onLoadMore?: () => void;
  hasMorePages?: boolean;
}) {
  const baseStats = useMemo(
    () => computeStats(unfilteredPRs ?? prData, currentUser ?? null),
    [unfilteredPRs, prData, currentUser]
  );
  const filteredStats = useMemo(
    () => computeStats(prData, currentUser ?? null),
    [prData, currentUser]
  );

  const showWarning = hasMorePages && onLoadMore;
  const hasExactCount = remainingCount != null;

  return (
    <div id="tour-stats" className={`rr-dashboard-summary ${showWarning ? 'pt-0 more' : ''}`}>
      {showWarning && (
        <div
          onClick={onLoadMore}
          className="cursor-pointer px-4 py-2 text-center text-[11px] leading-[1.4] text-amber bg-amber/[0.08] border-b border-amber/20 transition-colors duration-200 hover:bg-amber/[0.14]"
        >
          {hasExactCount
            ? `There ${remainingCount === 1 ? 'is' : 'are'} ${remainingCount} more PR${remainingCount !== 1 ? 's' : ''} to view. Please scroll down or click to load.`
            : 'There are more PRs to view. Please scroll down or click to load.'}
        </div>
      )}
      <div className="rr-dashboard-summary-inner">
        <div className="rr-dashboard-summary-segment">
          <div className="rr-dashboard-summary-val" style={{ color: 'var(--cyan)' }}>
            {filteredStats.total === baseStats.total ? filteredStats.total : `${filteredStats.total}/${baseStats.total}`}
          </div>
          <div className="rr-dashboard-summary-label">Total PRs</div>
        </div>
        <div className="rr-dashboard-summary-divider" />
        <div className="rr-dashboard-summary-segment">
          <div className="rr-dashboard-summary-val" style={{ color: 'var(--amber)' }}>{filteredStats.needsAttention}</div>
          <div className="rr-dashboard-summary-label">Needs attention</div>
        </div>
        <div className="rr-dashboard-summary-divider" />
        <div className="rr-dashboard-summary-segment">
          <div className="rr-dashboard-summary-val" style={{ color: 'var(--green)' }}>{filteredStats.approved}</div>
          <div className="rr-dashboard-summary-label">Approved</div>
        </div>
        <div className="rr-dashboard-summary-divider" />
        <div className="rr-dashboard-summary-segment rr-dashboard-summary-emphasis">
          <div className="rr-dashboard-summary-val" style={{ color: 'var(--red)', fontSize: 24 }}>{filteredStats.blocked}</div>
          <div className="rr-dashboard-summary-label">Blocked</div>
        </div>
      </div>
    </div>
  );
}
