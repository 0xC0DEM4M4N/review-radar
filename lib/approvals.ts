import { useAppStore, type PR } from './store';
import { getRepoFullNameFromUrl } from './utils';

/** Approvals a PR needs to count as "approved" when its repo has no custom setting. */
export const DEFAULT_REQUIRED_APPROVALS = 2;
export const MIN_REQUIRED_APPROVALS = 1;
export const MAX_REQUIRED_APPROVALS = 10;

export type ApprovalThresholds = Record<string, number>;

export function clampRequiredApprovals(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_REQUIRED_APPROVALS;
  return Math.min(MAX_REQUIRED_APPROVALS, Math.max(MIN_REQUIRED_APPROVALS, Math.round(value)));
}

/** Required approvals for a repo ("owner/name"), matched case-insensitively. */
export function getRequiredApprovalsForRepo(
  repo: string,
  thresholds: ApprovalThresholds = useAppStore.getState().repoApprovalThresholds
): number {
  if (!thresholds) return DEFAULT_REQUIRED_APPROVALS;
  const direct = thresholds[repo];
  if (typeof direct === 'number') return clampRequiredApprovals(direct);
  const lower = repo.toLowerCase();
  for (const [key, value] of Object.entries(thresholds)) {
    if (key.toLowerCase() === lower && typeof value === 'number') return clampRequiredApprovals(value);
  }
  return DEFAULT_REQUIRED_APPROVALS;
}

/** Required approvals for the repo a PR belongs to. */
export function getRequiredApprovals(
  pr: Pick<PR, 'repository_url' | 'url'>,
  thresholds?: ApprovalThresholds
): number {
  const repoUrl = pr.repository_url || pr.url;
  if (!repoUrl) return DEFAULT_REQUIRED_APPROVALS;
  return getRequiredApprovalsForRepo(getRepoFullNameFromUrl(repoUrl), thresholds);
}

/** True when a PR has at least as many approvals as its repo requires. */
export function hasEnoughApprovals(
  pr: Pick<PR, 'repository_url' | 'url'>,
  approvalCount: number,
  thresholds?: ApprovalThresholds
): boolean {
  return approvalCount >= getRequiredApprovals(pr, thresholds);
}
