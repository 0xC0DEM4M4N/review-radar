'use client';

import { useTranslations } from 'next-intl';

const pills = [
  { key: 'all', labelKey: 'all', count: 12, color: '#0891b2', active: false },
  { key: 'owned', labelKey: 'mine', count: 3, color: '#0891b2', active: false },
  { key: 'needs-attention', labelKey: 'needsAttention', count: 4, color: '#d97706', active: true },
  { key: 'approved', labelKey: 'approved', count: 2, color: '#16a34a', active: false },
  { key: 'blocked', labelKey: 'blocked', count: 3, color: '#dc2626', active: false },
];

const summary = [
  { labelKey: 'totalPRs', value: 12, color: '#0891b2' },
  { labelKey: 'needsAttention', value: 4, color: '#d97706' },
  { labelKey: 'approved', value: 2, color: '#16a34a' },
  { labelKey: 'blocked', value: 3, color: '#dc2626' },
];

function SearchIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="11" cy="11" r="8" />
      <path d="M21 21l-4.35-4.35" />
    </svg>
  );
}

export default function LandingDemo() {
  const t = useTranslations('home');
  const ts = useTranslations('components.statsbar');
  const tf = useTranslations('components.prfilter');
  const tpr = useTranslations('components.prtable');

  return (
    <div className="overflow-hidden rounded-2xl border border-border-faint bg-ink">
      {/* Window chrome */}
      <div className="flex items-center gap-2 border-b border-border-faint bg-ink-light px-5 py-3.5">
        <span className="h-2.5 w-2.5 rounded-full bg-red" />
        <span className="h-2.5 w-2.5 rounded-full bg-amber" />
        <span className="h-2.5 w-2.5 rounded-full bg-green" />
        <span className="flex-1 text-center text-[11px] text-white/25">{t('demoWindowTitle')}</span>
      </div>

      <div className="p-4">
        {/* Repo selector + refresh */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <span className="text-xl font-semibold text-text-primary">All repos</span>
          <button
            className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium text-white transition hover:opacity-90"
            style={{ background: '#0891b2' }}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.3" />
            </svg>
            {t('demoLoadData')}
          </button>
        </div>

        {/* Filter pills + secondary filters */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap gap-2">
            {pills.map((pill) => (
              <button
                key={pill.key}
                className="rounded-full px-4 py-1.5 text-[13px] font-medium transition"
                style={
                  pill.active
                    ? { background: 'var(--cyan)', color: 'var(--ink-light)' }
                    : {
                        background: 'var(--ink-light)',
                        color: pill.color,
                        border: `1px solid ${pill.color}40`,
                      }
                }
              >
                {ts(pill.labelKey)} · {pill.count}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <button className="flex h-9 items-center gap-2 rounded-lg border border-border-faint bg-ink-light px-3 text-sm font-medium text-text-primary transition hover:border-border-subtle">
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
              </svg>
              {tf('filter')}
              <span
                className="flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold"
                style={{ background: 'var(--cyan)', color: 'var(--ink-light)' }}
              >
                2
              </span>
            </button>
            <button className="flex h-9 items-center gap-2 rounded-lg border border-border-faint bg-ink-light px-3 text-sm font-medium text-text-primary transition hover:border-border-subtle">
              {tf('users')}
              <span className="text-xs text-muted">{tf('selectedUsers', { count: 3 })}</span>
            </button>
          </div>
        </div>

        {/* Search bar */}
        <div className="mb-5 flex items-center justify-center">
          <div className="flex w-full max-w-md items-center gap-2 rounded-lg bg-ink-mid px-3 py-2">
            <SearchIcon className="text-muted-dim" />
            <input
              type="text"
              placeholder={tf('ticketPlaceholder')}
              className="w-full bg-transparent text-sm text-text-primary outline-none placeholder:text-muted-dim"
              readOnly
            />
          </div>
        </div>

        {/* Dashboard-style table */}
        <div className="rr-table-dashboard" style={{ overflowX: 'auto' }}>
          <table style={{ minWidth: 980 }}>
            <thead>
              <tr>
                <th style={{ minWidth: 200 }}>{t('demoColPR')}</th>
                <th className="rr-col-narrow" style={{ width: 45 }}>{t('demoColAuthor')}</th>
                <th className="rr-col-narrow" style={{ width: 100 }}>{t('demoColStatus')}</th>
                <th className="rr-col-narrow" style={{ width: 45 }}>{t('demoColMyAction')}</th>
                <th className="rr-col-narrow" style={{ width: 75 }}>{t('demoColApprovals')}</th>
                <th className="rr-col-narrow" style={{ width: 130 }}>{t('demoColLabels')}</th>
                <th style={{ width: 70 }}>{t('demoColBuild')}</th>
                <th className="rr-col-narrow" style={{ width: 55 }}>{t('demoColFiles')}</th>
                <th className="rr-col-narrow" style={{ width: 90 }}>{t('demoColSize')}</th>
                <th className="rr-col-narrow" style={{ width: 80 }}>{t('demoColComplexity')}</th>
                <th className="rr-col-narrow" style={{ width: 60 }}>{t('demoColUpdated')}</th>
              </tr>
            </thead>
            <tbody>
              <tr className="repo-bg-0">
                <td style={{ padding: '11px 12px', verticalAlign: 'middle' }}>
                  <div>
                    <span className="rr-pr-title">feat: add real-time PR webhook listener</span>
                    <div className="rr-pr-repo"><span className="rr-radar-blip-sm repo-color-0" />hmr0001 / review-radar</div>
                  </div>
                </td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle' }}>
                  <span className="rr-avatar" style={{ background: '#0e7490' }}>HR</span>
                </td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle' }}>
                  <span className="rr-badge rr-badge-review">{tpr('status.awaitingApproval')}</span>
                </td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle', fontSize: 16, textAlign: 'center' }}>
                  <span title="You approved">
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="var(--green)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 8L6.5 11.5L13 4.5" /></svg>
                  </span>
                </td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle', textAlign: 'center' }}>
                  <span className="rr-reviews">1</span>
                </td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle' }}>
                  <span className="inline-block rounded px-2 py-[3px] text-[10px] font-medium mr-1 mb-0.5 border border-border-faint" style={{ backgroundColor: '#a855f733', borderColor: '#a855f744' }}>
                    <span className="rr-label-text">enhancement</span>
                  </span>
                </td>
                <td style={{ padding: '11px 12px', verticalAlign: 'middle' }}>
                  <span className="rr-build-ok">{tpr('build.pass')}</span>
                </td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle', textAlign: 'center', fontSize: 12 }}>8</td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle', textAlign: 'center', fontSize: 11, whiteSpace: 'nowrap' }}>+124 / -18</td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle', textAlign: 'center' }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--cyan)' }}>42</span>
                </td>
                <td className="rr-age" style={{ verticalAlign: 'middle', textAlign: 'center' }}>
                  <div style={{ lineHeight: 1.3 }}><div>12m</div></div>
                </td>
              </tr>
              <tr className="repo-bg-1">
                <td style={{ padding: '11px 12px', verticalAlign: 'middle' }}>
                  <div>
                    <span className="rr-pr-title">fix: token expiry not refreshing on 401</span>
                    <div className="rr-pr-repo"><span className="rr-radar-blip-sm repo-color-1" />hmr0001 / api-gateway</div>
                  </div>
                </td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle' }}>
                  <span className="rr-avatar" style={{ background: '#7c3aed' }}>SD</span>
                </td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle' }}>
                  <span className="rr-badge rr-badge-approved">{tpr('status.approved')}</span>
                </td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle', fontSize: 16, textAlign: 'center' }} />
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle', textAlign: 'center' }}>
                  <span className="rr-reviews">2</span>
                </td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle' }}>
                  <span className="inline-block rounded px-2 py-[3px] text-[10px] font-medium mr-1 mb-0.5 border border-border-faint" style={{ backgroundColor: '#ef444433', borderColor: '#ef444444' }}>
                    <span className="rr-label-text">bugfix</span>
                  </span>
                </td>
                <td style={{ padding: '11px 12px', verticalAlign: 'middle' }}>
                  <span className="rr-build-ok">{tpr('build.pass')}</span>
                </td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle', textAlign: 'center', fontSize: 12 }}>3</td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle', textAlign: 'center', fontSize: 11, whiteSpace: 'nowrap' }}>+45 / -12</td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle', textAlign: 'center' }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--green)' }}>18</span>
                </td>
                <td className="rr-age" style={{ verticalAlign: 'middle', textAlign: 'center' }}>
                  <div style={{ lineHeight: 1.3 }}><div>34m</div></div>
                </td>
              </tr>
              <tr className="repo-bg-2">
                <td style={{ padding: '11px 12px', verticalAlign: 'middle' }}>
                  <div>
                    <span className="rr-pr-title">chore: upgrade to Node 22 LTS</span>
                    <div className="rr-pr-repo"><span className="rr-radar-blip-sm repo-color-2" />hmr0001 / workers-deploy</div>
                  </div>
                </td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle' }}>
                  <span className="rr-avatar" style={{ background: '#b45309' }}>JK</span>
                </td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle' }}>
                  <span className="rr-badge rr-badge-blocked">{tpr('status.changesRequested')}</span>
                </td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle', fontSize: 16, textAlign: 'center' }}>
                  <span title="You requested changes">
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="var(--amber)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M13 8H3M3 8L7 4M3 8L7 12" /></svg>
                  </span>
                </td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle', textAlign: 'center' }}>
                  <span className="rr-build-na">—</span>
                </td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle' }}>
                  <span className="inline-block rounded px-2 py-[3px] text-[10px] font-medium mr-1 mb-0.5 border border-border-faint" style={{ backgroundColor: '#0366d633', borderColor: '#0366d644' }}>
                    <span className="rr-label-text">dependencies</span>
                  </span>
                </td>
                <td style={{ padding: '11px 12px', verticalAlign: 'middle' }}>
                  <span className="rr-build-fail">{tpr('build.fail')}</span>
                </td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle', textAlign: 'center', fontSize: 12 }}>56</td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle', textAlign: 'center', fontSize: 11, whiteSpace: 'nowrap' }}>+2,847 / -198</td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle', textAlign: 'center' }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--red)' }}>73</span>
                </td>
                <td className="rr-age" style={{ verticalAlign: 'middle', textAlign: 'center' }}>
                  <div style={{ lineHeight: 1.3 }}><div>1h</div></div>
                </td>
              </tr>
              <tr className="owned-pr repo-bg-0">
                <td style={{ padding: '11px 12px', verticalAlign: 'middle' }}>
                  <div>
                    <span className="rr-pr-title">feat: dashboard dark mode toggle</span>
                    <div className="rr-pr-repo"><span className="rr-radar-blip-sm repo-color-0" />hmr0001 / review-radar</div>
                  </div>
                </td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle' }}>
                  <span className="rr-avatar" style={{ background: '#0e7490' }}>HR</span>
                </td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle' }}>
                  <span className="rr-badge rr-badge-open">{tpr('status.open')}</span>
                </td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle', fontSize: 16, textAlign: 'center' }} />
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle', textAlign: 'center' }}>
                  <span className="rr-build-na">—</span>
                </td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle' }}>
                  <span className="inline-block rounded px-2 py-[3px] text-[10px] font-medium mr-1 mb-0.5 border border-border-faint" style={{ backgroundColor: '#22d3ee33', borderColor: '#22d3ee44' }}>
                    <span className="rr-label-text">feature</span>
                  </span>
                </td>
                <td style={{ padding: '11px 12px', verticalAlign: 'middle' }}>
                  <span className="rr-build-run">{tpr('build.running')}</span>
                </td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle', textAlign: 'center', fontSize: 12 }}>14</td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle', textAlign: 'center', fontSize: 11, whiteSpace: 'nowrap' }}>+312 / -84</td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle', textAlign: 'center' }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--amber)' }}>55</span>
                </td>
                <td className="rr-age" style={{ verticalAlign: 'middle', textAlign: 'center' }}>
                  <div style={{ lineHeight: 1.3 }}><div>2h</div></div>
                </td>
              </tr>
              <tr className="repo-bg-3">
                <td style={{ padding: '11px 12px', verticalAlign: 'middle' }}>
                  <div>
                    <span className="rr-pr-title">refactor: extract shared Button component</span>
                    <div className="rr-pr-repo"><span className="rr-radar-blip-sm repo-color-3" />acme-corp / ui-kit</div>
                  </div>
                </td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle' }}>
                  <span className="rr-avatar" style={{ background: '#0f766e' }}>AL</span>
                </td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle' }}>
                  <span className="rr-badge rr-badge-draft">{tpr('status.draft')}</span>
                </td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle', fontSize: 16, textAlign: 'center' }} />
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle', textAlign: 'center' }}>
                  <span className="rr-build-na">—</span>
                </td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle' }}>
                  <span className="rr-build-na">—</span>
                </td>
                <td style={{ padding: '11px 12px', verticalAlign: 'middle' }}>
                  <span className="rr-build-na">{tpr('build.na')}</span>
                </td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle', textAlign: 'center', fontSize: 12 }}>2</td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle', textAlign: 'center', fontSize: 11, whiteSpace: 'nowrap' }}>+12 / -4</td>
                <td className="rr-col-narrow" style={{ verticalAlign: 'middle', textAlign: 'center' }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted-dim)' }}>8</span>
                </td>
                <td className="rr-age" style={{ verticalAlign: 'middle', textAlign: 'center' }}>
                  <div style={{ lineHeight: 1.3 }}><div>3h</div></div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Summary bar */}
      <div className="border-t border-border-faint bg-ink-light px-4 py-3">
        <div className="flex items-center justify-around">
          {summary.map((item) => (
            <div key={item.labelKey} className="text-center">
              <div className="text-xl font-semibold" style={{ color: item.color }}>{item.value}</div>
              <div className="text-[11px] text-muted">{ts(item.labelKey)}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
