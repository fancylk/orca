import { useEffect, useMemo, useState } from 'react'
import { FlatList, Pressable, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { ChevronLeft, RefreshCw } from 'lucide-react-native'
import type {
  GiteaPrListState,
  GiteaPrSummary
} from '../../../../../../src/shared/source-control/gitea/gitea-pr-types'
import { useHostClient } from '../../../../transport/connection/host-client-hooks'
import { useWorkspaceRouteHandoff } from '../../../../navigation/workspace-route-handoff'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { useMobileColors, useMobileColorScheme } from '../../../../theme/use-mobile-color-scheme'
import { pressedStyle, radii, spacing, type } from '../../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../../theme/themed-styles'
import { NavBar } from '../../../../components/nav-bar/NavBar'
import { NavBarButton } from '../../../../components/nav-bar/NavBarButton'
import { MobileSearchField } from '../../../../components/controls/MobileSearchField'
import { MobileSegmentedControl } from '../../../../components/controls/MobileSegmentedControl'
import {
  MobileLoadErrorState,
  MobileStateView
} from '../../../../components/feedback/MobileStateView'
import { MiddleEllipsisText } from '../../../../components/text/MiddleEllipsisText'
import { triggerSelection } from '../../../../platform/haptics/haptics'
import { useNow } from '../../../../hooks/use-now'
import { prStateBadge } from '../checks/pr-checks-presentation'
import { statusColor } from '../../status/pr-sidebar-status-color'
import { PrStateIcon } from '../../status/PrStateIcon'
import { commentRelativeTime } from '../comments/pr-comment-relative-time'
import { giteaPrListItemKey } from '../mobile-pr-sidebar-presentation'
import { resolveGiteaLabelColors } from './gitea-label-color'
import { useGiteaPrList } from './use-gitea-pr-list'

const SEARCH_DEBOUNCE_MS = 250

/** Every pull request of the workspace's repository, filtered and searched, each opening its own detail. */
export function GiteaPrListScreen({
  hostId,
  worktreeId,
  submodulePath,
  title
}: {
  hostId: string
  worktreeId: string
  submodulePath?: string
  /** The workspace's label, until a page names the repository. */
  title?: string
}) {
  const styles = useThemedStyles(stylesSheet)
  const t = useMobileTranslation()
  const router = useWorkspaceRouteHandoff()
  const now = useNow(60_000)
  const { client } = useHostClient(hostId)
  const [state, setState] = useState<Exclude<GiteaPrListState, 'all'>>('open')
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [search])
  const list = useGiteaPrList({ hostId, client, worktreeId, submodulePath, state, query })
  const back = useMemo(() => () => router.back(), [router])
  const repoLabel = list.items[0]?.repo
  const openDetail = (pr: GiteaPrSummary) => {
    triggerSelection()
    router.push({
      pathname: '/h/[hostId]/pr/detail',
      params: {
        hostId,
        worktreeId,
        number: String(pr.number),
        ...(submodulePath ? { submodulePath } : {})
      }
    })
  }
  const header = (
    <View style={styles.toolbar}>
      <MobileSegmentedControl
        segments={[
          { value: 'open', label: t('pullRequest.gitea.filterOpen', 'Open') },
          { value: 'merged', label: t('pullRequest.gitea.filterMerged', 'Merged') },
          { value: 'closed', label: t('pullRequest.gitea.filterClosed', 'Closed') }
        ]}
        selected={state}
        onSelect={(value) => {
          triggerSelection()
          setState(value)
        }}
        fill
      />
      <MobileSearchField
        value={search}
        onChangeText={setSearch}
        placeholder={t('pullRequest.gitea.searchPullRequests', 'Search pull requests')}
        accessibilityLabel={t('pullRequest.gitea.searchPullRequests', 'Search pull requests')}
      />
    </View>
  )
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
          title={t('pullRequest.gitea.listTitle', 'Pull requests')}
          subtitle={repoLabel ? `${repoLabel.owner}/${repoLabel.repo}` : title}
          trailing={
            <NavBarButton
              icon={RefreshCw}
              onPress={() => void list.refresh()}
              busy={list.refreshing}
              accessibilityLabel={t('pullRequest.menu.refresh', 'Refresh')}
            />
          }
        />
      </SafeAreaView>
      {list.notGitea ? (
        <MobileStateView
          title={t(
            'pullRequest.gitea.notAGiteaRepo',
            'This workspace is not connected to a Gitea repository'
          )}
          message={t(
            'pullRequest.prViewPanel.supportedRemoteRequired',
            'This tab needs a GitHub, GitLab or Gitea remote to show review details. For other supported hosts, create a review from Changes and open it in your browser.'
          )}
        />
      ) : (
        <FlatList
          data={list.items}
          keyExtractor={giteaPrListItemKey}
          ListHeaderComponent={header}
          ListEmptyComponent={
            list.loading ? (
              <MobileStateView
                loading
                title={t('pullRequest.gitea.loadingList', 'Loading pull requests…')}
              />
            ) : list.error ? (
              <MobileLoadErrorState error={list.error} onRetry={list.retry} />
            ) : (
              <MobileStateView
                title={
                  query
                    ? t('pullRequest.gitea.noMatches', 'No pull requests match')
                    : t('pullRequest.gitea.emptyList', 'No pull requests here yet')
                }
              />
            )
          }
          ListFooterComponent={
            list.hasMore ? (
              <Pressable
                style={({ pressed }) => [styles.loadMore, pressed && pressedStyle]}
                onPress={list.loadMore}
                accessibilityRole="button"
                accessibilityLabel={t('pullRequest.gitea.loadMore', 'Load more')}
              >
                <Text style={styles.loadMoreText}>
                  {list.refreshing
                    ? t('pullRequest.gitea.loading', 'Loading…')
                    : t('pullRequest.gitea.loadMore', 'Load more')}
                </Text>
              </Pressable>
            ) : undefined
          }
          contentContainerStyle={styles.content}
          renderItem={({ item }) => (
            <GiteaPrListItemRow item={item} now={now} onPress={() => openDetail(item)} />
          )}
          showsVerticalScrollIndicator={false}
          onEndReached={() => list.loadMore()}
          onEndReachedThreshold={2}
          refreshing={list.refreshing}
          onRefresh={() => void list.refresh()}
        />
      )}
    </View>
  )
}

