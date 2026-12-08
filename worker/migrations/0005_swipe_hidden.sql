-- Practice "Unmatch": hides a devnet like from matches, taste score, chat gating and ghost alerts.
-- Allowance counting deliberately ignores this flag (an unmatch does not refund a swipe).
ALTER TABLE swipes ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;
