import { useMemo, useState } from 'react'
import { FlatList, Pressable, ScrollView, Text, View } from 'react-native'
import { WrapText } from 'lucide-react-native'
import type {
  GiteaDiffLine,
  GiteaPrDiffFile
} from '../../../../../../src/shared/source-control/gitea/gitea-pr-types'
import {
  highlightMobileDiffLines,
  resolveMobileSyntaxLanguage
} from '../../../../files/session-documents/mobile-file-syntax'
import { MobileSyntaxSegments } from '../../../../components/code-presentation/MobileSyntaxSegments'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { pressedStyle, radii, spacing, type } from '../../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../../theme/themed-styles'
import { useMobileColors } from '../../../../theme/use-mobile-color-scheme'
import { triggerSelection } from '../../../../platform/haptics/haptics'
import {
  MobileDiffReviewCharWidthProbe,
  mobileCodeRowWidth,
  mobileDiffReviewGutterWidth,
  mobileDiffReviewNumberWidth
} from '../../diff-screen/MobileDiffReviewLine'
import {
  applyGiteaWordRanges,
  buildGiteaDiffRows,
  giteaTextColumns,
  hideGiteaWhitespaceHunks,
  type HighlightedGiteaSegment
} from './gitea-pr-diff-model'

// Room for the docked file-to-file footer bar, so the last line can scroll clear of it.
const FOOTER_CLEARANCE = 92

type Props = {
  file: GiteaPrDiffFile
  wrap: boolean
  hideWhitespace: boolean
  /** Asks the host for a folded diff in full. */
  onExpand: () => void
}

type Row =
  | { key: string; kind: 'hunk'; label: string }
  | { key: string; kind: 'line'; line: GiteaDiffLine; segments: readonly HighlightedGiteaSegment[] }

function hunkLabel(oldStart: number, oldLines: number, newStart: number, newLines: number): string {
  return `@@ -${oldStart},${oldLines} +${newStart},${newLines} @@`
}

function buildRows(file: GiteaPrDiffFile, hideWhitespace: boolean): Row[] {
  const hunks = hideWhitespace ? hideGiteaWhitespaceHunks(file.hunks) : file.hunks
  const built = buildGiteaDiffRows(hunks)
  const lines = built.flatMap((row) => (row.kind === 'line' ? [row.line] : []))
  const highlighted = highlightMobileDiffLines(lines, resolveMobileSyntaxLanguage(file.path))
  const rows: Row[] = []
  let lineIndex = 0
  for (const row of built) {
    if (row.kind === 'hunk') {
      rows.push({
        key: `h:${row.index}`,
        kind: 'hunk',
        label: hunkLabel(row.hunk.oldStart, row.hunk.oldLines, row.hunk.newStart, row.hunk.newLines)
      })
      continue
    }
    rows.push({
      key: `l:${lineIndex}`,
      kind: 'line',
      line: row.line,
      segments: applyGiteaWordRanges(highlighted[lineIndex]!.segments, row.words)
    })
    lineIndex += 1
  }
  return rows
}

/** One file's unified diff: numbered lines with syntax and word-level highlights, wrapped or scrolling sideways. */
export function GiteaPrDiffView({ file, wrap, hideWhitespace, onExpand }: Props) {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const [charWidth, setCharWidth] = useState(7)
  const [viewportWidth, setViewportWidth] = useState(0)
  const rows = useMemo(() => buildRows(file, hideWhitespace), [file, hideWhitespace])
  const numberWidth = useMemo(() => {
    let max = 1
    for (const hunk of file.hunks) {
      for (const line of hunk.lines) {
        max = Math.max(max, line.oldLineNumber ?? 0, line.newLineNumber ?? 0)
      }
    }
    return mobileDiffReviewNumberWidth(String(max).length, charWidth)
  }, [charWidth, file.hunks])
  // Every row is as wide as the longest line and at least as wide as the screen, so short files still fill it.
  const scrollRowWidth = useMemo(() => {
    let longest = 1
    for (const hunk of file.hunks) {
      for (const line of hunk.lines) {
        longest = Math.max(longest, giteaTextColumns(line.text) + 1)
      }
    }
    return Math.max(
      viewportWidth,
      mobileCodeRowWidth(mobileDiffReviewGutterWidth(numberWidth), longest, charWidth)
    )
  }, [charWidth, file.hunks, numberWidth, viewportWidth])
  const shownLines = rows.filter((row) => row.kind === 'line').length

  const list = (
    <FlatList
      data={rows}
      keyExtractor={(row) => row.key}
      style={wrap ? styles.list : [styles.list, styles.listScroll, { width: scrollRowWidth }]}
      contentContainerStyle={styles.listContent}
      renderItem={({ item }) =>
        item.kind === 'hunk' ? (
          <View style={[styles.hunkHeader, !wrap && { width: scrollRowWidth }]}>
            <Text style={styles.hunkText} numberOfLines={1}>
              {item.label}
            </Text>
          </View>
        ) : (
          <GiteaDiffLineRow
            line={item.line}
            segments={item.segments}
            wrap={wrap}
            numberWidth={numberWidth}
            rowWidth={scrollRowWidth}
          />
        )
      }
      showsVerticalScrollIndicator={false}
      initialNumToRender={40}
      windowSize={11}
    />
  )

  return (
    <View
      style={styles.container}
      onLayout={(event) => setViewportWidth(event.nativeEvent.layout.width)}
    >
      <MobileDiffReviewCharWidthProbe onCharWidth={setCharWidth} />
      {file.isBinary ? (
        <Text style={styles.note}>
          {t('pullRequest.gitea.binaryDiff', 'Binary file; its changes cannot be shown as text.')}
        </Text>
      ) : file.collapsed ? (
        <Pressable
          style={({ pressed }) => [styles.folded, pressed && pressedStyle]}
          onPress={() => {
            triggerSelection()
            onExpand()
          }}
          accessibilityRole="button"
        >
          <WrapText size={18} color={colors.textPrimary} strokeWidth={2} />
          <Text style={styles.foldedText}>
            {file.totalLines === 1
              ? t(
                  'pullRequest.gitea.diffFolded_one',
                  'Large diff ({{count}} line). Tap to expand.',
                  {
                    count: 1
                  }
                )
              : t(
                  'pullRequest.gitea.diffFolded_other',
                  'Large diff ({{count}} lines). Tap to expand.',
                  {
                    count: file.totalLines
                  }
                )}
          </Text>
        </Pressable>
      ) : shownLines === 0 ? (
        <Text style={styles.note}>
          {hideWhitespace
            ? t(
                'pullRequest.gitea.onlyWhitespace',
                'Only whitespace changed here; show whitespace to see it.'
              )
            : t('pullRequest.gitea.noTextChanges', 'No text changes in this file.')}
        </Text>
      ) : wrap ? (
        list
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          {list}
        </ScrollView>
      )}
      {file.truncated ? (
        <Text style={styles.note}>
          {shownLines === 1
            ? t(
                'pullRequest.gitea.diffTruncated_one',
                'This diff is long; only its first {{count}} line is shown.',
                { count: 1 }
              )
            : t(
                'pullRequest.gitea.diffTruncated_other',
                'This diff is long; only its first {{count}} lines are shown.',
                { count: shownLines }
              )}
        </Text>
      ) : null}
    </View>
  )
}

