'use client';

import { useState, useRef, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { useAppStore } from '@/lib/store';
import { isDemoPath } from '@/lib/utils';

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      width="14"
      height="14"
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

export default function DashboardRepoSelector({ savedRepos }: { savedRepos: string[] }) {
  const { selectedRepos, setSelectedRepos } = useAppStore();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  // Demo interactions must not overwrite the real app's saved repo selection.
  const persistSelection = !isDemoPath(usePathname());

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const filteredRepos = savedRepos.filter((r) => r.toLowerCase().includes(search.toLowerCase()));

  const toggleRepo = (repo: string) => {
    const next = new Set(selectedRepos);
    if (next.has(repo)) next.delete(repo);
    else next.add(repo);
    setSelectedRepos(next);
    if (persistSelection) localStorage.setItem('selected-repos', JSON.stringify(Array.from(next)));
  };

  const selectAll = () => {
    const next = new Set(savedRepos);
    setSelectedRepos(next);
    if (persistSelection) localStorage.setItem('selected-repos', JSON.stringify(Array.from(next)));
  };

  const clear = () => {
    setSelectedRepos(new Set());
    if (persistSelection) localStorage.setItem('selected-repos', JSON.stringify([]));
  };

  const label = (() => {
    if (savedRepos.length === 0) return 'No repos';
    if (savedRepos.length === 1) return savedRepos[0];
    if (selectedRepos.size === 0) return 'No repos';
    if (selectedRepos.size === savedRepos.length) return 'All repos';
    if (selectedRepos.size === 1) return Array.from(selectedRepos)[0];
    return `${selectedRepos.size} Repos`;
  })();

  const canSwitch = savedRepos.length > 1;

  return (
    <div className="relative" ref={ref}>
      {canSwitch ? (
        <button
          onClick={() => setOpen(!open)}
          className="flex items-center gap-2 text-xl font-semibold text-text-primary hover:opacity-80"
        >
          {label}
          <Chevron open={open} />
        </button>
      ) : (
        <span className="text-xl font-semibold text-text-primary" title={savedRepos[0] || ''}>
          {label}
        </span>
      )}
      {open && canSwitch && (
        <div
          className="absolute top-full z-50 mt-2 min-w-[280px] rounded-lg border border-border-faint bg-ink-light p-2 shadow-lg"
        >
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search repos..."
            className="mb-2 w-full rounded-md border border-border-faint bg-ink-light px-3 py-2 text-sm text-text-primary outline-none focus:border-cyan"
          />
          <div className="mb-1 flex gap-3 px-1">
            <button onClick={selectAll} className="text-xs font-medium text-cyan-600 hover:underline">
              Select all
            </button>
            <button onClick={clear} className="text-xs font-medium text-cyan-600 hover:underline">
              Clear
            </button>
          </div>
          <div className="max-h-[240px] overflow-y-auto">
            {filteredRepos.map((repo) => {
              const checked = Array.from(selectedRepos).some(
                (r) => r.toLowerCase() === repo.toLowerCase()
              );
              return (
                <label
                  key={repo}
                  className={`flex cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-sm ${checked ? 'bg-cyan-dim text-cyan' : 'text-text-primary hover:bg-ink-mid'}`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleRepo(repo)}
                    className="accent-cyan-600"
                  />
                  {repo}
                </label>
              );
            })}
            {filteredRepos.length === 0 && (
              <div className="px-2 py-4 text-center text-xs text-muted-dim">No repos found</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
