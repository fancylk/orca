import { PrChecksScreen } from './checks/PrChecksScreen'
import { PrCommentsScreen } from './comments/PrCommentsScreen'
import type { ScreenProps } from './pr-tab-screen-frame'
import type { PrTabScreen as PrTabScreenKind } from './use-mobile-pr-tab'
import { GiteaPrDiffScreen } from './gitea/GiteaPrDiffScreen'
import { GiteaPrFilesScreen } from './gitea/GiteaPrFilesScreen'

// The screen a PR tab gate opens, shared by the Source Control hub and the diff-review dock.
export function PrTabScreenView({ screen, ...props }: ScreenProps & { screen: PrTabScreenKind }) {
  // Files and the diff reader exist for Gitea only; another provider never asks for them.
  if (screen === 'files') {
    return props.tab.provider === 'gitea' ? <GiteaPrFilesScreen {...props} /> : null
  }
  if (screen === 'diff') {
    const filePath = props.tab.giteaDiffFile
    return props.tab.provider === 'gitea' && filePath ? (
      <GiteaPrDiffScreen {...props} filePath={filePath} />
    ) : null
  }
  return screen === 'checks' ? <PrChecksScreen {...props} /> : <PrCommentsScreen {...props} />
}
