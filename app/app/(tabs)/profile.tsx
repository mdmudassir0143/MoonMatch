import { router } from 'expo-router'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { colors, fontSizes, radii, spacing } from '../../src/theme'

export default function ProfileScreen() {
  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.center}>
        <Text style={styles.text}>Profile</Text>
        <Text style={styles.sub}>Coming soon</Text>
        <Pressable onPress={() => router.push('/settings' as never)} style={styles.button}>
          <Text style={styles.buttonText}>Settings</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  text: { color: colors.text, fontSize: fontSizes.xl, fontWeight: '800' },
  button: {
    backgroundColor: colors.primary,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  buttonText: { color: colors.primaryText, fontWeight: '800', fontSize: fontSizes.md },
  sub: { color: colors.textDim, fontSize: fontSizes.md },
})
