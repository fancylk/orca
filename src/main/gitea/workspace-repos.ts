import fs from 'node:fs/promises'
import * as path from 'node:path'
import { wslDistroForCommand } from '#shared/file-access/wsl-paths'
import type { GiteaWorkspaceRepo } from '#shared/source-control/gitea/gitea-pr-types'
import { gitExecFileAsync } from '../git/command-runner/git-exec-file'
import {
  type GitRuntimeOptions,
  gitOptionsForWorktree
} from '../git/command-runner/git-runtime-options'
import { routeLocalGitOptions } from '../git/command-runner/host-routing/local-git-runtime-route'
import {
  findContainingSubmodule,
  listSubmodulePaths,
  resolveSubmoduleWorktreePath
} from '../git/source-control/submodules/submodule-paths'
import { isDescendantOrEqualExact } from '../filesystem/local-file-io/filesystem-path-containment'
import {
  getGiteaAuthConfig,
  giteaApiBaseUrlForRepo,
  giteaAuthHeadersForBaseUrl,
  type GiteaAuthConfig
} from './auth-config'
import type { GiteaLocalGitOptions } from './pull-request-read'
import { getGiteaRepoRef } from './repository-ref'

export const MAX_GITEA_SUBMODULE_DEPTH = 2
export const MAX_GITEA_WORKSPACE_REPOS = 32

const WIN32_UNC_PATH_RE = /^[\\/]{2}/

function makeGitRuntimeOptions(localGitOptions: GiteaLocalGitOptions = {}): GitRuntimeOptions {
  return localGitOptions.wslDistro ? { wslDistro: localGitOptions.wslDistro } : {}
}

function usesRemoteFilesystem(
  rootPath: string,
  connectionId: string | null | undefined,
  gitOptions: GitRuntimeOptions
): boolean {
  if (connectionId || gitOptions.wslDistro || wslDistroForCommand(rootPath)) {
    return true
  }
  if (WIN32_UNC_PATH_RE.test(rootPath)) {
    return true
  }
  const routed = routeLocalGitOptions(gitOptionsForWorktree(rootPath, gitOptions))
  return Boolean(routed.wslDistro)
}

function normalizeSubmodulePath(raw: string): string {
  if (
    !raw ||
    raw.startsWith('-') ||
    raw.includes('\0') ||
    raw.includes('\\') ||
    raw.startsWith('/') ||
    /^[a-zA-Z]:/.test(raw)
  ) {
    throw new Error('Access denied: invalid submodule path')
  }
  const trimmed = raw.replace(/\/+$/, '')
  const segments = trimmed.split('/')
  if (
    !trimmed ||
    segments.some((segment) => segment === '' || segment === '.' || segment === '..')
  ) {
    throw new Error('Access denied: invalid submodule path')
  }
  return trimmed
}

function isCanonicalPathContained(targetPath: string, basePath: string): boolean {
  if (isDescendantOrEqualExact(targetPath, basePath)) {
    return true
  }
  return (
    process.platform === 'win32' &&
    !basePath.toLowerCase().startsWith('\\\\wsl') &&
    path.relative(basePath, targetPath) === ''
  )
}

async function assertRealSubmoduleContained(
  rootPath: string,
  candidatePath: string,
  connectionId: string | null | undefined,
  gitOptions: GitRuntimeOptions
): Promise<void> {
  if (usesRemoteFilesystem(rootPath, connectionId, gitOptions)) {
    return
  }
  const candidateStat = await fs.lstat(candidatePath).catch(() => null)
  if (!candidateStat || candidateStat.isSymbolicLink() || !candidateStat.isDirectory()) {
    throw new Error('Access denied: submodule path is not a directory inside the workspace')
  }
  const [realRoot, realCandidate] = await Promise.all([
    fs.realpath(rootPath),
    fs.realpath(candidatePath)
  ])
  if (!isCanonicalPathContained(realCandidate, realRoot)) {
    throw new Error('Access denied: submodule path escapes the workspace')
  }
}

/**
 * Resolves an optional submodule path under `rootPath` using four checks:
 * 1) syntactic validation (no `-`, `\0`, `\`, absolute, `.`, `..`),
 * 2) segment-by-segment `.gitmodules` allowlist walk,
 * 3) lexical containment via `resolveSubmoduleWorktreePath`,
 * 4) realpath symlink containment on local non-WSL filesystems.
 */
