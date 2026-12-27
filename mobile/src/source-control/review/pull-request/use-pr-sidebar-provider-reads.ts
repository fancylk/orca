import { useMemo } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import type { GitLabProjectRef } from '../../../../../src/shared/gitlab/gitlab-types'
import type { PRInfo } from '../../../../../src/shared/github/pull-requests/pull-request-types'
import { useHostQuery } from '../../../query/host-query'
import type { HostQueryTarget } from '../../../query/host-query-key'
import { useLastShownData } from '../../../query/use-last-shown-data'
import type { RpcClient } from '../../../transport/rpc/rpc-client-contract'
import {
  NO_CHECKS,
  NO_PR,
  prChecksQuery,
  prDetailsQuery,
  prDetailsRepo,
  prRepoParams,
  type PrChecksInput,
  type PrDetailsInput
} from './mobile-pr-queries'
import type { PrSidebarProvider } from './mobile-pr-sidebar-state'
import {
  isSidebarQueryReadFailed,
  useGitLabMrSidebarRead,
  usePrDetailsUpdatedAtSync
} from './use-gitlab-mr-sidebar-read'
import { useGiteaPrSidebarRead } from './use-gitea-pr-sidebar-read'

/**
 * Each provider's checks and details reads, unified into the one PR the tab shows. The third
 * provider made the controller itself the wrong place for this: it now waits for these answers.
 */
export function usePrSidebarProviderReads(args: {
  queryClient: QueryClient
  hostId: string
  host: { hostId: string; client: RpcClient | null }
  target: HostQueryTarget
  pr: PRInfo | null
  reviewProvider: PrSidebarProvider
  gitlabProject: GitLabProjectRef | null
  giteaSubmodulePath?: string | null
  headSha: string | null
  reviewScope: string | null
  resource: string | null
  demanded: boolean
  detailsDemanded: boolean
  reviewReadAt: number
}) {
  const {
    queryClient,
    hostId,
    host,
    target,
    pr,
    reviewProvider,
    gitlabProject,
    giteaSubmodulePath,
    headSha,
    reviewScope,
    resource,
    demanded,
    detailsDemanded,
    reviewReadAt
  } = args
  const isGitlab = reviewProvider === 'gitlab'
  const isGitea = reviewProvider === 'gitea'

  const checksInput = useMemo(
    (): PrChecksInput | null =>
      pr && reviewProvider === 'github'
        ? {
            ...prRepoParams(pr.prRepo),
            number: pr.number,
            // Creating a PR may first commit, so its fetched head is fresher than the cached git status.
            head: pr.headSha ?? headSha ?? null
          }
        : null,
    [pr, headSha, reviewProvider]
  )
  const githubChecksQuery = useHostQuery(prChecksQuery, host, target, checksInput ?? NO_CHECKS, {
    enabled: demanded && checksInput !== null
  })
  const githubChecks = useLastShownData(
    githubChecksQuery.data,
    reviewScope && resource && `${reviewScope}\u0000${resource}`
  )

  const detailsInput = useMemo((): PrDetailsInput | null => {
    if (!pr || reviewProvider !== 'github') {
      return null
    }
    const repository = prDetailsRepo(pr)
    return repository ? { ...prRepoParams(repository), number: pr.number } : null
  }, [pr, reviewProvider])
  const githubDetailsQuery = useHostQuery(prDetailsQuery, host, target, detailsInput ?? NO_PR, {
    enabled: detailsDemanded && detailsInput !== null
  })

  const { gitlabDetailsInput, gitlabChecksQuery, gitlabDetailsQuery, gitlabData, gitlabChecks } =
    useGitLabMrSidebarRead({
      queryClient,
      host,
      target,
      pr,
      reviewProvider,
      gitlabProject,
      demanded,
      detailsDemanded,
      scope: reviewScope,
      resource
    })
  const { giteaDetailsInput, giteaChecksQuery, giteaDetailsQuery, giteaData, giteaChecks } =
    useGiteaPrSidebarRead({
      queryClient,
      host,
      target,
      pr,
      reviewProvider,
      submodulePath: giteaSubmodulePath,
      demanded,
      detailsDemanded,
      scope: reviewScope,
      resource
    })
  const checks = isGitlab ? gitlabChecks : isGitea ? giteaChecks : githubChecks

  usePrDetailsUpdatedAtSync({
    queryClient,
    hostId,
    target,
    isGitLabRepo: isGitlab,
    isGiteaRepo: isGitea,
    detailsInput,
    gitlabDetailsInput,
    giteaDetailsInput,
    prUpdatedAt: pr?.updatedAt,
    detailsUpdatedAt: providerDetailsUpdatedAt({
      isGitLabRepo: isGitlab,
      isGiteaRepo: isGitea,
      gitlab: gitlabDetailsQuery.data?.details.item.updatedAt,
      gitea: giteaDetailsQuery.data?.gitea.updatedAt,
      github: githubDetailsQuery.data?.item.updatedAt
    }),
    detailsReadAt: providerDetailsReadAt({
      isGitLabRepo: isGitlab,
      isGiteaRepo: isGitea,
      gitlab: gitlabDetailsQuery.dataUpdatedAt,
      gitea: giteaDetailsQuery.dataUpdatedAt,
      github: githubDetailsQuery.dataUpdatedAt
    }),
    reviewReadAt
  })

  // A details read doubles as the checks read once it is on screen, so the tab does not poll twice.
  const activeGitlabChecksQuery = detailsDemanded ? gitlabDetailsQuery : gitlabChecksQuery
  const activeChecksQuery = isGitea ? giteaChecksQuery : activeGitlabChecksQuery
  const checksQuery = isGitlab || isGitea ? activeChecksQuery : githubChecksQuery
  const detailsQuery = isGitlab
    ? gitlabDetailsQuery
    : isGitea
      ? giteaDetailsQuery
      : githubDetailsQuery
  const details = isGitlab
    ? gitlabDetailsQuery.data?.details
    : isGitea
      ? giteaDetailsQuery.data?.details
      : githubDetailsQuery.data
  return {
    checksInput,
    detailsInput,
    gitlabDetailsInput,
    giteaDetailsInput,
    checks,
    checksFailed: isSidebarQueryReadFailed(checksQuery) && !checks,
    checksError: checksQuery.error,
    details,
    detailsFailed: isSidebarQueryReadFailed(detailsQuery),
    gitlabDetailsFetching: isGitlab && gitlabDetailsQuery.isFetching,
    gitlabData,
    giteaData
  }
}

function providerDetailsUpdatedAt(args: {
  isGitLabRepo: boolean
  isGiteaRepo: boolean
  gitlab: string | undefined
  gitea: string | undefined
  github: string | undefined
}): string | undefined {
  if (args.isGitLabRepo) {
    return args.gitlab
  }
  return args.isGiteaRepo ? args.gitea : args.github
}

function providerDetailsReadAt(args: {
  isGitLabRepo: boolean
  isGiteaRepo: boolean
  gitlab: number
  gitea: number
  github: number
}): number {
  if (args.isGitLabRepo) {
    return args.gitlab
  }
  return args.isGiteaRepo ? args.gitea : args.github
}
