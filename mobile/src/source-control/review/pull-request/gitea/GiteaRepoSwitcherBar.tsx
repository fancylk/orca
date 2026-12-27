import { Pressable, ScrollView, Text, View } from 'react-native'
import { AlertCircle, GitCommitHorizontal } from 'lucide-react-native'
import type { GiteaWorkspaceRepo } from '../../../../../../src/shared/source-control/gitea/gitea-pr-types'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { useMobileColors } from '../../../../theme/use-mobile-color-scheme'
import { pressedStyle, radii, spacing, type } from '../../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../../theme/themed-styles'
import { triggerSelection } from '../../../../platform/haptics/haptics'
import { MobileStateView } from '../../../../components/feedback/MobileStateView'
import { giteaShortSha } from '../mobile-pr-sidebar-presentation'

type Props = {
  repos: readonly GiteaWorkspaceRepo[]
  selectedSubmodulePath: string | null
  onSelect: (submodulePath: string | null) => void
}

/** Compact horizontal repository switcher shown only when a workspace exposes 2+ Gitea repos. */
export function GiteaRepoSwitcherBar({ repos, selectedSubmodulePath, onSelect }: Props) {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  if (repos.length < 2) {
    return null
  }
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.bar}
      contentContainerStyle={styles.content}
      accessibilityRole="tablist"
    >
      {repos.map((repo) => {
        const key = repo.submodulePath ?? ''
        const selected = repo.submodulePath === selectedSubmodulePath
        const shortSha = repo.detached ? giteaShortSha(repo.headSha) : null
        const statusHint = !repo.authMatched
          ? t('pullRequest.gitea.repoAuthMissingShort', 'No token')
          : repo.detached
            ? (shortSha ?? t('pullRequest.gitea.detachedShort', 'detached'))
            : null
        return (
          <Pressable
            key={key || '__root__'}
            style={({ pressed }) => [
              styles.pill,
              selected && styles.pillSelected,
              pressed && pressedStyle
            ]}
            onPress={() => {
              if (!selected) {
                triggerSelection()
                onSelect(repo.submodulePath)
              }
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={
              statusHint ? `${repo.displayName} (${statusHint})` : repo.displayName
            }
          >
            <Text style={[styles.pillText, selected && styles.pillTextSelected]} numberOfLines={1}>
              {repo.displayName}
            </Text>
            {!repo.authMatched ? (
              <AlertCircle
                size={12}
                color={selected ? colors.onAccent : colors.statusAmberText}
                strokeWidth={2.2}
              />
            ) : repo.detached ? (
              <View style={styles.hintRow}>
                <GitCommitHorizontal
                  size={12}
                  color={selected ? colors.onAccent : colors.textMuted}
                  strokeWidth={2.2}
                />
                {shortSha ? (
                  <Text style={[styles.hintText, selected && styles.hintTextSelected]}>
                    {shortSha}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </Pressable>
        )
      })}
    </ScrollView>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  bar: { flexGrow: 0 },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.xs
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.pill,
    backgroundColor: colors.bgRaised,
    borderWidth: 1,
    borderColor: colors.separator,
    maxWidth: 200
  },
  pillSelected: {
    backgroundColor: colors.accentBlue,
    borderColor: colors.accentBlue
  },
  pillText: { ...type.footnote, fontWeight: '600', color: colors.textSecondary, flexShrink: 1 },
  pillTextSelected: { color: colors.onAccent },
  hintRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  hintText: { ...type.meta, color: colors.textMuted, fontVariant: ['tabular-nums'] },
  hintTextSelected: { color: colors.onAccent }
}))

export function giteaRepoNoticeKind(
  repo: GiteaWorkspaceRepo | null | undefined
): 'auth_missing' | 'detached' | null {
  if (!repo) {
    return null
  }
  if (!repo.authMatched) {
    return 'auth_missing'
  }
  return repo.detached ? 'detached' : null
}

/** Notice shown in place of branch PR details when the active Gitea repo is detached or unmatched. */
export function GiteaRepoNotice({ repo }: { repo: GiteaWorkspaceRepo }) {
  const t = useMobileTranslation()
  if (!repo.authMatched) {
    const hostLabel = repo.giteaRepo?.host ?? repo.displayName
    return (
      <MobileStateView
        title={t('pullRequest.gitea.repoAuthMissingTitle', 'Credentials not configured')}
        message={t(
          'pullRequest.gitea.repoAuthMissingBody',
          'No Gitea token matches {{host}}. Configure credentials for this host on your desktop to review its pull requests.',
          { host: hostLabel }
        )}
      />
    )
  }
  const shortSha = giteaShortSha(repo.headSha)
  return (
    <MobileStateView
      title={t('pullRequest.gitea.detachedTitle', 'Detached HEAD')}
      message={
        shortSha
          ? t(
              'pullRequest.gitea.detachedBodyWithSha',
              'This repository is checked out at commit {{sha}}. Browse all pull requests below.',
              { sha: shortSha }
            )
          : t(
              'pullRequest.gitea.detachedBody',
              'This repository is not on a branch. Browse all pull requests below.'
            )
      }
    />
  )
}
