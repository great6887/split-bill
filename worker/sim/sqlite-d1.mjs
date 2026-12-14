// Local stand-in for a D1 binding on top of node:sqlite. Same surface the worker uses:
// prepare(sql).bind(...).first()/all()/run(), and batch([...]) as one atomic transaction.
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";

const norm = (p) => p.map((v) => (v === undefined ? null : v));
export function createD1(dir = new URL("../migrations/", import.meta.url)) {
  const db = new DatabaseSync(":memory:");
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) db.exec(readFileSync(new URL(f, dir), "utf8"));
  const mk = (sql, params = []) => ({
    bind: (...p) => mk(sql, norm(p)),
    first: async (col) => { const r = db.prepare(sql).get(...params); return r === undefined ? null : col ? r[col] : { ...r }; },
    all: async () => ({ success: true, results: db.prepare(sql).all(...params).map((r) => ({ ...r })) }),
    run: async () => { const i = db.prepare(sql).run(...params); return { success: true, meta: { changes: Number(i.changes), last_row_id: Number(i.lastInsertRowid) } }; },
    _run: () => { const i = db.prepare(sql).run(...params); return { success: true, meta: { changes: Number(i.changes), last_row_id: Number(i.lastInsertRowid) } }; },
  });
  return {
    raw: db,
    prepare: (sql) => mk(sql),
    batch: async (stmts) => {
      db.exec("BEGIN");
      try { const out = stmts.map((s) => s._run()); db.exec("COMMIT"); return out; }
      catch (e) { db.exec("ROLLBACK"); throw e; }
    },
  };
}
