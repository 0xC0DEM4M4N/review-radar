import { PR } from './store';
import { hasEnoughApprovals } from './approvals';

export function getConsolidatedApprovalCount(pr: PR) {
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
  return Object.values(byUser).length;
}

export function computeStats(prs: PR[], currentUser: string | null) {
  const mine = prs.filter((pr) => (pr.user?.login || '') === currentUser).length;
  const approved = prs.filter((pr) => hasEnoughApprovals(pr, getConsolidatedApprovalCount(pr))).length;
  const needsAttention = prs.filter((pr) => {
    const isNotByMe = (pr.user?.login || '') !== currentUser;
    const isNotDraft = !pr.draft;
    const hasNotReviewedByMe = !pr.reviews?.some((r: any) => r.user?.login === currentUser);
    const needsMoreApprovals = !hasEnoughApprovals(pr, getConsolidatedApprovalCount(pr));
    return isNotByMe && isNotDraft && hasNotReviewedByMe && needsMoreApprovals;
  }).length;
  const blocked = prs.filter(
    (pr) => pr.buildStatus?.state === 'failure' || pr.mergeable_state === 'dirty'
  ).length;
  return { total: prs.length, mine, approved, needsAttention, blocked };
}
