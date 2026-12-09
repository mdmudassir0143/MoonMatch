import { ActivityIndicator, Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native'
import { fonts, radii, type Theme, type Palette } from '../theme'
import { useTheme, useThemedStyles } from '../useTheme'
import type { IconWeight } from 'phosphor-react-native'
import { Icon, type IconName } from './Icon'

export type ButtonVariant = 'primary' | 'secondary' | 'danger'

interface Props {
  label: string
  onPress: () => void
  /** primary = brand fill · secondary = surface-2 · danger = surface-2 with red text (Break up). */
  variant?: ButtonVariant
  icon?: IconName
  /** Bold by default; `fill` for the Like heart. */
  iconWeight?: IconWeight
  disabled?: boolean
  loading?: boolean
  style?: StyleProp<ViewStyle>
  testID?: string
}

const fg = (colors: Palette): Record<ButtonVariant, string> => ({
  primary: colors.onBrand,
  secondary: colors.text,
  danger: colors.down,
})

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  iconWeight,
  disabled,
  loading,
  style,
  testID,
}: Props) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const inactive = disabled || loading
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.base,
        variant === 'primary' ? styles.primary : styles.secondary,
        pressed && styles.pressed,
        inactive && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg(colors)[variant]} />
      ) : icon ? (
        <Icon name={icon} size={20} color={fg(colors)[variant]} weight={iconWeight} />
      ) : null}
      <Text style={[styles.label, { color: fg(colors)[variant] }]}>{label}</Text>
    </Pressable>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    base: {
      minHeight: 54,
      borderRadius: radii.button,
      paddingHorizontal: 20,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    primary: { backgroundColor: colors.brand },
    secondary: { backgroundColor: colors.surface2 },
    pressed: { opacity: 0.85, transform: [{ scale: 0.985 }] },
    disabled: { opacity: 0.45 },
    label: { fontFamily: fonts.uiBold, fontSize: 16 },
  })
