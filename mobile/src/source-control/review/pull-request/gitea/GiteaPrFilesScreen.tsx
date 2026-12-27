import { View } from 'react-native'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { spacing } from '../../../../theme/mobile-theme'
import { ScreenFrame, type ScreenProps } from '../pr-tab-screen-frame'
import { readyPrData } from '../use-mobile-pr-tab'
import { GiteaPrFilesList } from './GiteaPrFilesList'

/** The PR tab's Files screen: the shown PR's changed files, each opening the diff reader over it. */
export function GiteaPrFilesScreen({ tab, onBack }: ScreenProps) {
  const t = useMobileTranslation()
  const data = readyPrData(tab)
  const files = data?.giteaFiles ?? []
  const headSha = data?.pr.headSha ?? null
  const viewedScope =
    data?.gitea && headSha
      ? { hostId: tab.hostId, repo: data.gitea.repo, number: data.pr.number, headSha }
      : null
  return (
    <ScreenFrame
      title={t('pullRequest.gitea.filesTitle', 'Files')}
      subtitle={
        files.length === 1
          ? t('pullRequest.gitea.filesChanged_one', '{{count}} file', { count: 1 })
          : t('pullRequest.gitea.filesChanged_other', '{{count}} files', { count: files.length })
      }
      onBack={onBack}
      backLabel={t('pullRequest.screens.back', 'Back to pull request')}
    >
      <View style={{ flex: 1, paddingHorizontal: spacing.sm }}>
        <GiteaPrFilesList
          files={files}
          incomplete={data?.giteaFilesIncomplete ?? false}
          viewedScope={viewedScope}
          onOpenFile={(file) => tab.openDiffScreen(file.path)}
        />
      </View>
    </ScreenFrame>
  )
}
