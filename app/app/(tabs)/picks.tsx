import { StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Attribution } from '../../src/components/Attribution'
import { Icon } from '../../src/components/Icon'
import { copy } from '../../src/copy'
import { colors, fonts, spacing, typography } from '../../src/theme'

/** Top Picks tab — placeholder until the daily picks + Trending crushes screen lands. */
export default function PicksScreen() {
  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <Text style={styles.title}>{copy.topPicks}</Text>
      <Text style={styles.sub}>{copy.topPicksSubtitle}</Text>
      <View style={styles.empty}>
        <Icon name="crown-simple" size={44} color={colors.muted} />
        <Text style={styles.emptyText}>Your picks are on their way.</Text>
      </View>
      <Attribution />
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.ink },
  title: { ...typography.title, paddingHorizontal: 20, paddingTop: spacing.md },
  sub: { ...typography.muted, paddingHorizontal: 20, marginTop: 4 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  emptyText: { color: colors.muted, fontFamily: fonts.uiSemiBold, fontSize: 15 },
})
