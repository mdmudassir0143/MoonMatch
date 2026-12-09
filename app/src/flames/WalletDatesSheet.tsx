import type { Network, WalletDate } from '@moonmatch/shared'
import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { api } from '../api'
import { Avatar } from '../components/Avatar'
import { copyAddress } from '../components/clipboard'
import { Icon } from '../components/Icon'
import { copy } from '../copy'
import { formatSincePct, relativeAge, shortWallet } from '../deck/format'
import { fonts, radii, spacing, type Theme } from '../theme'
import { useTheme, useThemedStyles } from '../useTheme'

/** The Hall of Flames row the sheet was opened from. */
export interface DatesSheetTarget {
  wallet: string
  hitRate: number
  picks: number
  /** Taste Score as shown on the row ("+142%", "n/a"). */
  scoreText: string
}

/** Bottom sheet listing a wallet's public dates on the Hall's current network; a row opens the token profile. */
export function WalletDatesSheet({
  target,
  network,
  onClose,
}: {
  target: DatesSheetTarget | null
  network: Network
  onClose: () => void
}) {
  return (
    <Modal visible={target !== null} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      {target ? <Sheet target={target} network={network} onClose={onClose} /> : null}
    </Modal>
  )
}

function Sheet({ target, network, onClose }: { target: DatesSheetTarget; network: Network; onClose: () => void }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const q = useQuery({
    queryKey: ['wallet-dates', target.wallet, network],
    queryFn: () => api.walletDates(target.wallet, network),
  })
  const dates = q.data?.dates ?? []
  const open = (d: WalletDate) => {
    onClose()
    router.push(`/token/${d.mint}?network=${network}`)
  }

  let body
  if (q.isPending) body = <DatesSkeleton />
  else if (q.isError)
    body = (
      <View style={styles.state}>
        <Icon name="warning-circle" size={32} color={colors.muted} />
        <Text style={styles.stateText}>{copy.flames.datesError}</Text>
        <Pressable
          onPress={() => void q.refetch()}
          style={styles.retry}
          accessibilityRole="button"
          accessibilityLabel={copy.flames.retryDates}
        >
          <Text style={styles.retryText}>Retry</Text>
        </Pressable>
      </View>
    )
  else if (dates.length === 0)
    body = (
      <View style={styles.state}>
        <Icon name="heart" size={32} color={colors.muted} />
        <Text style={styles.stateText}>{copy.flames.noDates}</Text>
      </View>
    )
  else
    body = (
      <FlatList
        data={dates}
        keyExtractor={(d) => `${d.mint}-${d.swipedAt}`}
        style={styles.list}
        renderItem={({ item }) => <DateRow d={item} onPress={() => open(item)} />}
      />
    )

  return (
    <View style={styles.backdrop}>
      <Pressable style={styles.dismissArea} onPress={onClose} accessibilityElementsHidden />
      <SafeAreaView edges={['bottom']} style={styles.sheet} testID="dates-sheet">
        <View style={styles.handle} />
        <View style={styles.header}>
          <View style={styles.grow}>
            <Text style={styles.title} numberOfLines={1} accessibilityRole="header">
              {shortWallet(target.wallet)}
            </Text>
            <Text style={styles.stats}>{copy.flames.statsLine(target.hitRate, target.picks, target.scoreText)}</Text>
          </View>
          <Pressable
            onPress={() => copyAddress(target.wallet)}
            accessibilityRole="button"
            accessibilityLabel={copy.flames.copyAddress}
            hitSlop={8}
            style={styles.iconButton}
          >
            <Icon name="copy" size={20} color={colors.text} />
          </Pressable>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={copy.flames.closeDates}
            hitSlop={8}
            style={styles.iconButton}
          >
            <Icon name="x" size={20} color={colors.muted} />
          </Pressable>
        </View>
        <Text style={styles.eyebrow}>{copy.dates}</Text>
        {body}
      </SafeAreaView>
    </View>
  )
}

