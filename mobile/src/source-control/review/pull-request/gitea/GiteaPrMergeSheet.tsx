import { useState } from 'react'
import { Text, View } from 'react-native'
import { GitMerge } from 'lucide-react-native'
import type {
  GiteaMergeMethod,
  GiteaPrMergeSettings
} from '../../../../../../src/shared/source-control/gitea/gitea-pr-types'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import type { Translate } from '../../../../i18n/mobile-i18n'
import { SheetHeader } from '../../../../components/nav-bar/SheetHeader'
import { SheetPrimaryButton } from '../../../../components/sheets/SheetPrimaryButton'
import { ListGroup, ListRow } from '../../../../components/list/ListGroup'
import { useThemedStyles } from '../../../../theme/themed-styles'
import { prSheetStylesSheet } from '../pr-tab-styles'
import { readyPrData, type MobilePrTab } from '../use-mobile-pr-tab'
import type { PrTabSheetRequest } from '../pr-tab-requests'

/** Gitea's five merge styles in the reader's words; the two GitHub lacks are a rebase without a merge commit and a fast-forward. */
export function giteaMergeMethodCopy(
  method: GiteaMergeMethod,
  base: string,
  t: Translate
): { title: string; subtitle: string } {
  switch (method) {
    case 'squash':
      return {
        title: t('pullRequest.prActionsState.methodSquash', 'Squash and merge'),
        subtitle: t('pullRequest.mergeSheet.squashDetail', 'One commit on {{base}}', { base })
      }
    case 'rebase':
      return {
        title: t('pullRequest.prActionsState.methodRebase', 'Rebase and merge'),
        subtitle: t('pullRequest.mergeSheet.rebaseDetail', 'Replays each commit onto {{base}}', {
          base
        })
      }
    case 'rebase-merge':
      return {
        title: t(
          'pullRequest.gitea.mergeMethodRebaseMerge',
          'Rebase and merge with a merge commit'
        ),
        subtitle: t(
          'pullRequest.gitea.mergeMethodRebaseMergeDetail',
          'Replays each commit, then merges'
        )
      }
    case 'fast-forward-only':
      return {
        title: t('pullRequest.gitea.mergeMethodFastForward', 'Fast-forward only'),
        subtitle: t(
          'pullRequest.gitea.mergeMethodFastForwardDetail',
          'Moves {{base}} to the head',
          {
            base
          }
        )
      }
    case 'merge':
      return {
        title: t('pullRequest.prActionsState.methodMerge', 'Create merge commit'),
        subtitle: t('pullRequest.mergeSheet.mergeDetail', 'Keeps every commit')
      }
  }
}

export const DEFAULT_GITEA_MERGE_SETTINGS: GiteaPrMergeSettings = {
  allowed: ['merge', 'squash', 'rebase', 'rebase-merge', 'fast-forward-only'],
  default: 'merge'
}

type MergeSheetProps = {
  number: number
  base: string
  settings: GiteaPrMergeSettings
  /** False while the PR conflicts or is closed; the sheet then explains instead of offering the button. */
  canMerge: boolean
  reason: string | null
  /** The head the sheet opened on; a push read while it is up must not be merged unseen. */
  reviewedHeadSha: string | null
  busy: boolean
  error: string | null
  onClose: () => void
  onMerge: (method: GiteaMergeMethod, headSha: string | null) => Promise<boolean>
}

/** The confirmation: a method list starting on the repository's default, then one explicit Merge. */
export function GiteaPrMergeSheetBody({
  number,
  base,
  settings,
  canMerge,
  reason,
  reviewedHeadSha,
  busy,
  error,
  onClose,
  onMerge
}: MergeSheetProps) {
  const sheetStyles = useThemedStyles(prSheetStylesSheet)
  const t = useMobileTranslation()
  const allowed =
    settings.allowed.length > 0 ? settings.allowed : DEFAULT_GITEA_MERGE_SETTINGS.allowed
  const [method, setMethod] = useState<GiteaMergeMethod>(
    allowed.includes(settings.default) ? settings.default : (allowed[0] ?? 'merge')
  )
  const [submitted, setSubmitted] = useState(false)
  const run = async () => {
    setSubmitted(true)
    if (await onMerge(method, reviewedHeadSha)) {
      onClose()
    }
  }
  return (
    <View>
      <SheetHeader
        title={t('pullRequest.mergeSheet.title', 'Merge #{{number}}', { number })}
        subtitle={t('pullRequest.mergeSheet.subtitle', 'Into {{base}}', { base })}
        trailing={{ label: t('common.cancel', 'Cancel'), onPress: onClose }}
      />
      <View style={sheetStyles.body}>
        <ListGroup>
          {allowed.map((value) => {
            const copy = giteaMergeMethodCopy(value, base, t)
            return (
              <ListRow
                key={value}
                title={copy.title}
                subtitle={copy.subtitle}
                selected={value === method}
                accessibilityRole="radio"
                onPress={() => setMethod(value)}
                disabled={busy}
              />
            )
          })}
        </ListGroup>
        {!canMerge && reason ? (
          <Text style={sheetStyles.note}>{reason}</Text>
        ) : submitted && error ? (
          <Text style={sheetStyles.error}>{error}</Text>
        ) : null}
        <SheetPrimaryButton
          tone="merge"
          icon={GitMerge}
          label={t('pullRequest.prActionsSection.mergeButton', 'Merge')}
          busy={busy}
          disabled={!canMerge}
          onPress={() => void run()}
        />
      </View>
    </View>
  )
}

/** The PR tab's merge sheet: the same body, driven by the tab's actions engine. */
export function GiteaPrTabMergeSheet({
  tab,
  request
}: {
  tab: MobilePrTab
  request: PrTabSheetRequest
}) {
  const t = useMobileTranslation()
  const data = readyPrData(tab)
  const [reviewedHeadSha] = useState(data?.pr.headSha ?? null)
  if (!data) {
    return null
  }
  const pr = data.pr
  const conflicting = pr.mergeable === 'CONFLICTING'
  const canMerge =
    !conflicting && pr.state !== 'draft' && pr.state !== 'closed' && pr.state !== 'merged'
  return (
    <GiteaPrMergeSheetBody
      number={pr.number}
      base={pr.baseRefName ?? 'main'}
      settings={data.gitea?.merge ?? DEFAULT_GITEA_MERGE_SETTINGS}
      canMerge={canMerge}
      reason={
        conflicting
          ? t(
              'pullRequest.gitea.mergeConflicting',
              'This pull request conflicts with its base branch.'
            )
          : null
      }
      reviewedHeadSha={reviewedHeadSha}
      busy={tab.actions.isBusy({ kind: 'merge' })}
      error={tab.actions.error}
      onClose={() => tab.closeSheetIf(request)}
      onMerge={async (method, headSha) => {
        // A click from an outgoing presentation sends nothing.
        if (!tab.ownsSheet(request)) {
          return false
        }
        return tab.actions.merge(method, headSha)
      }}
    />
  )
}
