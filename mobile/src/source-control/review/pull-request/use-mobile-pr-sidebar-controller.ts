import { useCallback, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { GitHubPRFileViewedState } from '../../../../../src/shared/github/pull-requests/pull-request-types'
import { useWorkspaceExecutionHost } from '../../../navigation/workspace-execution-host'
import { useMobileTranslation } from '../../../i18n/use-mobile-translation'
import { useHostQuery } from '../../../query/host-query'
import type { HostQueryTarget } from '../../../query/host-query-key'
import { useLastShownData } from '../../../query/use-last-shown-data'
import type { RpcClient } from '../../../transport/rpc/rpc-client-contract'
import type { ConnectionState } from '../../../transport/connection/connection-state'
import {
  NO_BRANCH,
  prBranchReviewQuery,
  type PrQueryScope,
  type PrSlice
} from './mobile-pr-queries'
import { giteaWorkspaceReposQuery } from './mobile-gitea-pr-queries'
import {
  selectableGiteaWorkspaceRepos,
  shouldShowGiteaRepoSwitcher
} from './mobile-pr-sidebar-presentation'
import { prSidebarResourceKey, type PrSidebarProvider } from './mobile-pr-sidebar-state'
import {
  assemblePrSidebarState,
  patchPrSidebarFileViewed,
  rereadSidebarSlices
} from './pr-sidebar-slice-operations'
import {
  isSidebarQueryReadFailed,
  useHostedReviewProviderRead,
  usePrSidebarDemand
} from './use-gitlab-mr-sidebar-read'
import { usePrSidebarProviderReads } from './use-pr-sidebar-provider-reads'

export type PrSidebarControllerInput = {
  hostId: string
  client: RpcClient | null
  connState: ConnectionState
  worktreeId: string
  branch: string | null
  headSha: string | null
  /** What the screen always shows; other parts load when asked for. */
  demand?: 'summary' | 'details'
}

export type PrSidebarLoadOptions = {
  // Body and comments load only once a PR screen shows them; the hub chip needs just the PR and its checks.
  includeDetails?: boolean
  /** The user's explicit Refresh: every part is read again, past the host's caches. */
  refresh?: boolean
}

const NO_WORKSPACE_REPOS_INPUT = {}

export function buildMobilePrSidebarIdentity(args: {
  worktreeId: string
  branch: string | null
  submodulePath?: string | null
}): string | null {
  if (!args.branch) {
    return null
  }
  return args.submodulePath
    ? `${args.worktreeId}\u0000${args.submodulePath}\u0000${args.branch}`
    : `${args.worktreeId}\u0000${args.branch}`
}

function useGiteaWorkspaceRepoSelection(args: {
  host: { hostId: string; client: RpcClient | null }
  target: HostQueryTarget
  worktreeId: string
  branch: string | null
  headSha: string | null
  supportedProvider: PrSidebarProvider | null
  enabled: boolean
}) {
  const { host, target, worktreeId, branch, headSha, supportedProvider, enabled } = args
  const [selectedSubmodule, setSelectedSubmodule] = useState<{
    worktreeId: string
    path: string | null
  } | null>(null)
  const setSelectedGiteaSubmodulePath = useCallback(
    (path: string | null) => {
      setSelectedSubmodule({ worktreeId, path })
    },
    [worktreeId]
  )
  const giteaReposQuery = useHostQuery(
    giteaWorkspaceReposQuery,
    host,
    target,
    NO_WORKSPACE_REPOS_INPUT,
    { enabled: enabled && supportedProvider === 'gitea' && worktreeId !== '' }
  )
  const giteaWorkspaceRepos = useMemo(
    () => selectableGiteaWorkspaceRepos(giteaReposQuery.data),
    [giteaReposQuery.data]
  )
  const showGiteaRepoSwitcher = shouldShowGiteaRepoSwitcher(giteaReposQuery.data)
  const selectedSubmodulePath =
    selectedSubmodule?.worktreeId === worktreeId ? selectedSubmodule.path : null
  const activeGiteaRepo = useMemo(() => {
    if (!showGiteaRepoSwitcher) {
      return null
    }
    return (
      giteaWorkspaceRepos.find((repo) => repo.submodulePath === selectedSubmodulePath) ??
      giteaWorkspaceRepos.find((repo) => repo.submodulePath === null) ??
      giteaWorkspaceRepos[0] ??
      null
    )
  }, [giteaWorkspaceRepos, selectedSubmodulePath, showGiteaRepoSwitcher])
  const activeGiteaSubmodulePath = activeGiteaRepo?.submodulePath ?? null
  const effectiveBranch =
    activeGiteaRepo && activeGiteaRepo.submodulePath !== null ? activeGiteaRepo.branch : branch
  const effectiveHeadSha =
    activeGiteaRepo && activeGiteaRepo.submodulePath !== null ? activeGiteaRepo.headSha : headSha
  const giteaLookupSuppressed =
    activeGiteaRepo !== null && (activeGiteaRepo.detached || !activeGiteaRepo.authMatched)

  return {
    giteaReposQuery,
    giteaWorkspaceRepos,
    showGiteaRepoSwitcher,
    activeGiteaRepo,
    activeGiteaSubmodulePath,
    setSelectedGiteaSubmodulePath,
    effectiveBranch,
    effectiveHeadSha,
    giteaLookupSuppressed
  }
}

export function useMobilePrSidebarController(input: PrSidebarControllerInput) {
  const { hostId, client, worktreeId, branch, headSha } = input
  const t = useMobileTranslation()
  const queryClient = useQueryClient()
  const exec = useWorkspaceExecutionHost() ?? 'local'
  const target = useMemo(() => ({ exec, worktree: worktreeId }), [exec, worktreeId])
  const host = useMemo(() => ({ hostId, client }), [hostId, client])

  const {
    provider,
    supportedProvider,
    isGithubRepo,
    isSupportedRepo,
    probeLoaded,
    refreshRepoProbe: refreshPRSidebarRepoProbe
  } = useHostedReviewProviderRead({ queryClient, host, target, worktreeId })

  const [showPRSidebar, setShowPRSidebar] = useState(false)
  const [giteaReposDemanded, setGiteaReposDemanded] = useState(false)
  const {
    giteaReposQuery,
    giteaWorkspaceRepos,
    showGiteaRepoSwitcher,
    activeGiteaRepo,
    activeGiteaSubmodulePath,
    setSelectedGiteaSubmodulePath,
    effectiveBranch,
    effectiveHeadSha,
    giteaLookupSuppressed
  } = useGiteaWorkspaceRepoSelection({
    host,
    target,
    worktreeId,
    branch,
    headSha,
    supportedProvider,
    enabled: input.demand !== undefined || giteaReposDemanded || showPRSidebar
  })

  const identity = buildMobilePrSidebarIdentity({
    worktreeId,
    branch: effectiveBranch,
    submodulePath: activeGiteaSubmodulePath
  })
  const scope = identity && `${hostId}\u0000${exec}\u0000${identity}`

  const { demanded, detailsDemanded, raiseDemand } = usePrSidebarDemand(scope, input.demand)
  const reviewScope = scope && `${scope}\u0000${supportedProvider ?? 'none'}`

  const branchInput = useMemo(
    () =>
      effectiveBranch && supportedProvider && !giteaLookupSuppressed
        ? {
            branch: effectiveBranch,
            head: effectiveHeadSha,
            provider: supportedProvider,
            ...(activeGiteaSubmodulePath ? { submodulePath: activeGiteaSubmodulePath } : {})
          }
        : null,
    [
      activeGiteaSubmodulePath,
      effectiveBranch,
      effectiveHeadSha,
      giteaLookupSuppressed,
      supportedProvider
    ]
  )
  const reviewQuery = useHostQuery(prBranchReviewQuery, host, target, branchInput ?? NO_BRANCH, {
    enabled: demanded && isSupportedRepo && branchInput !== null
  })
  const review = useLastShownData(reviewQuery.data, reviewScope)
  const pr = review?.kind === 'found' ? review.pr : null
  const reviewProvider: PrSidebarProvider =
    review?.kind === 'found'
      ? (review.provider ?? supportedProvider ?? 'github')
      : (supportedProvider ?? 'github')
  const isGitLabReview = reviewProvider === 'gitlab'
  const isGiteaReview = reviewProvider === 'gitea'
  const gitlabProject = review?.kind === 'found' ? (review.gitlabProject ?? null) : null
  const resource = pr ? prSidebarResourceKey(pr, reviewProvider, gitlabProject) : null

  const reads = usePrSidebarProviderReads({
    queryClient,
    hostId,
    host,
    target,
    pr,
    reviewProvider,
    gitlabProject,
    giteaSubmodulePath: activeGiteaSubmodulePath,
    headSha: effectiveHeadSha,
    reviewScope,
    resource,
    demanded,
    detailsDemanded,
    reviewReadAt: reviewQuery.dataUpdatedAt
  })
  const reviewFailed = isSidebarQueryReadFailed(reviewQuery)
  const reviewError = reviewQuery.error
  const shown = demanded && isSupportedRepo && effectiveBranch !== null && !giteaLookupSuppressed
  const state = useMemo(
    () =>
      assemblePrSidebarState({
        shown,
        review,
        reviewFailed,
        reviewError,
        checks: reads.checks,
        checksFailed: reads.checksFailed,
        checksError: reads.checksError,
        details: reads.details,
        detailsFailed: reads.detailsFailed,
        detailsDemanded,
        isGitLabRepo: isGitLabReview,
        gitlabData: reads.gitlabData,
        gitlabProject,
        isGiteaRepo: isGiteaReview,
        giteaData: reads.giteaData,
        reviewProvider,
        t
      }),
    [
      shown,
      review,
      reviewFailed,
      reviewError,
      reads.checks,
      reads.checksFailed,
      reads.checksError,
      reads.details,
      reads.detailsFailed,
      reads.gitlabData,
      reads.giteaData,
      detailsDemanded,
      isGitLabReview,
      gitlabProject,
      isGiteaReview,
      reviewProvider,
      t
    ]
  )

  const scopeQueries = useMemo(
    (): PrQueryScope => ({
      provider: reviewProvider,
      host,
      target,
      branchInput,
      checksInput: reads.checksInput,
      detailsInput: reads.detailsInput,
      gitlabDetailsInput: reads.gitlabDetailsInput,
      giteaDetailsInput: reads.giteaDetailsInput,
      gitlabDetailsFetching: reads.gitlabDetailsFetching
    }),
    [
      reviewProvider,
      host,
      target,
      branchInput,
      reads.checksInput,
      reads.detailsInput,
      reads.gitlabDetailsInput,
      reads.giteaDetailsInput,
      reads.gitlabDetailsFetching
    ]
  )

  // A live read of each part a write or Refresh changed; failures keep what is shown.
  const rereadPRSlices = useCallback(
    async (slices: readonly PrSlice[]): Promise<void> => {
      if (!client || !isSupportedRepo) {
        return
      }
      await rereadSidebarSlices({
        queryClient,
        hostId,
        client,
        target,
        isGitLabRepo: isGitLabReview,
        isGiteaRepo: isGiteaReview,
        branchInput: scopeQueries.branchInput,
        checksInput: scopeQueries.checksInput,
        detailsInput: scopeQueries.detailsInput,
        gitlabDetailsInput: scopeQueries.gitlabDetailsInput ?? null,
        giteaDetailsInput: scopeQueries.giteaDetailsInput ?? null,
        slices
      })
    },
    [
      client,
      hostId,
      isGitLabReview,
      isGiteaReview,
      isSupportedRepo,
      queryClient,
      scopeQueries,
      target
    ]
  )

  const refetchPRSidebar = useCallback(
    async (options?: PrSidebarLoadOptions): Promise<void> => {
      const includeDetails = options?.includeDetails ?? true
      setGiteaReposDemanded(true)
      raiseDemand(includeDetails)
      // A first ask starts the reads by enabling them; a fresh cache answers without one.
      if (!demanded) {
        return
      }
      // Refresh reads every part; otherwise the summary, plus details a Retry asks for after they failed.
      const details = includeDetails && (options?.refresh || reads.detailsFailed)
      if (options?.refresh && supportedProvider === 'gitea') {
        void giteaReposQuery.refetch()
      }
      await rereadPRSlices([
        'summary',
        ...(options?.refresh ? ['checks' as const] : []),
        ...(details ? ['details' as const] : [])
      ])
    },
    [demanded, giteaReposQuery, reads.detailsFailed, raiseDemand, rereadPRSlices, supportedProvider]
  )

  // Asking for details only enables their read; a failed one is read again by Retry or Refresh, never in a loop.
  const ensurePrSidebarDetails = useCallback(() => {
    setGiteaReposDemanded(true)
    raiseDemand(true)
  }, [raiseDemand])

  const openPRSidebar = useCallback(() => {
    // Opening is full demand even when loaded content needs no request now.
    setGiteaReposDemanded(true)
    raiseDemand(true)
    setShowPRSidebar(true)
  }, [raiseDemand])

  const retryPRSidebar = useCallback(() => {
    setGiteaReposDemanded(true)
    raiseDemand(true)
    void rereadPRSlices(['summary', 'checks', 'details'])
  }, [raiseDemand, rereadPRSlices])

  const patchPrFileViewed = useCallback(
    (pullRequestId: string, path: string, viewed: GitHubPRFileViewedState) =>
      patchPrSidebarFileViewed({
        queryClient,
        hostId,
        target,
        detailsInput: reads.detailsInput,
        pullRequestId,
        path,
        viewed
      }),
    [reads.detailsInput, hostId, queryClient, target]
  )

  return {
    prSidebarState: state,
    prSidebarProvider: provider,
    prSidebarIsSupportedRepo: isSupportedRepo,
    prSidebarIsGithubRepo: isGithubRepo,
    prSidebarRepoProbeLoaded: probeLoaded,
    prQueries: scopeQueries,
    giteaWorkspaceRepos,
    showGiteaRepoSwitcher,
    activeGiteaRepo,
    activeGiteaSubmodulePath,
    effectiveBranch,
    effectiveHeadSha,
    setSelectedGiteaSubmodulePath,
    refreshPRSidebarRepoProbe,
    showPRSidebar,
    setShowPRSidebar,
    openPRSidebar,
    retryPRSidebar,
    refetchPRSidebar,
    rereadPRSlices,
    ensurePrSidebarDetails,
    patchPrFileViewed
  }
}

export type MobilePrSidebarController = ReturnType<typeof useMobilePrSidebarController>
