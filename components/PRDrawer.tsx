'use client';

import { useEffect, useState } from 'react';
import { PR } from '@/lib/store';
import { computeComplexityBreakdown } from '@/lib/complexity';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { useTranslations, useLocale } from 'next-intl';

function stripMediaFromHtml(html: string, mediaNotAvailable: string) {
  const div = document.createElement('div');
  div.innerHTML = html;
  div.querySelectorAll('img').forEach((img) => {
    const p = document.createElement('div');
    p.style.cssText = 'background:var(--border-faint);border:1px dashed var(--border-subtle);border-radius:8px;padding:12px;margin:12px 0;color:var(--muted);font-size:12px;text-align:center;font-style:italic;';
    p.textContent = mediaNotAvailable;
    img.replaceWith(p);
  });
  div.querySelectorAll('video').forEach((video) => {
    const p = document.createElement('div');
    p.style.cssText = 'background:var(--border-faint);border:1px dashed var(--border-subtle);border-radius:8px;padding:12px;margin:12px 0;color:var(--muted);font-size:12px;text-align:center;font-style:italic;';
    p.textContent = mediaNotAvailable;
    video.replaceWith(p);
  });
  return div.innerHTML;
}

export default function PRDrawer({ pr, onClose }: { pr: PR | null; onClose: () => void }) {
  const [description, setDescription] = useState('');
  const [reviewResponsesHtml, setReviewResponsesHtml] = useState('');
  const [codeCommentsHtml, setCodeCommentsHtml] = useState('');
  const [displayPr, setDisplayPr] = useState<PR | null>(pr);
  const [open, setOpen] = useState(false);
  const t = useTranslations('components.prdrawer');
  const tc = useTranslations('common');
  const locale = useLocale();

  useEffect(() => {
    if (pr) {
      setDisplayPr(pr);
      const id = requestAnimationFrame(() => setOpen(true));
      return () => cancelAnimationFrame(id);
    } else {
      setOpen(false);
      const timeoutId = setTimeout(() => setDisplayPr(null), 300);
      return () => clearTimeout(timeoutId);
    }
  }, [pr]);

  useEffect(() => {
    if (open) document.body.classList.add('rr-drawer-open');
    else document.body.classList.remove('rr-drawer-open');
  }, [open]);

  useEffect(() => {
    if (!pr) return;
    marked.setOptions({ breaks: true, gfm: true });
    const desc = pr.body || t('noDescription');
    const rawDescHtml = marked.parse(desc) as string;
    const cleanDescHtml = DOMPurify.sanitize(rawDescHtml, { USE_PROFILES: { html: true } });
    setDescription(stripMediaFromHtml(cleanDescHtml, tc('mediaNotAvailable')));

    const allComments: any[] = [];

    if (pr.reviews) {
      pr.reviews.forEach((review) => {
        if (!review.body && review.state === 'COMMENTED') return;
        allComments.push({
          author: review.user?.login || t('unknownAuthor'),
          avatar: review.user?.avatar_url,
          body: review.body || '',
          date: review.submitted_at || review.created_at,
          state: review.state,
          type: 'review',
        });
      });
    }

    if (pr.comments) {
      pr.comments.forEach((comment) => {
        allComments.push({
          author: comment.user?.login || t('unknownAuthor'),
          avatar: comment.user?.avatar_url,
          body: comment.body,
          date: comment.created_at,
          type: 'comment',
          id: comment.id,
          path: comment.path,
          line: comment.line,
          start_line: comment.start_line,
          in_reply_to_id: comment.in_reply_to_id,
        });
      });
    }
    allComments.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    const STATE_BG: Record<string, string> = {
      APPROVED: 'rgba(34,197,94,0.07)',
      CHANGES_REQUESTED: 'rgba(239,68,68,0.07)',
      COMMENTED: 'rgba(245,158,11,0.07)',
    };
    const STATE_BADGE_BG: Record<string, string> = {
      APPROVED: 'var(--green)',
      CHANGES_REQUESTED: 'var(--red)',
      COMMENTED: 'var(--amber)',
    };

    const renderEntry = (c: any) => {
      const date = new Date(c.date);
      const dateStr = date.toLocaleDateString(locale) + ' ' + date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
      const badgeBg = c.type === 'review' && c.state ? STATE_BADGE_BG[c.state] || 'var(--green)' : '';
      const badge = c.type === 'review' ? `<span style="display:inline-block;margin-left:8px;padding:2px 8px;border-radius:4px;background:${badgeBg};color:var(--ink-light);font-size:10px;font-weight:bold;">${c.state}</span>` : '';
      const rawBodyHtml = marked.parse(c.body || '') as string;
      const cleanBodyHtml = DOMPurify.sanitize(rawBodyHtml, { USE_PROFILES: { html: true } });
      const bodyHtml = stripMediaFromHtml(cleanBodyHtml, tc('mediaNotAvailable'));

      const containerBg = c.type === 'review' && c.state ? STATE_BG[c.state] || '' : '';
      const containerStyle = `border-radius:6px;padding:10px 12px;margin-bottom:12px;${containerBg ? `background:${containerBg};` : ''}border-left:2px solid ${c.type === 'review' && c.state ? (STATE_BADGE_BG[c.state] || 'var(--border-faint)') : 'var(--border-faint)'};`;

      let fileLinkHtml = '';
      if (c.path) {
        const lineLabel = c.start_line != null ? `${c.start_line}-${c.line || c.start_line}` : (c.line != null ? `${c.line}` : '');
        const href = c.id ? `${pr?.html_url}#discussion_r${c.id}` : '#';
        const safePath = c.path.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        fileLinkHtml = `
          <div style="margin-bottom:4px;">
            <a href="${href}" target="_blank" rel="noopener noreferrer" style="font-size:11px;font-family:'Space Mono',monospace;color:var(--muted);text-decoration:none;display:inline-flex;align-items:center;gap:4px;" title="Open on GitHub">
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M10 2L14 6L10 10" />
                <path d="M2 14L14 14" />
                <path d="M9 2L14 2L14 7" />
              </svg>
              ${safePath}${lineLabel ? `:${lineLabel}` : ''}
            </a>
          </div>`;
      }

      const replyIndicator = c.in_reply_to_id
        ? `<div style="font-size:11px;color:var(--muted-dim);margin-bottom:4px;">↳ Reply to thread</div>`
        : '';

      return `
        <div style="${containerStyle}">
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">
            <span style="font-weight:600;color:var(--text-primary);font-size:13px;">${c.author}</span>
            <span style="font-size:11px;color:var(--muted);">${dateStr}</span>
            ${badge}
          </div>
          ${replyIndicator}
          ${fileLinkHtml}
          <div class="prose pr-drawer-comments" style="color:var(--muted);font-size:12px;">${bodyHtml}</div>
        </div>
      `;
    };

    const reviews = allComments.filter((c) => c.type === 'review');
    const codeComments = allComments.filter((c) => c.type === 'comment');

    setReviewResponsesHtml(
      reviews.length > 0
        ? `<div class="mb-4 text-xs font-semibold uppercase tracking-wide text-muted">Review Responses</div>${reviews.map(renderEntry).join('')}`
        : ''
    );
    setCodeCommentsHtml(
      codeComments.length > 0
        ? `<div class="mb-4 text-xs font-semibold uppercase tracking-wide text-muted">Code Comments</div>${codeComments.map(renderEntry).join('')}`
        : ''
    );
  }, [pr, t, tc]);

  const breakdown = displayPr?.complexityBreakdown || (displayPr?.files ? computeComplexityBreakdown(displayPr.files) : null);

  if (!displayPr) return null;

  return (
    <>
      <div
        className={`fixed inset-0 bg-black/50 transition-opacity duration-300 z-[999] ${
          open ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        onClick={onClose}
      />
      <div
        className={`rr-drawer-panel transform transition-transform duration-300 ease-out z-[1000] ${
          open ? 'translate-x-0 pointer-events-auto' : 'translate-x-full pointer-events-none'
        }`}
      >
        <div className="rr-drawer-header">
          <h2 className="text-base font-semibold text-text-primary leading-tight pr-2">{displayPr.title || t('untitledPR')}</h2>
          <button onClick={onClose} className="text-muted hover:text-text-primary text-2xl leading-none flex-shrink-0" aria-label={t('close')}>×</button>
        </div>
        <div className="rr-drawer-body">

        {/* Complexity breakdown */}
        {breakdown && breakdown.score > 0 && (
          <div className="mb-6 rounded-lg border border-border-faint bg-surface p-4">
            <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">
              {tc('complexityTitle')}
            </h3>
            <div className="mb-3 flex items-baseline gap-2">
              <span
                className="text-2xl font-bold"
                style={{
                  color:
                    breakdown.score >= 70
                      ? 'var(--red)'
                      : breakdown.score >= 50
                        ? 'var(--amber)'
                        : breakdown.score >= 30
                          ? 'var(--cyan)'
                          : breakdown.score >= 15
                            ? 'var(--green)'
                            : 'var(--muted-dim)',
                }}
              >
                {breakdown.score}
              </span>
              <span className="text-sm text-muted">— {breakdown.label}</span>
            </div>
            <div className="mb-3 grid grid-cols-2 gap-2 text-xs text-muted">
              <div>
                <span className="block text-[10px] uppercase tracking-wide text-muted-dim">{tc('complexityFilesLabel')}</span>
                {breakdown.relevantFiles} relevant{breakdown.ignoredFiles > 0 ? `, ${breakdown.ignoredFiles} ignored` : ''}
              </div>
              <div>
                <span className="block text-[10px] uppercase tracking-wide text-muted-dim">{tc('complexityChurnLabel')}</span>
                +{breakdown.totalAdditions} / −{breakdown.totalDeletions}
              </div>
              <div>
                <span className="block text-[10px] uppercase tracking-wide text-muted-dim">{tc('complexitySpreadLabel')}</span>
                {breakdown.fileSpread}
              </div>
              <div>
                <span className="block text-[10px] uppercase tracking-wide text-muted-dim">{tc('complexityIntensityLabel')}</span>
                {breakdown.intensity}
              </div>
            </div>
            {breakdown.topFiles.length > 0 && (
              <div>
                <span className="mb-1 block text-[10px] uppercase tracking-wide text-muted-dim">{tc('complexityTopFilesLabel')}</span>
                <div className="space-y-1">
                  {breakdown.topFiles.map((f) => (
                    <div key={f.filename} className="flex items-center justify-between text-xs">
                      <span className="truncate text-text-primary" style={{ maxWidth: '70%' }} title={f.filename}>
                        {f.filename}
                      </span>
                      <span className="text-muted" style={{ fontFamily: "'Space Mono', monospace" }}>
                        +{f.churn} × {f.weight}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="mb-6 text-sm text-muted leading-relaxed pr-drawer-desc prose" dangerouslySetInnerHTML={{ __html: description }} />
        {reviewResponsesHtml && <div className="pr-drawer-comments mb-6" dangerouslySetInnerHTML={{ __html: reviewResponsesHtml }} />}
        {codeCommentsHtml && <div className="pr-drawer-comments mb-6" dangerouslySetInnerHTML={{ __html: codeCommentsHtml }} />}
        {!reviewResponsesHtml && !codeCommentsHtml && (
          <p style={{ color: 'var(--muted-dim)', fontStyle: 'italic' }}>{t('noComments')}</p>
        )}
      </div>
      </div>
    </>
  );
}