function GiteaDiffLineRow({
  line,
  segments,
  wrap,
  numberWidth,
  rowWidth
}: {
  line: GiteaDiffLine
  segments: readonly HighlightedGiteaSegment[]
  wrap: boolean
  numberWidth: number
  rowWidth: number
}) {
  const styles = useThemedStyles(stylesSheet)
  const sign = line.kind === 'add' ? '+' : line.kind === 'delete' ? '−' : ' '
  return (
    <View
      style={[
        styles.row,
        line.kind === 'add' && styles.addedRow,
        line.kind === 'delete' && styles.deletedRow,
        !wrap && { width: rowWidth }
      ]}
    >
      <View
        style={[
          styles.gutter,
          line.kind === 'add' && styles.addedGutter,
          line.kind === 'delete' && styles.deletedGutter
        ]}
      >
        <Text style={[styles.lineNumber, { width: numberWidth }]} numberOfLines={1}>
          {line.newLineNumber ?? line.oldLineNumber ?? ''}
        </Text>
        <Text
          style={[
            styles.sign,
            line.kind === 'add' && styles.addedSign,
            line.kind === 'delete' && styles.deletedSign
          ]}
        >
          {sign}
        </Text>
      </View>
      <Text
        style={[styles.codeText, !wrap && styles.codeNoWrap]}
        // Why explicit: a wrapped line keeps every character; an unwrapped one scrolls the page sideways instead.
        {...(wrap ? {} : { numberOfLines: 1 })}
      >
        <MobileSyntaxSegments segments={segments} changedStyle={styles.changed} />
      </Text>
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  container: { flex: 1 },
  list: { flex: 1 },
  // A list inside the sideways scroller keeps its own width instead of growing to the screen.
  listScroll: { flexGrow: 0, flexShrink: 0 },
  listContent: { paddingBottom: FOOTER_CLEARANCE },
  scrollContent: { flexGrow: 1 },
  row: { flexDirection: 'row', alignItems: 'stretch' },
  addedRow: { backgroundColor: colors.diffAddedBg },
  deletedRow: { backgroundColor: colors.diffDeletedBg },
  gutter: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRightWidth: 1,
    borderRightColor: colors.separator,
    paddingHorizontal: spacing.xs
  },
  addedGutter: { backgroundColor: colors.diffAddedGutter },
  deletedGutter: { backgroundColor: colors.diffDeletedGutter },
  lineNumber: { textAlign: 'right', color: colors.diffLineNumber, ...type.codeDense },
  sign: { width: 14, textAlign: 'center', color: colors.diffLineNumber, ...type.codeDense },
  addedSign: { color: colors.diffAddedSign },
  deletedSign: { color: colors.diffDeletedSign },
  codeText: {
    flex: 1,
    minWidth: 0,
    paddingLeft: spacing.xs,
    paddingRight: spacing.sm,
    color: colors.textPrimary,
    ...type.codeDense
  },
  codeNoWrap: { flexShrink: 0 },
  changed: {
    backgroundColor: colors.translucentFill,
    textDecorationLine: 'underline',
    textDecorationColor: colors.textSecondary
  },
  hunkHeader: {
    backgroundColor: colors.bgRaised,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm
  },
  hunkText: { ...type.codeDense, color: colors.syntaxComment },
  folded: {
    margin: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.surface,
    backgroundColor: colors.bgRaised,
    alignItems: 'center',
    gap: spacing.sm
  },
  foldedText: { ...type.body, color: colors.textPrimary, textAlign: 'center' },
  note: { ...type.footnote, color: colors.textSecondary, padding: spacing.md, textAlign: 'center' }
}))
