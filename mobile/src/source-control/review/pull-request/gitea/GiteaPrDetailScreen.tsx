import { useCallback, useMemo, useRef, useState } from 'react'
import { RefreshControl, ScrollView, View, type HostInstance } from 'react-native'
import { ChevronLeft, MoreHorizontal } from 'lucide-react-native'
import { useQueryClient } from '@tanstack/react-query'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import type { PRCheckDetail } from '../../../../../../src/shared/github/checks/check-types'
import type { GiteaMergeMethod } from '../../../../../../src/shared/source-control/gitea/gitea-pr-types'
import { useHostClient } from '../../../../transport/connection/host-client-hooks'
import { useHostQuery, readHostQueryLive } from '../../../../query/host-query'
import { useWorkspaceExecutionHost } from '../../../../navigation/workspace-execution-host'
import { useWorkspaceRouteHandoff } from '../../../../navigation/workspace-route-handoff'
import { useBackClaim } from '../../../../navigation/use-back-claim'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { translate } from '../../../../i18n/mobile-i18n'
import { spacing } from '../../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../../theme/themed-styles'
import { useMobileColors, useMobileColorScheme } from '../../../../theme/use-mobile-color-scheme'
import { NavBar } from '../../../../components/nav-bar/NavBar'
import { NavBarButton } from '../../../../components/nav-bar/NavBarButton'
import { PullDownMenu } from '../../../../components/nav-bar/PullDownMenu'
import { OptionPager, useOptionPager } from '../../../../components/bottom-drawer/BottomDrawer'
import { MobileSegmentedControl } from '../../../../components/controls/MobileSegmentedControl'
import type { ActionSheetAction } from '../../../../components/sheets/ActionSheetModal'
import { GiteaPrDetailNotReady } from './GiteaPrDetailNotReady'
import { openExternalLink } from '../../../../platform/external-links/external-link'
import { useClipboardWriter } from '../../../../platform/clipboard/clipboard'
import { triggerError, triggerSelection } from '../../../../platform/haptics/haptics'
import { giteaChecksToPrChecks } from '../mobile-gitea-pr-adapter'
import {
  giteaPrChecksQuery,
  giteaPrDetailsQuery,
  giteaPrListQuery,
  normalizeGiteaSubmoduleKey,
  type GiteaPrSidebarDetails
} from '../mobile-gitea-pr-queries'
import { prBranchReviewQuery } from '../mobile-pr-queries'
import { fetchMergeGiteaPr } from '../mobile-gitea-pr-rpc'
import { GiteaPrOverview } from './GiteaPrDetailOverview'
import { GiteaPrFilesList } from './GiteaPrFilesList'
import { GiteaPrDetailDiffPane } from './GiteaPrDetailDiffPane'
import { GiteaPrDetailFooter } from './GiteaPrDetailFooter'
import { useGiteaViewedFiles, type GiteaViewedScope } from './gitea-pr-viewed-store'

export type Props = {
  hostId: string
  /** The workspace whose remote names the repository; the PR need not belong to its branch. */
  worktreeId: string
  submodulePath?: string
  number: number
}

type Segment = 'overview' | 'files'

