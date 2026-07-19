'use client';

import { useState, useMemo, useEffect } from 'react';
import { useAppStore, DEFAULT_COLUMNS, PR } from '@/lib/store';
import PRTable from '@/components/PRTable';
import PRDrawer from '@/components/PRDrawer';
import DashboardShell from '@/components/DashboardShell';
import DashboardFilterPills from '@/components/DashboardFilterPills';
import DashboardFilters from '@/components/DashboardFilters';
import DashboardRepoSelector from '@/components/DashboardRepoSelector';
import DashboardSummaryBar from '@/components/DashboardSummaryBar';
import DemoTour from '@/components/DemoTour';
import { buildDemoPRs, DEMO_REPOS, DEMO_USERS, DEMO_CURRENT_USER } from '@/lib/demoData';
import { filterPRs } from '@/lib/dashboardFilters';
import { useTranslations } from 'next-intl';

export default function DemoPage() {
  const store = useAppStore();
  const t = useTranslations('dashboard');
  const [drawerPR, setDrawerPR] = useState<PR | null>(null);

  const demoPRs = useMemo(() => buildDemoPRs(), []);

  useEffect(() => {
    const prev = useAppStore.getState();
    const savedOpts = useAppStore.persist.getOptions();

    // Replace storage with a no-op so demo state never touches
    // localStorage ('reviewradar-storage'), even if the tab closes
    // before the cleanup runs.
    useAppStore.persist.setOptions({
      storage: {
        getItem: () => null,
        setItem: () => {},
        removeItem: () => {},
      },
    });

    useAppStore.setState({
      allPRs: demoPRs,
      selectedRepos: new Set(DEMO_REPOS),
      selectedUsers: [...DEMO_USERS],
      currentUser: DEMO_CURRENT_USER,
      columnOrder: DEFAULT_COLUMNS,
      searchQuery: '',
      currentFilter: 'all',
      activeFilters: { label: null, status: null, author: null, build: null },
      currentSort: [],
    });

    return () => {
      useAppStore.setState({
        allPRs: [],
        selectedRepos: prev.selectedRepos,
        selectedUsers: prev.selectedUsers,
        currentUser: prev.currentUser,
        columnOrder: prev.columnOrder,
        searchQuery: '',
        currentFilter: 'all',
        activeFilters: { label: null, status: null, author: null, build: null },
        currentSort: [],
      });
      useAppStore.persist.setOptions(savedOpts);
    };
  }, [demoPRs]);

  useEffect(() => {
    if (store.currentSort.length === 0) {
      store.setSort([{ column: 'updated', direction: 'desc' }]);
    }
  }, [store.currentSort.length, store.setSort]);

  const filteredPRs = useMemo(
    () =>
      filterPRs(
        store.allPRs,
        store.currentUser,
        store.currentFilter,
        store.activeFilters,
        store.selectedRepos,
        store.selectedUsers,
        store.searchQuery
      ),
    [
      store.allPRs,
      store.currentUser,
      store.currentFilter,
      store.activeFilters,
      store.selectedRepos,
      store.selectedUsers,
      store.searchQuery,
    ]
  );

  return (
    <DemoTour>
      <DashboardShell
        loading={false}
        onRefresh={() => {}}
        currentUser={DEMO_CURRENT_USER}
        lastRefreshAt={Date.now()}
        timeAgo="just now"
        autoRefreshEnabled={false}
      >
        <div className="mx-auto max-w-[1400px] px-6 pt-5 pb-28">
          <div id="tour-header" className="mb-5 flex items-center justify-between">
            <DashboardRepoSelector savedRepos={DEMO_REPOS} />
            <div
              className="inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold"
              style={{
                background: 'rgba(34,211,238,0.1)',
                color: '#0891b2',
                border: '0.5px solid rgba(34,211,238,0.2)',
              }}
            >
              DEMO
            </div>
          </div>

          <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
            <DashboardFilterPills />
            <DashboardFilters />
          </div>

          <div id="tour-table">
            <PRTable
              onOpenDrawer={setDrawerPR}
              loading={false}
              variant="dashboard"
              prData={filteredPRs}
            />
          </div>

          <PRDrawer pr={drawerPR} onClose={() => setDrawerPR(null)} />
        </div>

        <DashboardSummaryBar prData={filteredPRs} />
      </DashboardShell>
    </DemoTour>
  );
}
