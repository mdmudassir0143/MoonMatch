import { TASTE, tasteScore } from '@moonmatch/shared'
import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useEffect, useMemo } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { api } from '../../src/api'
import { Attribution } from '../../src/components/Attribution'
import { shortWallet } from '../../src/deck/format'
import { useStore } from '../../src/state/store'
import { colors, fontSizes, radii, spacing } from '../../src/theme'

export default function ProfileScreen() {
  const wallet = useStore((s) => s.wallet)
  const network = useStore((s) => s.network)
  const me = useStore((s) => s.me)
  const setMe = useStore((s) => s.setMe)

  useEffect(() => {
    if (!me) api.me().then(setMe, () => {})
  }, [me, setMe])

  const q = useQuery({ queryKey: ['matches', network], queryFn: () => api.matches(network) })
  const taste = useMemo(
    () =>
      tasteScore(
        (q.data?.matches ?? []).map((r) => ({
          entryPriceUsd: r.entryPriceUsd,
          currentPriceUsd: r.currentPriceUsd,
          kind: r.kind,
        })),
      ),
    [q.data],
  )

  return (
    <SafeAreaView style={styles.root}>
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.wallet}>{wallet ? shortWallet(wallet) : ''}</Text>
        <View style={styles.badges}>
          {me?.verifiedSeeker ? <Text style={styles.badge}>Verified Seeker ✓</Text> : null}
          {me?.skrHolder ? <Text style={styles.badge}>SKR holder</Text> : null}
        </View>
        <View style={styles.card}>
          <Text style={styles.label}>Taste Score</Text>
          <Text style={[styles.score, { color: taste.score < 0 ? colors.red : colors.green }]}>
            {`${taste.score > 0 ? '+' : ''}${taste.score}%`}
          </Text>
          <Text style={styles.meta}>{`Hit rate ${taste.hitRate}% · ${taste.picks} picks`}</Text>
          {taste.picks < TASTE.minPicks ? (
            <Text style={styles.hint}>{`Make ${TASTE.minPicks} picks to join the leaderboard`}</Text>
          ) : null}
        </View>
        {me ? (
          <Text
            style={styles.meta}
          >{`Swipes left today ${me.dailyAllowance - me.rightSwipesUsedToday}/${me.dailyAllowance}`}</Text>
        ) : null}
        <Pressable onPress={() => router.push('/settings' as never)} style={styles.button}>
          <Text style={styles.buttonText}>Settings</Text>
        </Pressable>
        <Attribution />
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  body: { padding: spacing.md, gap: spacing.md, alignItems: 'center' },
  wallet: { color: colors.text, fontSize: fontSizes.xl, fontWeight: '800' },
  badges: { flexDirection: 'row', gap: spacing.sm },
  badge: {
    color: colors.info,
    fontSize: fontSizes.sm,
    fontWeight: '700',
    backgroundColor: colors.surface,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    overflow: 'hidden',
  },
  card: {
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    padding: spacing.lg,
  },
  label: { color: colors.textDim, fontSize: fontSizes.sm },
  score: { fontSize: fontSizes.xxl, fontWeight: '900' },
  meta: { color: colors.textDim, fontSize: fontSizes.sm },
  hint: { color: colors.green, fontSize: fontSizes.sm, fontWeight: '700', paddingTop: spacing.xs },
  button: {
    backgroundColor: colors.primary,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  buttonText: { color: colors.primaryText, fontWeight: '800', fontSize: fontSizes.md },
})
