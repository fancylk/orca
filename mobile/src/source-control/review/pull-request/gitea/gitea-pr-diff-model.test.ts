// Guards word-diff range slicing across syntax tokens, whitespace-only filtering, and CJK/emoji column widths.
import { describe, expect, it } from 'vitest'
import type {
  GiteaDiffHunk,
  GiteaDiffLine
} from '../../../../../../src/shared/source-control/gitea/gitea-pr-types'
import {
  applyGiteaWordRanges,
  buildGiteaDiffRows,
  giteaTextColumns,
  hideGiteaWhitespaceHunks
} from './gitea-pr-diff-model'

const line = (
  kind: GiteaDiffLine['kind'],
  text: string,
  oldLineNumber: number | null,
  newLineNumber: number | null
): GiteaDiffLine => ({ kind, text, oldLineNumber, newLineNumber })

describe('Gitea diff rows', () => {
  it('underlines only the renamed identifier of a paired edit, on both of its lines', () => {
    const hunk: GiteaDiffHunk = {
      oldStart: 1,
      oldLines: 2,
      newStart: 1,
      newLines: 3,
      lines: [
        line('context', 'import x from "y"', 1, 1),
        line('delete', 'const count = items.length;', 2, null),
        line('add', 'const total = items.length;', null, 2),
        line('add', 'export { total };', null, 3)
      ]
    }

    const rows = buildGiteaDiffRows([hunk])

    expect(rows.map((row) => row.kind)).toEqual(['hunk', 'line', 'line', 'line', 'line'])
    expect(rows[0]).toEqual({ kind: 'hunk', hunk, index: 0 })
    expect(rows[1]).toMatchObject({ line: { kind: 'context' }, words: [] })
    expect(rows[2]).toMatchObject({
      line: { kind: 'delete', oldLineNumber: 2 },
      words: [{ start: 6, end: 11 }]
    })
    expect(rows[3]).toMatchObject({
      line: { kind: 'add', newLineNumber: 2 },
      words: [{ start: 6, end: 11 }]
    })
    expect(rows[4]).toMatchObject({ line: { text: 'export { total };' }, words: [] })
  })
})

describe('applyGiteaWordRanges', () => {
  it('cuts a changed range out of its syntax token and leaves the rest of the token alone', () => {
    expect(
      applyGiteaWordRanges(
        [
          { text: 'const total = ', kind: 'keyword' },
          { text: 'items.length', kind: 'plain' }
        ],
        [{ start: 6, end: 11 }]
      )
    ).toEqual([
      { text: 'const ', kind: 'keyword' },
      { text: 'total', kind: 'keyword', changed: true },
      { text: ' = ', kind: 'keyword' },
      { text: 'items.length', kind: 'plain' }
    ])
  })

  it('carries one change across a token boundary', () => {
    expect(
      applyGiteaWordRanges(
        [
          { text: 'to', kind: 'keyword' },
          { text: 'tal', kind: 'variable' }
        ],
        [{ start: 1, end: 3 }]
      )
    ).toEqual([
      { text: 't', kind: 'keyword' },
      { text: 'o', kind: 'keyword', changed: true },
      { text: 't', kind: 'variable', changed: true },
      { text: 'al', kind: 'variable' }
    ])
  })
})

describe('hideGiteaWhitespaceHunks', () => {
  it('drops an indent-only edit and keeps a real one with the line numbers the hunk gave it', () => {
    const indentOnly: GiteaDiffHunk = {
      oldStart: 3,
      oldLines: 1,
      newStart: 3,
      newLines: 1,
      lines: [line('delete', '    if (x) {', 3, null), line('add', '  if (x) {', null, 3)]
    }
    const real: GiteaDiffHunk = {
      oldStart: 8,
      oldLines: 2,
      newStart: 8,
      newLines: 2,
      lines: [
        line('delete', 'return 1', 8, null),
        line('add', '  return 2', null, 8),
        line('context', '}', 9, 9)
      ]
    }

    expect(hideGiteaWhitespaceHunks([indentOnly, real])).toEqual([real])
  })
})

describe('giteaTextColumns', () => {
  it('gives a wide glyph two columns and counts an emoji once', () => {
    expect([
      giteaTextColumns('名'),
      giteaTextColumns('a名'),
      giteaTextColumns('👍'),
      giteaTextColumns('abc')
    ]).toEqual([2, 3, 2, 3])
  })
})
