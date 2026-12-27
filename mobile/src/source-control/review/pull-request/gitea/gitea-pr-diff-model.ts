import { diffWordsWithSpace } from 'diff'
import type { MobileSyntaxSegment } from '../../../../files/session-documents/mobile-file-syntax'
import type {
  GiteaDiffHunk,
  GiteaDiffLine
} from '../../../../../../src/shared/source-control/gitea/gitea-pr-types'

/** A character range inside one line's text that a paired edit changed. */
export type GiteaWordRange = { start: number; end: number }

export type GiteaDiffRow =
  | { kind: 'hunk'; hunk: GiteaDiffHunk; index: number }
  | { kind: 'line'; line: GiteaDiffLine; words: readonly GiteaWordRange[] }

// Word diffing is quadratic on long minified lines; those show as whole-line changes instead.
const MAX_WORD_DIFF_CHARS = 2_000

/**
 * Marks the characters that changed inside each paired delete/add run of a hunk, so the reader can
 * underline a renamed identifier rather than tint two whole lines.
 */
export function computeGiteaWordChanges(hunk: GiteaDiffHunk): GiteaWordRange[][] {
  const ranges: GiteaWordRange[][] = hunk.lines.map(() => [])
  let index = 0
  while (index < hunk.lines.length) {
    if (hunk.lines[index]!.kind !== 'delete') {
      index += 1
      continue
    }
    let deleteEnd = index
    while (deleteEnd < hunk.lines.length && hunk.lines[deleteEnd]!.kind === 'delete') {
      deleteEnd += 1
    }
    let addEnd = deleteEnd
    while (addEnd < hunk.lines.length && hunk.lines[addEnd]!.kind === 'add') {
      addEnd += 1
    }
    const pairCount = Math.min(deleteEnd - index, addEnd - deleteEnd)
    for (let offset = 0; offset < pairCount; offset++) {
      const removed = hunk.lines[index + offset]!
      const added = hunk.lines[deleteEnd + offset]!
      if (
        removed.text.length > MAX_WORD_DIFF_CHARS ||
        added.text.length > MAX_WORD_DIFF_CHARS ||
        removed.text === added.text
      ) {
        continue
      }
      const [removedRanges, addedRanges] = wordRanges(removed.text, added.text)
      ranges[index + offset] = removedRanges
      ranges[deleteEnd + offset] = addedRanges
    }
    index = addEnd
  }
  return ranges
}

function wordRanges(oldText: string, newText: string): [GiteaWordRange[], GiteaWordRange[]] {
  const oldRanges: GiteaWordRange[] = []
  const newRanges: GiteaWordRange[] = []
  let oldOffset = 0
  let newOffset = 0
  try {
    for (const part of diffWordsWithSpace(oldText, newText)) {
      const length = part.value.length
      if (part.added) {
        newRanges.push({ start: newOffset, end: newOffset + length })
        newOffset += length
      } else if (part.removed) {
        oldRanges.push({ start: oldOffset, end: oldOffset + length })
        oldOffset += length
      } else {
        oldOffset += length
        newOffset += length
      }
    }
  } catch {
    return [[], []]
  }
  return [mergeAdjacent(oldRanges), mergeAdjacent(newRanges)]
}

// Tokens separated by unchanged whitespace read as one change; the gap is noise at phone widths.
function mergeAdjacent(ranges: readonly GiteaWordRange[]): GiteaWordRange[] {
  const merged: GiteaWordRange[] = []
  for (const range of ranges) {
    const last = merged.at(-1)
    if (last && last.end === range.start) {
      last.end = range.end
    } else {
      merged.push({ ...range })
    }
  }
  return merged
}

/**
 * Hides the edits that only moved whitespace: a delete whose trimmed text equals the add after it.
 * Line numbers stay as the hunk gave them, so the reader still sees where each kept line sits.
 */
