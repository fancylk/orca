import { describe, expect, it } from 'vitest'
import {
  shouldShowGiteaAllPullRequestsEntry,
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
