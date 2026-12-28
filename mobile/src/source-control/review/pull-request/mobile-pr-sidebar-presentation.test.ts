// Guards Gitea submodule scope forwarding, query/list key collision isolation, legacy fallback, and merge/gate invariants.
import { describe, expect, it, vi } from 'vitest'
import type { PRCheckDetail } from '../../../../../src/shared/github/checks/check-types'
import type { PRInfo } from '../../../../../src/shared/github/pull-requests/pull-request-types'
import type {
  GiteaPrReviewSummary,
  GiteaWorkspaceRepo
} from '../../../../../src/shared/source-control/gitea/gitea-pr-types'
import { hostQueryKey } from '../../../query/host-query-key'
import type { Translate } from '../../../i18n/mobile-i18n'
import type { UnvalidatedRpcRequestPort } from '../../../transport/rpc/unvalidated-rpc-request-port'
import { buildNextStepReviewInput } from '../../panel/mobile-source-control-next-step'
import { prActionsIdentity } from './actions/pr-action-mutation-contract'
import { presentPrMerge } from './actions/pr-actions-state'
import {
  canFetchGitHubPrCheckDetails,
  canRerunPrChecks,
  prCheckExternalOpenLabel
} from './checks/pr-checks-presentation'
import { contrastRatio, resolveGiteaLabelColors } from './gitea/gitea-label-color'
import { createGiteaPrActionMutations } from './mobile-gitea-pr-mutations'
import {
  canLinkExistingPr,
  giteaPrListItemKey,
  giteaShortSha,
  isLegacyGiteaMethodNotFoundError,
  nextDockPrSidebarScreenOnBack,
  resolveDiffReviewPrSidebarProvider,
  selectableGiteaWorkspaceRepos,
  shouldShowGiteaAllPullRequestsEntry,
  shouldShowGiteaRepoSwitcher,
  type PrSidebarRenderBranch
} from './mobile-pr-sidebar-presentation'
import { buildPrGateRows } from './overview/pr-tab-gates'

describe('shouldShowGiteaAllPullRequestsEntry', () => {
  it.each<PrSidebarRenderBranch>(['ready', 'none', 'error', 'blocked'])(
    'shows the All pull requests entry for Gitea when branch state is %s',
    (branch) => {
      expect(shouldShowGiteaAllPullRequestsEntry({ provider: 'gitea', branch })).toBe(true)
    }
  )

  it('shows the entry for Gitea when actions are blocked', () => {
    expect(
      shouldShowGiteaAllPullRequestsEntry({
        provider: 'gitea',
        branch: 'ready',
        actionsBlocked: true
      })
    ).toBe(true)
    expect(
      shouldShowGiteaAllPullRequestsEntry({
        provider: 'gitea',
        branch: 'loading',
        actionsBlocked: true
      })
    ).toBe(true)
  })

  it.each<PrSidebarRenderBranch>(['loading', 'hidden'])(
    'hides the entry for Gitea when branch state is %s and actions are not blocked',
    (branch) => {
      expect(shouldShowGiteaAllPullRequestsEntry({ provider: 'gitea', branch })).toBe(false)
    }
  )

  it.each<PrSidebarRenderBranch>(['ready', 'none', 'error', 'blocked', 'loading', 'hidden'])(
    'never shows the Gitea entry for other providers in state %s',
    (branch) => {
      expect(shouldShowGiteaAllPullRequestsEntry({ provider: 'github', branch })).toBe(false)
      expect(shouldShowGiteaAllPullRequestsEntry({ provider: 'gitlab', branch })).toBe(false)
    }
  )
})

function makeRepo(overrides: Partial<GiteaWorkspaceRepo>): GiteaWorkspaceRepo {
  return {
    submodulePath: null,
    displayName: 'app',
    initialized: true,
    provider: 'gitea',
    giteaRepo: { host: 'gitea.example', owner: 'team', repo: 'app' },
    branch: 'main',
    detached: false,
    headSha: 'abcdef1234567890',
    authMatched: true,
    ...overrides
  }
}

