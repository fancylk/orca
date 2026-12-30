import type { PRCheckDetail } from '../../../../../src/shared/github/checks/check-types'
import type {
  GitHubAssignableUser,
  GitHubPRFile,
  GitHubPRReviewSummary,
  PRInfo,
  PRReviewDecision
} from '../../../../../src/shared/github/pull-requests/pull-request-types'
import type { GitHubWorkItemDetails } from '../../../../../src/shared/github/work-items/work-item-types'
import type {
  GiteaPrCheck,
  GiteaPrDetails,
  GiteaPrFile
} from '../../../../../src/shared/source-control/gitea/gitea-pr-types'
import type { HostedReviewInfo } from '../../../../../src/shared/source-control/hosted-review/hosted-review-contracts'
import type { PrBranchReview, PrSidebarLoadDeps } from './mobile-pr-sidebar-state'

export function giteaResourceKey(
  number: number,
  repo: { host: string; owner: string; repo: string } | null | undefined,
  url: string
): string {
  return repo ? `gitea:${repo.host}/${repo.owner}/${repo.repo}#${number}` : `gitea:${url || number}`
}

function decisionFromReview(
  decision: GiteaPrDetails['review']['decision']
): PRReviewDecision | null {
  switch (decision) {
    case 'approved':
      return 'APPROVED'
    case 'changes_requested':
      return 'CHANGES_REQUESTED'
    case 'review_required':
      return 'REVIEW_REQUIRED'
    case null:
    case undefined:
      return null
  }
}

/** The Gitea PR as the sidebar's PR summary; the merge methods are Gitea's own five, read from details. */
export function giteaReviewToPrInfo(review: HostedReviewInfo): PRInfo {
  return {
    number: review.number,
    title: review.title,
    state: review.state,
    url: review.url,
    checksStatus: review.status,
    ...(review.checksSummary ? { checksSummary: review.checksSummary } : {}),
    updatedAt: review.updatedAt,
    mergeable: review.mergeable,
    reviewDecision: review.reviewDecision ?? null,
    ...(review.mergeStateStatus !== undefined ? { mergeStateStatus: review.mergeStateStatus } : {}),
    ...(review.headSha ? { headSha: review.headSha } : {}),
    ...(review.baseRefName ? { baseRefName: review.baseRefName } : {}),
    ...(review.conflictSummary ? { conflictSummary: review.conflictSummary } : {}),
    mergeMethodSettings: {
      defaultMethod: 'merge',
      allowedMethods: { merge: true, squash: true, rebase: true }
    }
  }
}

export function giteaDetailsToPrInfo(details: GiteaPrDetails): PRInfo {
  return {
    ...giteaReviewToPrInfo({
      provider: 'gitea',
      number: details.number,
      title: details.title,
      state: details.state,
      url: details.url,
      status: details.status,
      updatedAt: details.updatedAt,
      mergeable: details.mergeable,
      reviewDecision: decisionFromReview(details.review.decision),
      headSha: details.headSha ?? undefined,
      baseRefName: details.baseRef
    }),
    headRefName: details.headRef
  }
}

export async function loadGiteaBranchReview(
  deps: Pick<PrSidebarLoadDeps, 'fetchWorktreeGitHubPRLink' | 'fetchForBranch'>,
  args: {
    worktreeId: string
    branch: string
    submodulePath?: string | null
    headSha?: string | null
    refresh?: boolean
  }
): Promise<PrBranchReview> {
  const link = await deps.fetchWorktreeGitHubPRLink(args.worktreeId)
  const outcome = await deps.fetchForBranch(args.worktreeId, {
    branch: args.branch,
    ...(args.submodulePath ? { submodulePath: args.submodulePath } : {}),
    // A Gitea PR linked to this workspace wins over a branch guess, as desktop's own link does.
    linkedGiteaPR: link.linkedGiteaPR ?? null,
    currentHeadOid: args.headSha ?? null,
    force: args.refresh,
    userRefresh: args.refresh
  })
  if (!outcome.ok) {
    throw new Error(outcome.error)
  }
  if (!outcome.result || outcome.result.provider !== 'gitea') {
    return { kind: 'none' }
  }
  return {
    kind: 'found',
    provider: 'gitea',
    pr: giteaReviewToPrInfo(outcome.result),
    pushTarget: link.pushTarget,
    linkedPRNumber: link.linkedPR
  }
}

export function giteaChecksToPrChecks(
  checks: readonly GiteaPrCheck[],
  headSha: string | null
): PRCheckDetail[] {
  return checks.map((check) => ({
    name: check.name,
    status: check.status,
    conclusion: check.conclusion,
    url: check.url,
    ...(check.startedAt ? { startedAt: check.startedAt } : {}),
    ...(check.completedAt ? { completedAt: check.completedAt } : {}),
    ...(headSha ? { observedHeadSha: headSha } : {})
  }))
}

export function giteaFilesToPrFiles(files: readonly GiteaPrFile[]): GitHubPRFile[] {
  return files.map((file) => ({
    path: file.path,
    ...(file.oldPath ? { oldPath: file.oldPath } : {}),
    status: file.status,
    additions: file.additions,
    deletions: file.deletions,
    isBinary: file.isBinary
  }))
}

/** Adapt Gitea details onto the sidebar's shared GitHubWorkItemDetails shape; comments stay empty until V2. */
export function giteaDetailsToSidebarDetails(args: {
  details: GiteaPrDetails
  checks: readonly GiteaPrCheck[]
  files: readonly GiteaPrFile[] | null
}): { details: GitHubWorkItemDetails; checks: PRCheckDetail[] } {
  const { details } = args
  const review = details.review
  const toUser = (login: string): GitHubAssignableUser => ({ login, name: null, avatarUrl: '' })
  const latestReviews: GitHubPRReviewSummary[] = [
    ...review.approvedBy.map((login) => ({ login, state: 'APPROVED' as const, avatarUrl: null })),
    ...review.changesRequestedBy.map((login) => ({
      login,
      state: 'CHANGES_REQUESTED' as const,
      avatarUrl: null
    }))
  ]
  const labelColors: Record<string, string> = {}
  for (const label of details.labels) {
    labelColors[label.name] = label.color
  }
  const headSha = details.headSha ?? null
  const adapted: GitHubWorkItemDetails = {
    item: {
      id: `gitea-pr-${details.number}`,
      type: 'pr',
      number: details.number,
      title: details.title,
      state: details.state,
      url: details.url,
      labels: details.labels.map((label) => label.name),
      labelColors,
      updatedAt: details.updatedAt,
      ...(details.createdAt ? { createdAt: details.createdAt } : {}),
      author: details.author,
      ...(details.authorAvatarUrl ? { authorAvatarUrl: details.authorAvatarUrl } : {}),
      branchName: details.headRef,
      baseRefName: details.baseRef,
      ...(headSha ? { headSha } : {}),
      additions: details.additions,
      deletions: details.deletions,
      changedFiles: details.changedFiles,
      reviewDecision: decisionFromReview(review.decision),
      reviewRequests: review.requestedReviewers.map(toUser),
      latestReviews,
      mergeable: details.mergeable
    },
    body: details.body,
    comments: [],
    commentsLoaded: true,
    ...(headSha ? { headSha } : {}),
    ...(details.mergeBaseSha ? { baseSha: details.mergeBaseSha } : {}),
    ...(args.files ? { files: giteaFilesToPrFiles(args.files) } : {})
  }
  return { details: adapted, checks: giteaChecksToPrChecks(args.checks, headSha) }
}
