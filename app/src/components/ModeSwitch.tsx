import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { copy } from '../copy'
import { Icon } from './Icon'
import { useStore } from '../state/store'
import { fonts, radii, type Theme } from '../theme'
import { useTheme, useThemedStyles } from '../useTheme'
import { requestNetwork } from './NetworkToggle'

const OPTIONS = [
  { id: 'devnet', label: copy.practice, a11y: 'Flirt mode', icon: 'heart' },
  { id: 'mainnet', label: copy.real, a11y: 'Commit mode', icon: 'diamond' },
] as const

const PAD = 2

/**
 * Compact Flirt | Commit switch for the deck header. A thumb slides under the active side (brand colour for
 * Commit). Switching to Commit goes through the Commit dialog (`requestNetwork`); Flirt is instant. `disabled`
 * locks it while a swipe is in progress. `block` is the full-width version with icons (Me tab's Mode card).
 */
export function ModeSwitch({ disabled = false, block = false }: { disabled?: boolean; block?: boolean }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const network = useStore((s) => s.network)
  const [half, setHalf] = useState(0)
  const x = useSharedValue(network === 'mainnet' ? 1 : 0)
  useEffect(() => {
    x.value = withTiming(network === 'mainnet' ? 1 : 0, { duration: 180 })
  }, [network, x])
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * half }] }))
  const pad = block ? PAD + 1 : PAD
  const onLayout = (e: LayoutChangeEvent) => setHalf((e.nativeEvent.layout.width - pad * 2) / 2)

  return (
    <View
      style={[styles.track, block && styles.blockTrack, disabled && styles.locked]}
      onLayout={onLayout}
      testID="mode-switch"
    >
      <Animated.View
        pointerEvents="none"
        style={[
          styles.thumb,
          block && styles.blockThumb,
          { width: half, backgroundColor: network === 'mainnet' ? colors.brand : colors.knob },
          thumb,
        ]}
      />
      {OPTIONS.map((o) => {
        const active = o.id === network
        const fg = active ? (o.id === 'mainnet' ? colors.onBrand : colors.onKnob) : colors.muted
        return (
          <Pressable
            key={o.id}
            accessibilityRole="switch"
            accessibilityLabel={o.a11y}
            accessibilityState={{ checked: active, disabled }}
            disabled={disabled}
            hitSlop={4}
            onPress={() => void requestNetwork(o.id)}
            style={[styles.side, block && styles.blockSide]}
          >
            {block ? <Icon name={o.icon} size={16} color={fg} /> : null}
            <Text style={[styles.label, block && styles.blockLabel, { color: fg }]}>{o.label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

const makeStyles = ({ colors, mode }: Theme) =>
  StyleSheet.create({
    track: {
      flexDirection: 'row',
      padding: PAD,
      borderRadius: radii.pill,
      backgroundColor: colors.surface2,
    },
    thumb: {
      position: 'absolute',
      top: PAD,
      bottom: PAD,
      left: PAD,
      borderRadius: radii.pill,
      // The light knob is white on a light track: a small shadow lifts it.
      ...(mode === 'light' ? { elevation: 1, shadowColor: colors.shadow } : null),
    },
    side: { minHeight: 28, minWidth: 64, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
    label: { fontFamily: fonts.uiSemiBold, fontSize: 13 },
    blockTrack: { padding: PAD + 1, borderRadius: radii.md },
    blockThumb: { top: PAD + 1, bottom: PAD + 1, left: PAD + 1, borderRadius: radii.md - 3 },
    blockSide: { flex: 1, flexDirection: 'row', gap: 6, minHeight: 40 },
    blockLabel: { fontFamily: fonts.uiBold, fontSize: 15 },
    locked: { opacity: 0.45 },
  })