describe('Gitea multi-repo presentation helpers', () => {
  it('shows the repo switcher only when 2+ initialized Gitea repos exist', () => {
    const root = makeRepo({})
    const other = makeRepo({ submodulePath: 'vendor/gh', provider: 'other', giteaRepo: null })
    const uninit = makeRepo({ submodulePath: 'vendor/empty', initialized: false, provider: 'none' })
    const sub = makeRepo({ submodulePath: 'packages/core', displayName: 'core' })

    expect(shouldShowGiteaRepoSwitcher([])).toBe(false)
    expect(shouldShowGiteaRepoSwitcher([root, other, uninit])).toBe(false)
    expect(selectableGiteaWorkspaceRepos([root, other, uninit, sub])).toHaveLength(2)
    expect(shouldShowGiteaRepoSwitcher([root, other, uninit, sub])).toBe(true)
  })

  it('detects legacy desktop method-not-found errors for silent fallback', () => {
    expect(isLegacyGiteaMethodNotFoundError(new Error('Unknown method: gitea.listRepos'))).toBe(
      true
    )
    expect(isLegacyGiteaMethodNotFoundError(new Error('Method not found'))).toBe(true)
    expect(isLegacyGiteaMethodNotFoundError(new Error('Network timeout'))).toBe(false)
  })

  it('keys list items by host/owner/repo#number so same PR numbers never collide', () => {
    const a = giteaPrListItemKey({
      number: 12,
      repo: { host: 'gitea.example', owner: 'team', repo: 'app' }
    })
    const b = giteaPrListItemKey({
      number: 12,
      repo: { host: 'gitea.example', owner: 'team', repo: 'core' }
    })
    expect(a).toBe('gitea.example/team/app#12')
    expect(b).toBe('gitea.example/team/core#12')
    expect(a).not.toBe(b)
  })

  it('formats short SHAs and isolates query keys by submodulePath', () => {
    expect(giteaShortSha('1234567890abcdef')).toBe('1234567')
    expect(giteaShortSha(null)).toBeNull()

    const target = { exec: 'local' as const, worktree: 'wt-1' }
    const rootKey = hostQueryKey('h1', 'gitea.prList', target, {
      state: 'open',
      page: 1,
      query: ''
    })
    const subKey = hostQueryKey('h1', 'gitea.prList', target, {
      state: 'open',
      page: 1,
      query: '',
      submodulePath: 'packages/core'
    })
    expect(rootKey).not.toEqual(subKey)
  })
})

const testT: Translate = (_key, fallback, options) => {
  const template = typeof fallback === 'string' ? fallback : _key
  if (!options) {
    return template
  }
  return template.replace(/\{\{(\w+)\}\}/g, (_match, name: string) =>
    options[name] !== undefined ? String(options[name]) : ''
  )
}

function makePr(overrides: Partial<PRInfo> = {}): PRInfo {
  return {
    number: 42,
    title: 'Add submodule support',
    state: 'open',
    url: 'https://gitea.example/team/app/pulls/42',
    checksStatus: 'success',
    updatedAt: '2026-01-01T00:00:00Z',
    mergeable: 'MERGEABLE',
    baseRefName: 'main',
    headRefName: 'feat/sub',
    ...overrides
  }
}

