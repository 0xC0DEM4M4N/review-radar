import { PR } from './store';
import { getRepoFullNameFromUrl } from './utils';
import { hasEnoughApprovals } from './approvals';

function getConsolidatedReviews(pr: PR) {
  const reviews = pr.reviews || [];
  const byUser: Record<string, any> = {};
  reviews.forEach((review) => {
    const userName = review.user?.login;
    if (!userName) return;
    if (review.state !== 'APPROVED' && review.state !== 'CHANGES_REQUESTED') return;
    const existing = byUser[userName];
    const newDate = new Date(review.submitted_at || review.created_at || 0);
    if (!existing || newDate > new Date(existing.submitted_at || existing.created_at || 0)) {
      byUser[userName] = review;
    }
  });
  return Object.values(byUser);
}

type StatusKey = 'changesRequested' | 'buildFail' | 'approved' | 'awaitingApproval' | 'draft' | 'open';

function getStatusKey(pr: PR): StatusKey {
  const latest = getConsolidatedReviews(pr);
  const approvalCount = latest.filter((r: any) => r.state === 'APPROVED').length;
  const hasChanges = latest.some((r: any) => r.state === 'CHANGES_REQUESTED');
  const buildFailed = pr.buildStatus?.state === 'failure';
  if (hasChanges || buildFailed) {
    return hasChanges ? 'changesRequested' : 'buildFail';
  }
  if (hasEnoughApprovals(pr, approvalCount)) return 'approved';
  if (latest.length > 0) return 'awaitingApproval';
  if (pr.draft) return 'draft';
  return 'open';
}

type BuildKey = 'pass' | 'fail' | 'running' | 'pending' | 'na';

function getBuildKey(pr: PR): BuildKey {
  const state = pr.buildStatus?.state;
  if (state === 'success') return 'pass';
  if (state === 'failure') return 'fail';
  if (state === 'in_progress') return 'running';
  if (state === 'pending') return 'pending';
  return 'na';
}

function getBuildFilterKey(pr: PR): BuildKey | 'rebase' {
  if (pr.mergeable_state === 'dirty') return 'rebase';
  return getBuildKey(pr);
}

export function filterPRs(
  allPRs: PR[],
  currentUser: string | null,
  currentFilter: string,
  activeFilters: { label: string | null; status: string | null; author: string | null; build: string | null },
  selectedRepos: Set<string>,
  selectedUsers: string[],
  searchQuery: string
): PR[] {
  const selectedRepoSet = new Set(Array.from(selectedRepos).map((r) => r.toLowerCase()));
  let prs = allPRs.filter((pr) => {
    const repoUrl = pr.repository_url || pr.url;
    if (!repoUrl || typeof repoUrl !== 'string') return false;
    const repoName = getRepoFullNameFromUrl(repoUrl);
    return selectedRepoSet.has(repoName.toLowerCase());
  });

  if (currentFilter === 'owned') {
    prs = prs.filter((pr) => (pr.user?.login || '') === currentUser);
  } else if (currentFilter === 'not-owned') {
    prs = prs.filter((pr) => (pr.user?.login || '') !== currentUser);
  } else if (currentFilter === 'approved') {
    prs = prs.filter((pr) => hasEnoughApprovals(pr, getConsolidatedReviews(pr).filter((r: any) => r.state === 'APPROVED').length));
  } else if (currentFilter === 'blocked') {
    prs = prs.filter((pr) => pr.buildStatus?.state === 'failure' || pr.mergeable_state === 'dirty');
  } else if (currentFilter === 'needs-attention') {
    prs = prs.filter((pr) => {
      const isNotByMe = (pr.user?.login || '') !== currentUser;
      const isNotDraft = !pr.draft;
      const hasNotReviewedByMe = !pr.reviews?.some((r) => r.user?.login === currentUser);
      const needsMoreApprovals = !hasEnoughApprovals(pr, getConsolidatedReviews(pr).filter((r: any) => r.state === 'APPROVED').length);
      return isNotByMe && isNotDraft && hasNotReviewedByMe && needsMoreApprovals;
    });
  }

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
    prs = prs.filter((pr) => getBuildFilterKey(pr) === activeFilters.build);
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
}
