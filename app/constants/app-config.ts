import { DappIdentity } from '@solana-mobile/seeker-connect-react-native'
import {
  createSolanaDevnet,
  createSolanaLocalnet,
  createSolanaMainnet,
  createSolanaTestnet,
  SolanaCluster,
} from '@wallet-ui/react-native-kit'

export class AppConfig {
  // uri = the backend's origin, which serves /.well-known/assetlinks.json so wallets can verify app.moonmatch.
  static identity: DappIdentity = {
    name: 'Moonmatch',
    uri: 'https://moonmatch-worker.sid31791.workers.dev',
    icon: 'icon.png',
  }
  // The first network is the sign-in chain. Mainnet: every wallet accepts it (Phantom refuses devnet unless its
  // Testnet Mode is on, which showed as "Incorrect mode"). Flirt dates still sign on devnet per transaction.
  static networks: SolanaCluster[] = [
    createSolanaMainnet({ url: 'https://api.mainnet-beta.solana.com' }),
    createSolanaDevnet({ url: 'https://api.devnet.solana.com' }),
    createSolanaLocalnet({ url: 'http://localhost:8899' }),
    createSolanaTestnet({ url: 'https://api.testnet.solana.com' }),
  ]
}
