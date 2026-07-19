'use client';

import { useMemo } from 'react';
import { PR } from '@/lib/store';
import { computeStats } from '@/lib/dashboardStats';

export default function DashboardSummaryBar({ prData }: { prData: PR[] }) {
  const stats = useMemo(() => computeStats(prData, null), [prData]);

  return (
    <div id="tour-stats" className="rr-dashboard-summary">
      <div className="rr-dashboard-summary-inner">
        <div className="rr-dashboard-summary-segment">
          <div className="rr-dashboard-summary-val" style={{ color: 'var(--cyan)' }}>{stats.total}</div>
          <div className="rr-dashboard-summary-label">Total PRs</div>
        </div>
        <div className="rr-dashboard-summary-divider" />
        <div className="rr-dashboard-summary-segment">
          <div className="rr-dashboard-summary-val" style={{ color: 'var(--amber)' }}>{stats.needsAttention}</div>
          <div className="rr-dashboard-summary-label">Needs attention</div>
        </div>
        <div className="rr-dashboard-summary-divider" />
        <div className="rr-dashboard-summary-segment">
          <div className="rr-dashboard-summary-val" style={{ color: 'var(--green)' }}>{stats.approved}</div>
          <div className="rr-dashboard-summary-label">Approved</div>
        </div>
        <div className="rr-dashboard-summary-divider" />
        <div className="rr-dashboard-summary-segment rr-dashboard-summary-emphasis">
          <div className="rr-dashboard-summary-val" style={{ color: 'var(--red)', fontSize: 24 }}>{stats.blocked}</div>
          <div className="rr-dashboard-summary-label">Blocked</div>
        </div>
      </div>
    </div>
  );
}
