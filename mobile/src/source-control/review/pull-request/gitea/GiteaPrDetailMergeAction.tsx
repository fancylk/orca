import { useState } from 'react'
import type {
  GiteaMergeMethod,
  GiteaPrDetails
} from '../../../../../../src/shared/source-control/gitea/gitea-pr-types'
import { BottomDrawer } from '../../../../components/bottom-drawer/BottomDrawer'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { giteaDetailsToPrInfo } from '../mobile-gitea-pr-adapter'
import { presentGiteaMerge } from '../mobile-gitea-merge-presentation'
import { GiteaPrMergeAction } from './GiteaPrMergeAction'
import { DEFAULT_GITEA_MERGE_SETTINGS, GiteaPrMergeSheetBody } from './GiteaPrMergeSheet'

/** The detail's merge action and method sheet, reading the live head so a push is never merged unseen. */
export function GiteaPrDetailMergeAction({
  gitea,
  headSha,
  onMerge
}: {
  gitea: GiteaPrDetails
  headSha: string | null
  onMerge: (
    method: GiteaMergeMethod,
    reviewedHeadSha: string | null
  ) => Promise<{ ok: true } | { ok: false; error: string }>
}) {
  const t = useMobileTranslation()
  const [mergeOpen, setMergeOpen] = useState(false)
  const [merging, setMerging] = useState(false)
  const [mergeError, setMergeError] = useState<string | null>(null)
  const pr = giteaDetailsToPrInfo(gitea)
  const merge = presentGiteaMerge(pr, gitea.merge.default, t, gitea.merge)
  const runMerge = async (method: GiteaMergeMethod, reviewedHeadSha: string | null) => {
    setMerging(true)
    setMergeError(null)
    const outcome = await onMerge(method, reviewedHeadSha)
    setMerging(false)
    if (!outcome.ok) {
      setMergeError(outcome.error)
      return false
    }
    return true
  }
  return (
    <>
      <GiteaPrMergeAction
        pr={pr}
        settings={gitea.merge}
        mergedBaseRef={gitea.baseRef}
        error={mergeError}
        busy={merging}
        onPress={() => {
          setMergeError(null)
          setMergeOpen(true)
        }}
      />
      <BottomDrawer visible={mergeOpen} onClose={() => setMergeOpen(false)} dismissible={!merging}>
        <GiteaPrMergeSheetBody
          number={gitea.number}
          base={gitea.baseRef || 'main'}
          settings={gitea.merge ?? DEFAULT_GITEA_MERGE_SETTINGS}
          canMerge={merge.enabled}
          reason={merge.enabled ? null : merge.hint}
          reviewedHeadSha={headSha}
          busy={merging}
          error={mergeError}
          onClose={() => setMergeOpen(false)}
          onMerge={runMerge}
        />
      </BottomDrawer>
    </>
  )
}
