-- Segment 2: repayments share the #N numbering with expenses.
ALTER TABLE ledgers ADD COLUMN next_seq INTEGER NOT NULL DEFAULT 1;   -- next #N for this ledger (expenses and repayments)
ALTER TABLE settlements ADD COLUMN seq INTEGER;
CREATE UNIQUE INDEX ux_settlements_seq ON settlements(ledger_id, seq);
