import * as z from 'zod'
import { translate } from '../../../i18n/mobile-i18n'
import type {
  GiteaDiffHunk,
  GiteaDiffLine,
  GiteaMergePrResult,
  GiteaPrCheck,
  GiteaPrChecks,
  GiteaPrDetails,
  GiteaPrDiff,
  GiteaPrFile,
  GiteaPrFiles,
  GiteaPrListPage,
  GiteaPrReviewSummary,
  GiteaPrSummary,
  GiteaWorkspaceRepo
} from '../../../../../src/shared/source-control/gitea/gitea-pr-types'
import {
  openEnum,
  salvagedOptional,
  salvagingArray
} from '../../../../../src/shared/validation/zod-salvage'
import {
  CHECK_STATUS,
  MERGEABLE_STATE,
  PR_STATE,
  prCount,
  prFlag,
  prNullableText,
  prText
} from '../github-operations/github-pr-entity-reply-schema'

export const GITEA_MERGE_METHODS = [
  'merge',
  'squash',
  'rebase',
  'rebase-merge',
  'fast-forward-only'
] as const

export const GITEA_PR_FILE_STATUS = [
  'added',
  'modified',
  'removed',
  'renamed',
  'copied',
  'changed',
  'unchanged'
] as const

const hexColor = z
  .string()
  .regex(/^[0-9a-f]{3}([0-9a-f]{3})?$/, 'Expected a 3 or 6 digit hex color')
  .catch('6b7280')

const labelSchema = z
  .looseObject({
    name: z.string().min(1),
    color: hexColor,
    description: prNullableText('description')
  })
  .transform((label) => ({
    name: label.name,
    color: label.color,
    ...(label.description ? { description: label.description } : {})
  }))

const repoSchema = z
  .looseObject({ host: z.string().min(1), owner: z.string().min(1), repo: z.string().min(1) })
  .transform((repo) => ({ host: repo.host, owner: repo.owner, repo: repo.repo }))

const giteaPrSummaryObject = z.looseObject({
  number: prCount('number'),
  title: z.string().catch(''),
  state: openEnum(PR_STATE, 'open').catch('open'),
  url: prText('url'),
  author: prNullableText('author'),
  authorAvatarUrl: prNullableText('authorAvatarUrl'),
  headRef: z.string().catch(''),
  headLabel: prNullableText('headLabel'),
  baseRef: z.string().catch(''),
  headSha: prNullableText('headSha'),
  createdAt: z.string().catch(''),
  updatedAt: z.string().catch(''),
  mergedAt: prNullableText('mergedAt'),
  draft: prFlag('draft'),
  mergeable: openEnum(MERGEABLE_STATE, 'UNKNOWN').catch('UNKNOWN'),
  labels: salvagedOptional('labels', salvagingArray(labelSchema)),
  additions: prCount('additions'),
  deletions: prCount('deletions'),
  changedFiles: prCount('changedFiles'),
  status: openEnum(CHECK_STATUS, 'neutral').catch('neutral'),
  repo: salvagedOptional('repo', repoSchema)
})

type SummaryFields = z.output<typeof giteaPrSummaryObject>

function summaryFrom(fields: SummaryFields): GiteaPrSummary | null {
  if (fields.number === undefined || fields.repo === undefined) {
    return null
  }
  return {
    number: fields.number,
    title: fields.title,
    state: fields.state,
    url: fields.url ?? '',
    author: fields.author ?? null,
    authorAvatarUrl: fields.authorAvatarUrl ?? null,
    headRef: fields.headRef,
    headLabel: fields.headLabel ?? null,
    baseRef: fields.baseRef,
    headSha: fields.headSha ?? null,
    createdAt: fields.createdAt,
    updatedAt: fields.updatedAt,
    mergedAt: fields.mergedAt ?? null,
    draft: fields.draft ?? false,
    mergeable: fields.mergeable,
    labels: fields.labels ?? [],
    additions: fields.additions ?? 0,
    deletions: fields.deletions ?? 0,
    changedFiles: fields.changedFiles ?? 0,
    status: fields.status,
    repo: fields.repo
  }
}

/** Null for a row without identity, which the list drops rather than rendering as an unnamed PR. */
export const giteaPrSummarySchema = giteaPrSummaryObject.transform(summaryFrom)

const reviewSchema = z
  .looseObject({
    approvedBy: salvagedOptional('approvedBy', salvagingArray(z.string())),
    changesRequestedBy: salvagedOptional('changesRequestedBy', salvagingArray(z.string())),
    commentCount: prCount('commentCount'),
    requestedReviewers: salvagedOptional('requestedReviewers', salvagingArray(z.string())),
    decision: openEnum(
      ['approved', 'changes_requested', 'review_required'] as const,
      undefined
    ).nullable()
  })
  .transform((review): GiteaPrReviewSummary => ({
    approvedBy: review.approvedBy ?? [],
    changesRequestedBy: review.changesRequestedBy ?? [],
    commentCount: review.commentCount ?? 0,
    requestedReviewers: review.requestedReviewers ?? [],
    decision: review.decision ?? null
  }))

