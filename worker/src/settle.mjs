import { splitEqual } from "./money.mjs";

// members sorted by join_order; expenses/settlements are live (not deleted) rows with parsed participants.
export function computeReport({ members, expenses, settlements }) {
  const rows = new Map(members.map((m) => [m.id, { id: m.id, paid: 0, owed: 0, out: 0, in: 0, net: 0 }]));
  const byCategory = {};
  let total = 0;
  for (const e of expenses) {
    rows.get(e.payer_id).paid += e.converted_amount;
    total += e.converted_amount;
    byCategory[e.category] = (byCategory[e.category] ?? 0) + e.converted_amount;
    for (const [id, v] of splitEqual(e.converted_amount, e.participants, e.payer_id)) rows.get(id).owed += v;
  }
  for (const s of settlements) { rows.get(s.from_id).out += s.amount; rows.get(s.to_id).in += s.amount; }
  let sum = 0;
  for (const r of rows.values()) { r.net = r.paid - r.owed + r.out - r.in; sum += r.net; }
  if (sum !== 0) throw new Error(`nets do not sum to zero (${sum})`);
  return { rows, total, byCategory, transfers: greedyTransfers(members, rows) };
}

// Largest debtor pays largest creditor; ties -> earlier join order. Each step clears one person => <= n-1 transfers, no cycles.
export function greedyTransfers(members, rows) {
  const bal = members.map((m, order) => ({ id: m.id, order, net: rows.get(m.id).net }));
  const out = [];
  for (;;) {
    const d = bal.filter((b) => b.net < 0).sort((a, b) => a.net - b.net || a.order - b.order)[0];
    const c = bal.filter((b) => b.net > 0).sort((a, b) => b.net - a.net || a.order - b.order)[0];
    if (!d || !c) break;
    const amount = Math.min(-d.net, c.net);
    out.push({ from: d.id, to: c.id, amount });
    d.net += amount; c.net -= amount;
  }
  return out;
}
