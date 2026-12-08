-- Devnet like -> super upgrades keep the original row (partial unique index on wallet+mint) and only
-- remember the upgrade transaction's signature, so a repeated upgrade request is idempotent.
ALTER TABLE swipes ADD COLUMN upgrade_signature TEXT;