export function hideGiteaWhitespaceHunks(hunks: readonly GiteaDiffHunk[]): GiteaDiffHunk[] {
  return hunks
    .map((hunk) => {
      const lines: GiteaDiffLine[] = []
      let index = 0
      while (index < hunk.lines.length) {
        const line = hunk.lines[index]!
        if (line.kind !== 'delete') {
          lines.push(line)
          index += 1
          continue
        }
        let deleteEnd = index
        while (deleteEnd < hunk.lines.length && hunk.lines[deleteEnd]!.kind === 'delete') {
          deleteEnd += 1
        }
        let addEnd = deleteEnd
        while (addEnd < hunk.lines.length && hunk.lines[addEnd]!.kind === 'add') {
          addEnd += 1
        }
        const removedTexts = hunk.lines.slice(index, deleteEnd).map((entry) => entry.text.trim())
        const addedTexts = hunk.lines.slice(deleteEnd, addEnd).map((entry) => entry.text.trim())
        const onlyWhitespace =
          removedTexts.length === addedTexts.length &&
          removedTexts.length > 0 &&
          removedTexts.every((text, offset) => text === addedTexts[offset])
        if (!onlyWhitespace) {
          lines.push(...hunk.lines.slice(index, addEnd))
        }
        index = addEnd
      }
      return lines.length === hunk.lines.length ? hunk : { ...hunk, lines }
    })
    .filter((hunk) => hunk.lines.some((line) => line.kind !== 'context'))
}

/** The rows the reader lists, each with its word-level changes already computed. */
export function buildGiteaDiffRows(hunks: readonly GiteaDiffHunk[]): GiteaDiffRow[] {
  const rows: GiteaDiffRow[] = []
  hunks.forEach((hunk, index) => {
    rows.push({ kind: 'hunk', hunk, index })
    const words = computeGiteaWordChanges(hunk)
    hunk.lines.forEach((line, lineIndex) => {
      rows.push({ kind: 'line', line, words: words[lineIndex]! })
    })
  })
  return rows
}

// CJK, fullwidth and emoji glyphs take two monospace columns; counting them as one would clip a sideways scroll.
function isWideGlyph(code: number): boolean {
  return (
    (code >= 0x1100 && code <= 0x115f) ||
    (code >= 0x2e80 && code <= 0xa4cf) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xfe30 && code <= 0xfe4f) ||
    (code >= 0xff00 && code <= 0xff60) ||
    (code >= 0xffe0 && code <= 0xffe6) ||
    (code >= 0x1f000 && code <= 0x1faff)
  )
}

/** How many monospace columns a line needs, so rows that scroll sideways are sized to fit it. */
export function giteaTextColumns(text: string): number {
  let columns = 0
  for (let index = 0; index < text.length; index += 1) {
    const code = text.codePointAt(index)!
    if (code > 0xffff) {
      index += 1
    }
    columns += isWideGlyph(code) ? 2 : 1
  }
  return columns
}

export type HighlightedGiteaSegment = MobileSyntaxSegment & { changed?: boolean }

/** Splits syntax segments on word-range edges and marks the changed pieces, so the two highlights stack. */
export function applyGiteaWordRanges(
  segments: readonly MobileSyntaxSegment[],
  ranges: readonly GiteaWordRange[]
): readonly HighlightedGiteaSegment[] {
  if (ranges.length === 0) {
    return segments
  }
  const out: HighlightedGiteaSegment[] = []
  const push = (text: string, kind: MobileSyntaxSegment['kind'], changed: boolean) => {
    if (text.length === 0) {
      return
    }
    const last = out.at(-1)
    if (last && last.kind === kind && (last.changed ?? false) === changed) {
      out[out.length - 1] = { ...last, text: last.text + text }
    } else {
      out.push({ text, kind, ...(changed ? { changed: true } : {}) })
    }
  }
  let offset = 0
  for (const segment of segments) {
    const end = offset + segment.text.length
    // Every range boundary inside this segment starts a new piece; a piece is changed while a range covers it.
    const edges = [offset, end]
    for (const range of ranges) {
      if (range.start > offset && range.start < end) {
        edges.push(range.start)
      }
      if (range.end > offset && range.end < end) {
        edges.push(range.end)
      }
    }
    edges.sort((a, b) => a - b)
    for (let i = 0; i + 1 < edges.length; i++) {
      const from = edges[i]!
      const to = edges[i + 1]!
      const mid = from + (to - from) / 2
      push(
        segment.text.slice(from - offset, to - offset),
        segment.kind,
        ranges.some((range) => range.start <= mid && mid < range.end)
      )
    }
    offset = end
  }
  return out
}
