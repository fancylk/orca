import { useCallback, useEffect, useRef, useState } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import type { GiteaPrRepo } from '../../../../../../src/shared/source-control/gitea/gitea-pr-types'

const PREFIX = 'orca.gitea.pr.viewed.v1:'
// Mirrors PAGE_STORAGE_MAX_KEY_CHARS in mobile-web-shell so long repo paths stay readable on web shell.
const MAX_STORAGE_KEY_CHARS = 256

export type GiteaViewedScope = {
  hostId: string
  repo: GiteaPrRepo
  number: number
  /** A new head starts a fresh set, so a file changed by a push reads as unviewed again. */
  headSha: string
}

function hashRepoScope(value: string): string {
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  for (let i = 0; i < value.length; i += 1) {
    const ch = value.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 0x01000193)
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b)
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`
}

function prPrefix(scope: Omit<GiteaViewedScope, 'headSha'>, headSha?: string): string {
  const { host, owner, repo } = scope.repo
  const repoId = `${host}/${owner}/${repo}`
  const direct = `${PREFIX}${scope.hostId}:${repoId}:${scope.number}:`
  if (headSha === undefined || `${direct}${headSha}`.length <= MAX_STORAGE_KEY_CHARS) {
    return direct
  }
  return `${PREFIX}${scope.hostId}:h:${hashRepoScope(repoId)}:${scope.number}:`
}

export function giteaViewedStorageKey(scope: GiteaViewedScope): string {
  return `${prPrefix(scope, scope.headSha)}${scope.headSha}`
}

/** The viewed paths of one head; a missing entry is an empty set, never an error. */
export async function readGiteaViewedPaths(key: string): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(key)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed)
      ? parsed.filter((entry): entry is string => typeof entry === 'string')
      : []
  } catch {
    return []
  }
}

export async function writeGiteaViewedPaths(key: string, paths: readonly string[]): Promise<void> {
  try {
    if (paths.length === 0) {
      await AsyncStorage.removeItem(key)
    } else {
      await AsyncStorage.setItem(key, JSON.stringify(paths))
    }
  } catch {
    // A full disk only costs the memory of what was seen; the screen keeps its own state.
  }
}

/** Drops the other heads of this PR, so a long-lived repository never accumulates one entry per push. */
export async function pruneGiteaViewedHeads(prKey: string, key: string): Promise<void> {
  try {
    const keys = await AsyncStorage.getAllKeys()
    const stale = keys.filter((candidate) => candidate.startsWith(prKey) && candidate !== key)
    if (stale.length > 0) {
      await AsyncStorage.multiRemove(stale)
    }
  } catch {
    // Pruning is bookkeeping; nothing on screen depends on it.
  }
}

type ViewedState = { key: string | null; paths: ReadonlySet<string> }
type ViewedListener = (paths: ReadonlySet<string>) => void

const NO_PATHS: ReadonlySet<string> = new Set()
const viewedCache = new Map<string, ReadonlySet<string>>()
const viewedListeners = new Map<string, Set<ViewedListener>>()
const viewedInFlight = new Map<string, Promise<string[]>>()

function loadGiteaViewedPathsOnce(key: string): Promise<string[]> {
  const pending = viewedInFlight.get(key)
  if (pending) {
    return pending
  }
  const promise = readGiteaViewedPaths(key).finally(() => {
    viewedInFlight.delete(key)
  })
  viewedInFlight.set(key, promise)
  return promise
}

/** Publishes the first read for a key; never replays stale early taps over a newer cached state. */
export function applyGiteaViewedLoad(
  key: string,
  stored: readonly string[],
  early?: ReadonlyMap<string, boolean>
): ReadonlySet<string> {
  const existing = viewedCache.get(key)
  if (existing) {
    return existing
  }
  const paths = new Set(stored)
  let changed = false
  if (early) {
    for (const [path, viewed] of early) {
      changed = true
      if (viewed) {
        paths.add(path)
      } else {
        paths.delete(path)
      }
    }
  }
  publishViewedPaths(key, paths)
  if (changed) {
    void writeGiteaViewedPaths(key, [...paths])
  }
  return paths
}

function publishViewedPaths(key: string, paths: ReadonlySet<string>): void {
  viewedCache.set(key, paths)
  const subs = viewedListeners.get(key)
  if (!subs) {
    return
  }
  for (const listener of subs) {
    listener(paths)
  }
}

export function subscribeGiteaViewedPaths(key: string, listener: ViewedListener): () => void {
  let subs = viewedListeners.get(key)
  if (!subs) {
    subs = new Set()
    viewedListeners.set(key, subs)
  }
  subs.add(listener)
  return () => {
    subs?.delete(listener)
    if (subs?.size === 0) {
      viewedListeners.delete(key)
    }
  }
}

export function setGiteaViewedPath(key: string, filePath: string, value: boolean): void {
  const next = new Set(viewedCache.get(key) ?? NO_PATHS)
  if (value) {
    next.add(filePath)
  } else {
    next.delete(filePath)
  }
  publishViewedPaths(key, next)
  void writeGiteaViewedPaths(key, [...next])
}

export function resetGiteaViewedStoreCache(): void {
  viewedCache.clear()
  viewedListeners.clear()
  viewedInFlight.clear()
}

/** Viewed files for one PR head, remembered across launches and reset by any new head. */
export function useGiteaViewedFiles(scope: GiteaViewedScope | null) {
  const key = scope ? giteaViewedStorageKey(scope) : null
  const prKey = scope && key ? key.slice(0, key.length - scope.headSha.length) : null
  const [state, setState] = useState<ViewedState>(() => {
    const cached = key ? viewedCache.get(key) : undefined
    return cached && key ? { key, paths: cached } : { key: null, paths: NO_PATHS }
  })
  const earlyEdits = useRef(new Map<string, boolean>())

  // Strings, not the scope object: callers build it inline, so the object is new every render.
  useEffect(() => {
    if (!key || !prKey) {
      return
    }
    const unsubscribe = subscribeGiteaViewedPaths(key, (paths) => {
      earlyEdits.current.clear()
      setState({ key, paths })
    })
    const cached = viewedCache.get(key)
    if (cached) {
      setState({ key, paths: cached })
      return unsubscribe
    }
    let cancelled = false
    // A tap that lands before storage answers replays over what storage held instead of losing to it.
    const early = (earlyEdits.current = new Map<string, boolean>())
    void loadGiteaViewedPathsOnce(key).then((stored) => {
      if (cancelled) {
        return
      }
      applyGiteaViewedLoad(key, stored, early)
      early.clear()
    })
    void pruneGiteaViewedHeads(prKey, key)
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [key, prKey])

  const loaded = key !== null && (state.key === key || viewedCache.has(key))
  const viewed =
    key !== null && state.key === key
      ? state.paths
      : key
        ? (viewedCache.get(key) ?? NO_PATHS)
        : NO_PATHS

  const setViewed = useCallback(
    (filePath: string, value: boolean) => {
      if (!key) {
        return
      }
      if (!loaded) {
        earlyEdits.current.set(filePath, value)
        return
      }
      setGiteaViewedPath(key, filePath, value)
    },
    [key, loaded]
  )

  return { viewed, setViewed }
}
