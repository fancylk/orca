import { translate } from '../../../i18n/mobile-i18n'
import type { UnvalidatedRpcRequestPort } from '../../../transport/rpc/unvalidated-rpc-request-port'
import { fetchMergeGiteaPr } from './mobile-gitea-pr-rpc'
import type { PrActionMutations } from './actions/pr-action-mutation-contract'

/**
 * Merging is the one write V1 offers for Gitea; every other action says so instead of failing silently.
 * Each refusal reads its language when the action runs, never while the tab builds its handlers.
 */
export function createGiteaPrActionMutations(
  client: UnvalidatedRpcRequestPort,
  worktreeId: string,
  submodulePath?: string | null
): PrActionMutations {
  return {
    mergePR: (args) =>
      fetchMergeGiteaPr(client, worktreeId, {
        number: args.prNumber,
        method: args.method ?? null,
        expectedHeadSha: args.expectedHeadSha ?? null,
        submodulePath: submodulePath ?? null
      }),
    setPRAutoMerge: async () => ({
      ok: false,
      error: translate(
        'pullRequest.giteaActions.autoMergeUnsupported',
        'Auto-merge is not available for Gitea pull requests.'
      )
    }),
    updatePRState: async () => ({
      ok: false,
      error: translate(
        'pullRequest.giteaActions.stateUnsupported',
        'Closing or reopening a Gitea pull request is not available on the phone yet.'
      )
    }),
    markReadyForReview: async () => ({
      ok: false,
      error: translate(
        'pullRequest.giteaActions.markReadyUnsupported',
        'Marking a Gitea pull request ready is not available on the phone yet.'
      )
    }),
    markDraft: async () => ({
      ok: false,
      error: translate(
        'pullRequest.giteaActions.markDraftUnsupported',
        'Marking a Gitea pull request as draft is not available on the phone yet.'
      )
    }),
    requestReviewers: async () => ({
      ok: false,
      error: translate(
        'pullRequest.giteaActions.reviewersUnsupported',
        'Requesting Gitea reviewers is not available on the phone yet.'
      )
    }),
    removeReviewers: async () => ({
      ok: false,
      error: translate(
        'pullRequest.giteaActions.reviewersUnsupported',
        'Requesting Gitea reviewers is not available on the phone yet.'
      )
    }),
    rerunChecks: async () => ({
      ok: false,
      error: translate(
        'pullRequest.giteaActions.rerunUnsupported',
        'Rerunning Gitea checks is not available on the phone yet.'
      )
    })
  }
}
