import type {
  GiteaPrSummary,
  GiteaWorkspaceRepo
} from '../../../../../src/shared/source-control/gitea/gitea-pr-types'
import type { PrSidebarProvider, PrSidebarState } from './mobile-pr-sidebar-state'

// Keep sidebar decisions pure and RN-free for Node tests.

export type PrSidebarPresentationMode = 'inline' | 'overlay'

export const PR_SIDEBAR_MIN_MAIN_WIDTH = 360

export function canDockPrSidebar(args: {
  isWideLayout: boolean
  availableWidth: number
  dockWidth: number
  minMainWidth?: number
}): boolean {
  return (
    args.isWideLayout &&
    args.availableWidth >= args.dockWidth + (args.minMainWidth ?? PR_SIDEBAR_MIN_MAIN_WIDTH)
  )
}

// Dock only when measured wide row preserves usable main column; otherwise overlay.
export function resolvePresentationMode(
  isWideLayout: boolean,
  canDock = isWideLayout
): PrSidebarPresentationMode {
  return isWideLayout && canDock ? 'inline' : 'overlay'
}

// Show PR trigger only in overlay mode, on any GitHub repo; no-PR branches open create/empty state instead of hiding entry point.
export function shouldShowTrigger(args: {
  isGithubRepo: boolean
  isWideLayout: boolean
  canDock?: boolean
}): boolean {
  const isDocked = args.isWideLayout && (args.canDock ?? args.isWideLayout)
  return args.isGithubRepo && !isDocked
}

export type PrSidebarRenderBranch = 'loading' | 'error' | 'blocked' | 'ready' | 'none' | 'hidden'

// Maps the controller's state machine to a render branch the shell switches on.
export function prSidebarRenderBranch(state: PrSidebarState): PrSidebarRenderBranch {
  return state.kind
}

/** Keep the repository's "All pull requests" entry reachable on Gitea even when the branch lookup fails or is empty. */
export function shouldShowGiteaAllPullRequestsEntry(args: {
  provider: PrSidebarProvider
  branch: PrSidebarRenderBranch
  actionsBlocked?: boolean
}): boolean {
  if (args.provider !== 'gitea') {
    return false
  }
  if (args.actionsBlocked) {
    return true
  }
  return (
    args.branch === 'ready' ||
    args.branch === 'none' ||
    args.branch === 'error' ||
    args.branch === 'blocked'
  )
}

export function selectableGiteaWorkspaceRepos(
  repos: readonly GiteaWorkspaceRepo[] | undefined
): GiteaWorkspaceRepo[] {
  if (!repos) {
    return []
  }
  return repos.filter((repo) => repo.provider === 'gitea' && repo.initialized)
}

export function shouldShowGiteaRepoSwitcher(
  repos: readonly GiteaWorkspaceRepo[] | undefined
): boolean {
  return selectableGiteaWorkspaceRepos(repos).length >= 2
}

export function isLegacyGiteaMethodNotFoundError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : ''
  return /unknown method|method not found|unsupported method|not implemented/i.test(message)
}

export function giteaPrListItemKey(pr: Pick<GiteaPrSummary, 'repo' | 'number'>): string {
  return `${pr.repo.host}/${pr.repo.owner}/${pr.repo.repo}#${pr.number}`
}

export function giteaShortSha(sha: string | null | undefined): string | null {
  const trimmed = sha?.trim() ?? ''
  return trimmed.length > 0 ? trimmed.slice(0, 7) : null
}

/** Preserve Gitea alongside GitLab/GitHub when Diff Review passes the provider to MobilePRSidebar. */
export function resolveDiffReviewPrSidebarProvider(
  provider: string | null | undefined
): PrSidebarProvider {
  if (provider === 'gitlab' || provider === 'gitea') {
    return provider
  }
  return 'github'
}

/** In dock mode, pressing Back from a Gitea file diff returns to its file list before overview. */
export function nextDockPrSidebarScreenOnBack(
  screen: 'checks' | 'comments' | 'files' | 'diff'
): 'files' | null {
  return screen === 'diff' ? 'files' : null
}

/** Gitea resolves PRs by branch without a persisted worktree link, so the GitHub/GitLab link form does not apply. */
export function canLinkExistingPr(provider: PrSidebarProvider | undefined): boolean {
  return provider !== 'gitea'
}
