-- D1-backed cache (replaces Workers KV, whose free plan allows only 1,000 writes/day). expires_at = unix ms.
CREATE TABLE cache (key TEXT PRIMARY KEY, value TEXT NOT NULL, expires_at INTEGER NOT NULL);
CREATE INDEX idx_cache_expires ON cache (expires_at);
