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
  giteaViewedStorageKey,
  pruneGiteaViewedHeads,
  readGiteaViewedPaths,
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
  beforeEach(() => storage.clear())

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
})
