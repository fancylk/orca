import { translate } from '../../../i18n/mobile-i18n'
import type { UnvalidatedRpcRequestPort } from '../../../transport/rpc/unvalidated-rpc-request-port'
import { fetchMergeGiteaPr } from './mobile-gitea-pr-rpc'
import type { PrActionMutations } from './actions/pr-action-mutation-contract'

const refused = (message: string) => async (): Promise<{ ok: false; error: string }> => ({
  ok: false,
  error: message
})

/** Merging is the one write V1 offers for Gitea; every other action says so instead of failing silently. */
export function createGiteaPrActionMutations(
  client: UnvalidatedRpcRequestPort,
  worktreeId: string
): PrActionMutations {
  return {
    mergePR: (args) =>
      fetchMergeGiteaPr(client, worktreeId, {
        number: args.prNumber,
        method: args.method ?? null,
        expectedHeadSha: args.expectedHeadSha ?? null
      }),
    setPRAutoMerge: refused(
      translate(
        'pullRequest.giteaActions.autoMergeUnsupported',
        'Auto-merge is not available for Gitea pull requests.'
      )
    ),
    updatePRState: refused(
      translate(
        'pullRequest.giteaActions.stateUnsupported',
        'Closing or reopening a Gitea pull request is not available on the phone yet.'
      )
    ),
    markReadyForReview: refused(
      translate(
        'pullRequest.giteaActions.markReadyUnsupported',
        'Marking a Gitea pull request ready is not available on the phone yet.'
      )
    ),
    markDraft: refused(
      translate(
        'pullRequest.giteaActions.markDraftUnsupported',
        'Marking a Gitea pull request as draft is not available on the phone yet.'
      )
    ),
    requestReviewers: refused(
      translate(
        'pullRequest.giteaActions.reviewersUnsupported',
        'Requesting Gitea reviewers is not available on the phone yet.'
      )
    ),
    removeReviewers: refused(
      translate(
        'pullRequest.giteaActions.reviewersUnsupported',
        'Requesting Gitea reviewers is not available on the phone yet.'
      )
    ),
    rerunChecks: refused(
      translate(
        'pullRequest.giteaActions.rerunUnsupported',
        'Rerunning Gitea checks is not available on the phone yet.'
      )
    )
  }
}
