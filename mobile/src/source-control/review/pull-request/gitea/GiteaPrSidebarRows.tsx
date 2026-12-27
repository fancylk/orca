import { Text, View } from 'react-native'
import { FileDiff, GitPullRequest } from 'lucide-react-native'
import { ListRow } from '../../../../components/list/ListGroup'
import { useWorkspaceRouteHandoff } from '../../../../navigation/workspace-route-handoff'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { useMobileColors, useMobileColorScheme } from '../../../../theme/use-mobile-color-scheme'
import { useThemedStyles } from '../../../../theme/themed-styles'
import type { PrSidebarData } from '../mobile-pr-sidebar-state'
import { mobilePrSidebarStylesSheet } from '../mobile-pr-sidebar-styles'
import { PrChangesValue } from '../overview/PrTabOverviewCards'
import type { MobilePrTab } from '../use-mobile-pr-tab'
import { resolveGiteaLabelColors } from './gitea-label-color'
import { useGiteaViewedFiles } from './gitea-pr-viewed-store'

/** Gitea's changes row: the PR's files as the Files screen lists them, with viewed progress. */
export function GiteaPrFilesRow({ tab, data }: { tab: MobilePrTab; data: PrSidebarData }) {
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const files = data.giteaFiles ?? []
  const headSha = data.pr.headSha ?? null
  const scope =
    data.gitea && headSha
      ? { hostId: tab.hostId, repo: data.gitea.repo, number: data.pr.number, headSha }
      : null
  const { viewed } = useGiteaViewedFiles(scope)
  const summary = {
    additions: files.reduce((sum, file) => sum + file.additions, 0),
    deletions: files.reduce((sum, file) => sum + file.deletions, 0)
  }
  return (
    <ListRow
      key="changes"
      title={
        files.length === 1
          ? t('pullRequest.tab.filesChanged_one', '{{count}} file changed', { count: 1 })
          : t('pullRequest.tab.filesChanged_other', '{{count}} files changed', {
              count: files.length
            })
      }
      subtitle={t('pullRequest.tab.viewedOf', '{{viewed}} of {{total}} viewed', {
        viewed: files.filter((file) => viewed.has(file.path)).length,
        total: files.length
      })}
      leading={<FileDiff size={20} color={colors.textSecondary} strokeWidth={2} />}
      accessory={<PrChangesValue summary={{ title: '', meta: '', ...summary }} />}
      navigates
      onPress={tab.openFilesScreen}
    />
  )
}

/** Navigation row from a branch PR (or repo fallback) to every PR of the selected repository. */
export function GiteaPrListEntryRow({ tab }: { tab: MobilePrTab }) {
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const router = useWorkspaceRouteHandoff()
  const submodulePath = tab.giteaSubmodulePath
  const name = tab.activeGiteaRepo?.displayName
  return (
    <ListRow
      key="allPullRequests"
      title={t('pullRequest.gitea.allPullRequests', 'All pull requests')}
      subtitle={t('pullRequest.gitea.allPullRequestsDetail', 'Browse and search this repository')}
      leading={<GitPullRequest size={20} color={colors.textSecondary} strokeWidth={2} />}
      navigates
      onPress={() =>
        router.push({
          pathname: '/h/[hostId]/pr/list',
          params: {
            hostId: tab.hostId,
            worktreeId: tab.worktreeId,
            ...(submodulePath ? { submodulePath } : {}),
            ...(name ? { name } : {})
          }
        })
      }
    />
  )
}

export function GiteaPrLabels({ data }: { data: PrSidebarData }) {
  const styles = useThemedStyles(mobilePrSidebarStylesSheet)
  const scheme = useMobileColorScheme()
  const labels = data.gitea?.labels ?? []
  if (labels.length === 0) {
    return null
  }
  return (
    <View style={styles.labelRow}>
      {labels.map((label) => {
        const adapted = resolveGiteaLabelColors(label.color, scheme)
        return (
          <View
            key={label.name}
            style={[
              styles.labelPill,
              adapted && {
                backgroundColor: adapted.backgroundColor,
                borderColor: adapted.borderColor
              }
            ]}
          >
            <Text
              style={[styles.labelPillText, adapted && { color: adapted.textColor }]}
              numberOfLines={1}
            >
              {label.name}
            </Text>
          </View>
        )
      })}
    </View>
  )
}
