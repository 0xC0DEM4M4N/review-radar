import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { ComplexityBreakdown } from './complexity';

export type PRFile = {
  filename: string;
  additions: number;
  deletions: number;
  changes: number;
  status: string;
  patch?: string;
};

export type PR = {
  id: number;
  title: string;
  html_url: string;
  created_at: string;
  updated_at: string;
  user?: { login: string; avatar_url?: string };
  repository_url?: string;
  url?: string;
  number?: number;
  head?: { sha: string; repo?: { full_name: string } };
  pull_request?: { url: string };
  draft?: boolean;
  labels?: { name: string; color: string }[];
  reviews?: { state: string; user?: { login: string; avatar_url?: string }; submitted_at?: string; created_at?: string; body?: string }[];
  comments?: { user?: { login: string; avatar_url?: string }; created_at: string; body: string; id?: number; path?: string; line?: number; start_line?: number; commit_id?: string; in_reply_to_id?: number }[];
  buildStatus?: { state: string; conclusion?: string; checkRuns?: any[] };
  mergeable_state?: string;
  body?: string;
  files?: PRFile[];
  additions?: number;
  deletions?: number;
  changed_files?: number;
  complexity?: number;
  effort?: number;
  complexityBreakdown?: ComplexityBreakdown;
};

export type SortState = { column: string; direction: 'asc' | 'desc' }[];

export type ColumnKey =
  | 'title'
  | 'author'
  | 'status'
  | 'myaction'
  | 'approvals'
  | 'comments'
  | 'labels'
  | 'build'
  | 'files'
  | 'size'
  | 'complexity'
  | 'effort'
  | 'created'
  | 'updated'
  | 'details';

export const DEFAULT_COLUMNS: ColumnKey[] = [
  'title',
  'author',
  'status',
  'myaction',
  'approvals',
  'comments',
  'labels',
  'build',
  'files',
  'size',
  'complexity',
  'created',
  'updated',
  'details',
];

export const COLUMN_META: Record<ColumnKey, { sortKey: string | null; width: string | null; narrow: boolean }> = {
  title: { sortKey: 'title', width: null, narrow: false },
  author: { sortKey: 'author', width: '45px', narrow: true },
  status: { sortKey: 'status', width: '100px', narrow: true },
  myaction: { sortKey: 'myaction', width: '45px', narrow: true },
  approvals: { sortKey: 'approvals', width: '75px', narrow: true },
  comments: { sortKey: 'comments', width: '75px', narrow: true },
  labels: { sortKey: 'labels', width: '130px', narrow: true },
  build: { sortKey: 'buildStatus', width: '70px', narrow: false },
  files: { sortKey: 'files', width: '55px', narrow: true },
  size: { sortKey: 'size', width: '90px', narrow: true },
  complexity: { sortKey: 'complexity', width: '80px', narrow: true },
  effort: { sortKey: 'effort', width: '80px', narrow: true },
  created: { sortKey: 'created', width: '60px', narrow: true },
  updated: { sortKey: 'updated', width: '60px', narrow: true },
  details: { sortKey: null, width: '32px', narrow: true },
};

