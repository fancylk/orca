// Guards wire-contract regressions: nullable gitea.prDetails replies and structured merge refusal preservation.
import { describe, expect, it, vi } from 'vitest'
import type { UnvalidatedRpcRequestPort } from '../../../transport/rpc/unvalidated-rpc-request-port'
import { fetchGiteaPrDetails, fetchMergeGiteaPr } from './mobile-gitea-pr-rpc'

function clientReturning(result: unknown, ok = true): UnvalidatedRpcRequestPort {
  return {
    sendRequest: vi.fn(async () =>
      ok
        ? { id: '1', ok: true, result }
        : { id: '1', ok: false, error: { code: 'internal_error', message: 'Boom' } }
    )
  }
}

describe('mobile-gitea-pr-rpc', () => {
  it('accepts null from gitea.prDetails so callers can render prNotFound instead of a Zod error', async () => {
    const client = clientReturning(null)
    const outcome = await fetchGiteaPrDetails(client, 'local::/repo', { number: 99 })
    expect(outcome).toEqual({ ok: true, result: null })
  })

  it('preserves refusal reasons and RPC errors through settle in fetchMergeGiteaPr', async () => {
    const refused = await fetchMergeGiteaPr(
      clientReturning({ ok: false, code: 'head_moved', error: 'Head moved.' }),
      'local::/repo',
      { number: 7, expectedHeadSha: 'a'.repeat(40) }
    )
    expect(refused).toEqual({ ok: false, error: 'Head moved.' })

    const failed = await fetchMergeGiteaPr(clientReturning(null, false), 'local::/repo', {
      number: 7
    })
    expect(failed).toEqual({ ok: false, error: 'Boom' })
  })
})