const mergeSettingsSchema = z
  .looseObject({
    allowed: salvagedOptional('allowed', salvagingArray(z.enum(GITEA_MERGE_METHODS))),
    default: openEnum(GITEA_MERGE_METHODS, 'merge')
  })
  .transform((settings) => ({
    allowed: settings.allowed ?? [...GITEA_MERGE_METHODS],
    default: settings.default
  }))

const giteaPrDetailsObject = z.looseObject({
  ...giteaPrSummaryObject.shape,
  body: z.string().catch(''),
  mergedBy: prNullableText('mergedBy'),
  mergeCommitSha: prNullableText('mergeCommitSha'),
  mergeBaseSha: prNullableText('mergeBaseSha'),
  commentCount: prCount('commentCount'),
  reviewCommentsCount: prCount('reviewCommentsCount'),
  review: salvagedOptional('review', reviewSchema),
  merge: salvagedOptional('merge', mergeSettingsSchema)
})

export const giteaPrDetailsSchema = giteaPrDetailsObject.transform(
  (details): GiteaPrDetails | null => {
    const summary = summaryFrom(details)
    if (!summary) {
      return null
    }
    return {
      ...summary,
      body: details.body,
      mergedBy: details.mergedBy ?? null,
      mergeCommitSha: details.mergeCommitSha ?? null,
      mergeBaseSha: details.mergeBaseSha ?? null,
      commentCount: details.commentCount ?? 0,
      reviewCommentsCount: details.reviewCommentsCount ?? 0,
      review: details.review ?? {
        approvedBy: [],
        changesRequestedBy: [],
        commentCount: 0,
        requestedReviewers: [],
        decision: null
      },
      merge: details.merge ?? { allowed: [...GITEA_MERGE_METHODS], default: 'merge' }
    }
  }
)

export const giteaPrListPageSchema = z
  .looseObject({
    items: salvagedOptional('items', salvagingArray(giteaPrSummarySchema)),
    page: prCount('page'),
    hasMore: prFlag('hasMore'),
    totalCount: prCount('totalCount').nullable()
  })
  .transform((page): GiteaPrListPage => ({
    items: (page.items ?? []).filter((item): item is GiteaPrSummary => item !== null),
    page: page.page ?? 1,
    hasMore: page.hasMore ?? false,
    totalCount: page.totalCount ?? null
  }))

const checkConclusion = openEnum(
  ['success', 'failure', 'cancelled', 'timed_out', 'neutral', 'skipped', 'pending'] as const,
  undefined
).nullable()

const checkSchema = z
  .looseObject({
    id: z.string().catch(''),
    kind: openEnum(['status', 'action'] as const, 'status'),
    name: z.string().catch(''),
    status: openEnum(['queued', 'in_progress', 'completed'] as const, 'completed'),
    conclusion: checkConclusion,
    description: prNullableText('description'),
    url: prNullableText('url'),
    startedAt: prNullableText('startedAt'),
    completedAt: prNullableText('completedAt')
  })
  .transform((check): GiteaPrCheck => ({
    id: check.id,
    kind: check.kind,
    name: check.name,
    status: check.status,
    conclusion: check.conclusion ?? null,
    description: check.description ?? null,
    url: check.url ?? null,
    startedAt: check.startedAt ?? null,
    completedAt: check.completedAt ?? null
  }))

export const giteaPrChecksSchema = z
  .looseObject({
    headSha: prNullableText('headSha'),
    checks: salvagedOptional('checks', salvagingArray(checkSchema)),
    summary: salvagedOptional(
      'summary',
      z.looseObject({
        total: prCount('total'),
        passed: prCount('passed'),
        failed: prCount('failed'),
        pending: prCount('pending'),
        neutral: prCount('neutral')
      })
    ),
    status: openEnum(CHECK_STATUS, 'neutral').catch('neutral'),
    incomplete: prFlag('incomplete'),
    actionsUnavailable: prFlag('actionsUnavailable')
  })
  .transform((result): GiteaPrChecks => ({
    headSha: result.headSha ?? null,
    checks: result.checks ?? [],
    summary: {
      total: result.summary?.total ?? 0,
      passed: result.summary?.passed ?? 0,
      failed: result.summary?.failed ?? 0,
      pending: result.summary?.pending ?? 0,
      neutral: result.summary?.neutral ?? 0
    },
    status: result.status,
    incomplete: result.incomplete ?? false,
    actionsUnavailable: result.actionsUnavailable ?? false
  }))

const fileSchema = z
  .looseObject({
    path: z.string().min(1),
    oldPath: prNullableText('oldPath'),
    status: openEnum(GITEA_PR_FILE_STATUS, 'modified').catch('modified'),
    additions: z.number().catch(0),
    deletions: z.number().catch(0),
    isBinary: z.boolean().catch(false),
    url: prNullableText('url')
  })
  .transform((file): GiteaPrFile => ({
    path: file.path,
    oldPath: file.oldPath ?? null,
    status: file.status,
    additions: file.additions,
    deletions: file.deletions,
    isBinary: file.isBinary,
    url: file.url ?? null
  }))