function DateRow({ d, onPress }: { d: WalletDate; onPress: () => void }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const p = d.changePct
  const known = p !== null && Number.isFinite(p)
  const tint = !known ? colors.muted : p < 0 ? colors.down : colors.up
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={copy.openProfile(d.symbol)}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Avatar name={d.symbol} uri={d.imageUrl} size={40} />
      <View style={styles.grow}>
        <View style={styles.nameRow}>
          <Text style={styles.symbol} numberOfLines={1}>
            {d.symbol}
          </Text>
          {d.kind === 'super' ? (
            <Icon name="star" size={14} color={colors.crush} weight="fill" testID={`crush-${d.mint}`} />
          ) : null}
        </View>
        <Text style={styles.when}>{copy.flames.matchedAgo(relativeAge(d.swipedAt) ?? 'n/a')}</Text>
      </View>
      <View style={styles.change}>
        {known ? <Icon name={p < 0 ? 'trend-down' : 'trend-up'} size={14} color={tint} /> : null}
        <Text style={[styles.changeText, { color: tint }]}>
          {known ? formatSincePct(p, { unsigned: true }) : 'n/a'}
        </Text>
      </View>
    </Pressable>
  )
}

function DatesSkeleton() {
  const styles = useThemedStyles(makeStyles)

  return (
    <View testID="dates-skeleton" style={styles.skeleton}>
      {[0, 1, 2, 3].map((i) => (
        <View key={i} style={styles.skRow}>
          <View style={styles.skAvatar} />
          <View style={styles.skLines}>
            <View style={[styles.skLine, { width: '40%' }]} />
            <View style={[styles.skLine, { width: '60%' }]} />
          </View>
        </View>
      ))}
    </View>
  )
}

const makeStyles = ({ colors, typography }: Theme) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' },
    dismissArea: { flex: 1 },
    sheet: {
      maxHeight: '80%',
      backgroundColor: colors.surface,
      borderTopLeftRadius: radii.lg,
      borderTopRightRadius: radii.lg,
      paddingHorizontal: 20,
      paddingBottom: 12,
    },
    handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line, marginTop: 10 },
    header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingTop: 14 },
    grow: { flex: 1, minWidth: 0 },
    title: { fontFamily: fonts.mono, fontSize: 22, color: colors.text },
    stats: { ...typography.muted, fontSize: 13, marginTop: 4 },
    iconButton: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.surface2,
      alignItems: 'center',
      justifyContent: 'center',
    },
    eyebrow: { ...typography.eyebrow, fontSize: 11, marginTop: spacing.md, marginBottom: spacing.xs },
    list: { flexGrow: 0 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      minHeight: 56,
      paddingVertical: spacing.sm,
      marginHorizontal: -spacing.sm,
      paddingHorizontal: spacing.sm,
      borderRadius: radii.md,
    },
    pressed: { backgroundColor: colors.surface2 },
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    symbol: { fontFamily: fonts.uiBold, color: colors.text, fontSize: 15, flexShrink: 1 },
    when: { fontFamily: fonts.ui, color: colors.muted, fontSize: 13, marginTop: 2 },
    change: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    changeText: { fontFamily: fonts.uiSemiBold, fontSize: 14, fontVariant: ['tabular-nums'] },
    state: { alignItems: 'center', gap: 12, paddingVertical: spacing.lg },
    stateText: { fontFamily: fonts.uiSemiBold, color: colors.muted, fontSize: 15, textAlign: 'center' },
    retry: {
      borderWidth: 1,
      borderColor: colors.brand,
      borderRadius: radii.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
    },
    retryText: { color: colors.brand, fontFamily: fonts.uiBold },
    skeleton: { gap: spacing.sm, paddingVertical: spacing.sm },
    skRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 },
    skAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surface2 },
    skLines: { flex: 1, gap: 6 },
    skLine: { height: 12, borderRadius: radii.sm, backgroundColor: colors.surface2 },
  })
