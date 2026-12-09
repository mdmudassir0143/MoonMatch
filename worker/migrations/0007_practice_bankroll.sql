-- Dating tiers and Practice paper positions (docs/superpowers/specs/2026-12-09-dating-tiers-design.md).
-- users.practice_cash: free Practice cash; NULL = a fresh $1,000 bankroll. Never below zero (checked here
-- as a backstop; every debit is also conditional on enough cash).
ALTER TABLE users ADD COLUMN practice_cash REAL CHECK (practice_cash IS NULL OR practice_cash >= 0);
-- users.practice_run_at: unix seconds of the last bankroll reset (start of the current run); NULL = never reset.
ALTER TABLE users ADD COLUMN practice_run_at INTEGER;
-- swipes.tier: coffee / dinner / weekend / custom (Real buys and Practice dates); NULL on older rows.
ALTER TABLE swipes ADD COLUMN tier TEXT;
-- Practice (devnet) paper position on the like row. usd_amount = dollars on the date (cost basis),
-- entry_price_usd = average entry (usd_amount / qty), qty = tokens held. NULL qty = an older like with no position.
ALTER TABLE swipes ADD COLUMN qty REAL;
-- Set when the position closes: a break up (exit_price_usd = live price, credited) or a reset (exit NULL, no credit).
ALTER TABLE swipes ADD COLUMN closed_at INTEGER;
ALTER TABLE swipes ADD COLUMN exit_price_usd REAL;
-- Unix seconds the current position opened (a re-date reopens the row); NULL = block_time. Kept apart from
-- block_time so a re-date never counts against today's swipe allowance.
ALTER TABLE swipes ADD COLUMN opened_at INTEGER;
-- Revision token, changed by every position write: makes "change the position + move the cash" one guarded
-- D1 batch (the cash statement only applies if this request's revision landed).
ALTER TABLE swipes ADD COLUMN pos_rev TEXT;