interface AppState {
  allPRs: PR[];
  currentUser: string | null;
  currentFilter: string;
  currentSort: SortState;
  activeFilters: { label: string | null; status: string | null; author: string | null; build: string | null };
  selectedRepos: Set<string>;
  searchQuery: string;
  selectedUsers: string[];
  columnOrder: ColumnKey[];
  notificationsEnabled: boolean;
  refreshInterval: number;
  prDataMap: Record<number, PR>;
  lastLoadedRepos: Set<string>;
  repoColors: Record<string, string>;
  repoApprovalThresholds: Record<string, number>;
  setAllPRs: (prs: PR[]) => void;
  setCurrentUser: (user: string | null) => void;
  setFilter: (filter: string) => void;
  setSort: (sort: SortState) => void;
  toggleSort: (column: string) => void;
  setActiveFilter: (type: 'label' | 'status' | 'author' | 'build', value: string | null) => void;
  setSelectedRepos: (repos: Set<string>) => void;
  toggleRepo: (repo: string) => void;
  setSearchQuery: (query: string) => void;
  toggleSelectedUser: (user: string) => void;
  clearSelectedUsers: () => void;
  setColumnOrder: (order: ColumnKey[]) => void;
  setNotificationsEnabled: (v: boolean) => void;
  setRefreshInterval: (v: number) => void;
  onboardingStep: number | null;
  setOnboardingStep: (v: number | null) => void;
  setPRDataMap: (map: Record<number, PR>) => void;
  setLastLoadedRepos: (repos: Set<string>) => void;
  setRepoColor: (repo: string, color: string | null) => void;
  setRepoColors: (colors: Record<string, string>) => void;
  setRepoApprovalThreshold: (repo: string, count: number | null) => void;
  setRepoApprovalThresholds: (thresholds: Record<string, number>) => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      allPRs: [],
      currentUser: null,
      currentFilter: 'all',
      currentSort: [{ column: 'updated', direction: 'desc' }],
      activeFilters: { label: null, status: null, author: null, build: null },
      selectedRepos: new Set(),
      searchQuery: '',
      selectedUsers: [],
      columnOrder: [...DEFAULT_COLUMNS],
      onboardingStep: null,
      notificationsEnabled: false,
      refreshInterval: 5,
      prDataMap: {},
      lastLoadedRepos: new Set(),
      repoColors: {},
      repoApprovalThresholds: {},
      setAllPRs: (prs) => set({ allPRs: prs }),
      setCurrentUser: (user) => set({ currentUser: user }),
      setFilter: (filter) => set({ currentFilter: filter }),
      setSort: (sort) => set({ currentSort: sort }),
      toggleSort: (column) =>
        set((state) => {
          const existing = state.currentSort.find((s) => s.column === column);
          if (!existing) return { currentSort: [{ column, direction: 'asc' }] };
          return { currentSort: [{ column, direction: existing.direction === 'asc' ? 'desc' : 'asc' }] };
        }),
      setActiveFilter: (type, value) =>
        set(() => ({
          activeFilters: { label: null, status: null, author: null, build: null, [type]: value },
        })),
      setSelectedRepos: (repos) => set({ selectedRepos: repos }),
      toggleRepo: (repo) =>
        set((state) => {
          const next = new Set(state.selectedRepos);
          if (next.has(repo)) next.delete(repo);
          else next.add(repo);
          return { selectedRepos: next };
        }),
      setSearchQuery: (query) => set({ searchQuery: query }),
      toggleSelectedUser: (user) =>
        set((state) => {
          const next = new Set(state.selectedUsers);
          if (next.has(user)) next.delete(user);
          else next.add(user);
          return { selectedUsers: Array.from(next) };
        }),
      clearSelectedUsers: () => set({ selectedUsers: [] }),
      setColumnOrder: (order) => set({ columnOrder: order }),
      setOnboardingStep: (v) => set({ onboardingStep: v }),
      setNotificationsEnabled: (v) => set({ notificationsEnabled: v }),
      setRefreshInterval: (v) => set({ refreshInterval: v }),
      setPRDataMap: (map) => set({ prDataMap: map }),
      setLastLoadedRepos: (repos) => set({ lastLoadedRepos: repos }),
      setRepoColor: (repo, color) =>
        set((state) => {
          const next = { ...state.repoColors };
          if (color) next[repo] = color;
          else delete next[repo];
          return { repoColors: next };
        }),
      setRepoColors: (colors) => set({ repoColors: colors }),
      setRepoApprovalThreshold: (repo, count) =>
        set((state) => {
          const next = { ...state.repoApprovalThresholds };
          if (count == null) delete next[repo];
          else next[repo] = count;
          return { repoApprovalThresholds: next };
        }),
      setRepoApprovalThresholds: (thresholds) => set({ repoApprovalThresholds: thresholds }),
    }),
    {
      name: 'reviewradar-storage',
      partialize: (state) => ({
        currentUser: state.currentUser,
        selectedRepos: Array.from(state.selectedRepos),
        columnOrder: state.columnOrder,
        onboardingStep: state.onboardingStep,
        notificationsEnabled: state.notificationsEnabled,
        refreshInterval: state.refreshInterval,
        lastLoadedRepos: Array.from(state.lastLoadedRepos),
        repoColors: state.repoColors,
        repoApprovalThresholds: state.repoApprovalThresholds,
      }),
      merge: (persisted, current) => {
        const p = persisted as Record<string, unknown>;
        return {
          ...current,
          ...p,
          selectedRepos: new Set(
            Array.isArray(p.selectedRepos) ? p.selectedRepos : current.selectedRepos
          ),
          lastLoadedRepos: new Set(
            Array.isArray(p.lastLoadedRepos) ? p.lastLoadedRepos : current.lastLoadedRepos
          ),
        };
      },
    }
  )
);
