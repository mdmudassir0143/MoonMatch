import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { fonts, type Theme, type Palette } from '../theme'
import { useTheme, useThemedStyles } from '../useTheme'
import { Icon, type IconName } from './Icon'

export type ChipTone = 'green' | 'red' | 'neutral'

const toneColor = (colors: Palette): Record<ChipTone, string> => ({
  green: colors.up,
  red: colors.down,
  neutral: colors.text,
})
/** Green and red chips sit on their own tint (full-colour text on a light wash of it); neutral on surface2. */
const toneFill = (colors: Palette): Record<ChipTone, string> => ({
  green: colors.upTint,
  red: colors.downTint,
  neutral: colors.surface2,
})

/** Small flag/fact chip ("No mint auth", "Top 10 own 65%", "$2.4M"). */
export function Chip({
  label,
  tone = 'neutral',
  icon,
  style,
}: {
  label: string
  tone?: ChipTone
  icon?: IconName
  style?: StyleProp<ViewStyle>
}) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const color = toneColor(colors)[tone]
  return (
    <View style={[styles.chip, { backgroundColor: toneFill(colors)[tone] }, icon ? styles.withIcon : null, style]}>
      {icon ? <Icon name={icon} size={16} color={color} /> : null}
      <Text style={[styles.label, { color }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 4,
      backgroundColor: colors.surface2,
      borderRadius: 10,
      paddingVertical: 6,
      paddingHorizontal: 10,
    },
    withIcon: { paddingLeft: 7 },
    label: { fontFamily: fonts.uiSemiBold, fontSize: 13 },
  })
