import { Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { radii, spacing, type } from '../../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../../theme/themed-styles'
import { useMobileColorScheme } from '../../../../theme/use-mobile-color-scheme'
import { resolveGiteaLabelColors } from './gitea-label-color'

export function GiteaLabelPills({
  labels,
  limit,
  compact = false,
  style
}: {
  labels: readonly { name: string; color?: string | null }[]
  limit?: number
  compact?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const styles = useThemedStyles(stylesSheet)
  const scheme = useMobileColorScheme()
  if (labels.length === 0) {
    return null
  }
  const shown = limit !== undefined ? labels.slice(0, limit) : labels
  return (
    <View style={[styles.row, style]}>
      {shown.map((label) => {
        const adapted = resolveGiteaLabelColors(label.color ?? '', scheme)
        return (
          <View
            key={label.name}
            style={[
              styles.pill,
              compact && styles.pillCompact,
              adapted && {
                backgroundColor: adapted.backgroundColor,
                borderColor: adapted.borderColor
              }
            ]}
          >
            <Text
              style={[
                compact ? styles.textCompact : styles.text,
                adapted && { color: adapted.textColor }
              ]}
              numberOfLines={1}
            >
              {label.name}
            </Text>
          </View>
        )
      })}
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  pill: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.bgRaised
  },
  pillCompact: { paddingVertical: 1 },
  text: { ...type.meta, fontWeight: '600', color: colors.textPrimary },
  textCompact: { ...type.badge, color: colors.textPrimary }
}))
