import { useMemo, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import {
  ChevronDown,
  ChevronUp,
  CircleCheck,
  CircleDashed,
  CircleMinus,
  CircleX,
  LoaderCircle,
  type LucideIcon
} from 'lucide-react-native'
import type { PRCheckDetail } from '../../../../../../src/shared/github/checks/check-types'
import { sortChecksBySeverity } from '../../../../../../src/shared/source-control/checks/pr-check-severity-order'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import type { Translate } from '../../../../i18n/mobile-i18n'
import { useMobileColors } from '../../../../theme/use-mobile-color-scheme'
import {
  pressedStyle,
  radii,
  spacing,
  type,
  type MobilePalette
} from '../../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../../theme/themed-styles'
import { openExternalLink } from '../../../../platform/external-links/external-link'
import { triggerSelection } from '../../../../platform/haptics/haptics'
import { checkOutcome } from '../checks/pr-checks-presentation'

type Summary = { Icon: LucideIcon; color: string; text: string }

/** The Overview's checks card: one summary line that opens the sorted list, with the read's gaps said aloud. */
export function GiteaPrChecksCard({
  checks,
  loading,
  incomplete,
  actionsUnavailable
}: {
  checks: readonly PRCheckDetail[]
  loading: boolean
  incomplete: boolean
  actionsUnavailable: boolean
}) {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const [open, setOpen] = useState(false)
  const sorted = useMemo(() => sortChecksBySeverity([...checks]), [checks])
  const summary = useMemo(() => checksSummary(sorted, colors, t), [sorted, colors, t])
  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && pressedStyle]}
      onPress={() => {
        triggerSelection()
        setOpen((value) => !value)
      }}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
    >
      <View style={styles.cardRow}>
        <summary.Icon size={18} color={summary.color} strokeWidth={2.2} />
        <Text style={[styles.cardTitle, { color: summary.color }]} numberOfLines={1}>
          {summary.text}
        </Text>
        {open ? (
          <ChevronUp size={16} color={colors.textSecondary} strokeWidth={2.2} />
        ) : (
          <ChevronDown size={16} color={colors.textSecondary} strokeWidth={2.2} />
        )}
      </View>
      {open ? (
        <View style={styles.list}>
          {loading && sorted.length === 0 ? (
            <Text style={styles.muted}>
              {t('pullRequest.gitea.loadingChecks', 'Loading checks…')}
            </Text>
          ) : sorted.length === 0 ? (
            <Text style={styles.muted}>{t('pullRequest.gates.noChecks', 'No checks')}</Text>
          ) : (
            sorted.map((check) => (
              <GiteaCheckRow key={`${check.name}:${check.startedAt ?? ''}`} check={check} />
            ))
          )}
          {incomplete ? (
            <Text style={styles.muted}>
              {t('pullRequest.gitea.checksIncomplete', 'Some checks could not be loaded.')}
            </Text>
          ) : null}
          {actionsUnavailable ? (
            <Text style={styles.muted}>
              {t(
                'pullRequest.gitea.actionsUnavailable',
                'Actions runs are not available on this server.'
              )}
            </Text>
          ) : null}
        </View>
      ) : null}
    </Pressable>
  )
}

function checksSummary(
  sorted: readonly PRCheckDetail[],
  colors: MobilePalette,
  t: Translate
): Summary {
  const failed = sorted.filter((check) => checkOutcome(check) === 'failure').length
  if (failed > 0) {
    return {
      Icon: CircleX,
      color: colors.statusRed,
      text:
        failed === 1
          ? t('pullRequest.gates.checksFailing_one', '{{count}} check failing', { count: 1 })
          : t('pullRequest.gates.checksFailing_other', '{{count}} checks failing', {
              count: failed
            })
    }
  }
  const pending = sorted.filter((check) => checkOutcome(check) === 'pending').length
  if (pending > 0) {
    return {
      Icon: LoaderCircle,
      color: colors.statusAmber,
      text:
        pending === 1
          ? t('pullRequest.gates.checksRunning_one', '{{count}} check running', { count: 1 })
          : t('pullRequest.gates.checksRunning_other', '{{count}} checks running', {
              count: pending
            })
    }
  }
  const passed = sorted.filter((check) => checkOutcome(check) === 'success').length
  if (passed > 0) {
    return {
      Icon: CircleCheck,
      color: colors.statusGreen,
      text:
        passed === 1
          ? t('pullRequest.gates.checksPassed_one', '{{count}} check passed', { count: 1 })
          : t('pullRequest.gates.checksPassed_other', '{{count}} checks passed', {
              count: passed
            })
    }
  }
  return {
    Icon: CircleMinus,
    color: colors.textMuted,
    text: t('pullRequest.gates.noChecks', 'No checks')
  }
}

function checkIcon(outcome: ReturnType<typeof checkOutcome>, color: string) {
  const props = { size: 16, color, strokeWidth: 2.2 }
  switch (outcome) {
    case 'failure':
      return <CircleX {...props} />
    case 'pending':
      return <CircleDashed {...props} />
    case 'success':
      return <CircleCheck {...props} />
    case 'cancelled':
    case 'neutral':
    case 'none':
      return <CircleMinus {...props} />
  }
}

function GiteaCheckRow({ check }: { check: PRCheckDetail }) {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const outcome = checkOutcome(check)
  const url = check.url
  const color =
    outcome === 'failure'
      ? colors.statusRed
      : outcome === 'pending'
        ? colors.statusAmber
        : outcome === 'success'
          ? colors.statusGreen
          : colors.textMuted
  return (
    <Pressable
      style={({ pressed }) => [styles.checkRow, pressed && pressedStyle]}
      onPress={url ? () => openExternalLink(url) : undefined}
      disabled={!url}
      accessibilityRole={url ? 'link' : 'text'}
    >
      {checkIcon(outcome, color)}
      <Text style={styles.checkName} numberOfLines={1}>
        {check.name}
      </Text>
      {check.startedAt && check.completedAt ? (
        <Text style={styles.muted}>{durationLabel(check.startedAt, check.completedAt)}</Text>
      ) : null}
    </Pressable>
  )
}

function durationLabel(start: string, end: string): string {
  const seconds = Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 1000))
  if (seconds < 60) {
    return `${seconds}s`
  }
  const minutes = Math.floor(seconds / 60)
  return minutes < 60
    ? `${minutes}m ${seconds % 60}s`
    : `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

const stylesSheet = themedStyleSheet((colors) => ({
  card: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.surface,
    backgroundColor: colors.bgRaised
  },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  cardTitle: { ...type.rowTitle, flex: 1 },
  list: { gap: spacing.xs, marginTop: spacing.xs },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 32 },
  checkName: { ...type.rowSubtitle, color: colors.textPrimary, flex: 1 },
  muted: { ...type.footnote, color: colors.textMuted }
}))
