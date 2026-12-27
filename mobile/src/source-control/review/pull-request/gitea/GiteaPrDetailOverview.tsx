import { useMemo } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import type { PRCheckDetail } from '../../../../../../src/shared/github/checks/check-types'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import type { Translate } from '../../../../i18n/mobile-i18n'
import { useMobileColors, useMobileColorScheme } from '../../../../theme/use-mobile-color-scheme'
import { radii, spacing, type } from '../../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../../theme/themed-styles'
import { ListGroup, ListRow, LIST_LEADING_INSET } from '../../../../components/list/ListGroup'
import { MiddleEllipsisText } from '../../../../components/text/MiddleEllipsisText'
import { useNow } from '../../../../hooks/use-now'
import { prStateBadge } from '../checks/pr-checks-presentation'
import { statusColor } from '../../status/pr-sidebar-status-color'
import { PrStateIcon } from '../../status/PrStateIcon'
import { commentRelativeTime } from '../comments/pr-comment-relative-time'
import { giteaDetailsToPrInfo } from '../mobile-gitea-pr-adapter'
import type { GiteaPrSidebarDetails } from '../mobile-gitea-pr-queries'
import { buildGiteaApprovalsGate } from '../overview/pr-tab-gates'
import { buildPrConflictsGate } from '../overview/gitlab-pr-tab-gates'
import { PrDescription, PrGateIcon } from '../overview/PrTabOverviewCards'
import { giteaMergeMethodCopy } from './GiteaPrMergeSheet'
import { GiteaPrChecksCard } from './GiteaPrChecksCard'
import { resolveGiteaLabelColors } from './gitea-label-color'

/** The header, gates, labels and description of one PR, sharing native ListGroup/ListRow and PrDescription. */
export function GiteaPrOverview({
  details,
  checks,
  checksLoading,
  checksIncomplete,
  actionsUnavailable
}: {
  details: GiteaPrSidebarDetails
  checks: readonly PRCheckDetail[]
  checksLoading: boolean
  checksIncomplete: boolean
  actionsUnavailable: boolean
}) {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const scheme = useMobileColorScheme()
  const t = useMobileTranslation()
  const now = useNow(60_000)
  const { gitea } = details
  const pr = useMemo(() => giteaDetailsToPrInfo(gitea), [gitea])
  const approvalsGate = useMemo(() => buildGiteaApprovalsGate(gitea.review, t), [gitea.review, t])
  const conflictsGate = useMemo(
    () => buildPrConflictsGate(pr, gitea.baseRef, 'gitea', t),
    [gitea.baseRef, pr, t]
  )
  const mergeSubtitle = useMemo(() => mergeDetailSubtitle(gitea, t), [gitea, t])
  const badge = prStateBadge(gitea.state, t)
  const badgeColor = statusColor(badge.token, colors)
  const meta = [
    gitea.author,
    gitea.updatedAt
      ? t('pullRequest.tab.updated', 'updated {{time}}', {
          time: commentRelativeTime(gitea.updatedAt, now, t)
        })
      : null
  ]
    .filter(Boolean)
    .join(' · ')
  const fileCount = gitea.changedFiles || details.files.length
  return (
    <View style={styles.overview}>
      <View style={styles.header}>
        <View style={styles.metaRow}>
          <View style={[styles.badge, { borderColor: badgeColor }]}>
            <PrStateIcon state={gitea.state} size={12} color={badgeColor} strokeWidth={2.2} />
            <Text style={[styles.badgeText, { color: badgeColor }]}>{badge.label}</Text>
          </View>
          {meta ? (
            <Text style={styles.meta} numberOfLines={1}>
              {meta}
            </Text>
          ) : null}
        </View>
        <Text style={styles.title} accessibilityRole="header">
          {gitea.title}
        </Text>
        <MiddleEllipsisText
          style={styles.refs}
          text={`${gitea.headLabel ?? gitea.headRef} → ${gitea.baseRef}`}
        />
        <Text style={styles.stats}>
          <Text style={styles.additions}>+{gitea.additions}</Text>
          <Text style={styles.deletions}> −{gitea.deletions}</Text>
          <Text style={styles.statsMuted}>
            {' · '}
            {fileCount === 1
              ? t('pullRequest.gitea.filesChanged_one', '{{count}} file', { count: 1 })
              : t('pullRequest.gitea.filesChanged_other', '{{count}} files', {
                  count: fileCount
                })}
          </Text>
        </Text>
      </View>
      <ListGroup separatorInset={LIST_LEADING_INSET}>
        <GiteaPrChecksCard
          key="checks"
          checks={checks}
          loading={checksLoading}
          incomplete={checksIncomplete}
          actionsUnavailable={actionsUnavailable}
        />
        <ListRow
          key="approvals"
          title={approvalsGate.title}
          subtitle={approvalsGate.subtitle ?? undefined}
          leading={<PrGateIcon row={approvalsGate} />}
        />
        <ListRow
          key="conflicts"
          title={conflictsGate.title}
          subtitle={mergeSubtitle ?? conflictsGate.subtitle ?? undefined}
          leading={<PrGateIcon row={conflictsGate} />}
        />
      </ListGroup>
      {gitea.labels.length > 0 ? (
        <View style={styles.labels}>
          {gitea.labels.map((label) => {
            const adapted = resolveGiteaLabelColors(label.color, scheme)
            return (
              <View
                key={label.name}
                style={[
                  styles.label,
                  adapted && {
                    backgroundColor: adapted.backgroundColor,
                    borderColor: adapted.borderColor
                  }
                ]}
              >
                <Text
                  style={[styles.labelText, adapted && { color: adapted.textColor }]}
                  numberOfLines={1}
                >
                  {label.name}
                </Text>
              </View>
            )
          })}
        </View>
      ) : null}
      <PrDescription data={{ pr, details: details.details }} readOnly />
    </View>
  )
}

