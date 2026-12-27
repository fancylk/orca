import { useMemo } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import type { PRCheckDetail } from '../../../../../src/shared/github/checks/check-types'
import type { PRInfo } from '../../../../../src/shared/github/pull-requests/pull-request-types'
import { useHostQuery } from '../../../query/host-query'
import type { HostQueryTarget } from '../../../query/host-query-key'
import { useLastShownData } from '../../../query/use-last-shown-data'
import type { RpcClient } from '../../../transport/rpc/rpc-client-contract'
import { giteaChecksToPrChecks } from './mobile-gitea-pr-adapter'
import {
  giteaPrChecksQuery,
  giteaPrDetailsQuery,
  NO_GITEA_PR,
  type GiteaPrDetailsInput
} from './mobile-gitea-pr-queries'
import type { PrSidebarProvider } from './mobile-pr-sidebar-state'

/** The Gitea reads behind the PR tab: a light checks read for the gate, the full details read once asked for. */
export function useGiteaPrSidebarRead(args: {
  queryClient: QueryClient
  host: { hostId: string; client: RpcClient | null }
  target: HostQueryTarget
  pr: PRInfo | null
  reviewProvider: PrSidebarProvider
  submodulePath?: string | null
  demanded: boolean
  detailsDemanded: boolean
  scope: string | null
  resource: string | null
}) {
  const {
    host,
    target,
    pr,
    reviewProvider,
    submodulePath,
    demanded,
    detailsDemanded,
    scope,
    resource
  } = args
  const giteaDetailsInput = useMemo(
    (): GiteaPrDetailsInput | null =>
      pr && reviewProvider === 'gitea'
        ? {
            number: pr.number,
            headSha: pr.headSha ?? null,
            ...(submodulePath ? { submodulePath } : {})
          }
        : null,
    [pr, reviewProvider, submodulePath]
  )
  const resourceScope = scope && resource && `${scope}\u0000${resource}`
  // The details read carries no checks, so the light read keeps polling beside it rather than being seeded from it.
  const giteaChecksQuery = useHostQuery(
    giteaPrChecksQuery,
    host,
    target,
    giteaDetailsInput ?? NO_GITEA_PR,
    { enabled: demanded && giteaDetailsInput !== null }
  )
  const giteaDetailsQuery = useHostQuery(
    giteaPrDetailsQuery,
    host,
    target,
    giteaDetailsInput ?? NO_GITEA_PR,
    { enabled: detailsDemanded && giteaDetailsInput !== null }
  )
  const giteaChecksData = useLastShownData(giteaChecksQuery.data, resourceScope)
  const giteaData = useLastShownData(giteaDetailsQuery.data, resourceScope)
  const giteaChecks: PRCheckDetail[] | undefined = giteaChecksData
    ? giteaChecksToPrChecks(giteaChecksData.checks, giteaChecksData.headSha)
    : undefined
  return {
    giteaDetailsInput,
    giteaChecksQuery,
    giteaDetailsQuery,
    giteaData,
    giteaChecks
  }
}
