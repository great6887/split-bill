// T-22: write steps shared by the LINE chat (service.mjs) and the web API (web.mjs).
// Each function takes plain data (ledger, actor, values, source) and returns the SQL statements for one atomic batch.
// Callers add their own guards (webhook dedupe for chat, version checks for web) around these statements.

export function auditStmt(db, { ledgerId, now, actor, actorUserId, source }, action, target, before, after, onlyIf = null) {
  const vals = [ledgerId, now, actor ?? "?", actorUserId ?? null, action, target ?? null,
    before == null ? null : JSON.stringify(before), after == null ? null : JSON.stringify(after), source];
  if (!onlyIf) return db.prep("INSERT INTO audit_log(ledger_id,time,actor,actor_user_id,action,target,before_json,after_json,source) VALUES(?,?,?,?,?,?,?,?,?)", ...vals);
  return db.prep(`INSERT INTO audit_log(ledger_id,time,actor,actor_user_id,action,target,before_json,after_json,source) SELECT ?,?,?,?,?,?,?,?,? WHERE ${onlyIf.sql}`, ...vals, ...onlyIf.args);
}

const bump = (db, L) => db.prep("UPDATE ledgers SET next_seq=next_seq+1 WHERE id=?", L);

export const snapExpense = (st, e, withDate = false) => ({ no: e.seq, item: e.item, amount: e.orig_amount, cur: e.currency, rate: e.rate, converted: e.converted_amount,
  payer: st.nameOf(e.payer_id), participants: e.participants.map(st.nameOf), category: e.category, ...(withDate ? { spent_at: e.spent_at ?? e.created_at } : {}) });
export const snapPay = (st, p) => ({ no: p.seq, kind: "還款", from: st.nameOf(p.from_id), to: st.nameOf(p.to_id), amount: p.amount });

// e: seq, item, orig_amount, currency, rate, converted_amount, payer_id, participants, category, spent_at (optional; chat leaves it = created time)
export function expenseInsertStmts(db, st, who, e) {
  const L = st.ledger.id;
  return [
    bump(db, L),
    db.prep("INSERT INTO expenses(ledger_id,seq,item,orig_amount,currency,rate,converted_amount,payer_id,participants,category,recorder_id,created_at,updated_at,deleted,spent_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,0,?)",
      L, e.seq, e.item, e.orig_amount, e.currency, e.rate, e.converted_amount, e.payer_id, JSON.stringify(e.participants), e.category, who.memberId, who.now, who.now, e.spent_at ?? who.now),
    auditStmt(db, { ...who, ledgerId: L }, "expense.add", `#${e.seq}`, null, snapExpense(st, { ...e, spent_at: e.spent_at ?? who.now }, who.source === "web")),
  ];
}

// guard: optional {sql, args} that must hold for the update (web version check)
export function expenseUpdateStmts(db, st, who, no, before, n, guard = null) {
  const L = st.ledger.id;
  const cond = guard ? ` AND ${guard.sql}` : "";
  const g = guard ? guard.args : [];
  return [
    db.prep(`UPDATE expenses SET item=?,orig_amount=?,currency=?,rate=?,converted_amount=?,payer_id=?,participants=?,category=?,spent_at=?,updated_at=? WHERE ledger_id=? AND seq=? AND deleted=0${cond}`,
      n.item, n.orig_amount, n.currency, n.rate, n.converted_amount, n.payer_id, JSON.stringify(n.participants), n.category, n.spent_at ?? before.spent_at ?? before.created_at, who.now, L, no, ...g),
    auditStmt(db, { ...who, ledgerId: L }, "expense.edit", `#${no}`, snapExpense(st, before, who.source === "web"), snapExpense(st, n, who.source === "web"),
      guard ? { sql: `EXISTS (SELECT 1 FROM expenses WHERE ledger_id=? AND seq=? AND updated_at=?)`, args: [L, no, who.now] } : null),
  ];
}

