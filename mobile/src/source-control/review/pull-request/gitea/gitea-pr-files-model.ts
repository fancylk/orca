import type { GiteaPrFile } from '../../../../../../src/shared/source-control/gitea/gitea-pr-types'

export type GiteaFileRow =
  | { kind: 'dir'; dir: string; count: number }
  | { kind: 'file'; file: GiteaPrFile }

/** The directory a path sits in; `.` for a repository's top level, as desktop's tree shows it. */
export function giteaFileDir(path: string): string {
  const slash = path.lastIndexOf('/')
  return slash !== -1 ? path.slice(0, slash) : '.'
}

export function giteaFileBase(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1)
}

/** A path search also matches the name a renamed file had, so a move never hides a file. */
export function filterGiteaFiles(
  files: readonly GiteaPrFile[],
  query: string,
  hideViewed: boolean,
  viewed: ReadonlySet<string>
): GiteaPrFile[] {
  const needle = query.trim().toLowerCase()
  return files.filter((file) => {
    if (hideViewed && viewed.has(file.path)) {
      return false
    }
    if (!needle) {
      return true
    }
    return (
      file.path.toLowerCase().includes(needle) ||
      (file.oldPath !== null && file.oldPath.toLowerCase().includes(needle))
    )
  })
}

export type GiteaFileGroup = { dir: string; files: GiteaPrFile[] }

/** Directories alphabetically, files within one by path; the order is stable across re-renders. */
export function groupGiteaFilesByDir(files: readonly GiteaPrFile[]): GiteaFileGroup[] {
  const groups = new Map<string, GiteaPrFile[]>()
  for (const file of files) {
    const dir = giteaFileDir(file.path)
    const group = groups.get(dir)
    if (group) {
      group.push(file)
    } else {
      groups.set(dir, [file])
    }
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dir, group]) => ({
      dir,
      files: [...group].sort((x, y) => x.path.localeCompare(y.path))
    }))
}

/** The rows a list renders: a directory header with its files under it, or every file flat. */
export function buildGiteaFileRows(
  files: readonly GiteaPrFile[],
  options: { grouped: boolean },
  collapsedDirs: ReadonlySet<string>
): GiteaFileRow[] {
  if (!options.grouped) {
    return files.map((file): GiteaFileRow => ({ kind: 'file', file }))
  }
  const rows: GiteaFileRow[] = []
  for (const group of groupGiteaFilesByDir(files)) {
    rows.push({ kind: 'dir', dir: group.dir, count: group.files.length })
    if (!collapsedDirs.has(group.dir)) {
      rows.push(...group.files.map((file): GiteaFileRow => ({ kind: 'file', file })))
    }
  }
  return rows
}

export function giteaViewedProgress(
  files: readonly GiteaPrFile[],
  viewed: ReadonlySet<string>
): { viewed: number; total: number } {
  return {
    viewed: files.filter((file) => viewed.has(file.path)).length,
    total: files.length
  }
}

export const GITEA_FILE_STATUS_LABEL: Record<GiteaPrFile['status'], string> = {
  added: 'A',
  modified: 'M',
  removed: 'D',
  renamed: 'R',
  copied: 'C',
  changed: 'T',
  unchanged: '·'
}
