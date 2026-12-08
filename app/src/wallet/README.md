# Wallet integration notes

## Two backends, one API

`src/wallet/backend.ts` picks a transport once per run from `SeekerConnect.walletAvailability()`:

- `certified` (a Seeker with its own wallet): Seeker Connect, exactly as before (`seekerBackend`).
- `other` / `none` / Seeker Connect not answering: standard Mobile Wallet Adapter (`src/wallet/mwa.ts`, `transact()` from `@solana-mobile/mobile-wallet-adapter-protocol-kit`). Android shows its wallet chooser (Phantom, Solflare, the Fake Wallet, ...). The MWA auth_token is cached per chain in SecureStore (`moonmatch.mwa.solana_devnet` / `moonmatch.mwa.solana_mainnet`), reused via `authorize({ auth_token })`, and a stale or foreign token falls back to a fresh authorize in the same session. Sign In With Solana uses `authorize({ sign_in_payload })`; a wallet that rejects the payload throws `SignInUnsupportedError` and `auth.ts` falls back to connect + signMessages. Signing sessions target the signed-in wallet's https `wallet_uri_base` (falling back to the chooser if it is gone) and refuse a different account ("Switch back to the wallet you signed in with."). Logout only forgets tokens locally. Errors map to `WalletRejectedError` (declined / cancelled) and `WalletUnavailableError` (no wallet: "No Solana wallet found. Install Phantom, Solflare or another Solana wallet."; anything else: "Couldn't reach your wallet. Try again.").

`useSeekerWallet()` (alias `useWallet()`) and `withWallet()` keep their shapes; `useSeekerWallet().backend` says which transport is active. Both MWA packages are direct dependencies so the native module autolinks: a new dev client / build is needed after adding them.

## Original template notes (Seeker Connect)

The `expo-kit-minimal` template has no `src/` directory and no plain-MWA hooks. Everything goes through Seeker Connect (`@solana-mobile/seeker-connect-react-native`), which wraps Mobile Wallet Adapter and also works with non-Seeker MWA wallets on Android. A single context provider, `SeekerWalletProvider`, configures `SeekerConnect` (chain plus dApp identity) and restores the stored authorization on launch via `SeekerConnect.restore()`, cached with a react-query key `['seeker-authorization', chain]`. That is the auth token caching: the library persists the authorization itself, and the provider only mirrors it into react-query. Screens call `useSeekerWallet()` and use the returned functions. `@/*` maps to the `app/` directory root (tsconfig paths), so import paths are `@/components/...`, `@/features/...`, `@/constants/...`.

- `useSeekerWallet()` and `SeekerWalletProvider` from `@/components/seeker-wallet-provider`. Context value: `{ account?: { address, label }, chain, client, connect, disconnect, identity, sendTransactions, signIn, signMessages }`.
- Mounted in `@/components/app-providers` (`AppProviders`: QueryClientProvider > NetworkProvider > SeekerWalletProvider). Cluster list and dApp identity (`name`, `uri`) live in `AppConfig` from `@/constants/app-config`.
- Connect: `connect(): Promise<SeekerWalletAccount>`. UI: `SeekerConnectButton` from `@solana-mobile/seeker-connect-react-native` (see `@/features/account/account-feature-connect`). Disconnect: `disconnect()`.
- Seeker Connect vs plain MWA: see the top of this file; Seeker Connect only reaches a certified device's own wallet, so other phones use MWA. Sign In With Solana: `signIn({ address?, chainId, uri })` returns `SeekerSignInResult` (see `@/features/account/account-feature-sign-in`).
- Sign message: `signMessages(message: Uint8Array): Promise<Uint8Array>` (signs for `account.address`; returns the signed payload from `SeekerConnect.signMessages([address], [message])`). See `@/features/account/account-feature-sign-message`.
- Sign and send transaction: `sendTransactions(instructions: Instruction[]): Promise<string>` builds a v0 `@solana/kit` transaction (fee payer = account, latest blockhash from `client.rpc`), calls `SeekerConnect.signAndSendTransactions([bytes])`, and returns the base58 signature. See `@/features/account/account-feature-sign-transaction`.
- RPC: `client` is a `@wallet-ui/react-native-kit` `Client` (`client.rpc`) for the selected cluster. `useNetwork()` is in `@/features/network/use-network`.
- Backend base URL: `process.env.EXPO_PUBLIC_API_URL` (see `app/.env.example`).
