import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { GitMerge } from 'lucide-react-native'
import type {
  GiteaMergeMethod,
  GiteaPrDetails
} from '../../../../../../src/shared/source-control/gitea/gitea-pr-types'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { useMobileColors } from '../../../../theme/use-mobile-color-scheme'
import { spacing, type } from '../../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../../theme/themed-styles'
import { SheetPrimaryButton } from '../../../../components/sheets/SheetPrimaryButton'
import { BottomDrawer } from '../../../../components/bottom-drawer/BottomDrawer'
import { triggerSelection } from '../../../../platform/haptics/haptics'
import { DEFAULT_GITEA_MERGE_SETTINGS, GiteaPrMergeSheetBody } from './GiteaPrMergeSheet'

/** The detail's bottom bar: one primary Merge action (or where the merge landed); external links sit in ⋯. */
export function GiteaPrDetailFooter({
  gitea,
  open,
  conflicting,
  headSha,
  bottomInset,
  onMerge
}: {
  gitea: GiteaPrDetails
  open: boolean
  conflicting: boolean
  headSha: string | null
  bottomInset: number
  onMerge: (
    method: GiteaMergeMethod,
    reviewedHeadSha: string | null
  ) => Promise<{ ok: true } | { ok: false; error: string }>
}) {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const [mergeOpen, setMergeOpen] = useState(false)
  const [merging, setMerging] = useState(false)
  const [mergeError, setMergeError] = useState<string | null>(null)
  const isDraft = gitea.state === 'draft'
  const canMerge = open && !conflicting
  const disabledReason = conflicting
    ? t('pullRequest.gitea.mergeConflicting', 'This pull request conflicts with its base branch.')
    : isDraft
      ? t('pullRequest.prActionsState.draftHint', 'This pull request is still a draft')
      : null
  const showMergeButton = open || isDraft
  const runMerge = async (method: GiteaMergeMethod, reviewedHeadSha: string | null) => {
    setMerging(true)
    setMergeError(null)
    const outcome = await onMerge(method, reviewedHeadSha)
    setMerging(false)
    if (!outcome.ok) {
      setMergeError(outcome.error)
      return false
    }
    return true
  }
  if (!showMergeButton && gitea.state !== 'merged' && !mergeError) {
    return null
  }
  return (
    <>
      <View style={[styles.footer, { paddingBottom: Math.max(bottomInset, spacing.md) }]}>
        {mergeError ? (
          <Text style={styles.error}>{mergeError}</Text>
        ) : showMergeButton && !canMerge && disabledReason ? (
          <Text style={styles.reason}>{disabledReason}</Text>
        ) : null}
        {gitea.state === 'merged' ? (
          <View style={styles.mergedNote}>
            <GitMerge size={16} color={colors.statusPurple} strokeWidth={2.2} />
            <Text style={styles.reason}>
              {t('pullRequest.tab.mergedInto', 'Merged into {{base}}', { base: gitea.baseRef })}
            </Text>
          </View>
        ) : showMergeButton ? (
          <SheetPrimaryButton
            tone="merge"
            icon={GitMerge}
            label={t('pullRequest.prActionsSection.mergeButton', 'Merge')}
            onPress={() => {
              triggerSelection()
              setMergeError(null)
              setMergeOpen(true)
            }}
            busy={merging}
            disabled={!canMerge}
          />
        ) : null}
      </View>
      <BottomDrawer visible={mergeOpen} onClose={() => setMergeOpen(false)} dismissible={!merging}>
        <GiteaPrMergeSheetBody
          number={gitea.number}
          base={gitea.baseRef || 'main'}
          settings={gitea.merge ?? DEFAULT_GITEA_MERGE_SETTINGS}
          canMerge={canMerge}
          reason={disabledReason}
          reviewedHeadSha={headSha}
          busy={merging}
          error={mergeError}
          onClose={() => setMergeOpen(false)}
          onMerge={runMerge}
        />
      </BottomDrawer>
    </>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
    backgroundColor: colors.bgBase,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle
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
