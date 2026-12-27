import type {
  GiteaMergeMethod,
  GiteaPrChecks,
  GiteaPrDetails,
  GiteaPrDiff,
  GiteaPrFiles,
  GiteaPrListPage,
  GiteaPrListState
} from '../../../../../src/shared/source-control/gitea/gitea-pr-types'
import { translate } from '../../../i18n/mobile-i18n'
import { bindDeferredRpcOperation, defineRpcOperation } from '../../../transport/rpc/rpc-operation'
import { rpcResultVariant } from '../../../transport/rpc/rpc-operation-result-reader'
import { refusedRpcMessageOrFallback } from '../../../transport/rpc/rpc-refusal-message'
import type { RpcResponse } from '../../../transport/rpc/rpc-wire-types'
import type { UnvalidatedRpcRequestPort } from '../../../transport/rpc/unvalidated-rpc-request-port'
import { mobileRepoSelectorFromWorktreeId } from '../creation/mobile-hosted-review-service'
import type { GitHubPrMutationOutcome } from '../github-operations/github-pr-mutation-outcome'
import type { GitHubPrReadOutcome } from '../github-operations/github-pr-rpc'
import {
  giteaMergePrResultSchema,
  giteaPrChecksSchema,
  giteaPrDetailsSchema,
  giteaPrDiffSchema,
  giteaPrFilesSchema,
  giteaPrListPageSchema
} from './mobile-gitea-pr-schemas'

// Every read returns null when the workspace's remote is not a Gitea one; the phone shows that as "not a Gitea repository".
const giteaPrListRead = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'gitea.pr-list',
    method: 'gitea.listPRs',
    acceptance: 'require-result-or-throw-message',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('gitea-pr-list', giteaPrListPageSchema.nullable())
  })
)

const giteaPrDetailsRead = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'gitea.pr-details',
    method: 'gitea.prDetails',
    acceptance: 'require-result-or-throw-message',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('gitea-pr-details', giteaPrDetailsSchema)
  })
)

const giteaPrChecksRead = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'gitea.pr-checks',
    method: 'gitea.prChecks',
    acceptance: 'require-result-or-throw-message',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('gitea-pr-checks', giteaPrChecksSchema.nullable())
  })
)

const giteaPrFilesRead = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'gitea.pr-files',
    method: 'gitea.prFiles',
    acceptance: 'require-result-or-throw-message',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('gitea-pr-files', giteaPrFilesSchema.nullable())
  })
)

const giteaPrDiffRead = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'gitea.pr-diff',
    method: 'gitea.prDiff',
    acceptance: 'require-result-or-throw-message',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('gitea-pr-diff', giteaPrDiffSchema.nullable())
  })
)

const giteaMergePrWrite = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'gitea.pr-merge',
    method: 'gitea.mergePR',
    acceptance: 'require-result-or-throw-message',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('gitea-pr-merge', giteaMergePrResultSchema)
  })
)

async function settle<Value>(
  method: string,
  interpret: (reply: RpcResponse) => Value,
  send: () => Promise<RpcResponse>
): Promise<GitHubPrReadOutcome<Value>> {
  const fallback = translate('session.githubPrRpc.requestFailed', 'Request failed: {{method}}', {
    method
  })
  let reply: RpcResponse
  try {
    reply = await send()
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : fallback }
  }
  try {
    return { ok: true, result: interpret(reply) }
  } catch (error) {
    return {
      ok: false,
      error: !reply.ok
        ? refusedRpcMessageOrFallback(error, fallback)
        : error instanceof Error
          ? error.message
          : fallback
    }
  }
}

function requestFailed(method: string, error: unknown): GitHubPrMutationOutcome {
  const fallback = translate('session.githubPrRpc.requestFailed', 'Request failed: {{method}}', {
    method
  })
  return { ok: false, error: error instanceof Error ? error.message : fallback }
}

export type FetchGiteaPrListArgs = {
  state?: GiteaPrListState
  page?: number
  perPage?: number
  query?: string | null
  /** A user's Refresh or Retry; may start the host's stopped WSL distro. */
  wakeWslDistro?: boolean
}

export function fetchGiteaPrList(
  client: UnvalidatedRpcRequestPort,
  worktreeId: string,
  args: FetchGiteaPrListArgs = {}
): Promise<GitHubPrReadOutcome<GiteaPrListPage | null>> {
  return settle(giteaPrListRead.operation.method, giteaPrListRead.interpret, () =>
    giteaPrListRead.request(client, {
      repo: mobileRepoSelectorFromWorktreeId(worktreeId),
      ...(args.state ? { state: args.state } : {}),
      ...(args.page ? { page: args.page } : {}),
      ...(args.perPage ? { perPage: args.perPage } : {}),
      ...(args.query ? { query: args.query } : {}),
      ...(args.wakeWslDistro ? { wakeWslDistro: true } : {})
    })
  )
}