export const giteaPrFilesSchema = z
  .looseObject({
    headSha: prNullableText('headSha'),
    files: salvagedOptional('files', salvagingArray(fileSchema)),
    incomplete: prFlag('incomplete')
  })
  .transform((result): GiteaPrFiles => ({
    headSha: result.headSha ?? null,
    files: result.files ?? [],
    incomplete: result.incomplete ?? false
  }))

const diffLineSchema = z
  .looseObject({
    kind: openEnum(['context', 'add', 'delete'] as const, 'context'),
    text: z.string().catch(''),
    oldLineNumber: z.number().int().nonnegative().nullable().catch(null),
    newLineNumber: z.number().int().nonnegative().nullable().catch(null),
    noFinalNewline: prFlag('noFinalNewline')
  })
  .transform((line): GiteaDiffLine => ({
    kind: line.kind,
    text: line.text,
    oldLineNumber: line.oldLineNumber,
    newLineNumber: line.newLineNumber,
    ...(line.noFinalNewline ? { noFinalNewline: true } : {})
  }))

const diffHunkSchema = z
  .looseObject({
    oldStart: z.number().int().nonnegative().catch(0),
    oldLines: z.number().int().nonnegative().catch(0),
    newStart: z.number().int().nonnegative().catch(0),
    newLines: z.number().int().nonnegative().catch(0),
    lines: salvagedOptional('lines', salvagingArray(diffLineSchema))
  })
  .transform((hunk): GiteaDiffHunk => ({
    oldStart: hunk.oldStart,
    oldLines: hunk.oldLines,
    newStart: hunk.newStart,
    newLines: hunk.newLines,
    lines: hunk.lines ?? []
  }))

const diffFileSchema = z
  .looseObject({
    path: z.string().min(1),
    oldPath: prNullableText('oldPath'),
    status: openEnum(GITEA_PR_FILE_STATUS, 'modified').catch('modified'),
    isBinary: z.boolean().catch(false),
    additions: z.number().catch(0),
    deletions: z.number().catch(0),
    hunks: salvagedOptional('hunks', salvagingArray(diffHunkSchema)),
    totalLines: z.number().int().nonnegative().catch(0),
    collapsed: z.boolean().catch(false),
    truncated: z.boolean().catch(false)
  })
  .transform((file): GiteaPrDiff['file'] => ({
    path: file.path,
    oldPath: file.oldPath ?? null,
    status: file.status,
    isBinary: file.isBinary,
    additions: file.additions,
    deletions: file.deletions,
    hunks: file.hunks ?? [],
    totalLines: file.totalLines,
    collapsed: file.collapsed,
    truncated: file.truncated
  }))

export const giteaPrDiffSchema = z
  .looseObject({
    headSha: prNullableText('headSha'),
    file: diffFileSchema.nullable().optional(),
    paths: salvagedOptional('paths', salvagingArray(z.string()))
  })
  .transform((result): GiteaPrDiff => ({
    headSha: result.headSha ?? null,
    file: result.file ?? null,
    paths: result.paths ?? []
  }))

export const giteaMergePrResultSchema: z.ZodType<GiteaMergePrResult, unknown> = z.union([
  z
    .looseObject({
      ok: z.literal(true),
      merged: prFlag('merged'),
      url: prNullableText('url')
    })
    .transform((r) => ({ ok: true as const, merged: r.merged ?? false, url: r.url ?? null })),
  z
    .looseObject({
      ok: z.literal(false),
      code: openEnum(
        ['not_found', 'not_mergeable', 'head_moved', 'forbidden', 'rejected', 'unknown'] as const,
        'unknown'
      ),
      error: prText('error')
    })
    .transform((r) => ({
      ok: false as const,
      code: r.code,
      error:
        r.error ??
        translate('sourceControl.gitea.mergeFailed', 'The pull request could not be merged.')
    }))
])

export const giteaWorkspaceRepoSchema = z
  .looseObject({
    submodulePath: prNullableText('submodulePath'),
    displayName: z.string().min(1),
    initialized: prFlag('initialized'),
    provider: openEnum(['gitea', 'other', 'none'] as const, 'none').catch('none'),
    giteaRepo: salvagedOptional('giteaRepo', repoSchema).nullable(),
    branch: prNullableText('branch'),
    detached: prFlag('detached'),
    headSha: prNullableText('headSha'),
    authMatched: prFlag('authMatched')
  })
  .transform((entry): GiteaWorkspaceRepo => ({
    submodulePath: entry.submodulePath ?? null,
    displayName: entry.displayName,
    initialized: entry.initialized ?? false,
    provider: entry.provider,
    giteaRepo: entry.giteaRepo ?? null,
    branch: entry.branch ?? null,
    detached: entry.detached ?? false,
    headSha: entry.headSha ?? null,
    authMatched: entry.authMatched ?? false
  }))

export const giteaWorkspaceReposSchema = salvagingArray(giteaWorkspaceRepoSchema)
