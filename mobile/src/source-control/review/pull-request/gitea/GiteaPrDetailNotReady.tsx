import { View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { ChevronLeft } from 'lucide-react-native'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { themedStyleSheet, useThemedStyles } from '../../../../theme/themed-styles'
import { NavBar } from '../../../../components/nav-bar/NavBar'
import { NavBarButton } from '../../../../components/nav-bar/NavBarButton'
import {
  MobileLoadErrorState,
  MobileStateView
} from '../../../../components/feedback/MobileStateView'

/** The detail before its read lands: a failed read explains itself, otherwise the page is still loading. */
export function GiteaPrDetailNotReady({
  onBack,
  error,
  onRetry
}: {
  onBack: () => void
  error: unknown
  onRetry: () => void
}) {
  const styles = useThemedStyles(stylesSheet)
  const t = useMobileTranslation()
  return (
    <View style={styles.container}>
      <SafeAreaView edges={['top']}>
        <NavBar
          leading={
            <NavBarButton
              icon={ChevronLeft}
              onPress={onBack}
              accessibilityLabel={t('common.back', 'Back')}
            />
          }
          title={t('pullRequest.gitea.pullRequest', 'Pull request')}
        />
      </SafeAreaView>
      {error ? (
        <MobileLoadErrorState error={error} onRetry={onRetry} />
      ) : (
        <MobileStateView
          loading
          title={t('components.prSidebar.loading', 'Loading pull request…')}
        />
      )}
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  container: { flex: 1, backgroundColor: colors.bgBase }
}))