function mergeDetailSubtitle(gitea: GiteaPrSidebarDetails['gitea'], t: Translate): string | null {
  if (gitea.state === 'merged') {
    return t('pullRequest.tab.mergedInto', 'Merged into {{base}}', { base: gitea.baseRef })
  }
  if (gitea.state === 'closed') {
    return t('pullRequest.gitea.closedWithoutMerge', 'Closed without merging.')
  }
  if (gitea.mergeable === 'CONFLICTING') {
    return t(
      'pullRequest.gitea.mergeConflicting',
      'This pull request conflicts with its base branch.'
    )
  }
  if (gitea.mergeable === 'UNKNOWN') {
    return t(
      'pullRequest.gitea.mergeChecking',
      'Gitea is still checking whether this can be merged.'
    )
  }
  return t('pullRequest.gitea.mergeable', 'Mergeable · {{method}} by default', {
    method: giteaMergeMethodCopy(gitea.merge.default, gitea.baseRef, t).title
  })
}

const stylesSheet = themedStyleSheet((colors) => ({
  overview: { gap: spacing.md },
  header: { gap: spacing.xs },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: 1,
    borderRadius: radii.pill,
    borderWidth: StyleSheet.hairlineWidth
  },
  badgeText: { ...type.meta, fontWeight: '600' },
  meta: { ...type.meta, color: colors.textSecondary, flexShrink: 1 },
  title: { ...type.detailTitle, color: colors.textPrimary },
  refs: { ...type.rowSubtitle, color: colors.textSecondary },
  stats: { ...type.rowValue, fontVariant: ['tabular-nums'] },
  statsMuted: { color: colors.textSecondary },
  additions: { color: colors.gitDecorationAdded },
  deletions: { color: colors.gitDecorationDeleted },
  labels: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  label: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.bgRaised
  },
  labelText: { ...type.meta, fontWeight: '600', color: colors.textPrimary }
}))
