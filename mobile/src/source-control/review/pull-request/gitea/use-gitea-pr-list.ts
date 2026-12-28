import { useCallback, useEffect, useMemo, useState } from 'react'
import { useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import type {
  GiteaPrListPage,
  GiteaPrListState,
  GiteaPrSummary
} from '../../../../../../src/shared/source-control/gitea/gitea-pr-types'
import { readHostQueryLive, useHostQueries } from '../../../../query/host-query'
import { useWorkspaceExecutionHost } from '../../../../navigation/workspace-execution-host'
import type { RpcClient } from '../../../../transport/rpc/rpc-client-contract'
import {
  giteaPrListQuery,
  normalizeGiteaSubmoduleKey,
  type GiteaPrListInput
} from '../mobile-gitea-pr-queries'

export type GiteaPrListModel = {
  items: GiteaPrSummary[]
  loading: boolean
  refreshing: boolean
  error: string | null
  hasMore: boolean
  /** The workspace's remote is not a Gitea one. */
  notGitea: boolean
  loadMore: () => void
  refresh: () => Promise<void>
  retry: () => void
}

// One filter's page requests in read order: the server page each request settled on decides the next one.
type PageState = { key: string; pages: number[]; autoAdvances: number }

// A filtered page that read as empty may just have no match yet; a couple of pages before the button keeps
// the first screen honest, and the cap keeps a filter that matches nothing in a big repo from paging forever.
const AUTO_ADVANCE_LIMIT = 2

function combinePages(results: UseQueryResult<GiteaPrListPage | null>[]): {
  items: GiteaPrSummary[]
  hasMore: boolean
  error: string | null
  notGitea: boolean
  settled: boolean
  fetching: boolean
  lastPage: number | null
} {
  const items: GiteaPrSummary[] = []
  let hasMore = false
  let lastPage: number | null = null
  for (const result of results) {
    if (result.data) {
      items.push(...result.data.items)
      hasMore = result.data.hasMore
      lastPage = result.data.page
    }
  }
  const first = results[0]
  const error = results.find((result) => result.error)?.error
  return {
    items,
    hasMore,
    error: error ? error.message : null,
    notGitea: first?.data === null,
    settled: first !== undefined && (first.data !== undefined || first.isError),
    fetching: results.some((result) => result.isFetching),
    lastPage
  }
}

/** The repository's PRs one page at a time; a filter or search change starts again from the first page. */
export function useGiteaPrList(args: {
  hostId: string
  client: RpcClient | null
  worktreeId: string
  submodulePath?: string | null
  state: GiteaPrListState
  query: string
}): GiteaPrListModel {
  const { hostId, client, worktreeId, submodulePath, state, query } = args
  const normalizedSubmodule = normalizeGiteaSubmoduleKey(submodulePath)
  const queryClient = useQueryClient()
  const exec = useWorkspaceExecutionHost() ?? 'local'
  const target = useMemo(() => ({ exec, worktree: worktreeId }), [exec, worktreeId])
  const host = useMemo(() => ({ hostId, client }), [client, hostId])
  const key = `${normalizedSubmodule}\u0000${state}\u0000${query}`
  // Why one state object: the page cursor belongs to one filter, so a new filter starts at its first page
  // without an effect. A filtered call may read several server pages, so the next page comes from its answer.
  const [paging, setPaging] = useState<PageState>({ key, pages: [1], autoAdvances: 0 })
  const current = useMemo(
    () => (paging.key === key ? paging : { key, pages: [1], autoAdvances: 0 }),
    [key, paging]
  )
  const { pages, autoAdvances } = current
  const inputs = useMemo<GiteaPrListInput[]>(
    () =>
      pages.map((page) => ({
        state,
        page,
        query,
        ...(normalizedSubmodule ? { submodulePath: normalizedSubmodule } : {})
      })),
    [normalizedSubmodule, pages, query, state]
  )
  const combined = useHostQueries(giteaPrListQuery, host, target, inputs, combinePages)
  const nextPage = (combined.lastPage ?? pages.at(-1) ?? 1) + 1
  // A lookahead page that found nothing has more behind it: read on rather than claim the filter is empty.
  const emptyWithMore =
    combined.settled && !combined.fetching && combined.hasMore && combined.items.length === 0
  useEffect(() => {
    if (!emptyWithMore || autoAdvances >= AUTO_ADVANCE_LIMIT) {
      return
    }
    setPaging({ key, pages: [...pages, nextPage], autoAdvances: autoAdvances + 1 })
  }, [autoAdvances, emptyWithMore, key, nextPage, pages])
  // Explicit Refresh/Retry reads live so a stopped WSL distro can wake up.
  const refetchPages = useCallback(async () => {
    if (!client) {
      return
    }
    const reader = { hostId, client }
    await Promise.all(
      inputs.map((input) =>
        readHostQueryLive(queryClient, giteaPrListQuery, reader, target, input, {
          replace: true
        }).catch(() => undefined)
      )
    )
  }, [client, hostId, inputs, queryClient, target])
  return {
    items: combined.items,
    loading: !combined.settled,
    refreshing: combined.fetching && combined.items.length > 0,
    error: combined.items.length === 0 ? combined.error : null,
    hasMore: combined.hasMore,
    notGitea: combined.notGitea,
    loadMore: () => {
      if (combined.hasMore && !combined.fetching) {
        setPaging({ key, pages: [...pages, nextPage], autoAdvances })
      }
    },
    refresh: refetchPages,
    retry: () => void refetchPages()
  }
}