function GiteaPrDetailMain({
  details,
  checks,
  checksLoading,
  checksIncomplete,
  actionsUnavailable,
  viewedScope,
  segment,
  filesMounted,
  refreshing,
  bottomInset,
  onBack,
  onSelectSegment,
  onRefresh,
  onOpenDiff,
  onMerge
}: {
  details: GiteaPrSidebarDetails
  checks: readonly PRCheckDetail[]
  checksLoading: boolean
  checksIncomplete: boolean
  actionsUnavailable: boolean
  viewedScope: GiteaViewedScope | null
  segment: Segment
  filesMounted: boolean
  refreshing: boolean
  bottomInset: number
  onBack: () => void
  onSelectSegment: (value: Segment) => void
  onRefresh: () => void
  onOpenDiff: (filePath: string) => void
  onMerge: (
    method: GiteaMergeMethod,
    reviewedHeadSha: string | null
  ) => Promise<{ ok: true } | { ok: false; error: string }>
}) {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const colorScheme = useMobileColorScheme()
  const t = useMobileTranslation()
  const clipboard = useClipboardWriter()
  const [menuOpen, setMenuOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const moreRef = useRef<HostInstance>(null)
  const { gitea, files } = details
  const headSha = gitea.headSha ?? null
  const overviewGrouped = segment === 'overview'
  const switchOnGrey = overviewGrouped && colorScheme === 'light'
  const menuGroups: ActionSheetAction[][] = [
    ...(gitea.url
      ? [
          [
            {
              id: 'openOnGitea',
              label: t('pullRequest.menu.openOnGitea', 'Open on Gitea'),
              closeBeforePress: true,
              onPress: () => openExternalLink(gitea.url)
            },
            {
              id: 'copyLink',
              label: copied
                ? t('pullRequest.menu.copied', 'Copied')
                : t('pullRequest.menu.copyLink', 'Copy link'),
              onPress: () => {
                void clipboard.writeText(gitea.url).then(
                  () => setCopied(true),
                  () => triggerError()
                )
              }
            }
          ]
        ]
      : []),
    [
      {
        id: 'refresh',
        label: t('pullRequest.menu.refresh', 'Refresh'),
        closeBeforePress: true,
        onPress: onRefresh
      }
    ]
  ]

  return (
    <View style={[styles.container, overviewGrouped && styles.containerGrouped]}>
      <SafeAreaView edges={['top']} style={overviewGrouped && styles.containerGrouped}>
        <NavBar
          grouped={overviewGrouped}
          refreshing={refreshing}
          leading={
            <NavBarButton
              icon={ChevronLeft}
              onPress={onBack}
              accessibilityLabel={t('common.back', 'Back')}
            />
          }
          title={`#${gitea.number}`}
          subtitle={`${gitea.repo.owner}/${gitea.repo.repo}`}
          trailing={
            <>
              <NavBarButton
                ref={moreRef}
                icon={MoreHorizontal}
                onPress={() => {
                  setCopied(false)
                  setMenuOpen(true)
                }}
                active={menuOpen}
                accessibilityLabel={t('pullRequest.tab.moreActions', 'More pull request actions')}
              />
              <PullDownMenu
                visible={menuOpen}
                anchorRef={moreRef}
                groups={menuGroups}
                onClose={() => setMenuOpen(false)}
              />
            </>
          }
        />
      </SafeAreaView>
      <MobileSegmentedControl
        segments={[
          { value: 'overview', label: t('pullRequest.gitea.overviewTab', 'Overview') },
          { value: 'files', label: t('pullRequest.gitea.filesTab', 'Files') }
        ]}
        selected={segment}
        onSelect={onSelectSegment}
        fill
        tabs
        onSheet={switchOnGrey}
        style={[styles.segments, switchOnGrey && styles.segmentsOnGrey]}
      />
      <ScrollView
        style={[styles.scroll, segment !== 'overview' && styles.hidden]}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(bottomInset, spacing.lg) + 96 }
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.textSecondary}
          />
        }
      >
        <GiteaPrOverview
          details={details}
          checks={checks}
          checksLoading={checksLoading}
          checksIncomplete={checksIncomplete}
          actionsUnavailable={actionsUnavailable}
        />
      </ScrollView>
      {filesMounted || segment === 'files' ? (
        <View style={[styles.filesArea, segment !== 'files' && styles.hidden]}>
          <GiteaPrFilesList
            files={files}
            incomplete={details.filesIncomplete}
            viewedScope={viewedScope}
            onOpenFile={(file) => onOpenDiff(file.path)}
            contentBottomPadding={Math.max(bottomInset, spacing.lg) + 96}
            refreshing={refreshing}
            onRefresh={onRefresh}
          />
        </View>
      ) : null}
      <GiteaPrDetailFooter
        gitea={gitea}
        headSha={headSha}
        bottomInset={bottomInset}
        onMerge={onMerge}
      />
    </View>
  )
}

