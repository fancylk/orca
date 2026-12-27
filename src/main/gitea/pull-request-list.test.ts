import { afterEach, describe, expect, it, vi } from 'vitest'
import { setMainHttpClient } from '../network/http-client'

vi.mock('./repository-ref', () => ({
  getGiteaRepoRef: async () => ({
    host: 'gitea.example',
    owner: 'team',
    repo: 'repo',
    apiBaseUrl: 'https://gitea.example/api/v1',
    webBaseUrl: 'https://gitea.example',
    explicitHttpRemote: true
  })
}))
vi.mock('./auth-config', () => ({
  giteaApiBaseUrlForRepo: async () => 'https://gitea.example/api/v1',
  getGiteaAuthConfig: async () => ({ apiBaseUrl: null, token: null }),
  giteaAuthHeadersForBaseUrl: () => ({})
}))

import { listGiteaPullRequests } from './pull-request-list'

const json = (body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json', ...headers }
  })

type Row = { number: number; merged?: boolean; title?: string }

function serve(rows: Row[], pageSize = 2): URL[] {
  const calls: URL[] = []
  setMainHttpClient({
    proxySession: () => null,
    fetch: async (input) => {
      const url = new URL(String(input))
      calls.push(url)
      const page = Number(url.searchParams.get('page') ?? 1)
      const limit = Number(url.searchParams.get('limit') ?? pageSize)
      const slice = rows.slice((page - 1) * limit, page * limit)
      return json(
        slice.map(({ number, merged = false, title = `PR ${number}` }) => ({
          number,
          title,
          state: merged ? 'closed' : 'open',
          merged,
          html_url: `https://gitea.example/team/repo/pulls/${number}`,
          user: { login: 'dev' },
          head: { ref: `b${number}`, sha: 'a'.repeat(40) },
          base: { ref: 'main' }
        })),
        { 'x-total-count': String(rows.length) }
      )
    }
  })
  return calls
}

describe('listGiteaPullRequests', () => {
  afterEach(() => {
    setMainHttpClient(null)
    vi.clearAllMocks()
  })

  it('asks the newest closed PRs first and keeps only merged ones, looking past pages without any', async () => {
    const calls = serve([
      { number: 1, merged: false },
      { number: 2, merged: false },
      { number: 3, merged: false },
      { number: 4, merged: false },
      { number: 5, merged: true },
      { number: 6, merged: true }
    ])
    const page = await listGiteaPullRequests({ repoPath: '/repo', state: 'merged', perPage: 2 })
    expect(page).toMatchObject({ hasMore: true, totalCount: null })
    expect(page!.items.map((item) => item.number)).toEqual([5, 6])
    expect(calls[0]!.searchParams.get('state')).toBe('closed')
    expect(calls[0]!.searchParams.get('sort')).toBe('recentclose')
    expect(calls).toHaveLength(3)
  })

  it('filters a search over the page and reports no count it cannot vouch for', async () => {
    serve([
      { number: 10, title: 'Add login' },
      { number: 11, title: 'Fix crash' },
      { number: 12, title: 'login retry' }
    ])
    const page = await listGiteaPullRequests({ repoPath: '/repo', state: 'open', query: 'LOGIN' })
    expect(page!.items.map((item) => item.number)).toEqual([10, 12])
    expect(page!.totalCount).toBeNull()
  })

  it('passes an unfiltered page through with the server count', async () => {
    serve([{ number: 1 }, { number: 2 }, { number: 3 }])
    const page = await listGiteaPullRequests({
      repoPath: '/repo',
      state: 'open',
      perPage: 2,
      page: 1
    })
    expect(page).toMatchObject({ hasMore: true, totalCount: 3, page: 1 })
    expect(page!.items.map((item) => item.state)).toEqual(['open', 'open'])
  })
})
