-- Percent of the position a Real sell sold (25 / 50 / 100); NULL on buys, likes and older sell rows.
-- A mainnet (wallet, mint) is "sold out" when its latest sell has sell_percent = 100 and no newer buy exists.
ALTER TABLE swipes ADD COLUMN sell_percent INTEGER;
