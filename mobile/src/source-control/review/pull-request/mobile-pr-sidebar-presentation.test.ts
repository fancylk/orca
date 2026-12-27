import { describe, expect, it } from 'vitest'
import type { GiteaWorkspaceRepo } from '../../../../../src/shared/source-control/gitea/gitea-pr-types'
import { hostQueryKey } from '../../../query/host-query-key'
import {
  giteaPrListItemKey,
  giteaShortSha,
  isLegacyGiteaMethodNotFoundError,
  selectableGiteaWorkspaceRepos,
  shouldShowGiteaAllPullRequestsEntry,
  shouldShowGiteaRepoSwitcher,
  type PrSidebarRenderBranch
} from './mobile-pr-sidebar-presentation'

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
