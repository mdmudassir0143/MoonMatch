import { Pressable, ScrollView, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native'
import { fonts, type Theme } from '../theme'
import { useTheme, useThemedStyles } from '../useTheme'
import { Icon, type IconName } from './Icon'

export interface SegmentOption<T> {
  id: T
  label?: string
  icon?: IconName
  /** Required when there is no label (icon-only pill). */
  accessibilityLabel?: string
}

/** Pill tabs (Passport tabs, deck tabs): the active pill is inverted (text colour fill, background-colour label). */
export function Segmented<T>({
  options,
  value,
  onChange,
  style,
}: {
  options: SegmentOption<T>[]
  value: T
  onChange: (next: T) => void
  style?: StyleProp<ViewStyle>
}) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.row, style]}>
      {options.map((o, i) => {
        const active = o.id === value
        const fg = active ? colors.ink : colors.muted
        return (
          <Pressable
            key={o.label ?? o.accessibilityLabel ?? String(i)}
            accessibilityRole="tab"
            accessibilityLabel={o.accessibilityLabel ?? o.label}
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.id)}
            style={[styles.pill, active && styles.active]}
          >
            {o.icon ? <Icon name={o.icon} size={16} color={fg} /> : null}
            {o.label ? <Text style={[styles.label, { color: fg }]}>{o.label}</Text> : null}
          </Pressable>
        )
      })}
    </ScrollView>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    row: { flexDirection: 'row', gap: 8 },
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: 36,
      paddingHorizontal: 14,
      borderRadius: 999,
      backgroundColor: colors.surface,
    },
    active: { backgroundColor: colors.text },
    label: { fontFamily: fonts.uiSemiBold, fontSize: 14 },
  })
