-- Web (LIFF): ledger link token, audit source, web repayment row key, entry date, repayment version.
ALTER TABLE ledgers ADD COLUMN web_token TEXT;
CREATE UNIQUE INDEX ux_ledgers_web_token ON ledgers(web_token);
ALTER TABLE audit_log ADD COLUMN source TEXT NOT NULL DEFAULT 'chat';
ALTER TABLE settlements ADD COLUMN transfer_key TEXT;
ALTER TABLE expenses ADD COLUMN spent_at TEXT;
ALTER TABLE settlements ADD COLUMN spent_at TEXT;
ALTER TABLE settlements ADD COLUMN updated_at TEXT;
UPDATE expenses SET spent_at=created_at;
UPDATE settlements SET spent_at=created_at;
UPDATE settlements SET updated_at=created_at;
