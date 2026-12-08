CREATE TABLE users (
  wallet TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  alerts_enabled INTEGER NOT NULL DEFAULT 1,
  spend_json TEXT
);

CREATE TABLE nonces (
  nonce TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
);

CREATE TABLE swipes (
  id TEXT PRIMARY KEY,
  wallet TEXT NOT NULL,
  network TEXT NOT NULL,
  mint TEXT NOT NULL,
  deck TEXT NOT NULL,
  kind TEXT NOT NULL,
  signature TEXT NOT NULL UNIQUE,
  block_time INTEGER,
  entry_price_usd REAL,
  usd_amount REAL,
  symbol TEXT,
  image_url TEXT
);
CREATE INDEX idx_swipes_wallet ON swipes (wallet, network);

CREATE TABLE faucet_drops (
  wallet TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX idx_faucet_drops_wallet ON faucet_drops (wallet, at);

CREATE TABLE push_tokens (
  wallet TEXT NOT NULL,
  token TEXT PRIMARY KEY
);
CREATE INDEX idx_push_tokens_wallet ON push_tokens (wallet);

CREATE TABLE snapshots (
  mint TEXT NOT NULL,
  at INTEGER NOT NULL,
  price_usd REAL,
  liquidity_usd REAL
);
CREATE INDEX idx_snapshots_mint ON snapshots (mint, at);

CREATE TABLE alerts_sent (
  wallet TEXT NOT NULL,
  mint TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX idx_alerts_sent ON alerts_sent (wallet, mint, at);

CREATE TABLE chat_usage (
  wallet TEXT NOT NULL,
  day TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (wallet, day)
);
