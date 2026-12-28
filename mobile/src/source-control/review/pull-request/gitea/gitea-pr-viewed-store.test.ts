// Guards viewed-state data integrity, key hashing/scoping, cross-subscriber sync, and stale early-edit replay races.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const storage = vi.hoisted(() => new Map<string, string>())

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async (key: string) => storage.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => void storage.set(key, value)),
    removeItem: vi.fn(async (key: string) => void storage.delete(key)),
    getAllKeys: vi.fn(async () => [...storage.keys()]),
    multiRemove: vi.fn(async (keys: string[]) => keys.forEach((key) => storage.delete(key)))
  }
}))

import {
  applyGiteaViewedLoad,
  giteaViewedStorageKey,
  pruneGiteaViewedHeads,
  readGiteaViewedPaths,
  resetGiteaViewedStoreCache,
  setGiteaViewedPath,
  subscribeGiteaViewedPaths,
  writeGiteaViewedPaths
} from './gitea-pr-viewed-store'

const scope = {
  hostId: 'desktop-1',
  repo: { host: 'gitea.example.com', owner: 'acme', repo: 'app' },
  number: 7,
  headSha: 'aaaa'
}
const key = giteaViewedStorageKey(scope)
const prPrefix = key.slice(0, key.lastIndexOf(':') + 1)

describe('Gitea viewed files store', () => {
  beforeEach(() => {
    storage.clear()
    resetGiteaViewedStoreCache()
  })

  it('keys one head of one pull request on one host, so no two of them share what was seen', () => {
    expect(key).toBe('orca.gitea.pr.viewed.v1:desktop-1:gitea.example.com/acme/app:7:aaaa')
  })

  it('prunes the other heads of its pull request and nothing else', async () => {
    const others = [
      `${prPrefix}bbbb`,
      `${prPrefix}cccc`,
      `${prPrefix.replace(':7:', ':8:')}aaaa`,
      prPrefix.replace('desktop-1', 'desktop-2') + 'aaaa'
    ]
    for (const other of others) {
      storage.set(other, '[]')
    }
    storage.set(key, '[]')

    await pruneGiteaViewedHeads(prPrefix, key)

    expect([...storage.keys()].sort()).toEqual([key, others[2], others[3]].sort())
  })

  it('reads a damaged entry as nothing seen, and clears the entry once no file is viewed', async () => {
    storage.set(key, '{not json')
    await expect(readGiteaViewedPaths(key)).resolves.toEqual([])

    await writeGiteaViewedPaths(key, ['src/a.ts'])
    expect(storage.get(key)).toBe('["src/a.ts"]')

    await writeGiteaViewedPaths(key, [])
    expect(storage.has(key)).toBe(false)
  })

  it('synchronizes viewed path updates across subscribers for the same key', () => {
    const a: string[][] = []
    const b: string[][] = []
    const unsubA = subscribeGiteaViewedPaths(key, (paths) => a.push([...paths]))
    const unsubB = subscribeGiteaViewedPaths(key, (paths) => b.push([...paths]))

    setGiteaViewedPath(key, 'src/a.ts', true)
    setGiteaViewedPath(key, 'src/b.ts', true)
    unsubA()
    setGiteaViewedPath(key, 'src/a.ts', false)
    unsubB()

    expect(a).toEqual([['src/a.ts'], ['src/a.ts', 'src/b.ts']])
    expect(b).toEqual([['src/a.ts'], ['src/a.ts', 'src/b.ts'], ['src/b.ts']])
  })

  it('hashes overlong repository paths so the key stays within 256 chars and preserves host prefix', () => {
    const hostId = '12345678-1234-1234-1234-1234567890ab'
    const headSha = 'a'.repeat(64)
    const longKey = giteaViewedStorageKey({
      hostId,
      repo: { host: 'git.example.com', owner: 'o'.repeat(90), repo: 'r'.repeat(90) },
      number: 42,
      headSha
    })
    expect(longKey.length).toBeLessThanOrEqual(256)
    expect(longKey.startsWith(`orca.gitea.pr.viewed.v1:${hostId}:h:`)).toBe(true)
    expect(longKey.endsWith(`:42:${headSha}`)).toBe(true)

    const differentRepoKey = giteaViewedStorageKey({
      hostId,
      repo: { host: 'git.example.com', owner: 'o'.repeat(90), repo: `${'r'.repeat(89)}x` },
      number: 42,
      headSha
    })
    expect(differentRepoKey).not.toBe(longKey)
  })

  it('does not replay stale early edits over an already-published cache state', async () => {
    const staleEarly = new Map<string, boolean>([['src/a.ts', true]])

    // Another component published first and the user then unchecked src/a.ts.
    applyGiteaViewedLoad(key, ['src/a.ts'])
    setGiteaViewedPath(key, 'src/a.ts', false)
    await Promise.resolve()

    const result = applyGiteaViewedLoad(key, ['src/a.ts'], staleEarly)
    expect([...result]).toEqual([])
    expect(storage.has(key)).toBe(false)
  })
})