export function expenseDeleteStmts(db, st, who, e, action) {
  const L = st.ledger.id;
  return [
    db.prep("UPDATE expenses SET deleted=1, deleted_at=?, deleted_by=?, updated_at=? WHERE ledger_id=? AND seq=? AND deleted=0", who.now, who.memberId, who.now, L, e.seq),
    auditStmt(db, { ...who, ledgerId: L }, action, `#${e.seq}`, snapExpense(st, e, who.source === "web"), { deleted: true }),
  ];
}

export function payDeleteStmts(db, st, who, p, action) {
  const L = st.ledger.id;
  return [
    db.prep("UPDATE settlements SET deleted=1, updated_at=? WHERE ledger_id=? AND seq=? AND deleted=0", who.now, L, p.seq),
    auditStmt(db, { ...who, ledgerId: L }, action === "expense.cancel" ? "settlement.cancel" : "settlement.delete", `#${p.seq}`, snapPay(st, p), { deleted: true }),
  ];
}

// r: seq, from_id, to_id, amount, transfer_key (web only), spent_at; guard optional condition for the insert
export function repayInsertStmts(db, st, who, r, guard = null) {
  const L = st.ledger.id;
  const cols = "(ledger_id,seq,from_id,to_id,amount,recorder_id,created_at,deleted,transfer_key,spent_at,updated_at)";
  const vals = [L, r.seq, r.from_id, r.to_id, r.amount, who.memberId, who.now, r.transfer_key ?? null, r.spent_at ?? who.now, who.now];
  const ins = guard
    ? db.prep(`INSERT INTO settlements${cols} SELECT ?,?,?,?,?,?,?,0,?,?,? WHERE ${guard.sql}`, ...vals, ...guard.args)
    : db.prep(`INSERT INTO settlements${cols} VALUES(?,?,?,?,?,?,?,0,?,?,?)`, ...vals);
  const done = { sql: "EXISTS (SELECT 1 FROM settlements WHERE ledger_id=? AND seq=? AND created_at=?)", args: [L, r.seq, who.now] };
  return [
    ins,
    guard ? db.prep(`UPDATE ledgers SET next_seq=next_seq+1 WHERE id=? AND ${done.sql}`, L, ...done.args) : bump(db, L),
    auditStmt(db, { ...who, ledgerId: L }, "settlement.add", `#${r.seq}`, null, { no: r.seq, kind: "還款", from: st.nameOf(r.from_id), to: st.nameOf(r.to_id), amount: r.amount }, guard ? done : null),
  ];
}

// n: amount, spent_at, from_id, to_id, transfer_key
export function payUpdateStmts(db, st, who, p, n, guard = null) {
  const L = st.ledger.id;
  const cond = guard ? ` AND ${guard.sql}` : "";
  return [
    db.prep(`UPDATE settlements SET amount=?, spent_at=?, from_id=?, to_id=?, transfer_key=?, updated_at=? WHERE ledger_id=? AND seq=? AND deleted=0${cond}`,
      n.amount, n.spent_at ?? p.spent_at ?? p.created_at, n.from_id ?? p.from_id, n.to_id ?? p.to_id, n.transfer_key === undefined ? p.transfer_key ?? null : n.transfer_key, who.now, L, p.seq, ...(guard ? guard.args : [])),
    auditStmt(db, { ...who, ledgerId: L }, "settlement.edit", `#${p.seq}`, snapPay(st, p), { ...snapPay(st, { ...p, ...n }), ...(who.source === "web" ? { spent_at: n.spent_at ?? p.spent_at } : {}) },
      guard ? { sql: "EXISTS (SELECT 1 FROM settlements WHERE ledger_id=? AND seq=? AND updated_at=?)", args: [L, p.seq, who.now] } : null),
  ];
}

export function archiveStmts(db, st, who) {
  const L = st.ledger.id;
  return [
    db.prep("UPDATE ledgers SET status='archived' WHERE id=? AND status='active'", L),
    auditStmt(db, { ...who, ledgerId: L }, "ledger.archive", st.ledger.name, { status: "active" }, { status: "archived" }),
  ];
}
