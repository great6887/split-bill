-- Split-bill bot schema (spec §7). Money = integers in minor units. Soft delete everywhere.
CREATE TABLE ledgers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id TEXT NOT NULL,                 -- LINE groupId or roomId
  name TEXT NOT NULL,
  settle_currency TEXT NOT NULL DEFAULT 'TWD',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived','deleted')),
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX ux_ledgers_active_group ON ledgers(group_id) WHERE status = 'active';

CREATE TABLE rates (                      -- settle-currency major units per 1 major unit of currency
  ledger_id INTEGER NOT NULL,
  currency TEXT NOT NULL,
  rate TEXT NOT NULL,                     -- decimal string, e.g. '0.21' (never a float)
  updated_at TEXT NOT NULL,
  PRIMARY KEY (ledger_id, currency)
);

CREATE TABLE members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ledger_id INTEGER NOT NULL,
  line_user_id TEXT,                      -- NULL for manually added people
  display_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'in' CHECK (status IN ('in','left')),
  join_order INTEGER NOT NULL,
  joined_at TEXT NOT NULL,
  UNIQUE (ledger_id, display_name),
  UNIQUE (ledger_id, line_user_id)        -- NULLs allowed multiple times
);

CREATE TABLE expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ledger_id INTEGER NOT NULL,
  seq INTEGER NOT NULL,                   -- the #N users see
  item TEXT NOT NULL,
  orig_amount INTEGER NOT NULL,           -- minor units of 'currency'
  currency TEXT NOT NULL,
  rate TEXT NOT NULL,                     -- frozen decimal string ('1' when currency = settle currency)
  converted_amount INTEGER NOT NULL,      -- minor units of settle currency
  payer_id INTEGER NOT NULL,
  participants TEXT NOT NULL,             -- JSON array of member ids (snapshot at record time)
  category TEXT NOT NULL DEFAULT '其他',
  recorder_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT,
  deleted_by INTEGER,
  UNIQUE (ledger_id, seq)
);

CREATE TABLE settlements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ledger_id INTEGER NOT NULL,
  from_id INTEGER NOT NULL,
  to_id INTEGER NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  recorder_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE audit_log (                  -- append-only (triggers below)
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ledger_id INTEGER NOT NULL,
  time TEXT NOT NULL,
  actor TEXT NOT NULL,                    -- display name at the time
  actor_user_id TEXT,                     -- LINE userId (real-identity trail)
  action TEXT NOT NULL,                   -- expense.add|edit|delete|cancel, settlement.add, member.add|rename|remove, rate.update, ledger.create|archive
  target TEXT,
  before_json TEXT,
  after_json TEXT
);
CREATE INDEX ix_audit_ledger ON audit_log(ledger_id, id);
CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;

CREATE TABLE processed_events (           -- webhookEventId dedupe, written in the same batch as the change
  event_id TEXT PRIMARY KEY,
  processed_at TEXT NOT NULL
);