function GiteaPrListItemRow({
  item,
  now,
  onPress
}: {
  item: GiteaPrSummary
  now: number
  onPress: () => void
}) {
  const styles = useThemedStyles(stylesSheet)
  const scheme = useMobileColorScheme()
  const t = useMobileTranslation()
  return (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && pressedStyle]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`#${item.number} ${item.title}`}
    >
      <View style={styles.rowTop}>
        <PrStateBadge pr={item} />
        <Text style={styles.number}>#{item.number}</Text>
        <Text style={styles.meta} numberOfLines={1}>
          {item.author ?? ''}
          {item.updatedAt
            ? ` · ${t('pullRequest.tab.updated', 'updated {{time}}', {
                time: commentRelativeTime(item.updatedAt, now, t)
              })}`
            : ''}
        </Text>
        {/* Gitea's list endpoint sends no additions or deletions, so a zero pair there is
            unknown, not an empty diff; the detail read carries the real counts. */}
        {item.additions + item.deletions > 0 ? (
          <Text style={styles.stats}>
            <Text style={styles.additions}>+{item.additions}</Text>
            <Text style={styles.deletions}> −{item.deletions}</Text>
          </Text>
        ) : null}
      </View>
      <Text style={styles.title} numberOfLines={2}>
        {item.title}
      </Text>
      <MiddleEllipsisText
        style={styles.refs}
        text={`${item.headLabel ?? item.headRef} → ${item.baseRef}`}
      />
      {item.labels.length > 0 ? (
        <View style={styles.labels}>
          {item.labels.slice(0, 4).map((label) => {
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
    </Pressable>
  )
}

function PrStateBadge({ pr }: { pr: GiteaPrSummary }) {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const badge = prStateBadge(pr.state, t)
  const color = statusColor(badge.token, colors)
  return (
    <View style={[styles.badge, { borderColor: color }]}>
      <PrStateIcon state={pr.state} size={12} color={color} strokeWidth={2.2} />
      <Text style={[styles.badgeText, { color }]}>{badge.label}</Text>
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  container: { flex: 1, backgroundColor: colors.bgBase },
  content: { paddingHorizontal: spacing.md, paddingBottom: spacing.lg },
  toolbar: { gap: spacing.sm, paddingTop: spacing.sm, paddingBottom: spacing.sm },
  row: {
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.control,
    backgroundColor: colors.bgRaised,
    marginBottom: spacing.xs
  },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexShrink: 1 },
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
  number: { ...type.footnote, fontWeight: '600', color: colors.textPrimary },
  meta: { ...type.meta, color: colors.textSecondary, flex: 1, flexShrink: 1 },
  stats: { ...type.footnote, color: colors.textSecondary, fontVariant: ['tabular-nums'] },
  additions: { color: colors.gitDecorationAdded },
  deletions: { color: colors.gitDecorationDeleted },
  title: { ...type.rowTitle, fontWeight: '500', color: colors.textPrimary },
  refs: { ...type.meta, color: colors.textMuted },
  labels: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xxs },
  label: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 1,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.bgRaised
  },
  labelText: { ...type.badge, color: colors.textPrimary },
  loadMore: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.control,
    backgroundColor: colors.bgRaised,
    marginTop: spacing.sm
  },
  loadMoreText: { ...type.buttonCompact, color: colors.textPrimary }
}))
