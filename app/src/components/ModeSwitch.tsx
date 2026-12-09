import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { copy } from '../copy'
import { useStore } from '../state/store'
import { colors, fonts, radii } from '../theme'
import { requestNetwork } from './NetworkToggle'

const OPTIONS = [
  { id: 'devnet', label: copy.practice, a11y: 'Practice mode' },
  { id: 'mainnet', label: copy.real, a11y: 'Real mode' },
] as const

const PAD = 2

/**
 * Compact Practice | Real switch for the deck header. A thumb slides under the active side (brand colour for
 * Real). Switching to Real goes through the Real-mode dialog (`requestNetwork`); Practice is instant. `disabled`
 * locks it while a swipe is in progress.
 */
export function ModeSwitch({ disabled = false }: { disabled?: boolean }) {
  const network = useStore((s) => s.network)
  const [half, setHalf] = useState(0)
  const x = useSharedValue(network === 'mainnet' ? 1 : 0)
  useEffect(() => {
    x.value = withTiming(network === 'mainnet' ? 1 : 0, { duration: 180 })
  }, [network, x])
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * half }] }))
  const onLayout = (e: LayoutChangeEvent) => setHalf((e.nativeEvent.layout.width - PAD * 2) / 2)

  return (
    <View style={[styles.track, disabled && styles.locked]} onLayout={onLayout} testID="mode-switch">
      <Animated.View
        pointerEvents="none"
        style={[
          styles.thumb,
          { width: half, backgroundColor: network === 'mainnet' ? colors.brand : colors.text },
          thumb,
        ]}
      />
      {OPTIONS.map((o) => {
        const active = o.id === network
        return (
          <Pressable
            key={o.id}
            accessibilityRole="switch"
            accessibilityLabel={o.a11y}
            accessibilityState={{ checked: active, disabled }}
            disabled={disabled}
            hitSlop={4}
            onPress={() => void requestNetwork(o.id)}
            style={styles.side}
          >
            <Text
              style={[
                styles.label,
                { color: active ? (o.id === 'mainnet' ? colors.onBrand : colors.ink) : colors.muted },
              ]}
            >
              {o.label}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    padding: PAD,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
  },
  thumb: { position: 'absolute', top: PAD, bottom: PAD, left: PAD, borderRadius: radii.pill },
  side: { minHeight: 28, minWidth: 64, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  label: { fontFamily: fonts.uiSemiBold, fontSize: 13 },
  locked: { opacity: 0.45 },
})
