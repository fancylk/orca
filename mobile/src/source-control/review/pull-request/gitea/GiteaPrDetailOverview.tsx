import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import type { PRCheckDetail } from '../../../../../../src/shared/github/checks/check-types'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import type { Translate } from '../../../../i18n/mobile-i18n'
import { useMobileColors } from '../../../../theme/use-mobile-color-scheme'
import { radii, spacing, type } from '../../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../../theme/themed-styles'
import { MiddleEllipsisText } from '../../../../components/text/MiddleEllipsisText'
import { AutoHeight } from '../../../../components/motion/AutoHeight'
import { useNow } from '../../../../hooks/use-now'
import { prStateBadge } from '../checks/pr-checks-presentation'
import { statusColor } from '../../status/pr-sidebar-status-color'
import { PrStateIcon } from '../../status/PrStateIcon'
import { PrMarkdown } from '../PrMarkdown'
import { commentRelativeTime } from '../comments/pr-comment-relative-time'
import type { GiteaPrSidebarDetails } from '../mobile-gitea-pr-queries'
import { giteaMergeMethodCopy } from './GiteaPrMergeSheet'
import { GiteaPrChecksCard } from './GiteaPrChecksCard'

const COLLAPSED_DESCRIPTION_HEIGHT = 160

/** The header, checks, labels, review state and description of one PR, as the Overview segment shows them. */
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
  const t = useMobileTranslation()
  const now = useNow(60_000)
  const [descriptionExpanded, setDescriptionExpanded] = useState(false)
  const { gitea } = details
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
      {gitea.labels.length > 0 ? (
        <View style={styles.labels}>
          {gitea.labels.map((label) => (
            <View key={label.name} style={[styles.label, { borderColor: `#${label.color}` }]}>
              <Text style={[styles.labelText, { color: `#${label.color}` }]} numberOfLines={1}>
                {label.name}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      <GiteaPrChecksCard
        checks={checks}
        loading={checksLoading}
        incomplete={checksIncomplete}
        actionsUnavailable={actionsUnavailable}
      />
      <View style={styles.card}>
        <Text style={styles.sectionLabel}>{t('pullRequest.gitea.review', 'Review')}</Text>
        <Text style={styles.cardBody}>{reviewLine(gitea.review, t)}</Text>
        <Text style={styles.sectionLabel}>{t('pullRequest.gitea.mergeability', 'Merge')}</Text>
        <Text style={styles.cardBody}>{mergeLine(gitea, t)}</Text>
      </View>
      <View>
        <Text style={styles.sectionLabel}>
          {t('pullRequest.commentsSection.description', 'Description')}
        </Text>
        {gitea.body.trim() ? (
          <>
            <AutoHeight maxHeight={descriptionExpanded ? undefined : COLLAPSED_DESCRIPTION_HEIGHT}>
              <PrMarkdown content={gitea.body} url={gitea.url} document />
            </AutoHeight>
            <Pressable
              onPress={() => setDescriptionExpanded((value) => !value)}
              accessibilityRole="button"
              hitSlop={8}
            >
              <Text style={styles.showMore}>
                {descriptionExpanded
                  ? t('pullRequest.tab.showLess', 'Show less')
                  : t('pullRequest.tab.showMore', 'Show more')}
              </Text>
            </Pressable>
          </>
        ) : (
          <Text style={styles.muted}>
            {t('pullRequest.commentsSection.noDescription', 'No description provided.')}
          </Text>
        )}
      </View>
    </View>
  )
}

function mergeLine(gitea: GiteaPrSidebarDetails['gitea'], t: Translate): string {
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

function reviewLine(review: GiteaPrSidebarDetails['gitea']['review'], t: Translate): string {
  const parts: string[] = []
  if (review.changesRequestedBy.length > 0) {
    parts.push(
      t('pullRequest.gates.requestedChangesBy', '{{logins}} requested changes', {
        logins: review.changesRequestedBy.join(', ')
      })
    )
  }
  if (review.approvedBy.length > 0) {
    parts.push(
      t('pullRequest.gates.approvedBy', '{{logins}} approved', {
        logins: review.approvedBy.join(', ')
      })
    )
  }
  if (review.requestedReviewers.length > 0) {
    parts.push(
      t('pullRequest.gates.reviewRequestedFrom', '{{logins}} requested', {
        logins: review.requestedReviewers.join(', ')
      })
    )
  }
  return parts.length > 0
    ? parts.join(' · ')
    : t('pullRequest.gates.noApprovals', 'No approvals yet')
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
    borderWidth: 1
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
    backgroundColor: colors.bgRaised
  },
  labelText: { ...type.meta, fontWeight: '600' },
  card: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.surface,
    backgroundColor: colors.bgRaised
  },
  cardBody: { ...type.rowSubtitle, color: colors.textPrimary },
  sectionLabel: { ...type.sectionHeader, color: colors.textSecondary },
  muted: { ...type.footnote, color: colors.textMuted },
  showMore: { ...type.button, color: colors.textPrimary, paddingTop: spacing.xs }
}))
