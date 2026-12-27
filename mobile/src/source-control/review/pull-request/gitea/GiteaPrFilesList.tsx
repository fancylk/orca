import { useMemo, useState } from 'react'
import { FlatList, Pressable, Text, View } from 'react-native'
import {
  Check,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  FolderTree,
  List
} from 'lucide-react-native'
import type { GiteaPrFile } from '../../../../../../src/shared/source-control/gitea/gitea-pr-types'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { useMobileColors } from '../../../../theme/use-mobile-color-scheme'
import { pressedStyle, radii, spacing, type } from '../../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../../theme/themed-styles'
import { MobileSearchField } from '../../../../components/controls/MobileSearchField'
import { NavBarButton } from '../../../../components/nav-bar/NavBarButton'
import { triggerSelection } from '../../../../platform/haptics/haptics'
import {
  buildGiteaFileRows,
  filterGiteaFiles,
  GITEA_FILE_STATUS_LABEL,
  giteaFileBase,
  giteaFileDir,
  giteaViewedProgress
} from './gitea-pr-files-model'
import { useGiteaViewedFiles, type GiteaViewedScope } from './gitea-pr-viewed-store'

type Props = {
  files: readonly GiteaPrFile[]
  /** A later page failed, so some files may be missing. */
  incomplete: boolean
  viewedScope: GiteaViewedScope | null
  onOpenFile: (file: GiteaPrFile) => void
  /** Keeps the last row clear of a floating footer; the default serves screens with none. */
  contentBottomPadding?: number
  refreshing?: boolean
  onRefresh?: () => void
  /** Highlights the active file when shown inside a diff jump-to-file drawer. */
  currentFilePath?: string | null
}

