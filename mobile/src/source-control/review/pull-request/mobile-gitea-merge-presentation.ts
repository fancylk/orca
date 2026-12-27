import type { PRInfo } from '../../../../../src/shared/github/pull-requests/pull-request-types'
import type {
  GiteaMergeMethod,
  GiteaPrMergeSettings
} from '../../../../../src/shared/source-control/gitea/gitea-pr-types'
import {
  resolveGiteaPRMergeState,
  type GiteaPRMergeStateKind
} from '../../../../../src/shared/source-control/gitea/gitea-pr-merge-state'
import type { Translate } from '../../../i18n/mobile-i18n'
import type { PrMergePresentation } from './actions/pr-actions-state'

export function giteaMergeMethodLabel(method: GiteaMergeMethod, t: Translate): string {
  switch (method) {
    case 'squash':
      return t('pullRequest.prActionsState.methodSquash', 'Squash and merge')
    case 'rebase':
      return t('pullRequest.prActionsState.methodRebase', 'Rebase and merge')
    case 'rebase-merge':
      return t('pullRequest.gitea.mergeMethodRebaseMerge', 'Rebase and merge with a merge commit')
    case 'fast-forward-only':
      return t('pullRequest.gitea.mergeMethodFastForward', 'Fast-forward only')
    case 'merge':
      return t('pullRequest.prActionsState.methodMerge', 'Create merge commit')
  }
}

function giteaMergeStateCopy(
  kind: GiteaPRMergeStateKind,
  t: Translate
): { label: string; hint: string } {
  switch (kind) {
    case 'merged':
      return {
        label: t('pullRequest.prActionsState.mergedLabel', 'Merged'),
        hint: t('pullRequest.prActionsState.mergedHint', 'This pull request is already merged')
      }
    case 'closed':
      return {
        label: t('pullRequest.prActionsState.closedLabel', 'Closed'),
        hint: t('pullRequest.prActionsState.closedHint', 'This pull request is closed')
      }
    case 'draft':
      return {
        label: t('pullRequest.prActionsState.draftLabel', 'Draft'),
        hint: t('pullRequest.prActionsState.draftHint', 'This pull request is still a draft')
      }
    case 'conflicts':
      return {
        label: t('pullRequest.prActionsState.conflictsLabel', 'Conflicts'),
        hint: t(
          'pullRequest.gitea.mergeConflicting',
          'This pull request conflicts with its base branch.'
        )
      }
    case 'changes_requested':
      return {
        label: t('pullRequest.prActionsState.changesRequestedLabel', 'Changes requested'),
        hint: t(
          'pullRequest.giteaMergeState.changesRequestedHint',
          'A reviewer requested changes on this pull request.'
        )
      }
    case 'review_required':
      return {
        label: t('pullRequest.prActionsState.reviewRequiredLabel', 'Approval required'),
        hint: t(
          'pullRequest.giteaMergeState.reviewRequiredHint',
          'Review approval is required before this pull request can merge.'
        )
      }
    case 'checking':
      return {
        label: t('pullRequest.prActionsState.checkingLabel', 'Checking'),
        hint: t(
          'pullRequest.gitea.mergeChecking',
          'Gitea is still checking whether this can be merged.'
        )
      }
    case 'mergeable_checks_failed':
      return {
        label: t('pullRequest.prActionsState.mergeableChecksFailedLabel', 'Checks failed'),
        hint: t(
          'pullRequest.giteaMergeState.mergeableChecksFailedHint',
          'Gitea says this pull request can merge, but some checks failed.'
        )
      }
    case 'mergeable_checks_pending':
      return {
        label: t('pullRequest.prActionsState.mergeableChecksPendingLabel', 'Checks pending'),
        hint: t(
          'pullRequest.giteaMergeState.mergeableChecksPendingHint',
          'Gitea says this pull request can merge, but checks are still running.'
        )
      }
    case 'mergeable':
      return {
        label: t('pullRequest.prActionsState.mergeableLabel', 'Able to merge'),
        hint: t(
          'pullRequest.giteaMergeState.mergeableHint',
          'Gitea says this pull request can merge.'
        )
      }
  }
}

export function resolveGiteaDefaultMergeMethod(
  settings: GiteaPrMergeSettings | null | undefined,
  fallback: GiteaMergeMethod = 'merge'
): GiteaMergeMethod {
  if (!settings) {
    return fallback
  }
  if (settings.allowed.length === 0 || settings.allowed.includes(settings.default)) {
    return settings.default
  }
  return settings.allowed[0] ?? fallback
}

export function presentGiteaMerge(
  pr: PRInfo,
  defaultMethod: GiteaMergeMethod,
  t: Translate,
  settings?: GiteaPrMergeSettings | null
): PrMergePresentation {
  const decision = resolveGiteaPRMergeState({
    state: pr.state,
    status: pr.checksStatus,
    mergeable: pr.mergeable,
    reviewDecision: pr.reviewDecision
  })
  const copy = giteaMergeStateCopy(decision.kind, t)
  const resolvedMethod = resolveGiteaDefaultMergeMethod(settings, defaultMethod)
  const showHint =
    !decision.directMergeAvailable ||
    decision.kind === 'mergeable_checks_failed' ||
    decision.kind === 'mergeable_checks_pending'
  return {
    enabled: decision.directMergeAvailable,
    label: decision.directMergeAvailable ? giteaMergeMethodLabel(resolvedMethod, t) : copy.label,
    hint: showHint ? copy.hint : null,
    confirmMessage: t(
      'pullRequest.prActionsState.mergeConfirmMessage',
      'This will merge #{{number}} into its base branch.',
      { number: pr.number }
    ),
    showAutoMerge: false
  }
}
