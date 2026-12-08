import { TASTE, type DeckId, type Network } from '@moonmatch/shared'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { api } from '../../src/api'
import { Attribution } from '../../src/components/Attribution'
import { shortWallet } from '../../src/deck/format'
import { useStore } from '../../src/state/store'
import { colors, fontSizes, radii, spacing } from '../../src/theme'

export const EMPTY_LEADERBOARD = `No Tastemakers yet — make ${TASTE.minPicks} picks to get on the board`

const NETWORKS: { id: Network; label: string }[] = [
  { id: 'devnet', label: 'Practice' },
  { id: 'mainnet', label: 'Real' },
]
const DECKS: { id: DeckId | undefined; label: string }[] = [
  { id: undefined, label: 'All' },
  { id: 'fresh', label: 'Fresh' },
  { id: 'ai', label: 'AI' },
  { id: 'rwa', label: 'RWA' },
]

function Segment<T>({
  options,
  value,
  onChange,
}: {
  options: { id: T; label: string }[]
  value: T
  onChange: (v: T) => void
}) {
  return (
    <View style={styles.segment}>
      {options.map((o) => (
        <Pressable
          key={o.label}
          onPress={() => onChange(o.id)}
          style={[styles.pill, o.id === value && styles.pillActive]}
        >
          <Text style={[styles.pillText, o.id === value && styles.pillTextActive]}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  )
}

export default function LeaderboardScreen() {
  const me = useStore((s) => s.wallet)
  const [network, setNetwork] = useState<Network>(useStore.getState().network)
  const [deck, setDeck] = useState<DeckId | undefined>(undefined)
  const q = useQuery({ queryKey: ['leaderboard', network, deck], queryFn: () => api.leaderboard(network, deck) })
  const rows = q.data?.rows ?? []

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.filters}>
        <Segment options={NETWORKS} value={network} onChange={setNetwork} />
        <Segment options={DECKS} value={deck} onChange={setDeck} />
      </View>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.wallet}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={q.isRefetching}
            onRefresh={async () => {
              await q.refetch()
            }}
            tintColor={colors.green}
          />
        }
        ListFooterComponent={
          <View style={styles.footer}>
            <Attribution />
          </View>
        }
        ListEmptyComponent={
          q.isLoading ? undefined : (
            <Text style={styles.empty}>{q.isError ? "Couldn't load the leaderboard" : EMPTY_LEADERBOARD}</Text>
          )
        }
        renderItem={({ item: r, index }) => (
          <View style={[styles.row, r.wallet === me && styles.mine]}>
            <Text style={styles.rank}>{index + 1}</Text>
            <View style={styles.mid}>
              <Text style={styles.wallet}>{shortWallet(r.wallet)}</Text>
              <Text style={styles.meta}>{`Hit rate ${r.hitRate}% · ${r.picks} picks`}</Text>
              {r.verifiedSeeker || r.skrHolder ? (
                <Text style={styles.flair}>
                  {[r.verifiedSeeker ? 'Verified Seeker ✓' : null, r.skrHolder ? 'SKR holder' : null]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              ) : null}
            </View>
            <Text style={[styles.score, { color: r.score < 0 ? colors.red : colors.green }]}>
              {`${r.score > 0 ? '+' : ''}${r.score}%`}
            </Text>
          </View>
        )}
      />
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  filters: { padding: spacing.md, gap: spacing.sm },
  segment: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radii.pill, padding: 3 },
  pill: { flex: 1, alignItems: 'center', paddingVertical: spacing.xs + 2, borderRadius: radii.pill },
  pillActive: { backgroundColor: colors.primary },
  pillText: { color: colors.textDim, fontSize: fontSizes.sm },
  pillTextActive: { color: colors.primaryText, fontWeight: '700' },
  list: { paddingHorizontal: spacing.md, gap: spacing.sm, flexGrow: 1 },
  empty: { color: colors.textDim, fontSize: fontSizes.md, textAlign: 'center', marginTop: spacing.xl },
  footer: { alignItems: 'center', paddingVertical: spacing.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  mine: { borderColor: colors.green, borderWidth: 2 },
  rank: { color: colors.textDim, fontSize: fontSizes.lg, fontWeight: '800', width: 28 },
  mid: { flex: 1, gap: 2 },
  wallet: { color: colors.text, fontSize: fontSizes.md, fontWeight: '700' },
  meta: { color: colors.textDim, fontSize: fontSizes.xs },
  flair: { color: colors.info, fontSize: fontSizes.xs, fontWeight: '700' },
  score: { fontSize: fontSizes.lg, fontWeight: '800' },
})
