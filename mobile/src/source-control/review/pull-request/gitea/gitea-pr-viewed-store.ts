import { useCallback, useEffect, useRef, useState } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import type { GiteaPrRepo } from '../../../../../../src/shared/source-control/gitea/gitea-pr-types'

const PREFIX = 'orca.gitea.pr.viewed.v1:'

export type GiteaViewedScope = {
  hostId: string
  repo: GiteaPrRepo
  number: number
  /** A new head starts a fresh set, so a file changed by a push reads as unviewed again. */
  headSha: string
}

function prPrefix(scope: Omit<GiteaViewedScope, 'headSha'>): string {
  const { host, owner, repo } = scope.repo
  return `${PREFIX}${scope.hostId}:${host}/${owner}/${repo}:${scope.number}:`
}

export function giteaViewedStorageKey(scope: GiteaViewedScope): string {
  return `${prPrefix(scope)}${scope.headSha}`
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

const NO_PATHS: ReadonlySet<string> = new Set()

/** Viewed files for one PR head, remembered across launches and reset by any new head. */
export function useGiteaViewedFiles(scope: GiteaViewedScope | null) {
  const prKey = scope ? prPrefix(scope) : null
  const key = scope ? giteaViewedStorageKey(scope) : null
  const [state, setState] = useState<ViewedState>({ key: null, paths: NO_PATHS })
  const earlyEdits = useRef(new Map<string, boolean>())

  // Strings, not the scope object: callers build it inline, so the object is new every render.
  useEffect(() => {
    if (!key || !prKey) {
      return
    }
    let cancelled = false
    // A tap that lands before storage answers replays over what storage held instead of losing to it.
    const early = (earlyEdits.current = new Map<string, boolean>())
    void readGiteaViewedPaths(key).then((stored) => {
      if (cancelled) {
        return
      }
      const paths = new Set(stored)
      for (const [path, viewed] of early) {
        if (viewed) {
          paths.add(path)
        } else {
          paths.delete(path)
        }
      }
      setState({ key, paths })
      if (early.size > 0) {
        void writeGiteaViewedPaths(key, [...paths])
      }
    })
    void pruneGiteaViewedHeads(prKey, key)
    return () => {
      cancelled = true
    }
  }, [key, prKey])

  const loaded = key !== null && state.key === key
  const viewed = loaded ? state.paths : NO_PATHS

  const setViewed = useCallback(
    (filePath: string, value: boolean) => {
      if (!key) {
        return
      }
      if (!loaded) {
        earlyEdits.current.set(filePath, value)
        return
      }
      const next = new Set(viewed)
      if (value) {
        next.add(filePath)
      } else {
        next.delete(filePath)
      }
      setState({ key, paths: next })
      void writeGiteaViewedPaths(key, [...next])
    },
    [key, loaded, viewed]
  )

  return { viewed, setViewed }
}
