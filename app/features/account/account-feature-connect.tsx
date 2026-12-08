import React from 'react'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { SeekerConnectButton } from '@solana-mobile/seeker-connect-react-native'
import { Button } from '../../src/components/Button'

/** "Connect with Seeker" only on a Seeker; any other phone gets a plain button that opens the wallet chooser. */
export function AccountFeatureConnect() {
  const { account, backend, connect } = useSeekerWallet()

  if (backend === 'mwa') {
    return (
      <Button
        label="Connect wallet"
        icon="wallet"
        disabled={!!account}
        onPress={() => void connect().catch(console.warn)}
        testID="connect-wallet"
      />
    )
  }
  if (backend !== 'seeker') return null
  return (
    <SeekerConnectButton
      enabled={!account}
      onPress={() => connect().catch(console.warn)}
      style={{ height: 56 }}
      testID="connect-with-seeker"
    />
  )
}