export function fetchGiteaPrDetails(
  client: UnvalidatedRpcRequestPort,
  worktreeId: string,
  args: { number: number; wakeWslDistro?: boolean }
): Promise<GitHubPrReadOutcome<GiteaPrDetails | null>> {
  return settle(giteaPrDetailsRead.operation.method, giteaPrDetailsRead.interpret, () =>
    giteaPrDetailsRead.request(client, {
      repo: mobileRepoSelectorFromWorktreeId(worktreeId),
      number: args.number,
      ...(args.wakeWslDistro ? { wakeWslDistro: true } : {})
    })
  )
}

export function fetchGiteaPrChecks(
  client: UnvalidatedRpcRequestPort,
  worktreeId: string,
  args: { number: number; headSha?: string | null; wakeWslDistro?: boolean }
): Promise<GitHubPrReadOutcome<GiteaPrChecks | null>> {
  return settle(giteaPrChecksRead.operation.method, giteaPrChecksRead.interpret, () =>
    giteaPrChecksRead.request(client, {
      repo: mobileRepoSelectorFromWorktreeId(worktreeId),
      number: args.number,
      ...(args.headSha ? { headSha: args.headSha } : {}),
      ...(args.wakeWslDistro ? { wakeWslDistro: true } : {})
    })
  )
}

export function fetchGiteaPrFiles(
  client: UnvalidatedRpcRequestPort,
  worktreeId: string,
  args: { number: number; headSha?: string | null; wakeWslDistro?: boolean }
): Promise<GitHubPrReadOutcome<GiteaPrFiles | null>> {
  return settle(giteaPrFilesRead.operation.method, giteaPrFilesRead.interpret, () =>
    giteaPrFilesRead.request(client, {
      repo: mobileRepoSelectorFromWorktreeId(worktreeId),
      number: args.number,
      ...(args.headSha ? { headSha: args.headSha } : {}),
      ...(args.wakeWslDistro ? { wakeWslDistro: true } : {})
    })
  )
}

export function fetchGiteaPrDiff(
  client: UnvalidatedRpcRequestPort,
  worktreeId: string,
  args: {
    number: number
    filePath?: string | null
    expand?: boolean
    headSha?: string | null
    wakeWslDistro?: boolean
  }
): Promise<GitHubPrReadOutcome<GiteaPrDiff | null>> {
  return settle(giteaPrDiffRead.operation.method, giteaPrDiffRead.interpret, () =>
    giteaPrDiffRead.request(client, {
      repo: mobileRepoSelectorFromWorktreeId(worktreeId),
      number: args.number,
      ...(args.filePath ? { filePath: args.filePath } : {}),
      ...(args.expand ? { expand: true } : {}),
      ...(args.headSha ? { headSha: args.headSha } : {}),
      ...(args.wakeWslDistro ? { wakeWslDistro: true } : {})
    })
  )
}

/** The merge answer as the shared actions engine reads it; the host's own reason survives a refusal. */
export async function fetchMergeGiteaPr(
  client: UnvalidatedRpcRequestPort,
  worktreeId: string,
  args: {
    number: number
    method?: GiteaMergeMethod | null
    expectedHeadSha?: string | null
    title?: string | null
    message?: string | null
  }
): Promise<GitHubPrMutationOutcome> {
  let reply: RpcResponse
  try {
    reply = await giteaMergePrWrite.request(client, {
      repo: mobileRepoSelectorFromWorktreeId(worktreeId),
      number: args.number,
      ...(args.method ? { method: args.method } : {}),
      ...(args.expectedHeadSha
        ? { expectedHeadSha: args.expectedHeadSha }
        : { expectedHeadSha: null }),
      ...(args.title ? { title: args.title } : {}),
      ...(args.message ? { message: args.message } : {})
    })
  } catch (error) {
    return requestFailed(giteaMergePrWrite.operation.method, error)
  }
  try {
    const result = giteaMergePrWrite.interpret(reply)
    return result.ok ? { ok: true } : { ok: false, error: result.error }
  } catch (error) {
    const fallback = translate('session.githubPrRpc.requestFailed', 'Request failed: {{method}}', {
      method: giteaMergePrWrite.operation.method
    })
    return {
      ok: false,
      error: !reply.ok
        ? refusedRpcMessageOrFallback(error, fallback)
        : error instanceof Error
          ? error.message
          : fallback
    }
  }
}
