import { useState } from 'react'
import { Text, View } from 'react-native'
import { ExternalLink, GitMerge } from 'lucide-react-native'
import type {
  GiteaMergeMethod,
  GiteaPrDetails
} from '../../../../../../src/shared/source-control/gitea/gitea-pr-types'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { useMobileColors } from '../../../../theme/use-mobile-color-scheme'
import { radii, spacing, type } from '../../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../../theme/themed-styles'
import { MobilePendingButton } from '../../../../components/controls/MobilePendingButton'
import { SheetPrimaryButton } from '../../../../components/sheets/SheetPrimaryButton'
import { BottomDrawer } from '../../../../components/bottom-drawer/BottomDrawer'
import { openExternalLink } from '../../../../platform/external-links/external-link'
import { triggerSelection } from '../../../../platform/haptics/haptics'
import { DEFAULT_GITEA_MERGE_SETTINGS, GiteaPrMergeSheetBody } from './GiteaPrMergeSheet'

/** The detail's bottom bar: merge through its own sheet, open in the browser, and where the merge landed. */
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
  const canMerge = open && !conflicting
  const conflictReason = t(
    'pullRequest.gitea.mergeConflicting',
    'This pull request conflicts with its base branch.'
  )
  const openInBrowser = () => gitea.url && openExternalLink(gitea.url)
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
  return (
    <>
      <View style={[styles.footer, { paddingBottom: Math.max(bottomInset, spacing.lg) }]}>
        {mergeError ? <Text style={styles.error}>{mergeError}</Text> : null}
        {gitea.state === 'merged' ? (
          <View style={styles.mergedNote}>
            <GitMerge size={16} color={colors.statusPurple} strokeWidth={2.2} />
            <Text style={styles.reason}>
              {t('pullRequest.tab.mergedInto', 'Merged into {{base}}', { base: gitea.baseRef })}
            </Text>
          </View>
        ) : null}
        <View style={styles.actionRow}>
          {open ? (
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
          <MobilePendingButton
            label={t('pullRequest.gitea.openInBrowser', 'Open in browser')}
            icon={<ExternalLink size={17} color={colors.textPrimary} strokeWidth={2.2} />}
            style={styles.secondary}
            labelStyle={styles.actionLabel}
            spinnerColor={colors.textPrimary}
            onPress={openInBrowser}
          />
        </View>
        {open && !canMerge ? <Text style={styles.reason}>{conflictReason}</Text> : null}
      </View>
      <BottomDrawer visible={mergeOpen} onClose={() => setMergeOpen(false)} dismissible={!merging}>
        <GiteaPrMergeSheetBody
          number={gitea.number}
          base={gitea.baseRef || 'main'}
          settings={gitea.merge ?? DEFAULT_GITEA_MERGE_SETTINGS}
          canMerge={canMerge}
          reason={conflicting ? conflictReason : null}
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
    borderTopWidth: 1,
    borderTopColor: colors.separator
  },
  actionRow: { flexDirection: 'row', gap: spacing.sm },
  secondary: {
    flex: 1,
    height: 48,
    borderRadius: radii.control,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.bgRaised
  },
  actionLabel: { ...type.button, color: colors.textPrimary },
  mergedNote: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 40
  },
  reason: { ...type.footnote, color: colors.textSecondary, textAlign: 'center' },
  error: { ...type.footnote, color: colors.statusRed, textAlign: 'center' }
}))
