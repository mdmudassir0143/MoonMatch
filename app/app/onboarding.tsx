import { useState } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { api } from '../src/api'
import { Attribution } from '../src/components/Attribution'
import { Button } from '../src/components/Button'
import { Icon } from '../src/components/Icon'
import { toast } from '../src/components/Toast'
import { copy } from '../src/copy'
import { useStore } from '../src/state/store'
import { fonts, spacing, type Theme } from '../src/theme'
import { useTheme, useThemedStyles } from '../src/useTheme'
import { signIn } from '../src/wallet/auth'
import { WalletRejectedError } from '../src/wallet/errors'

/** Welcome: brand mark, pitch, one Connect wallet button (the wallet picker lists installed wallets), attribution. */
export default function Onboarding() {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const wallet = useSeekerWallet()
  const setSession = useStore((s) => s.setSession)
  const [busy, setBusy] = useState(false)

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
          <Icon name="heart" size={40} color={colors.onBrand} weight="fill" />
        </View>
        <Text style={styles.brand}>{copy.appName}</Text>
        <Text style={styles.pitch}>{copy.pitch}</Text>
      </View>
      <View style={styles.actions}>
        {busy ? (
          <View style={styles.busy}>
            <ActivityIndicator color={colors.brand} />
          </View>
        ) : (
          <Button label={copy.connectWallet} icon="wallet" onPress={() => void onConnect()} />
        )}
        <Attribution />
      </View>
    </SafeAreaView>
  )
}

const makeStyles = ({ colors, typography }: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.ink, paddingHorizontal: 20, paddingBottom: spacing.sm },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
    logo: {
      width: 84,
      height: 84,
      borderRadius: 26,
      backgroundColor: colors.brand,
      alignItems: 'center',
      justifyContent: 'center',
    },
    brand: { ...typography.display, fontSize: 44, marginTop: 20, letterSpacing: -1 },
    pitch: {
      fontFamily: fonts.ui,
      color: colors.muted,
      fontSize: 16,
      lineHeight: 23,
      textAlign: 'center',
      marginTop: 12,
      maxWidth: 260,
    },
    actions: { gap: 10 },
    busy: { height: 54, alignItems: 'center', justifyContent: 'center' },
  })
