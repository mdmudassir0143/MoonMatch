-- Real buys: the dollars the user chose for the date (the tier amount). usd_amount stays the verified SOL spent
-- (rent and fees included), which is what the daily spend cap counts.
ALTER TABLE swipes ADD COLUMN date_usd REAL;
-- 1 on a Real buy that adds to a position the wallet already holds ("Another date"). It is not a right swipe, so it
-- never uses the daily like allowance (it still counts toward the daily spend cap).
ALTER TABLE swipes ADD COLUMN another_date INTEGER NOT NULL DEFAULT 0;
