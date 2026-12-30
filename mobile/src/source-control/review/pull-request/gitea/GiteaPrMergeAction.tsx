import { GitMerge } from 'lucide-react-native'
import { Text, View } from 'react-native'
import type { PRInfo } from '../../../../../../src/shared/github/pull-requests/pull-request-types'
import type { GiteaPrMergeSettings } from '../../../../../../src/shared/source-control/gitea/gitea-pr-types'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { useMobileColors } from '../../../../theme/use-mobile-color-scheme'
import { spacing, type } from '../../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../../theme/themed-styles'
import { SheetPrimaryButton } from '../../../../components/sheets/SheetPrimaryButton'
import { triggerSelection } from '../../../../platform/haptics/haptics'
import { presentGiteaMerge } from '../mobile-gitea-merge-presentation'

/** A Gitea PR's merge action on the overview's title/status/refs screen, so opening the PR shows it without scrolling. */
export function GiteaPrMergeAction({
  pr,
  settings,
  mergedBaseRef,
  error,
  busy = false,
  onPress
}: {
  pr: PRInfo
  settings?: GiteaPrMergeSettings | null
  /** The base the PR merged into; the PR's own base stands in while details are not loaded. */
  mergedBaseRef?: string | null
  error?: string | null
  busy?: boolean
  onPress: () => void
}) {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const merge = presentGiteaMerge(pr, settings?.default ?? 'merge', t, settings)
  if (pr.state === 'merged') {
    const base = mergedBaseRef || pr.baseRefName
    return (
      <View style={styles.container}>
        <View style={styles.mergedNote}>
          <GitMerge size={16} color={colors.statusPurple} strokeWidth={2.2} />
          <Text style={styles.reason}>
            {base
              ? t('pullRequest.tab.mergedInto', 'Merged into {{base}}', { base })
              : t('pullRequest.tab.merged', 'Merged')}
          </Text>
        </View>
      </View>
    )
  }
  // A closed PR has no merge decision left to show.
  if (pr.state === 'closed') {
    return null
  }
  return (
    <View style={styles.container}>
      {error ? (
        <Text style={styles.error}>{error}</Text>
      ) : merge.hint ? (
        <Text style={styles.reason}>{merge.hint}</Text>
      ) : null}
      <SheetPrimaryButton
        tone="merge"
        icon={GitMerge}
        label={merge.enabled ? t('pullRequest.prActionsSection.mergeButton', 'Merge') : merge.label}
        onPress={() => {
          triggerSelection()
          onPress()
        }}
        busy={busy}
        disabled={!merge.enabled}
      />
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  container: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.sm
  },
  mergedNote: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 48
  },
  reason: { ...type.footnote, color: colors.textSecondary, textAlign: 'center' },
  error: { ...type.footnote, color: colors.statusRed, textAlign: 'center' }
}))
