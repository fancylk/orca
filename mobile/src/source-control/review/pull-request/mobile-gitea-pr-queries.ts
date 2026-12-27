import type { PRCheckDetail } from '../../../../../src/shared/github/checks/check-types'
import type { GitHubWorkItemDetails } from '../../../../../src/shared/github/work-items/work-item-types'
import type {
  GiteaPrChecks,
  GiteaPrDetails,
  GiteaPrDiff,
  GiteaPrFile,
  GiteaPrListPage,
  GiteaPrListState,
  GiteaWorkspaceRepo
} from '../../../../../src/shared/source-control/gitea/gitea-pr-types'
import { defineHostQuery } from '../../../query/host-query'
import type { RpcClient } from '../../../transport/rpc/rpc-client-contract'
import { translate } from '../../../i18n/mobile-i18n'
import { giteaDetailsToSidebarDetails } from './mobile-gitea-pr-adapter'
import { isLegacyGiteaMethodNotFoundError } from './mobile-pr-sidebar-presentation'
import {
  fetchGiteaPrChecks,
  fetchGiteaPrDetails,
  fetchGiteaPrDiff,
  fetchGiteaPrFiles,
  fetchGiteaPrList,
  fetchGiteaWorkspaceRepos
} from './mobile-gitea-pr-rpc'

export const NO_GITEA_PR = { number: 0, headSha: null, submodulePath: '' } as const

export function normalizeGiteaSubmoduleKey(submodulePath?: string | null): string {
  return submodulePath?.trim() ?? ''
}

/** `headSha` keys the read to the head the phone shows, so a new commit never reuses the old answer. */
export type GiteaPrDetailsInput = {
  number: number
  headSha: string | null
  submodulePath?: string | null
}
export type GiteaPrDiffInput = {
  number: number
  filePath: string
  headSha: string | null
  expand: boolean
  submodulePath?: string | null
}
export type GiteaPrListInput = {
  state: GiteaPrListState
  page: number
  query: string
  submodulePath?: string | null
}

/** The sidebar's Gitea read: the shared shapes it renders plus the Gitea details it shows on its own. */
export type GiteaPrSidebarDetails = {
  details: GitHubWorkItemDetails
  checks: PRCheckDetail[]
  gitea: GiteaPrDetails
  files: GiteaPrFile[]
  /** A later files page failed, so the list may miss files. */
  filesIncomplete: boolean
}

function failed(message: string): never {
  throw new Error(message)
}

async function requireDetails(
  client: RpcClient,
  worktreeId: string,
  input: GiteaPrDetailsInput,
  live: boolean
): Promise<{ details: GiteaPrDetails; files: GiteaPrFile[]; incomplete: boolean }> {
  const submodulePath = normalizeGiteaSubmoduleKey(input.submodulePath) || undefined
  const [details, files] = await Promise.all([
    fetchGiteaPrDetails(client, worktreeId, {
      number: input.number,
      submodulePath,
      wakeWslDistro: live
    }),
    fetchGiteaPrFiles(client, worktreeId, {
      number: input.number,
      headSha: input.headSha,
      submodulePath,
      wakeWslDistro: live
    })
  ])
  if (!details.ok) {
    failed(details.error)
  }
  if (!details.result) {
    failed(
      translate('sourceControl.gitea.prNotFound', 'This pull request could not be found on Gitea.')
    )
  }
  // The body and merge controls still render when the file list fails; the Files tab then says so.
  return {
    details: details.result,
    files: files.ok && files.result ? files.result.files : [],
    incomplete: !files.ok || !files.result || files.result.incomplete
  }
}

// Workspace root + initialized/uninitialized submodules; older desktops silently degrade to single-repo mode.
export const giteaWorkspaceReposQuery = defineHostQuery<
  Record<string, never>,
  GiteaWorkspaceRepo[]
>({
  family: 'gitea.listRepos',
  staleTime: 30_000,
  refetchOnWindowFocus: true,
  fetch: async (client, target, _input, _previous, read): Promise<GiteaWorkspaceRepo[]> => {
    const outcome = await fetchGiteaWorkspaceRepos(client, target.worktree ?? '', {
      wakeWslDistro: read.live
    })
    if (!outcome.ok) {
      if (isLegacyGiteaMethodNotFoundError(outcome.error)) {
        return []
      }
      failed(outcome.error)
    }
    return outcome.result
  }
})

// The full review read (labels, body, merge settings, files); revalidated on updatedAt move, refresh, or mutation.
export const giteaPrDetailsQuery = defineHostQuery({
  family: 'gitea.prDetails',
  staleTime: Infinity,
  fetch: async (
    client,
    target,
    input: GiteaPrDetailsInput,
    _previous,
    read
  ): Promise<GiteaPrSidebarDetails> => {
    const { details, files, incomplete } = await requireDetails(
      client,
      target.worktree ?? '',
      input,
      read.live
    )
    const adapted = giteaDetailsToSidebarDetails({ details, checks: [], files })
    return {
      details: adapted.details,
      checks: adapted.checks,
      gitea: details,
      files,
      filesIncomplete: incomplete
    }
  }
})

// Lightweight checks read for the gate row and interval polling.
export const giteaPrChecksQuery = defineHostQuery({
  family: 'gitea.prChecks',
  staleTime: 15_000,
  refetchOnWindowFocus: true,
  fetch: async (
    client,
    target,
    input: GiteaPrDetailsInput,
    _previous,
    read
  ): Promise<GiteaPrChecks | null> => {
    const outcome = await fetchGiteaPrChecks(client, target.worktree ?? '', {
      number: input.number,
      headSha: input.headSha,
      submodulePath: normalizeGiteaSubmoduleKey(input.submodulePath) || undefined,
      wakeWslDistro: read.live
    })
    if (!outcome.ok) {
      failed(outcome.error)
    }
    return outcome.result
  }
})

// A diff is read per file on demand, and only once per head unless the phone asks a folded one to expand.
export const giteaPrDiffQuery = defineHostQuery({
  family: 'gitea.prDiff',
  staleTime: Infinity,
  fetch: async (
    client,
    target,
    input: GiteaPrDiffInput,
    _previous,
    read
  ): Promise<GiteaPrDiff | null> => {
    const outcome = await fetchGiteaPrDiff(client, target.worktree ?? '', {
      number: input.number,
      filePath: input.filePath,
      expand: input.expand,
      headSha: input.headSha,
      submodulePath: normalizeGiteaSubmoduleKey(input.submodulePath) || undefined,
      wakeWslDistro: read.live
    })
    if (!outcome.ok) {
      failed(outcome.error)
    }
    return outcome.result
  }
})

// One page of the repository's PRs; the list screen asks for each page it shows.
export const giteaPrListQuery = defineHostQuery({
  family: 'gitea.prList',
  staleTime: 15_000,
  refetchOnWindowFocus: true,
  fetch: async (
    client,
    target,
    input: GiteaPrListInput,
    _previous,
    read
  ): Promise<GiteaPrListPage | null> => {
    const outcome = await fetchGiteaPrList(client, target.worktree ?? '', {
      state: input.state,
      page: input.page,
      perPage: 30,
      query: input.query,
      submodulePath: normalizeGiteaSubmoduleKey(input.submodulePath) || undefined,
      wakeWslDistro: read.live
    })
    if (!outcome.ok) {
      failed(outcome.error)
    }
    return outcome.result
  }
})
