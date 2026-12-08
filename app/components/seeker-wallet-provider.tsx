import type { DappIdentity } from '@solana-mobile/seeker-connect-react-native'
import {
  Address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createTransactionMessage,
  getBase58Decoder,
  getTransactionEncoder,
  Instruction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
} from '@solana/kit'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Client, createDefaultClient, SolanaCluster } from '@wallet-ui/react-native-kit'
import { createContext, PropsWithChildren, useContext, useMemo } from 'react'
import {
  getWalletBackend,
  type WalletAuthorization,
  type WalletBackendKind,
  type WalletSignInPayload,
  type WalletSignInResult,
} from '../src/wallet/backend'

export interface SeekerWalletAccount {
  address: Address
  label: string
}

export interface SeekerWalletContextValue {
  account?: SeekerWalletAccount
  /** Which transport is active: Seeker Connect on a Seeker, standard Mobile Wallet Adapter elsewhere. */
  backend?: WalletBackendKind
  chain: string
  client: Client
  connect: () => Promise<SeekerWalletAccount>
  disconnect: () => Promise<void>
  identity: DappIdentity
  sendTransactions: (instructions: Instruction[]) => Promise<string>
  signIn: (payload?: WalletSignInPayload) => Promise<WalletSignInResult>
  /** Signs for `address` when given (e.g. just returned by connect()), else for the connected account. */
  signMessages: (message: Uint8Array, address?: string) => Promise<Uint8Array>
}

const SeekerWalletContext = createContext<SeekerWalletContextValue>({} as SeekerWalletContextValue)

/** The wallet, whichever backend serves it. */
export function useSeekerWallet() {
  return useContext(SeekerWalletContext)
}
export const useWallet = useSeekerWallet

export function SeekerWalletProvider({
  children,
  cluster,
  identity,
}: PropsWithChildren<{ cluster: SolanaCluster; identity: DappIdentity }>) {
  const chain = cluster.id
  const queryClient = useQueryClient()
  const queryKey = useMemo(() => ['seeker-authorization', chain], [chain])
  const { data: backend } = useQuery({
    queryKey: ['wallet-backend'],
    queryFn: async () => (await getWalletBackend({ chain, identity })).kind,
    staleTime: Infinity,
  })
  const { data: authorization } = useQuery({
    queryKey,
    queryFn: async () => {
      const cfg = { chain, identity }
      return (await (await getWalletBackend(cfg)).restore(cfg)) ?? null
    },
  })
  const client = useMemo(() => createDefaultClient(cluster), [cluster])

  const value = useMemo<SeekerWalletContextValue>(() => {
    const account = toAccount(authorization)
    const cfg = { chain, identity }
    const wallet = () => getWalletBackend(cfg)

    async function setAuthorization(next: WalletAuthorization | null) {
      await queryClient.cancelQueries({ queryKey })
      queryClient.setQueryData(queryKey, next)
    }

    function connected() {
      if (!account) throw new Error('Connect a wallet first')
      return account
    }

    return {
      account,
      backend,
      chain,
      client,
      async connect() {
        const next = await (await wallet()).connect(cfg)
        await setAuthorization(next)
        return toAccount(next)!
      },
      async disconnect() {
        await (await wallet()).disconnect(cfg)
        await setAuthorization(null)
      },
      identity,
      async sendTransactions(instructions) {
        const { address } = connected()
        const { value: latestBlockhash } = await client.rpc.getLatestBlockhash().send()
        const transaction = pipe(
          createTransactionMessage({ version: 0 }),
          (message) => setTransactionMessageFeePayer(address, message),
          (message) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, message),
          (message) => appendTransactionMessageInstructions(instructions, message),
          compileTransaction,
        )
        const payload = new Uint8Array(getTransactionEncoder().encode(transaction))
        const [signature] = await (await wallet()).signAndSendTransactions(cfg, [payload])
        return getBase58Decoder().decode(signature)
      },
      async signIn(payload) {
        const backend = await wallet()
        const result = await backend.signIn(cfg, payload)
        await setAuthorization(await backend.restore(cfg))
        return result
      },
      async signMessages(message, explicitAddress) {
        const address = explicitAddress ?? connected().address
        return (await wallet()).signMessages(cfg, address, message)
      },
    }
  }, [authorization, backend, chain, client, identity, queryClient, queryKey])

  return <SeekerWalletContext.Provider value={value}>{children}</SeekerWalletContext.Provider>
}

function toAccount(authorization: WalletAuthorization | null | undefined): SeekerWalletAccount | undefined {
  const account = authorization?.accounts[0]
  return account ? { address: account.address as Address, label: account.label ?? account.address } : undefined
}
