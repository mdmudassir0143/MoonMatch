import { router } from 'expo-router'
import { useEffect } from 'react'
import { Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated'
import { Avatar } from '../components/Avatar'
import { Button } from '../components/Button'
import { Icon } from '../components/Icon'
import { copy } from '../copy'
import { openShare } from '../share/shareStore'
import { fonts, radii, type Theme } from '../theme'
import { useTheme, useThemedStyles } from '../useTheme'
import { formatEntryPrice, formatUsd } from '../dates/money'
import { formatPrice } from './format'
import { solscanUrl, useMatchOverlay, type DatePosition, type MatchInfo } from './matchOverlayStore'

function PositionRow({ label, value }: { label: string; value: string }) {
  const styles = useThemedStyles(makeStyles)

  return (
    <View style={styles.posRow}>
      <Text style={styles.posLabel}>{label}</Text>
      <Text style={styles.posValue}>{value}</Text>
    </View>
  )
}

/** "Your position" / "Practice position · Flirt": invested, holding, entry (and Bankroll left in Practice). */
function PositionBlock({ position, symbol, practice }: { position: DatePosition; symbol: string; practice: boolean }) {
  const styles = useThemedStyles(makeStyles)

  return (
    <View style={styles.pos} testID="date-position">
      <View style={styles.posHead}>
        <Text style={styles.eyebrow}>{practice ? copy.dating.practicePosition : copy.dating.yourPosition}</Text>
        {practice ? (
          <Text testID="flirt-badge" style={styles.paper}>
            {copy.dating.paper}
          </Text>
        ) : null}
      </View>
      <PositionRow label={copy.dating.invested} value={formatUsd(position.investedUsd)} />
      <PositionRow
        label={copy.dating.holding}
        value={position.holding === null ? symbol : `${position.holding} ${symbol}`}
      />
      <PositionRow label={copy.dating.entryPrice} value={formatEntryPrice(position.entryPriceUsd)} />
      {practice && position.bankrollLeftUsd !== undefined && position.bankrollLeftUsd !== null ? (
        <PositionRow label={copy.dating.bankrollLeft} value={formatUsd(position.bankrollLeftUsd)} />
      ) : null}
    </View>
  )
}

/**
 * "It's a date" (the date flow: tier line and the position it opened), or "It's a Match" for a match recorded
 * outside it. Full screen and persistent: it stays until the user picks Message, Keep swiping
 * (or Android back). Solscan and Share keep it open.
 */
export function MatchScreen({ match, onClose }: { match: MatchInfo; onClose: () => void }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const pop = useSharedValue(0.6)
  useEffect(() => {
    pop.value = withSpring(1, { damping: 10, stiffness: 140 })
  }, [pop])
  const titleStyle = useAnimatedStyle(() => ({ transform: [{ rotate: '-4deg' }, { scale: pop.value }] }))
  const dated = match.tier !== undefined
  const practice = match.network === 'devnet'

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
        <Animated.Text style={[styles.title, titleStyle]}>
          {dated ? copy.dating.itsADate : copy.itsAMatch}
        </Animated.Text>
        <View style={styles.pair}>
          <Avatar name="you" label="YOU" size={104} style={[styles.pairAvatar, styles.you]} />
          <Avatar name={match.symbol} uri={match.imageUrl} size={104} style={styles.pairAvatar} />
        </View>
        {dated && match.tier ? (
          <Text style={styles.line}>
            {`${copy.dating.matchLine(match.network, match.tier)} `}
            <Text style={styles.lineSymbol}>{match.symbol}</Text>
          </Text>
        ) : (
          <Text style={styles.line}>{copy.likedEachOther(match.symbol, formatPrice(match.priceUsd))}</Text>
        )}
        {dated && match.position ? (
          <PositionBlock position={match.position} symbol={match.symbol} practice={practice} />
        ) : null}
        {dated && match.bankrollShort ? (
          <Text style={styles.short} testID="bankroll-short">
            {copy.dating.bankrollShort}
          </Text>
        ) : null}
        <View style={styles.actions}>
          <Button
            label={copy.sendMessage(match.symbol)}
            icon="chat-circle-dots"
            onPress={message}
            disabled={!!match.syncing}
          />
          {match.syncing ? (
            <Text style={styles.syncing}>{dated ? copy.dating.savingDate : copy.syncingMatch}</Text>
          ) : null}
          <Button label={copy.keepSwiping} variant="secondary" onPress={onClose} />
        </View>
        <View style={styles.links}>
          <Pressable onPress={receipt} hitSlop={10} accessibilityRole="link" style={styles.link}>
            <Icon name="receipt" size={18} color={colors.crush} />
            <Text style={[styles.linkText, { color: colors.crush }]}>
              {dated && practice ? copy.dating.devnetReceipt : copy.solscanReceipt}
            </Text>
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

const makeStyles = ({ colors, typography }: Theme) =>
  StyleSheet.create({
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
    line: { ...typography.muted, fontSize: 15, textAlign: 'center', marginBottom: 20 },
    lineSymbol: { fontFamily: fonts.uiBold, color: colors.text },
    pos: {
      alignSelf: 'stretch',
      backgroundColor: colors.surface2,
      borderRadius: radii.md,
      padding: 14,
      gap: 6,
      marginBottom: 20,
    },
    posHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 },
    eyebrow: { ...typography.eyebrow },
    paper: {
      fontFamily: fonts.uiBold,
      fontSize: 11,
      letterSpacing: 0.6,
      textTransform: 'uppercase',
      color: colors.crush,
      backgroundColor: colors.crushTint,
      borderRadius: 6,
      paddingHorizontal: 6,
      paddingVertical: 2,
      overflow: 'hidden',
    },
    posRow: { flexDirection: 'row', justifyContent: 'space-between' },
    posLabel: { fontFamily: fonts.ui, color: colors.muted, fontSize: 14 },
    posValue: { fontFamily: fonts.uiBold, color: colors.text, fontSize: 14 },
    short: { ...typography.muted, fontSize: 13, textAlign: 'center', marginBottom: 20, color: colors.warn },
    actions: { alignSelf: 'stretch', gap: 10 },
    syncing: { ...typography.muted, fontSize: 13, textAlign: 'center', marginTop: -2 },
    links: { flexDirection: 'row', gap: 28, marginTop: 22 },
    link: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
    linkText: { fontFamily: fonts.uiSemiBold, fontSize: 14, color: colors.text },
  })