/** The PR's changed files: a search, a view of what was seen, and the directory tree or a flat list. */
export function GiteaPrFilesList({
  files,
  incomplete,
  viewedScope,
  onOpenFile,
  contentBottomPadding = spacing.lg,
  refreshing,
  onRefresh,
  currentFilePath = null
}: Props) {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const { viewed, setViewed } = useGiteaViewedFiles(viewedScope)
  const [query, setQuery] = useState('')
  const [hideViewed, setHideViewed] = useState(false)
  const [grouped, setGrouped] = useState(true)
  const [collapsedDirs, setCollapsedDirs] = useState<ReadonlySet<string>>(new Set())

  const visible = useMemo(
    () => filterGiteaFiles(files, query, hideViewed, viewed),
    [files, hideViewed, query, viewed]
  )
  const progress = useMemo(() => giteaViewedProgress(files, viewed), [files, viewed])
  const groups = useMemo(() => new Set(visible.map((file) => giteaFileDir(file.path))), [visible])
  const rows = useMemo(
    () => buildGiteaFileRows(visible, { grouped }, collapsedDirs),
    [collapsedDirs, grouped, visible]
  )
  const allCollapsed = groups.size > 0 && [...groups].every((dir) => collapsedDirs.has(dir))
  const toggleAll = () => {
    triggerSelection()
    setCollapsedDirs(allCollapsed ? new Set() : new Set(groups))
  }
  const toggleDir = (dir: string) => {
    triggerSelection()
    setCollapsedDirs((current) => {
      const next = new Set(current)
      if (next.has(dir)) {
        next.delete(dir)
      } else {
        next.add(dir)
      }
      return next
    })
  }
  const toggleViewed = (file: GiteaPrFile) => {
    triggerSelection()
    setViewed(file.path, !viewed.has(file.path))
  }

  const toolbar = (
    <View style={styles.toolbar}>
      <MobileSearchField
        value={query}
        onChangeText={setQuery}
        placeholder={t('pullRequest.gitea.searchFiles', 'Search files')}
        accessibilityLabel={t('pullRequest.gitea.searchFiles', 'Search files')}
        style={styles.search}
      />
      <View style={styles.toolRow}>
        <View style={styles.progress}>
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                { width: `${progress.total ? (100 * progress.viewed) / progress.total : 0}%` }
              ]}
            />
          </View>
          <Text style={styles.progressText}>
            {t('pullRequest.tab.viewedOf', '{{viewed}} of {{total}} viewed', progress)}
          </Text>
        </View>
        <NavBarButton
          icon={hideViewed ? EyeOff : Eye}
          active={hideViewed}
          onPress={() => {
            triggerSelection()
            setHideViewed((value) => !value)
          }}
          accessibilityLabel={
            hideViewed
              ? t('pullRequest.gitea.showViewed', 'Show viewed files')
              : t('pullRequest.gitea.hideViewed', 'Hide viewed files')
          }
        />
        <NavBarButton
          icon={grouped ? List : FolderTree}
          onPress={() => {
            triggerSelection()
            setGrouped((value) => !value)
          }}
          accessibilityLabel={
            grouped
              ? t('pullRequest.gitea.flatList', 'Show as a flat list')
              : t('pullRequest.gitea.groupByFolder', 'Group by folder')
          }
        />
        {grouped ? (
          <NavBarButton
            icon={allCollapsed ? ChevronRight : ChevronDown}
            onPress={toggleAll}
            disabled={groups.size === 0}
            accessibilityLabel={
              allCollapsed
                ? t('pullRequest.gitea.expandAll', 'Expand all folders')
                : t('pullRequest.gitea.collapseAll', 'Collapse all folders')
            }
          />
        ) : null}
      </View>
      {incomplete ? (
        <Text style={styles.note}>
          {t(
            'pullRequest.gitea.filesIncomplete',
            'Some files could not be loaded. Refresh to try again.'
          )}
        </Text>
      ) : null}
    </View>
  )

  return (
    <View style={styles.container}>
      {toolbar}
      <FlatList
        data={rows}
        keyExtractor={(row) => (row.kind === 'dir' ? `d:${row.dir}` : `f:${row.file.path}`)}
        ListEmptyComponent={
          <Text style={styles.empty}>
            {files.length === 0
              ? t('pullRequest.gitea.noFiles', 'No files changed')
              : t('pullRequest.gitea.noMatchingFiles', 'No files match')}
          </Text>
        }
        contentContainerStyle={[styles.content, { paddingBottom: contentBottomPadding }]}
        renderItem={({ item }) =>
          item.kind === 'dir' ? (
            <Pressable
              style={({ pressed }) => [styles.dirRow, pressed && pressedStyle]}
              onPress={() => toggleDir(item.dir)}
              accessibilityRole="button"
              accessibilityState={{ expanded: !collapsedDirs.has(item.dir) }}
              accessibilityLabel={
                item.count === 1
                  ? t('pullRequest.gitea.folderLabel_one', '{{dir}}, {{count}} file', {
                      dir: item.dir,
                      count: 1
                    })
                  : t('pullRequest.gitea.folderLabel_other', '{{dir}}, {{count}} files', {
                      dir: item.dir,
                      count: item.count
                    })
              }
            >
              {collapsedDirs.has(item.dir) ? (
                <ChevronRight size={14} color={colors.textSecondary} strokeWidth={2.2} />
              ) : (
                <ChevronDown size={14} color={colors.textSecondary} strokeWidth={2.2} />
              )}
              <Text style={styles.dirText} numberOfLines={1}>
                {item.dir}
              </Text>
              <Text style={styles.dirCount}>{item.count}</Text>
            </Pressable>
          ) : (
            <GiteaFileRowView
              file={item.file}
              viewed={viewed.has(item.file.path)}
              current={currentFilePath !== null && item.file.path === currentFilePath}
              underFolder={grouped}
              onOpen={() => onOpenFile(item.file)}
              onToggleViewed={() => toggleViewed(item.file)}
            />
          )
        }
        refreshing={refreshing}
        onRefresh={onRefresh}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        style={styles.list}
      />
    </View>
  )
}

