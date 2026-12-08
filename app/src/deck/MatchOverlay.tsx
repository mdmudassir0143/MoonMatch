import { Image } from 'expo-image'
import { useEffect, useState } from 'react'
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { openShare } from '../share/shareStore'
import { colors, fontSizes, radii, spacing } from '../theme'
import { solscanUrl, useMatchOverlay, type MatchInfo } from './matchOverlayStore'

export const MATCH_AUTO_DISMISS_MS = 1500

export function MatchOverlay({ match, onClose }: { match: MatchInfo; onClose: () => void }) {
  const [pinned, setPinned] = useState(false)
  const scale = useSharedValue(0.4)
  const opacity = useSharedValue(0)
  const heart = useSharedValue(1)

  useEffect(() => {
    opacity.value = withTiming(1, { duration: 180 })
    scale.value = withSpring(1, { damping: 9, stiffness: 140 })
    heart.value = withSequence(withTiming(1.25, { duration: 260 }), withSpring(1))
  }, [opacity, scale, heart])

  useEffect(() => {
    if (pinned) return
    const t = setTimeout(onClose, MATCH_AUTO_DISMISS_MS)
    return () => clearTimeout(t)
  }, [pinned, onClose])

  const card = useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ scale: scale.value }] }))
  const heartStyle = useAnimatedStyle(() => ({ transform: [{ scale: heart.value }] }))

  return (
    <Pressable style={styles.backdrop} onPress={onClose}>
      <Animated.View style={[styles.card, card]}>
        {match.imageUrl ? (
          <Image source={{ uri: match.imageUrl }} style={styles.image} />
        ) : (
          <View style={[styles.image, styles.imageFallback]} />
        )}
        <Animated.Text style={[styles.heart, heartStyle]}>💘</Animated.Text>
        <Text style={styles.title}>It&apos;s a Match! 💘</Text>
        <Text style={styles.symbol}>${match.symbol}</Text>
        <Pressable
          onPress={() => {
            setPinned(true)
            Linking.openURL(solscanUrl(match)).catch(() => {})
          }}
        >
          <Text style={styles.link}>View on Solscan</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            setPinned(true)
            openShare({
              variant: 'match',
              data: { symbol: match.symbol, imageUrl: match.imageUrl, changePct: 0, tasteScore: null },
            })
          }}
          style={styles.share}
        >
          <Text style={styles.shareText}>Share</Text>
        </Pressable>
      </Animated.View>
    </Pressable>
  )
}

/** Mount once in the deck screen; renders whatever `useSwipeActions` queued. */
export function MatchOverlayHost() {
  const match = useMatchOverlay((s) => s.match)
  const hide = useMatchOverlay((s) => s.hide)
  if (!match) return null
  return <MatchOverlay key={match.signature} match={match} onClose={hide} />
}

const styles = StyleSheet.create({
  backdrop: {
    ...(StyleSheet.absoluteFill as object),
    backgroundColor: 'rgba(11,11,18,0.82)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 50,
  },
  card: {
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.primary,
  },
  image: { width: 120, height: 120, borderRadius: 60, backgroundColor: colors.surfaceAlt },
  imageFallback: { borderWidth: 1, borderColor: colors.border },
  heart: { fontSize: 44 },
  title: { color: colors.text, fontSize: fontSizes.xl, fontWeight: '900' },
  symbol: { color: colors.green, fontSize: fontSizes.lg, fontWeight: '800' },
  share: {
    backgroundColor: colors.primary,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  shareText: { color: colors.primaryText, fontWeight: '800', fontSize: fontSizes.md },
  link: { color: colors.info, fontSize: fontSizes.sm, textDecorationLine: 'underline', paddingTop: spacing.sm },
})
