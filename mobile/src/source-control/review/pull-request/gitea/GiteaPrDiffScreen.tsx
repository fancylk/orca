import { useMemo, useState, type ReactNode } from 'react'
import { Pressable, Text, View } from 'react-native'
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Space,
  WrapText
} from 'lucide-react-native'
import type { GiteaPrDiffFile } from '../../../../../../src/shared/source-control/gitea/gitea-pr-types'
import { useHostQuery } from '../../../../query/host-query'
import { useWorkspaceExecutionHost } from '../../../../navigation/workspace-execution-host'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { useMobileColors } from '../../../../theme/use-mobile-color-scheme'
import { pressedStyle, radii, spacing, type } from '../../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../../theme/themed-styles'
import { NavBarButton } from '../../../../components/nav-bar/NavBarButton'
import {
  MobileLoadErrorState,
  MobileStateView
} from '../../../../components/feedback/MobileStateView'
import { openExternalLink } from '../../../../platform/external-links/external-link'
import { triggerSelection } from '../../../../platform/haptics/haptics'
import { ScreenFrame } from '../pr-tab-screen-frame'
import { giteaFileBase, giteaFileDir, GITEA_FILE_STATUS_LABEL } from './gitea-pr-files-model'
import { GiteaPrDiffView } from './GiteaPrDiffView'
import { readyPrData, type MobilePrTab } from '../use-mobile-pr-tab'
import { giteaPrDiffQuery } from '../mobile-gitea-pr-queries'
import { useGiteaViewedFiles } from './gitea-pr-viewed-store'

type BodyProps = {
  filePath: string
  file: GiteaPrDiffFile | null
  loading: boolean
  error: string | null
  onRetry: () => void
  onExpand: () => void
  viewed: boolean
  onToggleViewed: () => void
  hasPrev: boolean
  hasNext: boolean
  onPrev: () => void
  onNext: () => void
  onBack: () => void
  /** The file's page on the web, when the host sent one. */
  url: string | null
  bottomInset: number
}

