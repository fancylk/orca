import { useMemo, useState } from 'react'
import { useHostQuery } from '../../../../query/host-query'
import { useWorkspaceExecutionHost } from '../../../../navigation/workspace-execution-host'
import type { RpcClient } from '../../../../transport/rpc/rpc-client-contract'
import {
  giteaPrDiffQuery,
  normalizeGiteaSubmoduleKey,
  type GiteaPrSidebarDetails
} from '../mobile-gitea-pr-queries'
import { GiteaPrDiffScreenBody } from './GiteaPrDiffScreen'

/**
 * One file of the PR read in place of the Overview; the file list's order decides Prev and Next,
 * so walking here is the same walk as opening rows there.
 */
export function GiteaPrDetailDiffPane({
  hostId,
  client,
  worktreeId,
  submodulePath,
  filePath,
  details,
  viewed,
  setViewed,
  bottomInset,
  onBack,
  onChangeFile
}: {
  hostId: string
  client: RpcClient | null
  worktreeId: string
  submodulePath?: string
  filePath: string
  details: GiteaPrSidebarDetails
  viewed: ReadonlySet<string>
  setViewed: (filePath: string, viewed: boolean) => void
  bottomInset: number
  onBack: () => void
  onChangeFile: (filePath: string) => void
}) {
  const exec = useWorkspaceExecutionHost() ?? 'local'
  const normalizedSubmodule = normalizeGiteaSubmoduleKey(submodulePath) || undefined
  const target = useMemo(() => ({ exec, worktree: worktreeId }), [exec, worktreeId])
  const host = useMemo(() => ({ hostId, client }), [client, hostId])
  const number = details.gitea.number
  const headSha = details.gitea.headSha ?? null
  const [expandedFor, setExpandedFor] = useState<string | null>(null)
  const expanded = expandedFor === filePath
  const input = useMemo(
    () => ({
      number,
      filePath,
      headSha,
      expand: expanded,
      ...(normalizedSubmodule ? { submodulePath: normalizedSubmodule } : {})
    }),
    [expanded, filePath, headSha, normalizedSubmodule, number]
  )
  const query = useHostQuery(giteaPrDiffQuery, host, target, input, {
    enabled: client !== null && number > 0
  })
  const files = details.files
  const index = files.findIndex((entry) => entry.path === filePath || entry.oldPath === filePath)
  const current = index !== -1 ? files[index] : undefined
  const prev = index > 0 ? files[index - 1] : undefined
  const next = index !== -1 ? files[index + 1] : undefined
  const viewedScope = headSha ? { hostId, repo: details.gitea.repo, number, headSha } : null
  return (
    <GiteaPrDiffScreenBody
      filePath={filePath}
      file={query.data?.file ?? null}
      files={files}
      filesIncomplete={details.filesIncomplete}
      viewedScope={viewedScope}
      currentIndex={index}
      loading={query.isFetching}
      error={query.error ? query.error.message : null}
      onRetry={() => void query.refetch()}
      onExpand={() => setExpandedFor(filePath)}
      viewed={current ? viewed.has(current.path) : false}
      onToggleViewed={() => current && setViewed(current.path, !viewed.has(current.path))}
      onMarkViewedAndNext={
        current && next
          ? () => {
              setViewed(current.path, true)
              onChangeFile(next.path)
            }
          : undefined
      }
      onSelectFile={onChangeFile}
      hasPrev={prev !== undefined}
      hasNext={next !== undefined}
      onPrev={() => prev && onChangeFile(prev.path)}
      onNext={() => next && onChangeFile(next.path)}
      onBack={onBack}
      url={current?.url ?? null}
      bottomInset={bottomInset}
    />
  )
}
