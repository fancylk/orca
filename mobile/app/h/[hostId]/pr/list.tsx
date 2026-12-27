import { useLocalSearchParams } from 'expo-router'
import { withWorkspaceRoute } from '../../../../src/navigation/workspace-route'
import { firstParam } from '../../../../src/navigation/route-param-reader'
import { GiteaPrListScreen } from '../../../../src/source-control/review/pull-request/gitea/GiteaPrListScreen'
import { PageRouteUnavailableScreen } from '../../../../src/mobile-web-shell/presentation/PageRouteUnavailableScreen'

// Native on purpose: a phone reads the repository's pull requests in the app's own list, not in a web page.
export default withWorkspaceRoute(function MobileGiteaPrListRoute() {
  const params = useLocalSearchParams<{
    hostId?: string | string[]
    worktreeId?: string | string[]
    submodulePath?: string | string[]
    name?: string | string[]
  }>()
  const hostId = firstParam(params.hostId)
  const worktreeId = firstParam(params.worktreeId)
  const submodulePath = firstParam(params.submodulePath)
  const name = firstParam(params.name)
  if (!hostId || !worktreeId) {
    return <PageRouteUnavailableScreen hostId={hostId} />
  }
  return (
    <GiteaPrListScreen
      hostId={hostId}
      worktreeId={worktreeId}
      submodulePath={submodulePath || undefined}
      title={name || undefined}
    />
  )
})