function GiteaFileRowView({
  file,
  viewed,
  current,
  underFolder,
  onOpen,
  onToggleViewed
}: {
  file: GiteaPrFile
  viewed: boolean
  current: boolean
  /** Under its folder header the file shows its name alone. */
  underFolder: boolean
  onOpen: () => void
  onToggleViewed: () => void
}) {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const status = GITEA_FILE_STATUS_LABEL[file.status]
  const added = file.status === 'added'
  const removed = file.status === 'removed'
  return (
    <View
      style={[styles.fileRow, viewed && styles.fileRowViewed, current && styles.fileRowCurrent]}
    >
      <Pressable
        style={({ pressed }) => [styles.filePress, pressed && pressedStyle]}
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityState={current ? { selected: true } : undefined}
        accessibilityLabel={`${file.path}, ${file.isBinary ? t('pullRequest.gitea.binaryFile', 'binary') : `+${file.additions} −${file.deletions}`}`}
      >
        <Text style={[styles.status, added && styles.statusAdded, removed && styles.statusDeleted]}>
          {status}
        </Text>
        <View style={styles.fileText}>
          <Text style={[styles.fileName, viewed && styles.fileNameViewed]} numberOfLines={1}>
            {underFolder ? giteaFileBase(file.path) : file.path}
          </Text>
          {file.oldPath && file.oldPath !== file.path ? (
            <Text style={styles.fileOldPath} numberOfLines={1}>
              {t('pullRequest.gitea.renamedFrom', 'from {{path}}', { path: file.oldPath })}
            </Text>
          ) : null}
        </View>
        <Text style={styles.fileStats}>
          <Text style={styles.additions}>+{file.additions}</Text>
          <Text style={styles.deletions}> −{file.deletions}</Text>
        </Text>
      </Pressable>
      <Pressable
        style={({ pressed }) => [styles.viewedButton, pressed && pressedStyle]}
        onPress={onToggleViewed}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: viewed }}
        accessibilityLabel={
          viewed
            ? t('pullRequest.gitea.markFileUnviewed', 'Mark {{path}} as not viewed', {
                path: file.path
              })
            : t('pullRequest.gitea.markFileViewed', 'Mark {{path}} as viewed', { path: file.path })
        }
      >
        {viewed ? (
          <Check size={16} color={colors.statusGreen} strokeWidth={2.4} />
        ) : (
          <View style={styles.viewedEmpty} />
        )}
      </Pressable>
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  container: { flex: 1 },
  list: { flex: 1 },
  content: { paddingHorizontal: spacing.md, paddingBottom: spacing.lg },
  toolbar: { gap: spacing.sm, paddingTop: spacing.sm, paddingHorizontal: spacing.md },
  search: { flex: 1 },
  toolRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xxs },
  progress: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  progressTrack: {
    flex: 1,
    height: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.separator,
    overflow: 'hidden'
  },
  progressFill: { height: 4, borderRadius: radii.pill, backgroundColor: colors.statusGreen },
  progressText: { ...type.meta, color: colors.textSecondary, fontVariant: ['tabular-nums'] },
  note: { ...type.footnote, color: colors.textSecondary },
  empty: {
    ...type.body,
    color: colors.textMuted,
    textAlign: 'center',
    paddingVertical: spacing.xl
  },
  dirRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs
  },
  dirText: { ...type.footnote, fontWeight: '600', color: colors.textSecondary, flexShrink: 1 },
  dirCount: { ...type.meta, color: colors.textMuted, fontVariant: ['tabular-nums'] },
  fileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bgRaised,
    borderRadius: radii.control,
    marginBottom: spacing.xxs,
    paddingStart: spacing.sm
  },
  fileRowCurrent: {
    borderWidth: 1,
    borderColor: colors.textSecondary
  },
  fileRowViewed: { opacity: 0.6 },
  filePress: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingEnd: spacing.xs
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
  fileText: { flex: 1, minWidth: 0, gap: 1 },
  fileName: { ...type.rowTitle, color: colors.textPrimary },
  fileNameViewed: { color: colors.textSecondary, textDecorationLine: 'line-through' },
  fileOldPath: { ...type.meta, color: colors.textMuted },
  fileStats: { ...type.rowValue, color: colors.textSecondary, fontVariant: ['tabular-nums'] },
  additions: { color: colors.gitDecorationAdded },
  deletions: { color: colors.gitDecorationDeleted },
  viewedButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center'
  },
  viewedEmpty: {
    width: 16,
    height: 16,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: colors.separator
  }
}))
