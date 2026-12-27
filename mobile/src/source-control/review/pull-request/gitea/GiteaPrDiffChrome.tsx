import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Check, ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react-native'
import type {
  GiteaPrDiffFile,
  GiteaPrFile
} from '../../../../../../src/shared/source-control/gitea/gitea-pr-types'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { useMobileColors } from '../../../../theme/use-mobile-color-scheme'
import { pressedStyle, radii, spacing, type } from '../../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../../theme/themed-styles'
import { SheetHeader } from '../../../../components/nav-bar/SheetHeader'
import { SheetPrimaryButton } from '../../../../components/sheets/SheetPrimaryButton'
import { BottomDrawer } from '../../../../components/bottom-drawer/BottomDrawer'
import { openExternalLink } from '../../../../platform/external-links/external-link'
import { triggerSelection } from '../../../../platform/haptics/haptics'
import { GITEA_FILE_STATUS_LABEL } from './gitea-pr-files-model'
import { GiteaPrFilesList } from './GiteaPrFilesList'
import type { GiteaViewedScope } from './gitea-pr-viewed-store'

export function GiteaPrDiffFooter({
  viewed,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  onToggleViewed,
  onMarkViewedAndNext,
  bottomInset
}: {
  viewed: boolean
  hasPrev: boolean
  hasNext: boolean
  onPrev: () => void
  onNext: () => void
  onToggleViewed: () => void
  onMarkViewedAndNext?: () => void
  bottomInset: number
}) {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const primaryAction = !viewed
    ? hasNext && onMarkViewedAndNext
      ? {
          icon: Check,
          label: t('components.diffReviewFooter.viewedNext', 'Viewed · next file'),
          onPress: () => {
            triggerSelection()
            onMarkViewedAndNext()
          }
        }
      : {
          icon: Check,
          label: t('pullRequest.gitea.markViewedShort', 'Mark viewed'),
          onPress: () => {
            triggerSelection()
            onToggleViewed()
          }
        }
    : hasNext
      ? {
          icon: ChevronRight,
          label: t('components.diffReviewFooter.nextFile', 'Next file'),
          onPress: () => {
            triggerSelection()
            onNext()
          }
        }
      : {
          icon: Check,
          label: t('pullRequest.gitea.viewed', 'Viewed'),
          onPress: () => {
            triggerSelection()
            onToggleViewed()
          }
        }

  return (
    <View style={[styles.footer, { paddingBottom: Math.max(bottomInset, spacing.sm) }]}>
      <View style={styles.footerRow}>
        <Pressable
          style={({ pressed }) => [
            styles.navButton,
            pressed && pressedStyle,
            !hasPrev && styles.navDisabled
          ]}
          onPress={() => {
            triggerSelection()
            onPrev()
          }}
          disabled={!hasPrev}
          accessibilityRole="button"
          accessibilityLabel={t('pullRequest.gitea.previousFile', 'Previous file')}
        >
          <ChevronLeft size={20} color={colors.textPrimary} strokeWidth={2.2} />
        </Pressable>
        <View style={styles.footerPrimary}>
          <SheetPrimaryButton
            label={primaryAction.label}
            icon={primaryAction.icon}
            onPress={primaryAction.onPress}
          />
        </View>
        <Pressable
          style={({ pressed }) => [
            styles.navButton,
            pressed && pressedStyle,
            !hasNext && styles.navDisabled
          ]}
          onPress={() => {
            triggerSelection()
            onNext()
          }}
          disabled={!hasNext}
          accessibilityRole="button"
          accessibilityLabel={t('pullRequest.gitea.nextFile', 'Next file')}
        >
          <ChevronRight size={20} color={colors.textPrimary} strokeWidth={2.2} />
        </Pressable>
      </View>
    </View>
  )
}

