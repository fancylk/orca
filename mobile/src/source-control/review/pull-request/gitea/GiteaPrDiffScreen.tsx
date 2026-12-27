import { useMemo, useState } from 'react'
import { Space, WrapText } from 'lucide-react-native'
import type {
  GiteaPrDiffFile,
  GiteaPrFile
} from '../../../../../../src/shared/source-control/gitea/gitea-pr-types'
import { useHostQuery } from '../../../../query/host-query'
import { useWorkspaceExecutionHost } from '../../../../navigation/workspace-execution-host'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { NavBarTitleButton } from '../../../../components/nav-bar/NavBar'
import { NavBarButton } from '../../../../components/nav-bar/NavBarButton'
import {
  MobileLoadErrorState,
  MobileStateView
} from '../../../../components/feedback/MobileStateView'
import { triggerSelection } from '../../../../platform/haptics/haptics'
import { ScreenFrame } from '../pr-tab-screen-frame'
import { giteaFileBase, giteaFileDir } from './gitea-pr-files-model'
import { GiteaPrDiffView } from './GiteaPrDiffView'
import {
  GiteaPrDiffFileHeader,
  GiteaPrDiffFilesDrawer,
  GiteaPrDiffFooter
} from './GiteaPrDiffChrome'
import { readyPrData, type MobilePrTab } from '../use-mobile-pr-tab'
import { giteaPrDiffQuery } from '../mobile-gitea-pr-queries'
import { useGiteaViewedFiles, type GiteaViewedScope } from './gitea-pr-viewed-store'

const NO_FILES: readonly GiteaPrFile[] = []

type BodyProps = {
  filePath: string
  file: GiteaPrDiffFile | null
  files?: readonly GiteaPrFile[]
  filesIncomplete?: boolean
  viewedScope?: GiteaViewedScope | null
  currentIndex?: number
  loading: boolean
  error: string | null
  onRetry: () => void
  onExpand: () => void
  viewed: boolean
  onToggleViewed: () => void
  onMarkViewedAndNext?: () => void
  onSelectFile?: (filePath: string) => void
  hasPrev: boolean
  hasNext: boolean
  onPrev: () => void
  onNext: () => void
  onBack: () => void
  /** The file's page on the web, when the host sent one. */
  url: string | null
  bottomInset: number
}

/** One file's diff: tappable title picker in the nav bar, file meta pinned under it, and native next-file footer below. */
export function GiteaPrDiffScreenBody({
  filePath,
  file,
  files = NO_FILES,
  filesIncomplete = false,
  viewedScope = null,
  currentIndex = -1,
  loading,
  error,
  onRetry,
  onExpand,
  viewed,
  onToggleViewed,
  onMarkViewedAndNext,
  onSelectFile,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  onBack,
  url,
  bottomInset
}: BodyProps) {
  const t = useMobileTranslation()
  const [wrap, setWrap] = useState(true)
  const [hideWhitespace, setHideWhitespace] = useState(false)
  const [filesSheetOpen, setFilesSheetOpen] = useState(false)
  const fileName = giteaFileBase(filePath)
  const dir = giteaFileDir(filePath)
  const subtitleLead = dir === '.' ? undefined : dir
  const positionText =
    currentIndex >= 0 && files.length > 0
      ? t('chat.ask.previewPosition', '{{current}} of {{total}}', {
          current: currentIndex + 1,
          total: files.length
        })
      : undefined
  const canJumpFiles = files.length > 0 && onSelectFile !== undefined

  return (
    <>
      <ScreenFrame
        {...(canJumpFiles
          ? {
              center: (
                <NavBarTitleButton
                  title={fileName}
                  fileTitle
                  subtitle={positionText ?? subtitleLead}
                  subtitleLead={positionText ? subtitleLead : undefined}
                  onPress={() => {
                    triggerSelection()
                    setFilesSheetOpen(true)
                  }}
                  accessibilityLabel={t(
                    'components.diffReviewHeader.jumpToFile',
                    '{{fileName}}, jump to another file',
                    { fileName }
                  )}
                />
              )
            }
          : {
              title: fileName,
              fileTitle: true,
              subtitle: subtitleLead
            })}
        onBack={onBack}
        backLabel={t('pullRequest.gitea.backToFiles', 'Back to files')}
        // Keep strictly two trailing buttons so NavBar's side budget never collides with long file titles.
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
          </>
        }
        footer={
          <GiteaPrDiffFooter
            viewed={viewed}
            hasPrev={hasPrev}
            hasNext={hasNext}
            onPrev={onPrev}
            onNext={onNext}
            onToggleViewed={onToggleViewed}
            onMarkViewedAndNext={onMarkViewedAndNext}
            bottomInset={bottomInset}
          />
        }
      >
        <GiteaPrDiffFileHeader
          filePath={filePath}
          file={file}
          viewed={viewed}
          url={url}
          onToggleViewed={onToggleViewed}
        />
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
      {canJumpFiles ? (
        <GiteaPrDiffFilesDrawer
          visible={filesSheetOpen}
          files={files}
          filesIncomplete={filesIncomplete}
          viewedScope={viewedScope}
          currentFilePath={filePath}
          bottomInset={bottomInset}
          onClose={() => setFilesSheetOpen(false)}
          onSelectFile={(pickedPath) => {
            setFilesSheetOpen(false)
            onSelectFile(pickedPath)
          }}
        />
      ) : null}
    </>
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
      files={files}
      filesIncomplete={data?.giteaFilesIncomplete ?? false}
      viewedScope={viewedScope}
      currentIndex={index}
      loading={diffQuery.isFetching}
      error={diffQuery.error ? diffQuery.error.message : null}
      onRetry={() => void diffQuery.refetch()}
      onExpand={() => setExpandedFor(filePath)}
      viewed={isViewed}
      onToggleViewed={() => current && setViewed(current.path, !isViewed)}
      onMarkViewedAndNext={
        current && next
          ? () => {
              setViewed(current.path, true)
              tab.openDiffScreen(next.path)
            }
          : undefined
      }
      onSelectFile={tab.openDiffScreen}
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
