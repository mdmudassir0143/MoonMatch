-- Idempotency of Practice "Another date": a client requestId is recorded in the same D1 batch as the position
-- write and the debit, so a retried request (lost response) can never debit twice. Purged after 7 days.
CREATE TABLE practice_requests (
  wallet TEXT NOT NULL,
  request_id TEXT NOT NULL,
  swipe_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (wallet, request_id)
);
CREATE INDEX idx_practice_requests_created ON practice_requests (created_at);