export async function resolveAuthorizedGiteaRepoPath(args: {
  rootPath: string
  submodulePath?: string | null
  connectionId?: string | null
  localGitOptions?: GiteaLocalGitOptions
}): Promise<string> {
  if (args.submodulePath === undefined || args.submodulePath === null) {
    return args.rootPath
  }
  if (args.connectionId) {
    throw new Error('Access denied: submodule resolution is not available on SSH connections')
  }
  const normalized = normalizeSubmodulePath(args.submodulePath)
  const gitOptions = makeGitRuntimeOptions(args.localGitOptions)
  let currentRoot = args.rootPath
  let remaining = normalized
  for (let depth = 0; depth < MAX_GITEA_SUBMODULE_DEPTH; depth++) {
    const allowed = await listSubmodulePaths(currentRoot, gitOptions)
    if (allowed.includes(remaining)) {
      const candidate = resolveSubmoduleWorktreePath(currentRoot, remaining)
      await assertRealSubmoduleContained(args.rootPath, candidate, args.connectionId, gitOptions)
      return candidate
    }
    const prefix = findContainingSubmodule(allowed, remaining)
    if (!prefix || prefix === remaining || depth === MAX_GITEA_SUBMODULE_DEPTH - 1) {
      throw new Error('Access denied: unknown submodule path')
    }
    const nextRoot = resolveSubmoduleWorktreePath(currentRoot, prefix)
    await assertRealSubmoduleContained(args.rootPath, nextRoot, args.connectionId, gitOptions)
    currentRoot = nextRoot
    remaining = remaining.slice(prefix.length + 1)
  }
  throw new Error('Access denied: unknown submodule path')
}

async function hasLocalGitMarker(dirPath: string): Promise<boolean> {
  const stat = await fs.lstat(path.join(dirPath, '.git')).catch(() => null)
  return Boolean(stat && !stat.isSymbolicLink() && (stat.isFile() || stat.isDirectory()))
}

async function readHeadState(
  repoPath: string,
  gitOptions: GitRuntimeOptions
): Promise<{
  initialized: boolean
  branch: string | null
  detached: boolean
  headSha: string | null
}> {
  const execOpts = gitOptionsForWorktree(repoPath, gitOptions)
  const [shaResult, branchResult] = await Promise.all([
    gitExecFileAsync(['rev-parse', 'HEAD'], execOpts).catch(() => null),
    gitExecFileAsync(['symbolic-ref', '--short', '-q', 'HEAD'], execOpts).catch(() => null)
  ])
  if (!shaResult) {
    return { initialized: false, branch: null, detached: false, headSha: null }
  }
  const headSha = shaResult.stdout.trim() || null
  const branch = branchResult?.stdout.trim() || null
  return {
    initialized: true,
    branch,
    detached: branch === null && headSha !== null,
    headSha
  }
}

async function inspectWorkspaceRepo(args: {
  repoPath: string
  submodulePath: string | null
  displayName: string
  connectionId?: string | null
  localGitOptions?: GiteaLocalGitOptions
  gitOptions: GitRuntimeOptions
  remoteFs: boolean
  authConfig: GiteaAuthConfig
}): Promise<GiteaWorkspaceRepo> {
  if (!args.remoteFs && args.submodulePath !== null && !(await hasLocalGitMarker(args.repoPath))) {
    return {
      submodulePath: args.submodulePath,
      displayName: args.displayName,
      initialized: false,
      provider: 'none',
      giteaRepo: null,
      branch: null,
      detached: false,
      headSha: null,
      authMatched: false
    }
  }
  const head = await readHeadState(args.repoPath, args.gitOptions)
  if (!head.initialized) {
    return {
      submodulePath: args.submodulePath,
      displayName: args.displayName,
      initialized: false,
      provider: 'none',
      giteaRepo: null,
      branch: null,
      detached: false,
      headSha: null,
      authMatched: false
    }
  }
  const ref = await getGiteaRepoRef(args.repoPath, args.connectionId, args.localGitOptions)
  if (!ref) {
    return {
      submodulePath: args.submodulePath,
      displayName: args.displayName,
      initialized: true,
      provider: 'other',
      giteaRepo: null,
      branch: head.branch,
      detached: head.detached,
      headSha: head.headSha,
      authMatched: false
    }
  }
  const apiBase = await giteaApiBaseUrlForRepo(ref)
  const authMatched = Object.keys(giteaAuthHeadersForBaseUrl(apiBase, args.authConfig)).length > 0
  return {
    submodulePath: args.submodulePath,
    displayName: args.displayName,
    initialized: true,
    provider: 'gitea',
    giteaRepo: { host: ref.host, owner: ref.owner, repo: ref.repo },
    branch: head.branch,
    detached: head.detached,
    headSha: head.headSha,
    authMatched
  }
}

