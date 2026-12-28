// Guards security boundaries: mirror-proxy/foreign-host isolation, 4-layer submodule containment, and secret-free wire payloads.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearSubmodulePathsCache } from '../git/source-control/submodules/submodule-paths'
import { giteaApiBaseUrlForRepo, setGiteaApiBaseUrlResolver } from './auth-config'
import { parseGiteaRepoRef } from './repository-ref'
import { listGiteaWorkspaceRepos, resolveAuthorizedGiteaRepoPath } from './workspace-repos'

const tempDirs: string[] = []

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

function git(cwd: string, args: string[]): string {
  return execFileSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test User',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test User',
      GIT_COMMITTER_EMAIL: 'test@example.com'
    }
  }).trim()
}

function initRepoWithCommit(dir: string, remoteUrl: string, branch = 'main'): string {
  mkdirSync(dir, { recursive: true })
  git(dir, ['init', '-q', '-b', branch])
  git(dir, ['remote', 'add', 'origin', remoteUrl])
  writeFileSync(join(dir, 'README.md'), 'hello\n')
  git(dir, ['add', 'README.md'])
  git(dir, ['commit', '-q', '-m', 'init'])
  return git(dir, ['rev-parse', 'HEAD'])
}

afterEach(() => {
  clearSubmodulePathsCache()
  setGiteaApiBaseUrlResolver(null)
  vi.unstubAllEnvs()
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

describe('parseGiteaRepoRef and giteaApiBaseUrlForRepo', () => {
  it('rejects mirror proxy URLs that embed a scheme or public forge host in basePath', () => {
    expect(parseGiteaRepoRef('https://proxy.example/https://github.com/org/repo.git')).toBeNull()
    expect(parseGiteaRepoRef('https://proxy.example/github.com/org/repo.git')).toBeNull()
    expect(parseGiteaRepoRef('https://proxy.example/gitlab.com/org/repo.git')).toBeNull()
  })

  it('keeps explicit HTTP(S) remotes on their own host even when ORCA_GITEA_API_BASE_URL is set', async () => {
    vi.stubEnv('ORCA_GITEA_API_BASE_URL', 'http://gitea-primary.example:3000')
    const foreign = parseGiteaRepoRef('http://gitea-other.example:3000/team/lib.git')
    expect(foreign?.explicitHttpRemote).toBe(true)
    expect(await giteaApiBaseUrlForRepo(foreign!)).toBe('http://gitea-other.example:3000/api/v1')
  })
})

describe('listGiteaWorkspaceRepos', () => {
  it('returns only the root repository when no .gitmodules exists', async () => {
    vi.stubEnv('ORCA_GITEA_TOKEN', 'tok')
    vi.stubEnv('ORCA_GITEA_API_BASE_URL', 'http://gitea.example:3000')
    const root = makeTempDir('orca-gitea-single-')
    initRepoWithCommit(root, 'http://gitea.example:3000/team/app.git')

    const repos = await listGiteaWorkspaceRepos({ rootPath: root })
    expect(repos).toHaveLength(1)
    expect(repos[0]).toMatchObject({
      submodulePath: null,
      initialized: true,
      provider: 'gitea',
      giteaRepo: { host: 'gitea.example', owner: 'team', repo: 'app' },
      branch: 'main',
      detached: false,
      authMatched: true
    })
  })

  it('handles mixed same-host, detached, mirror-proxy, foreign-host, and uninitialized submodules', async () => {
    vi.stubEnv('ORCA_GITEA_TOKEN', 'tok')
    vi.stubEnv('ORCA_GITEA_API_BASE_URL', 'http://gitea.example:3000')
    const root = makeTempDir('orca-gitea-mixed-')
    initRepoWithCommit(root, 'http://gitea.example:3000/team/app.git', 'main')

    // Same-host Gitea submodule checked out on a different branch than `.gitmodules` records.
    const sameHostSub = join(root, 'packages/core')
    initRepoWithCommit(sameHostSub, 'http://gitea.example:3000/team/core.git', 'feat/actual')

    // Detached HEAD same-host Gitea submodule.
    const detachedSub = join(root, 'deps/gitea-lib')
    const detachedSha = initRepoWithCommit(
      detachedSub,
      'http://gitea.example:3000/team/lib.git',
      'main'
    )
    git(detachedSub, ['checkout', '-q', '--detach', detachedSha])

    // Mirror-proxy GitHub submodule (must not be classified as Gitea).
    const mirrorSub = join(root, 'vendor/mirror-gh')
    initRepoWithCommit(mirrorSub, 'https://proxy.example/https://github.com/org/oss.git', 'main')

    // Foreign Gitea host (must not inherit primary token or API base override).
    const foreignSub = join(root, 'vendor/foreign-gitea')
    initRepoWithCommit(foreignSub, 'http://other-gitea.example:3000/other/pkg.git', 'dev')

    // Uninitialized submodule (declared in .gitmodules only).
    mkdirSync(join(root, 'vendor/uninit'), { recursive: true })

    writeFileSync(
      join(root, '.gitmodules'),
      [
        '[submodule "packages/core"]',
        '  path = packages/core',
        '  url = http://gitea.example:3000/team/core.git',
        '  branch = main',
        '[submodule "deps/gitea-lib"]',
        '  path = deps/gitea-lib',
        '  url = http://gitea.example:3000/team/lib.git',
        '[submodule "vendor/mirror-gh"]',
        '  path = vendor/mirror-gh',
        '  url = https://github.com/org/oss.git',
        '[submodule "vendor/foreign-gitea"]',
        '  path = vendor/foreign-gitea',
        '  url = http://other-gitea.example:3000/other/pkg.git',
        '[submodule "vendor/uninit"]',
        '  path = vendor/uninit',
        '  url = http://gitea.example:3000/team/uninit.git'
      ].join('\n')
    )

    const repos = await listGiteaWorkspaceRepos({ rootPath: root })
    const bySub = new Map(repos.map((entry) => [entry.submodulePath ?? '__root__', entry]))

    expect(bySub.get('__root__')).toMatchObject({
      provider: 'gitea',
      branch: 'main',
      authMatched: true
    })
    expect(bySub.get('packages/core')).toMatchObject({
      initialized: true,
      provider: 'gitea',
      branch: 'feat/actual',
      detached: false,
      authMatched: true
    })
    expect(bySub.get('deps/gitea-lib')).toMatchObject({
      initialized: true,
      provider: 'gitea',
      branch: null,
      detached: true,
      headSha: detachedSha,
      authMatched: true
    })
    expect(bySub.get('vendor/mirror-gh')).toMatchObject({
      initialized: true,
      provider: 'other',
      giteaRepo: null,
      authMatched: false
    })
    expect(bySub.get('vendor/foreign-gitea')).toMatchObject({
      initialized: true,
      provider: 'gitea',
      giteaRepo: { host: 'other-gitea.example', owner: 'other', repo: 'pkg' },
      branch: 'dev',
      authMatched: false
    })
    expect(bySub.get('vendor/uninit')).toMatchObject({
      initialized: false,
      provider: 'none',
      giteaRepo: null,
      authMatched: false
    })
    // Wire payload must never expose remote/API URLs or tokens.
    expect(JSON.stringify(repos)).not.toContain('tok')
    expect(JSON.stringify(repos)).not.toContain('http://')
  })

  it('recognizes a folder workspace opened inside a git subdirectory', async () => {
    vi.stubEnv('ORCA_GITEA_TOKEN', 'tok')
    vi.stubEnv('ORCA_GITEA_API_BASE_URL', 'http://gitea.example:3000')
    const root = makeTempDir('orca-gitea-subdir-')
    initRepoWithCommit(root, 'http://gitea.example:3000/team/monorepo.git', 'main')
    const subdir = join(root, 'apps/mobile')
    mkdirSync(subdir, { recursive: true })

    const repos = await listGiteaWorkspaceRepos({ rootPath: subdir })
    expect(repos[0]).toMatchObject({
      submodulePath: null,
      initialized: true,
      provider: 'gitea',
      giteaRepo: { host: 'gitea.example', owner: 'team', repo: 'monorepo' },
      branch: 'main',
      authMatched: true
    })
  })
})

describe('resolveAuthorizedGiteaRepoPath', () => {
  it('blocks traversal, absolute, flag-like, unlisted, and symlink-escaping paths', async () => {
    const root = makeTempDir('orca-gitea-sec-')
    const outside = makeTempDir('orca-gitea-out-')
    initRepoWithCommit(root, 'http://gitea.example:3000/team/app.git')
    initRepoWithCommit(outside, 'http://gitea.example:3000/team/secret.git')

    const validSub = join(root, 'packages/core')
    initRepoWithCommit(validSub, 'http://gitea.example:3000/team/core.git')
    mkdirSync(join(root, 'unlisted'), { recursive: true })
    symlinkSync(outside, join(root, 'evil-link'))

    writeFileSync(
      join(root, '.gitmodules'),
      [
        '[submodule "packages/core"]',
        '  path = packages/core',
        '  url = http://gitea.example:3000/team/core.git',
        '[submodule "evil-link"]',
        '  path = evil-link',
        '  url = http://gitea.example:3000/team/secret.git'
      ].join('\n')
    )

    expect(await resolveAuthorizedGiteaRepoPath({ rootPath: root, submodulePath: null })).toBe(root)
    expect(
      await resolveAuthorizedGiteaRepoPath({ rootPath: root, submodulePath: 'packages/core' })
    ).toBe(validSub)

    for (const bad of [
      '../outside',
      '/etc',
      '-c',
      'unlisted',
      'evil-link',
      'packages/../unlisted'
    ]) {
      await expect(
        resolveAuthorizedGiteaRepoPath({ rootPath: root, submodulePath: bad })
      ).rejects.toThrow(/Access denied/)
    }
  })
})
