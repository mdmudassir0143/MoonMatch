import { ATTRIBUTION_TEXT } from '@moonmatch/shared'
import { SeekerConnectButton, SeekerConnect, type WalletAvailability } from '@solana-mobile/seeker-connect-react-native'
import { useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { api } from '../src/api'
import { toast } from '../src/components/Toast'
import { useStore } from '../src/state/store'
import { colors, fontSizes, radii, spacing } from '../src/theme'
import { signIn } from '../src/wallet/auth'
import { WalletRejectedError } from '../src/wallet/errors'

export default function Onboarding() {
  const wallet = useSeekerWallet()
  const setSession = useStore((s) => s.setSession)
  const [busy, setBusy] = useState(false)
  const [availability, setAvailability] = useState<WalletAvailability>('none')

  useEffect(() => {
    SeekerConnect.configure({ chain: wallet.chain, identity: wallet.identity })
      .then(() => SeekerConnect.walletAvailability())
      .then(setAvailability)
      .catch(() => setAvailability('none'))
  }, [wallet.chain, wallet.identity])

  async function onConnect() {
    if (busy) return
    setBusy(true)
    try {
      const { jwt, wallet: address } = await signIn(wallet, api)
      setSession(jwt, address)
    } catch (err) {
      if (err instanceof WalletRejectedError) toast('Sign-in cancelled')
      else toast(err instanceof Error ? err.message : 'Could not sign in', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.center}>
        <View style={styles.logo}>
          <Text style={styles.logoGlyph}>M</Text>
        </View>
        <Text style={styles.brand}>Moonmatch</Text>
        <Text style={styles.pitch}>Swipe tokens. See the red flags. Match on-chain.</Text>
      </View>
      <View style={styles.actions}>
        {busy ? (
          <ActivityIndicator color={colors.primary} />
        ) : availability === 'certified' ? (
          <SeekerConnectButton variant="sign-in" theme="dark" style={styles.seeker} onPress={onConnect} />
        ) : (
          <Pressable style={styles.button} onPress={onConnect}>
            <Text style={styles.buttonText}>Connect wallet</Text>
          </Pressable>
        )}
        <Text style={styles.footer}>{ATTRIBUTION_TEXT}</Text>
      </View>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, padding: spacing.lg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  logo: {
    width: 96,
    height: 96,
    borderRadius: radii.lg,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoGlyph: { color: colors.primaryText, fontSize: fontSizes.xxl, fontWeight: '800' },
  brand: { color: colors.text, fontSize: fontSizes.xl, fontWeight: '700' },
  pitch: { color: colors.textDim, fontSize: fontSizes.md, textAlign: 'center', maxWidth: 280 },
  actions: { gap: spacing.md, alignItems: 'stretch' },
  seeker: { height: 56, alignSelf: 'stretch' },
  button: {
    height: 56,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { color: colors.primaryText, fontSize: fontSizes.md, fontWeight: '700' },
  footer: { color: colors.textDim, fontSize: fontSizes.xs, textAlign: 'center' },
})