export function GiteaPrDiffFileHeader({
  filePath,
  file,
  viewed,
  url,
  onToggleViewed
}: {
  filePath: string
  file: GiteaPrDiffFile | null
  viewed: boolean
  url: string | null
  onToggleViewed: () => void
}) {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const additions = file?.additions ?? 0
  const deletions = file?.deletions ?? 0
  const status = file?.status ?? 'modified'
  return (
    <View style={styles.fileHeader}>
      <Text
        style={[
          styles.status,
          file?.status === 'added' && styles.statusAdded,
          file?.status === 'removed' && styles.statusDeleted
        ]}
      >
        {GITEA_FILE_STATUS_LABEL[status]}
      </Text>
      <Text style={styles.fileHeaderPath} numberOfLines={1} ellipsizeMode="middle">
        {filePath}
      </Text>
      <Text style={styles.fileHeaderStats}>
        <Text style={styles.additions}>+{additions}</Text>
        <Text style={styles.deletions}> −{deletions}</Text>
      </Text>
      <Pressable
        style={({ pressed }) => [
          styles.headerAction,
          viewed && styles.headerViewedOn,
          pressed && pressedStyle
        ]}
        onPress={() => {
          triggerSelection()
          onToggleViewed()
        }}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: viewed }}
        accessibilityLabel={
          viewed
            ? t('pullRequest.gitea.markUnviewed', 'Mark as not viewed')
            : t('pullRequest.gitea.markViewed', 'Mark as viewed')
        }
      >
        <Check
          size={14}
          color={viewed ? colors.statusGreen : colors.textSecondary}
          strokeWidth={2.4}
        />
      </Pressable>
      {url ? (
        <Pressable
          style={({ pressed }) => [styles.headerAction, pressed && pressedStyle]}
          onPress={() => openExternalLink(url)}
          accessibilityRole="link"
          accessibilityLabel={t('pullRequest.menu.openOnGitea', 'Open on Gitea')}
        >
          <ExternalLink size={14} color={colors.textSecondary} strokeWidth={2.2} />
        </Pressable>
      ) : null}
    </View>
  )
}

export function GiteaPrDiffFilesDrawer({
  visible,
  files,
  filesIncomplete,
  viewedScope,
  currentFilePath,
  bottomInset,
  onClose,
  onSelectFile
}: {
  visible: boolean
  files: readonly GiteaPrFile[]
  filesIncomplete: boolean
  viewedScope: GiteaViewedScope | null
  currentFilePath: string
  bottomInset: number
  onClose: () => void
  onSelectFile: (filePath: string) => void
}) {
  const styles = useThemedStyles(stylesSheet)
  const t = useMobileTranslation()
  return (
    <BottomDrawer visible={visible} onClose={onClose} fillAvailable>
      <View style={styles.filesSheet}>
        <SheetHeader
          title={t('components.diffReviewFilesSheet.title', 'Files')}
          subtitle={
            files.length === 1
              ? t('pullRequest.gitea.filesChanged_one', '{{count}} file', { count: 1 })
              : t('pullRequest.gitea.filesChanged_other', '{{count}} files', {
                  count: files.length
                })
          }
          trailing={{
            label: t('common.done', 'Done'),
            onPress: onClose
          }}
        />
        <GiteaPrFilesList
          files={files}
          incomplete={filesIncomplete}
          viewedScope={viewedScope}
          currentFilePath={currentFilePath}
          onOpenFile={(picked) => onSelectFile(picked.path)}
          contentBottomPadding={Math.max(bottomInset, spacing.lg)}
        />
      </View>
    </BottomDrawer>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  fileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    backgroundColor: colors.bgRaised
  },
  status: {
    width: 18,
    textAlign: 'center',
    ...type.codeDense,
    fontWeight: '700',
    color: colors.textMuted
  },
  statusAdded: { color: colors.gitDecorationAdded },
  statusDeleted: { color: colors.gitDecorationDeleted },
  fileHeaderPath: { ...type.rowSubtitle, color: colors.textPrimary, flex: 1, minWidth: 0 },
  fileHeaderStats: {
    ...type.rowValue,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
    flexShrink: 0
  },
  additions: { color: colors.gitDecorationAdded },
  deletions: { color: colors.gitDecorationDeleted },
  headerAction: {
    width: 28,
    height: 28,
    borderRadius: radii.control,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bgBase
  },
  headerViewedOn: { backgroundColor: colors.diffAddedBg },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    backgroundColor: colors.bgBase,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm
  },
  navButton: {
    width: 48,
    height: 48,
    borderRadius: radii.control,
    backgroundColor: colors.bgRaised,
    alignItems: 'center',
    justifyContent: 'center'
  },
  navDisabled: { opacity: 0.35 },
  footerPrimary: { flex: 1 },
  filesSheet: { flex: 1, minHeight: 0 }
}))
