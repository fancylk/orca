import { useCallback, useMemo, useState } from 'react'
import { ScrollView, View } from 'react-native'
import { useRouter } from 'expo-router'
import { ChevronLeft, ExternalLink } from 'lucide-react-native'
import { useQueryClient } from '@tanstack/react-query'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import type { PRCheckDetail } from '../../../../../../src/shared/github/checks/check-types'
import type { GiteaMergeMethod } from '../../../../../../src/shared/source-control/gitea/gitea-pr-types'
import { useHostClient } from '../../../../transport/connection/host-client-hooks'
import { useHostQuery, readHostQueryLive } from '../../../../query/host-query'
import { useWorkspaceExecutionHost } from '../../../../navigation/workspace-execution-host'
import { useBackClaim } from '../../../../navigation/use-back-claim'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { translate } from '../../../../i18n/mobile-i18n'
import { spacing } from '../../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../../theme/themed-styles'
import { NavBar } from '../../../../components/nav-bar/NavBar'
import { NavBarButton } from '../../../../components/nav-bar/NavBarButton'
import { MobileSegmentedControl } from '../../../../components/controls/MobileSegmentedControl'
import { GiteaPrDetailNotReady } from './GiteaPrDetailNotReady'
import { openExternalLink } from '../../../../platform/external-links/external-link'
import { triggerSelection } from '../../../../platform/haptics/haptics'
import { giteaChecksToPrChecks, giteaDetailsToPrInfo } from '../mobile-gitea-pr-adapter'
import {
  giteaPrChecksQuery,
  giteaPrDetailsQuery,
  normalizeGiteaSubmoduleKey
} from '../mobile-gitea-pr-queries'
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

const NO_DETAILS = { number: 0, headSha: null, submodulePath: '' }

/** A pull request read in full: header, checks, labels and description, then its files and diffs. */
export function GiteaPrDetailScreen({ hostId, worktreeId, submodulePath, number }: Props) {
  const styles = useThemedStyles(stylesSheet)
  const t = useMobileTranslation()
  const router = useRouter()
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
  const checksQuery = useHostQuery(giteaPrChecksQuery, host, target, checksInput ?? NO_DETAILS, {
    enabled: connected && details !== undefined
  })
  const [segment, setSegment] = useState<Segment>('overview')
  const [diffFile, setDiffFile] = useState<string | null>(null)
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
  const back = useCallback(() => {
    if (diffFile !== null) {
      setDiffFile(null)
    } else {
      router.back()
    }
  }, [diffFile, router])
  // The stack pops by itself; only the diff shown in place of the overview needs Back to answer to.
  useBackClaim(
    diffFile === null
      ? null
      : () => {
          setDiffFile(null)
          return true
        }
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
      await live()
      return { ok: true }
    },
    [client, live, normalizedSubmodule, number, worktreeId]
  )

  if (diffFile && details) {
    return (
      <View style={styles.container}>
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
          onBack={() => setDiffFile(null)}
          onChangeFile={setDiffFile}
        />
      </View>
    )
  }

  if (!details) {
    return (
      <GiteaPrDetailNotReady
        onBack={back}
        error={detailsQuery.isError ? detailsQuery.error : null}
        onRetry={() => void detailsQuery.refetch()}
      />
    )
  }
  const { gitea, files } = details
  const pr = giteaDetailsToPrInfo(gitea)
  const open = pr.state === 'open'
  const conflicting = pr.mergeable === 'CONFLICTING'
  return (
    <View style={styles.container}>
      <SafeAreaView edges={['top']}>
        <NavBar
          leading={
            <NavBarButton
              icon={ChevronLeft}
              onPress={back}
              accessibilityLabel={t('common.back', 'Back')}
            />
          }
          title={`#${gitea.number}`}
          subtitle={`${gitea.repo.owner}/${gitea.repo.repo}`}
          trailing={
            <NavBarButton
              icon={ExternalLink}
              onPress={() => gitea.url && openExternalLink(gitea.url)}
              accessibilityLabel={t('pullRequest.gitea.openInBrowser', 'Open in browser')}
            />
          }
        />
      </SafeAreaView>
      <MobileSegmentedControl
        segments={[
          { value: 'overview', label: t('pullRequest.gitea.overviewTab', 'Overview') },
          { value: 'files', label: t('pullRequest.gitea.filesTab', 'Files') }
        ]}
        selected={segment}
        onSelect={(value) => {
          triggerSelection()
          setSegment(value)
        }}
        fill
        style={styles.segments}
      />
      {segment === 'files' ? (
        <View style={styles.filesArea}>
          <GiteaPrFilesList
            files={files}
            incomplete={details.filesIncomplete}
            viewedScope={viewedScope}
            onOpenFile={(file) => setDiffFile(file.path)}
            contentBottomPadding={Math.max(insets.bottom, spacing.lg) + 96}
          />
        </View>
      ) : (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.content,
            { paddingBottom: Math.max(insets.bottom, spacing.lg) + 96 }
          ]}
          showsVerticalScrollIndicator={false}
        >
          <GiteaPrOverview
            details={details}
            checks={checks}
            checksLoading={checksQuery.isFetching && checks.length === 0}
            checksIncomplete={checksQuery.data?.incomplete ?? false}
            actionsUnavailable={checksQuery.data?.actionsUnavailable ?? false}
          />
        </ScrollView>
      )}
      <GiteaPrDetailFooter
        gitea={gitea}
        open={open}
        conflicting={conflicting}
        headSha={headSha}
        bottomInset={insets.bottom}
        onMerge={merge}
      />
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  container: { flex: 1, backgroundColor: colors.bgBase },
  segments: { marginHorizontal: spacing.lg, marginTop: spacing.sm },
  scroll: { flex: 1 },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.md },
  filesArea: { flex: 1, paddingHorizontal: spacing.sm }
}))
