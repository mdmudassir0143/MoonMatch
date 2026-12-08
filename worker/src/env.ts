export interface Env {
  DB: D1Database;
  CACHE: KVNamespace;
  COINGECKO_API_KEY: string;
  AI: Ai;
  CHAT_MODEL: string;
  JWT_SECRET: string;
  DEVNET_FAUCET_SECRET_KEY: string;
  DEVNET_RPC_URL: string;
  MAINNET_RPC_URL: string;
  JUPITER_API_URL: string;
  JUPITER_API_KEY?: string;
  EXPO_ACCESS_TOKEN?: string;
}

export type AppEnv = { Bindings: Env; Variables: { wallet: string } };