describe('Gitea parity fixes (P0-1, P0-2, P1-4, P2-5)', () => {
  it('forwards submodulePath when merging a Gitea submodule PR and scopes action identity', async () => {
    const sendRequest = vi.fn().mockResolvedValue({
      ok: true,
      result: { ok: true, merged: true, url: 'https://gitea.example/team/core/pulls/12' }
    })
    const client: UnvalidatedRpcRequestPort = { sendRequest }

    const subMutations = createGiteaPrActionMutations(client, 'wt-1', 'packages/core')
    const subOutcome = await subMutations.mergePR({
      prNumber: 12,
      method: 'squash',
      expectedHeadSha: 'abc1234'
    })
    expect(subOutcome).toEqual({ ok: true })
    expect(sendRequest).toHaveBeenCalledWith(
      'gitea.mergePR',
      expect.objectContaining({
        worktree: 'id:wt-1',
        submodulePath: 'packages/core',
        number: 12,
        method: 'squash',
        expectedHeadSha: 'abc1234'
      })
    )

    sendRequest.mockClear()
    const rootMutations = createGiteaPrActionMutations(client, 'wt-1', null)
    await rootMutations.mergePR({ prNumber: 12, method: 'merge', expectedHeadSha: 'def5678' })
    expect(sendRequest.mock.calls[0]?.[1]).not.toHaveProperty('submodulePath')

    const baseCfg = {
      mutations: subMutations,
      provider: 'gitea' as const,
      prNumber: 12,
      refetch: () => {},
      onChange: () => {}
    }
    expect(prActionsIdentity({ ...baseCfg, giteaSubmodulePath: null })).not.toBe(
      prActionsIdentity({ ...baseCfg, giteaSubmodulePath: 'packages/core' })
    )
  })

  it('preserves gitea provider in Diff Review sidebar and steps dock Back from diff to files', () => {
    expect(resolveDiffReviewPrSidebarProvider('gitea')).toBe('gitea')
    expect(resolveDiffReviewPrSidebarProvider('gitlab')).toBe('gitlab')
    expect(resolveDiffReviewPrSidebarProvider('github')).toBe('github')
    expect(resolveDiffReviewPrSidebarProvider(null)).toBe('github')

    expect(nextDockPrSidebarScreenOnBack('diff')).toBe('files')
    expect(nextDockPrSidebarScreenOnBack('files')).toBeNull()
    expect(nextDockPrSidebarScreenOnBack('checks')).toBeNull()
  })

  it('hides unavailable rerun, GitHub check-details RPC, GitHub copy, and Link PR form for Gitea', () => {
    const failedCheck: PRCheckDetail = {
      name: 'ci/test',
      status: 'completed',
      conclusion: 'failure',
      url: 'https://gitea.example/team/app/actions/runs/1'
    }
    expect(canRerunPrChecks('gitea', [failedCheck])).toBe(false)
    expect(canRerunPrChecks('github', [failedCheck])).toBe(true)
    expect(canRerunPrChecks('gitlab', [failedCheck])).toBe(false)
    expect(canRerunPrChecks('gitlab', [{ ...failedCheck, gitlabJobId: 99 }])).toBe(true)

    expect(canFetchGitHubPrCheckDetails('gitea')).toBe(false)
    expect(canFetchGitHubPrCheckDetails('gitlab')).toBe(false)
    expect(canFetchGitHubPrCheckDetails('github')).toBe(true)

    expect(prCheckExternalOpenLabel('gitea', testT)).toBe('Open on Gitea')
    expect(prCheckExternalOpenLabel('gitlab', testT)).toBe('Open on GitLab')
    expect(prCheckExternalOpenLabel('github', testT)).toBe('Open on GitHub')

    expect(canLinkExistingPr('gitea')).toBe(false)
    expect(canLinkExistingPr('github')).toBe(true)
    expect(canLinkExistingPr('gitlab')).toBe(true)
  })

  it('uses dedicated Gitea merge presentation without GitHub copy and respects gitea.merge.default', () => {
    const conflictingPr = makePr({ mergeable: 'CONFLICTING' })
    const reviewInput = buildNextStepReviewInput({
      provider: 'gitea',
      pr: conflictingPr,
      checks: [],
      prStateKind: 'ready',
      reviewsSupported: true
    })
    expect(reviewInput.kind).toBe('gitea')

    const conflictMerge = presentPrMerge(conflictingPr, 'merge', testT, 'gitea')
    expect(conflictMerge.enabled).toBe(false)
    expect(conflictMerge.hint).not.toContain('GitHub')
    expect(conflictMerge.showAutoMerge).toBe(false)

    const changesReqMerge = presentPrMerge(
      makePr({ reviewDecision: 'CHANGES_REQUESTED' }),
      'merge',
      testT,
      'gitea'
    )
    expect(changesReqMerge.enabled).toBe(false)
    expect(changesReqMerge.hint).not.toContain('GitHub')

    const readyPr = makePr({ mergeable: 'MERGEABLE' })
    const ffMerge = presentPrMerge(readyPr, 'merge', testT, 'gitea', {
      allowed: ['merge', 'fast-forward-only'],
      default: 'fast-forward-only'
    })
    expect(ffMerge.enabled).toBe(true)
    expect(ffMerge.label).toBe('Fast-forward only')
    expect(ffMerge.showAutoMerge).toBe(false)

    const rebaseMerge = presentPrMerge(readyPr, 'merge', testT, 'gitea', {
      allowed: ['rebase-merge'],
      default: 'rebase-merge'
    })
    expect(rebaseMerge.label).toBe('Rebase and merge with a merge commit')
  })

  it('builds a read-only Approvals gate for Gitea when review data is present', () => {
    const pr = makePr()
    const baseInput = {
      provider: 'gitea' as const,
      pr,
      details: null,
      checks: [],
      checksError: null
    }
    expect(buildPrGateRows(baseInput, testT).map((r) => r.key)).toEqual(['checks', 'conflicts'])

    const approvedReview: GiteaPrReviewSummary = {
      approvedBy: ['alice'],
      changesRequestedBy: [],
      commentCount: 0,
      requestedReviewers: [],
      decision: 'approved'
    }
    const approvedRows = buildPrGateRows({ ...baseInput, giteaReview: approvedReview }, testT)
    expect(approvedRows.map((r) => r.key)).toEqual(['checks', 'approvals', 'conflicts'])
    expect(approvedRows[1]).toEqual({
      key: 'approvals',
      target: null,
      tone: 'passed',
      title: '1 approval',
      subtitle: 'alice approved'
    })

    const changesRequestedReview: GiteaPrReviewSummary = {
      approvedBy: ['alice'],
      changesRequestedBy: ['bob'],
      commentCount: 1,
      requestedReviewers: [],
      decision: 'changes_requested'
    }
    const blockingRows = buildPrGateRows(
      { ...baseInput, giteaReview: changesRequestedReview },
      testT
    )
    expect(blockingRows[1]).toEqual({
      key: 'approvals',
      target: null,
      tone: 'blocking',
      title: 'Changes requested',
      subtitle: 'bob requested changes'
    })

    const waitingReview: GiteaPrReviewSummary = {
      approvedBy: [],
      changesRequestedBy: [],
      commentCount: 0,
      requestedReviewers: ['carol'],
      decision: 'review_required'
    }
    const waitingRows = buildPrGateRows({ ...baseInput, giteaReview: waitingReview }, testT)
    expect(waitingRows[1]).toEqual({
      key: 'approvals',
      target: null,
      tone: 'waiting',
      title: 'No approvals yet',
      subtitle: 'carol requested'
    })
  })

  it('adapts extreme Gitea label hex colors to WCAG AA contrast in dark and light modes', () => {
    const parseHex = (hex: string): readonly [number, number, number] => [
      Number.parseInt(hex.slice(1, 3), 16),
      Number.parseInt(hex.slice(3, 5), 16),
      Number.parseInt(hex.slice(5, 7), 16)
    ]

    const darkBlack = resolveGiteaLabelColors('000000', 'dark')
    expect(darkBlack).not.toBeNull()
    expect(contrastRatio(parseHex(darkBlack!.textColor), [31, 31, 31])).toBeGreaterThanOrEqual(4.5)

    const lightWhite = resolveGiteaLabelColors('ffffff', 'light')
    expect(lightWhite).not.toBeNull()
    expect(contrastRatio(parseHex(lightWhite!.textColor), [255, 255, 255])).toBeGreaterThanOrEqual(
      4.5
    )

    const lightYellow = resolveGiteaLabelColors('fef2c0', 'light')
    expect(lightYellow).not.toBeNull()
    expect(contrastRatio(parseHex(lightYellow!.textColor), [255, 253, 246])).toBeGreaterThanOrEqual(
      4.5
    )

    expect(resolveGiteaLabelColors('not-a-hex', 'dark')).toBeNull()
  })
})
