import { useLocalSearchParams } from 'expo-router'
import { withWorkspaceRoute } from '../../../../src/navigation/workspace-route'
import { firstParam } from '../../../../src/navigation/route-param-reader'
import { GiteaPrDetailScreen } from '../../../../src/source-control/review/pull-request/gitea/GiteaPrDetailScreen'
import { PageRouteUnavailableScreen } from '../../../../src/mobile-web-shell/presentation/PageRouteUnavailableScreen'

// The same detail the repository list opens, whether or not the PR belongs to the workspace's branch.
export default withWorkspaceRoute(function MobileGiteaPrDetailRoute() {
  const params = useLocalSearchParams<{
    hostId?: string | string[]
    worktreeId?: string | string[]
    submodulePath?: string | string[]
    number?: string | string[]
  }>()
  const hostId = firstParam(params.hostId)
  const worktreeId = firstParam(params.worktreeId)
  const submodulePath = firstParam(params.submodulePath)
  const number = Number.parseInt(firstParam(params.number), 10)
  if (!hostId || !worktreeId || !Number.isInteger(number) || number <= 0) {
    return <PageRouteUnavailableScreen hostId={hostId} />
  }
  return (
    <GiteaPrDetailScreen
      hostId={hostId}
      worktreeId={worktreeId}
      submodulePath={submodulePath || undefined}
      number={number}
    />
  )
})