/** A pull request read in full: header, checks, labels and description, then its files and diffs. */
export function GiteaPrDetailScreen({ hostId, worktreeId, submodulePath, number }: Props) {
  const router = useWorkspaceRouteHandoff()
  const insets = useSafeAreaInsets()
  const queryClient = useQueryClient()
  const { client } = useHostClient(hostId)
  const exec = useWorkspaceExecutionHost() ?? 'local'
  const normalizedSubmodule = normalizeGiteaSubmoduleKey(submodulePath) || undefined
  const target = useMemo(() => ({ exec, worktree: worktreeId }), [exec, worktreeId])
  const host = useMemo(() => ({ hostId, client }), [client, hostId])
  const connected = client !== null && number > 0
  const detailsInput = useMemo(
    () => ({
      number,
      headSha: null,
      ...(normalizedSubmodule ? { submodulePath: normalizedSubmodule } : {})
    }),
    [normalizedSubmodule, number]
  )
  const detailsQuery = useHostQuery(giteaPrDetailsQuery, host, target, detailsInput, {
    enabled: connected
  })
  const details = detailsQuery.data
  const headSha = details?.gitea.headSha ?? null
  const checksInput = useMemo(
    () => ({
      number,
      headSha,
      ...(normalizedSubmodule ? { submodulePath: normalizedSubmodule } : {})
    }),
    [headSha, normalizedSubmodule, number]
  )
  const checksQuery = useHostQuery(giteaPrChecksQuery, host, target, checksInput, {
    enabled: connected && details !== undefined
  })
  const [segment, setSegment] = useState<Segment>('overview')
  const [filesMounted, setFilesMounted] = useState(false)
  const [diffFile, setDiffFile] = useState<string | null>(null)
  const diffPager = useOptionPager<'diff'>()
  const [refreshing, setRefreshing] = useState(false)
  const viewedScope: GiteaViewedScope | null =
    details && headSha ? { hostId, repo: details.gitea.repo, number, headSha } : null
  const { viewed, setViewed } = useGiteaViewedFiles(viewedScope)
  const checks = useMemo<PRCheckDetail[]>(
    () =>
      checksQuery.data
        ? giteaChecksToPrChecks(checksQuery.data.checks, checksQuery.data.headSha)
        : (details?.checks ?? []),
    [checksQuery.data, details?.checks]
  )
  const openDiff = useCallback(
    (filePath: string) => {
      setDiffFile(filePath)
      diffPager.open('diff')
    },
    [diffPager]
  )
  const closeDiff = useCallback(() => {
    diffPager.closeThen(() => setDiffFile(null))
  }, [diffPager])
  const back = useCallback(() => {
    if (diffPager.page === 'diff') {
      closeDiff()
    } else {
      router.back()
    }
  }, [closeDiff, diffPager.page, router])
  // The stack pops by itself; only the pushed diff pane needs Back to return to Files.
  useBackClaim(
    diffPager.page === 'diff'
      ? () => {
          closeDiff()
          return true
        }
      : null
  )
  const live = useCallback(async () => {
    if (!client) {
      return
    }
    const reader = { hostId, client }
    await Promise.all([
      readHostQueryLive(queryClient, giteaPrDetailsQuery, reader, target, detailsInput, {
        replace: true
      }).catch(() => undefined),
      readHostQueryLive(queryClient, giteaPrChecksQuery, reader, target, checksInput, {
        replace: true
      }).catch(() => undefined)
    ])
  }, [checksInput, client, detailsInput, hostId, queryClient, target])
  const refresh = useCallback(async () => {
    setRefreshing(true)
    try {
      await live()
    } finally {
      setRefreshing(false)
    }
  }, [live])
  const merge = useCallback(
    async (
      method: GiteaMergeMethod,
      reviewedHeadSha: string | null
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      if (!client) {
        return {
          ok: false,
          error: translate(
            'sourceControl.gitea.mergeFailed',
            'The pull request could not be merged.'
          )
        }
      }
      const outcome = await fetchMergeGiteaPr(client, worktreeId, {
        number,
        method,
        expectedHeadSha: reviewedHeadSha,
        submodulePath: normalizedSubmodule
      })
      if (!outcome.ok) {
        return { ok: false, error: outcome.error }
      }
      triggerSelection()
      await Promise.all([
        live(),
        queryClient.invalidateQueries({
          queryKey: ['orca', hostId, giteaPrListQuery.family, target]
        }),
        queryClient.invalidateQueries({
          queryKey: ['orca', hostId, prBranchReviewQuery.family, target]
        })
      ])
      return { ok: true }
    },
    [client, hostId, live, normalizedSubmodule, number, queryClient, target, worktreeId]
  )

  if (!details) {
    return (
      <GiteaPrDetailNotReady
        onBack={back}
        error={detailsQuery.isError ? detailsQuery.error : null}
        onRetry={() => void detailsQuery.refetch()}
      />
    )
  }

  return (
    <OptionPager
      fill
      pager={diffPager}
      main={
        <GiteaPrDetailMain
          details={details}
          checks={checks}
          checksLoading={checksQuery.isFetching && checks.length === 0}
          checksIncomplete={checksQuery.data?.incomplete ?? false}
          actionsUnavailable={checksQuery.data?.actionsUnavailable ?? false}
          viewedScope={viewedScope}
          segment={segment}
          filesMounted={filesMounted}
          refreshing={refreshing}
          bottomInset={insets.bottom}
          onBack={back}
          onSelectSegment={(value) => {
            triggerSelection()
            if (value === 'files') {
              setFilesMounted(true)
            }
            setSegment(value)
          }}
          onRefresh={() => void refresh()}
          onOpenDiff={openDiff}
          onMerge={merge}
        />
      }
      page={
        diffPager.page === 'diff' && diffFile ? (
          <GiteaPrDetailDiffPane
            hostId={hostId}
            client={client}
            worktreeId={worktreeId}
            submodulePath={normalizedSubmodule}
            filePath={diffFile}
            details={details}
            viewed={viewed}
            setViewed={setViewed}
            bottomInset={insets.bottom}
            onBack={closeDiff}
            onChangeFile={setDiffFile}
          />
        ) : null
      }
    />
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  container: { flex: 1, backgroundColor: colors.bgBase },
  containerGrouped: { backgroundColor: colors.groupedPage },
  segments: { marginHorizontal: spacing.lg, marginTop: spacing.sm },
  segmentsOnGrey: { backgroundColor: colors.sheetGroup },
  scroll: { flex: 1 },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.md },
  filesArea: { flex: 1, paddingHorizontal: spacing.sm },
  hidden: { display: 'none' }
}))