/** One file's diff: its path pinned under the bar, and the file-to-file controls floating below. */
export function GiteaPrDiffScreenBody({
  filePath,
  file,
  loading,
  error,
  onRetry,
  onExpand,
  viewed,
  onToggleViewed,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  onBack,
  url,
  bottomInset
}: BodyProps) {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const [wrap, setWrap] = useState(true)
  const [hideWhitespace, setHideWhitespace] = useState(false)
  const additions = file?.additions ?? 0
  const deletions = file?.deletions ?? 0
  const status = file?.status ?? 'modified'
  return (
    <ScreenFrame
      title={giteaFileBase(filePath)}
      subtitle={giteaFileDir(filePath) === '.' ? undefined : giteaFileDir(filePath)}
      onBack={onBack}
      backLabel={t('pullRequest.gitea.backToFiles', 'Back to files')}
      trailing={
        <>
          <NavBarButton
            icon={WrapText}
            active={wrap}
            onPress={() => {
              triggerSelection()
              setWrap((value) => !value)
            }}
            accessibilityLabel={
              wrap
                ? t('pullRequest.gitea.scrollSideways', 'Scroll long lines sideways')
                : t('pullRequest.gitea.wrapLines', 'Wrap long lines')
            }
          />
          <NavBarButton
            icon={Space}
            active={hideWhitespace}
            onPress={() => {
              triggerSelection()
              setHideWhitespace((value) => !value)
            }}
            accessibilityLabel={t('pullRequest.gitea.hideWhitespace', 'Hide whitespace changes')}
          />
          {url ? (
            <NavBarButton
              icon={ExternalLink}
              onPress={() => openExternalLink(url)}
              accessibilityLabel={t('pullRequest.gitea.openInBrowser', 'Open in browser')}
            />
          ) : null}
        </>
      }
      footer={
        <View style={[styles.footer, { bottom: Math.max(bottomInset, spacing.lg) }]}>
          <FooterButton
            onPress={onPrev}
            disabled={!hasPrev}
            label={t('pullRequest.gitea.previous', 'Previous')}
            icon={<ChevronLeft size={18} color={colors.textPrimary} strokeWidth={2.2} />}
            accessibilityLabel={t('pullRequest.gitea.previousFile', 'Previous file')}
          />
          <Pressable
            style={({ pressed }) => [
              styles.footerButton,
              styles.footerViewed,
              pressed && pressedStyle,
              viewed && styles.footerViewedOn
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
              size={16}
              color={viewed ? colors.statusGreen : colors.textPrimary}
              strokeWidth={2.4}
            />
            <Text style={styles.footerText}>
              {viewed
                ? t('pullRequest.gitea.viewed', 'Viewed')
                : t('pullRequest.gitea.markViewedShort', 'Mark viewed')}
            </Text>
          </Pressable>
          <FooterButton
            onPress={onNext}
            disabled={!hasNext}
            label={t('pullRequest.gitea.next', 'Next')}
            icon={<ChevronRight size={18} color={colors.textPrimary} strokeWidth={2.2} />}
            iconAfter
            accessibilityLabel={t('pullRequest.gitea.nextFile', 'Next file')}
          />
        </View>
      }
    >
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
        <Text style={styles.fileHeaderPath} numberOfLines={1}>
          {filePath}
        </Text>
        <Text style={styles.fileHeaderStats}>
          <Text style={styles.additions}>+{additions}</Text>
          <Text style={styles.deletions}> −{deletions}</Text>
        </Text>
      </View>
      {file ? (
        <GiteaPrDiffView
          file={file}
          wrap={wrap}
          hideWhitespace={hideWhitespace}
          onExpand={onExpand}
        />
      ) : loading ? (
        <MobileStateView loading title={t('pullRequest.gitea.loadingDiff', 'Loading diff…')} />
      ) : error ? (
        <MobileLoadErrorState error={error} onRetry={onRetry} />
      ) : (
        <MobileStateView
          title={t('pullRequest.gitea.diffNotFound', 'This file has no diff on Gitea.')}
        />
      )}
    </ScreenFrame>
  )
}

function FooterButton({
  onPress,
  disabled,
  label,
  icon,
  iconAfter = false,
  accessibilityLabel
}: {
  onPress: () => void
  disabled: boolean
  label: string
  icon: ReactNode
  iconAfter?: boolean
  accessibilityLabel: string
}) {
  const styles = useThemedStyles(stylesSheet)
  return (
    <Pressable
      style={({ pressed }) => [
        styles.footerButton,
        pressed && pressedStyle,
        disabled && styles.footerDisabled
      ]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      {!iconAfter ? icon : null}
      <Text style={styles.footerText}>{label}</Text>
      {iconAfter ? icon : null}
    </Pressable>
  )
}

/** The PR tab's diff reader: reads one file of the shown PR and walks its file list. */
export function GiteaPrDiffScreen({
  tab,
  filePath,
  bottomInset = 0
}: {
  tab: MobilePrTab
  filePath: string
  bottomInset?: number
}) {
  const exec = useWorkspaceExecutionHost() ?? 'local'
  const data = readyPrData(tab)
  const worktreeId = tab.worktreeId
  const target = useMemo(() => ({ exec, worktree: worktreeId }), [exec, worktreeId])
  const host = useMemo(() => ({ hostId: tab.hostId, client: tab.client }), [tab.client, tab.hostId])
  const number = data?.pr.number ?? 0
  const headSha = data?.pr.headSha ?? null
  const submodulePath = tab.giteaSubmodulePath || undefined
  // Remembered per file: walking on must not hand the next file an expansion asked for the last.
  const [expandedFor, setExpandedFor] = useState<string | null>(null)
  const expanded = expandedFor === filePath
  const input = useMemo(
    () => ({
      number,
      filePath,
      headSha,
      expand: expanded,
      ...(submodulePath ? { submodulePath } : {})
    }),
    [expanded, filePath, headSha, number, submodulePath]
  )
  const diffQuery = useHostQuery(giteaPrDiffQuery, host, target, input, { enabled: number > 0 })
  const diff = diffQuery.data
  const file = diff?.file ?? null
  const files = data?.giteaFiles ?? []
  const index = files.findIndex((entry) => entry.path === filePath || entry.oldPath === filePath)
  const current = index !== -1 ? files[index] : undefined
  const prev = index > 0 ? files[index - 1] : undefined
  const next = index !== -1 ? files[index + 1] : undefined
  const viewedScope = data?.gitea
    ? { hostId: tab.hostId, repo: data.gitea.repo, number, headSha: headSha ?? '' }
    : null
  const { viewed, setViewed } = useGiteaViewedFiles(viewedScope)
  const isViewed = current ? viewed.has(current.path) : false
  return (
    <GiteaPrDiffScreenBody
      filePath={filePath}
      file={file}
      loading={diffQuery.isFetching}
      error={diffQuery.error ? diffQuery.error.message : null}
      onRetry={() => void diffQuery.refetch()}
      onExpand={() => setExpandedFor(filePath)}
      viewed={isViewed}
      onToggleViewed={() => current && setViewed(current.path, !isViewed)}
      hasPrev={prev !== undefined}
      hasNext={next !== undefined}
      onPrev={() => prev && tab.openDiffScreen(prev.path)}
      onNext={() => next && tab.openDiffScreen(next.path)}
      onBack={tab.openFilesScreen}
      url={current?.url ?? null}
      bottomInset={bottomInset}
    />
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  fileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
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
  fileHeaderPath: { ...type.rowSubtitle, color: colors.textPrimary, flexShrink: 1 },
  fileHeaderStats: { ...type.rowValue, color: colors.textSecondary, fontVariant: ['tabular-nums'] },
  additions: { color: colors.gitDecorationAdded },
  deletions: { color: colors.gitDecorationDeleted },
  footer: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: radii.floating,
    backgroundColor: colors.sheetSurface,
    borderWidth: 1,
    borderColor: colors.floatingCardBorder
  },
  footerButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xxs,
    minHeight: 40
  },
  footerViewed: {
    borderRadius: radii.control,
    paddingHorizontal: spacing.sm,
    backgroundColor: colors.translucentFill
  },
  footerViewedOn: { backgroundColor: colors.diffAddedBg },
  footerDisabled: { opacity: 0.35 },
  footerText: { ...type.buttonCompact, color: colors.textPrimary }
}))