function disambiguateDisplayNames(repos: GiteaWorkspaceRepo[]): GiteaWorkspaceRepo[] {
  const counts = new Map<string, number>()
  for (const repo of repos) {
    counts.set(repo.displayName, (counts.get(repo.displayName) ?? 0) + 1)
  }
  return repos.map((repo) =>
    repo.submodulePath && (counts.get(repo.displayName) ?? 0) > 1
      ? { ...repo, displayName: repo.submodulePath }
      : repo
  )
}

/**
 * Lists the workspace root repository and its `.gitmodules` submodules (up to bounded depth/count).
 * Never returns server URLs, remote URLs, or credentials.
 */
export async function listGiteaWorkspaceRepos(args: {
  rootPath: string
  connectionId?: string | null
  localGitOptions?: GiteaLocalGitOptions
}): Promise<GiteaWorkspaceRepo[]> {
  const gitOptions = makeGitRuntimeOptions(args.localGitOptions)
  const remoteFs = usesRemoteFilesystem(args.rootPath, args.connectionId, gitOptions)
  const authConfig = await getGiteaAuthConfig()

  if (args.connectionId) {
    const ref = await getGiteaRepoRef(args.rootPath, args.connectionId, args.localGitOptions)
    if (!ref) {
      return []
    }
    const apiBase = await giteaApiBaseUrlForRepo(ref)
    const authMatched = Object.keys(giteaAuthHeadersForBaseUrl(apiBase, authConfig)).length > 0
    return [
      {
        submodulePath: null,
        displayName: path.basename(args.rootPath) || 'root',
        initialized: true,
        provider: 'gitea',
        giteaRepo: { host: ref.host, owner: ref.owner, repo: ref.repo },
        branch: null,
        detached: false,
        headSha: null,
        authMatched
      }
    ]
  }

  const rootRepo = await inspectWorkspaceRepo({
    repoPath: args.rootPath,
    submodulePath: null,
    displayName: path.basename(args.rootPath) || 'root',
    connectionId: args.connectionId,
    localGitOptions: args.localGitOptions,
    gitOptions,
    remoteFs,
    authConfig
  })
  const results: GiteaWorkspaceRepo[] = [rootRepo]
  const seen = new Set<string>()
  const queue: { dirPath: string; prefix: string; depth: number }[] = [
    { dirPath: args.rootPath, prefix: '', depth: 0 }
  ]

  while (queue.length > 0 && results.length < MAX_GITEA_WORKSPACE_REPOS) {
    const current = queue.shift()!
    if (current.depth >= MAX_GITEA_SUBMODULE_DEPTH) {
      continue
    }
    const subPaths = await listSubmodulePaths(current.dirPath, gitOptions)
    for (const subRel of subPaths) {
      if (results.length >= MAX_GITEA_WORKSPACE_REPOS) {
        break
      }
      let safeRel: string
      let subDir: string
      try {
        safeRel = normalizeSubmodulePath(subRel)
        subDir = resolveSubmoduleWorktreePath(current.dirPath, safeRel)
      } catch {
        continue
      }
      const fullRel = current.prefix ? `${current.prefix}/${safeRel}` : safeRel
      if (seen.has(fullRel)) {
        continue
      }
      seen.add(fullRel)
      let contained = true
      try {
        await assertRealSubmoduleContained(args.rootPath, subDir, args.connectionId, gitOptions)
      } catch {
        contained = false
      }
      if (!contained) {
        results.push({
          submodulePath: fullRel,
          displayName: path.posix.basename(fullRel),
          initialized: false,
          provider: 'none',
          giteaRepo: null,
          branch: null,
          detached: false,
          headSha: null,
          authMatched: false
        })
        continue
      }
      const entry = await inspectWorkspaceRepo({
        repoPath: subDir,
        submodulePath: fullRel,
        displayName: path.posix.basename(fullRel),
        connectionId: args.connectionId,
        localGitOptions: args.localGitOptions,
        gitOptions,
        remoteFs,
        authConfig
      })
      results.push(entry)
      if (entry.initialized && current.depth + 1 < MAX_GITEA_SUBMODULE_DEPTH) {
        queue.push({ dirPath: subDir, prefix: fullRel, depth: current.depth + 1 })
      }
    }
  }

  return disambiguateDisplayNames(results)
}
