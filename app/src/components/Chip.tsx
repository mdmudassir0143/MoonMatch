import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { colors, fonts } from '../theme'
import { Icon, type IconName } from './Icon'

export type ChipTone = 'green' | 'red' | 'neutral'

const toneColor: Record<ChipTone, string> = { green: colors.up, red: colors.down, neutral: colors.text }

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
  const color = toneColor[tone]
  return (
    <View style={[styles.chip, icon ? styles.withIcon : null, style]}>
      {icon ? <Icon name={icon} size={16} color={color} /> : null}
      <Text style={[styles.label, { color }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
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
