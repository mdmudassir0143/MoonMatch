import { router } from 'expo-router'
import { useEffect } from 'react'
import { Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated'
import { Avatar } from '../components/Avatar'
import { Button } from '../components/Button'
import { Icon } from '../components/Icon'
import { copy } from '../copy'
import { openShare } from '../share/shareStore'
import { colors, fonts, typography } from '../theme'
import { formatPrice } from './format'
import { solscanUrl, useMatchOverlay, type MatchInfo } from './matchOverlayStore'

/**
 * "It's a Match" — full screen and persistent: it stays until the user picks Message, Keep swiping
 * (or Android back). Solscan and Share keep it open.
 */
export function MatchScreen({ match, onClose }: { match: MatchInfo; onClose: () => void }) {
  const pop = useSharedValue(0.6)
  useEffect(() => {
    pop.value = withSpring(1, { damping: 10, stiffness: 140 })
  }, [pop])
  const titleStyle = useAnimatedStyle(() => ({ transform: [{ rotate: '-4deg' }, { scale: pop.value }] }))

  const message = () => {
    if (match.syncing) return
    onClose()
    router.push(`/chat/${match.mint}`)
  }
  const receipt = () => {
    Linking.openURL(solscanUrl(match)).catch(() => {})
  }
  const share = () =>
    openShare({
      variant: 'match',
      data: { symbol: match.symbol, imageUrl: match.imageUrl, changePct: 0, tasteScore: null },
    })

  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <Animated.Text style={[styles.title, titleStyle]}>{copy.itsAMatch}</Animated.Text>
        <View style={styles.pair}>
          <Avatar name="you" label="YOU" size={104} style={[styles.pairAvatar, styles.you]} />
          <Avatar name={match.symbol} uri={match.imageUrl} size={104} style={styles.pairAvatar} />
        </View>
        <Text style={styles.line}>{copy.likedEachOther(match.symbol, formatPrice(match.priceUsd))}</Text>
        <View style={styles.actions}>
          <Button
            label={copy.sendMessage(match.symbol)}
            icon="chat-circle-dots"
            onPress={message}
            disabled={!!match.syncing}
          />
          {match.syncing ? <Text style={styles.syncing}>{copy.syncingMatch}</Text> : null}
          <Button label={copy.keepSwiping} variant="secondary" onPress={onClose} />
        </View>
        <View style={styles.links}>
          <Pressable onPress={receipt} hitSlop={10} accessibilityRole="link" style={styles.link}>
            <Icon name="receipt" size={18} color={colors.crush} />
            <Text style={[styles.linkText, { color: colors.crush }]}>{copy.solscanReceipt}</Text>
          </Pressable>
          <Pressable onPress={share} hitSlop={10} accessibilityRole="button" style={styles.link}>
            <Icon name="share-network" size={18} color={colors.text} />
            <Text style={styles.linkText}>{copy.share}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  )
}

/** Mount once at the root; shows whatever match `useSwipeActions` / `useSwap` recorded. */
export function MatchOverlayHost() {
  const match = useMatchOverlay((s) => s.match)
  const hide = useMatchOverlay((s) => s.hide)
  if (!match) return null
  return <MatchScreen key={match.signature} match={match} onClose={hide} />
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  title: { ...typography.display, color: colors.brand, fontSize: 64, lineHeight: 64, textAlign: 'center' },
  pair: { flexDirection: 'row', marginTop: 36, marginBottom: 20 },
  pairAvatar: { borderColor: colors.text },
  you: { marginRight: -18, zIndex: 1 },
  line: { ...typography.muted, fontSize: 15, textAlign: 'center', marginBottom: 28 },
  actions: { alignSelf: 'stretch', gap: 10 },
  syncing: { ...typography.muted, fontSize: 13, textAlign: 'center', marginTop: -2 },
  links: { flexDirection: 'row', gap: 28, marginTop: 22 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  linkText: { fontFamily: fonts.uiSemiBold, fontSize: 14, color: colors.text },
})
