// Web (LIFF) API. Identity comes only from a verified LINE ID token; the ledger comes from the random link token.
import { CURRENCIES, parseAmount, convert, overCap, splitEqual, largestRemainder } from "./money.mjs";
import { computeReport } from "./settle.mjs";
import { parse, guessCategory } from "./parse.mjs";
import { Db } from "./db.mjs";
import * as core from "./core.mjs";

const CATEGORIES = ["住宿", "交通", "餐飲", "門票活動", "購物", "其他"];
const CN_CUR = { 台幣: "TWD", 新台幣: "TWD", 日圓: "JPY", 日元: "JPY", 韓元: "KRW", 韓圜: "KRW", 美元: "USD", 美金: "USD", 歐元: "EUR", 港幣: "HKD", 人民幣: "CNY", 泰銖: "THB" };
const NOT_YOURS = ["這裡沒有你能看的帳", "如果你是手動加入、沒有 LINE 帳號的成員，請請其他成員幫你記帳。"];

class ApiError extends Error { constructor(status, msg, extra) { super(msg); this.status = status; this.extra = extra; } }
const bad = (msg, status = 400, extra) => { throw new ApiError(status, msg, extra); };

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

export function newToken() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function verifyIdToken(env, token) {
  if (!token) return null;
  if (env.WEB_VERIFY) return env.WEB_VERIFY(token);          // tests inject a verifier
  if (!env.LIFF_CHANNEL_ID) return null;
  const r = await fetch("https://api.line.me/oauth2/v2.1/verify", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ id_token: token, client_id: env.LIFF_CHANNEL_ID }),
  });
  if (!r.ok) return null;
  const j = await r.json();
  return j.sub ?? null;
}

// ---------- state ----------
async function load(db, ledger) {
  const [members, ex, st, rt] = await Promise.all([
    db.all("SELECT * FROM members WHERE ledger_id=? ORDER BY join_order", ledger.id),
    db.all("SELECT * FROM expenses WHERE ledger_id=? ORDER BY seq", ledger.id),
    db.all("SELECT * FROM settlements WHERE ledger_id=? ORDER BY seq", ledger.id),
    db.all("SELECT * FROM rates WHERE ledger_id=?", ledger.id),
  ]);
  const byId = new Map(members.map((m) => [m.id, m]));
  const expenses = ex.map((r) => ({ ...r, participants: JSON.parse(r.participants), spent_at: r.spent_at ?? r.created_at }));
  const pays = st.map((r) => ({ ...r, spent_at: r.spent_at ?? r.created_at, updated_at: r.updated_at ?? r.created_at }));
  return {
    ledger, members, byId, expenses, pays,
    live: expenses.filter((e) => !e.deleted), settlements: pays.filter((x) => !x.deleted),
    rates: Object.fromEntries(rt.map((r) => [r.currency, r.rate])),
    inMembers: members.filter((m) => m.status === "in"),
    nameOf: (id) => byId.get(id)?.display_name ?? "?",
    settle: ledger.settle_currency,
  };
}
const report = (st) => computeReport({ members: st.members, expenses: st.live, settlements: st.settlements });


const fmtMajor = (minor, cur) => { const d = CURRENCIES[cur] ?? 0; return (minor / 10 ** d).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }); };
const SYM = { TWD: "NT$", JPY: "¥", USD: "US$", KRW: "₩", EUR: "€", HKD: "HK$", CNY: "CN¥", THB: "฿" };
const money = (minor, cur) => `${SYM[cur] ?? cur + " "}${fmtMajor(minor, cur)}`;

// U-R5 text for "每人的份": all shares equal -> 每人 NT$105; otherwise 每人 NT$157（小明 NT$158）
function shareText(st) {
  const per = new Map();
  for (const e of st.live) for (const [id, v] of splitEqual(e.converted_amount, e.participants, e.payer_id)) per.set(id, (per.get(id) ?? 0) + v);
  return per;
}

// U-R5 over the whole ledger: group people by their total share, largest
// group first. Structured form lets the web card render one person per line
// (name + amount never split across lines) instead of parsing the text note.
function shareGroups(st) {
  const per = shareText(st);
  const people = st.members.filter((m) => per.has(m.id));
  const groups = new Map();
  for (const m of people) { const v = per.get(m.id); (groups.get(v) ?? groups.set(v, []).get(v)).push(m.display_name); }
  return [...groups.entries()]
    .sort((a, b) => b[1].length - a[1].length || a[0] - b[0])
    .map(([amount, names]) => ({ amount, names }));
}
function shareNote(st) {
  const sorted = shareGroups(st);
  if (sorted.length <= 1) return "平均分攤";
  const rest = sorted.slice(1).map((g) => `${g.names.join("、")} ${money(g.amount, st.settle)}`);
  return `每人 ${money(sorted[0].amount, st.settle)}（${rest.join("、")}）`;
}

// ---------- settlement rows ----------
function settleRows(st, rep) {
  const cur = rep.transfers.map((t) => ({ from: t.from, to: t.to, owed: t.amount }));
  const keys = new Map();
  for (const p of st.settlements) if (p.transfer_key) (keys.get(p.transfer_key) ?? keys.set(p.transfer_key, []).get(p.transfer_key)).push(p);
  const rows = cur.map((t) => {
    const key = `${t.from}:${t.to}`;
    const pays = keys.get(key) ?? [];
    return { key, from: t.from, to: t.to, owed: t.owed, paid: pays.reduce((s, p) => s + p.amount, 0), pays: pays.map((p) => ({ no: p.seq, amount: p.amount })), done: false };
  });
  const present = new Set(rows.map((r) => r.key));
  const curPairs = new Set(cur.flatMap((t) => [`${t.from}:${t.to}`, `${t.to}:${t.from}`]));
  for (const [key, pays] of keys) {
    if (present.has(key) || curPairs.has(key)) continue;
    const [f, t] = key.split(":").map(Number);
    rows.push({ key, from: f, to: t, owed: 0, paid: pays.reduce((s, p) => s + p.amount, 0), pays: pays.map((p) => ({ no: p.seq, amount: p.amount })), done: true });
  }
  return rows.map((r) => ({
    ...r, from_name: st.nameOf(r.from), to_name: st.nameOf(r.to),
    status: r.done ? "done" : r.paid > 0 ? "partial" : "open",
  }));
}

const whoOf = (st, me, now) => ({ ledgerId: st.ledger.id, now, actor: me.display_name, actorUserId: me.line_user_id ?? null, memberId: me.id, source: "web" });

// ---------- permissions ----------
function writeGuard(st, me) {
  if (me.status === "left") bad(`${me.display_name}已經不在這本帳裡`, 403);
  if (st.ledger.status === "archived") bad("這本帳已結清，只能看", 403);
  if (st.ledger.status === "deleted") bad("這本帳已刪除，只能看", 403);
}

// (audit rows are written by core.mjs)
const unusedAuditStmt = (db, st, me, now, action, target, before, after) =>
  db.prep("INSERT INTO audit_log(ledger_id,time,actor,actor_user_id,action,target,before_json,after_json,source) VALUES(?,?,?,?,?,?,?,?, 'web')",
    st.ledger.id, now, me.display_name, me.line_user_id ?? null, action, target ?? null,
    before == null ? null : JSON.stringify(before), after == null ? null : JSON.stringify(after));

const snap = (st, e) => ({ no: e.seq, item: e.item, amount: e.orig_amount, cur: e.currency, rate: e.rate, converted: e.converted_amount,
  payer: st.nameOf(e.payer_id), participants: e.participants.map(st.nameOf), category: e.category, spent_at: e.spent_at });
const snapPay = (st, p) => ({ no: p.seq, kind: "還款", from: st.nameOf(p.from_id), to: st.nameOf(p.to_id), amount: p.amount });

function checkDate(v, now) {
  if (v == null || v === "") return now;
  const t = Date.parse(v);
  if (Number.isNaN(t)) bad("日期格式不對");
  if (t > Date.parse(now) + 60000) bad("日期不能是未來");
  return new Date(t).toISOString();
}

function rateFor(st, cur) {
  if (CURRENCIES[cur] === undefined) bad(`不支援的幣別 ${cur}（支援：${Object.keys(CURRENCIES).join("、")}）`);
  if (cur === st.settle) return "1";
  return st.rates[cur] ?? bad(`還沒設定 ${cur} 匯率，請先打「匯率 ${cur} 0.21」（數字換成實際匯率）`);
}

function memberIn(st, id) {
  const m = st.byId.get(Number(id));
  if (!m || m.status !== "in") bad("成員必須在帳內");
  return m;
}

function participantsOf(st, ids) {
  if (ids == null) return st.inMembers.map((m) => m.id);
  const set = new Set(ids.map((x) => memberIn(st, x).id));
  if (!set.size) bad("分攤的人不能是空的");
  return st.members.map((m) => m.id).filter((id) => set.has(id));
}

function amountOf(v, cur) {
  const a = parseAmount(String(v ?? ""), cur);
  if (a.error) bad(a.error);
  return a.minor;
}

async function nextSeq(db, L) { return (await db.first("SELECT next_seq AS n FROM ledgers WHERE id=?", L)).n; }
const bumpSeq = (db, L) => db.prep("UPDATE ledgers SET next_seq=next_seq+1 WHERE id=?", L);

// ---------- views ----------
function entryView(st, e) {
  const shareMap = splitEqual(e.converted_amount, e.participants, e.payer_id);
  const inParts = new Set(e.participants);
  const excluded = st.inMembers.filter((m) => !inParts.has(m.id)).map((m) => ({ id: m.id, name: m.display_name }));
  return { no: e.seq, kind: "expense", item: e.item, amount: e.orig_amount, currency: e.currency, rate: e.rate, converted: e.converted_amount,
    payer_id: e.payer_id, payer: st.nameOf(e.payer_id), participants: e.participants, participant_names: e.participants.map(st.nameOf),
    shares: e.participants.map((id) => ({ id, name: st.nameOf(id), amount: shareMap.get(id) })),
    excluded, split_all: excluded.length === 0,
    category: e.category, spent_at: e.spent_at, recorder: st.nameOf(e.recorder_id), created_at: e.created_at, updated_at: e.updated_at,
    source_note: null };
}
function payView(st, p) {
  return { no: p.seq, kind: "pay", from_id: p.from_id, to_id: p.to_id, from: st.nameOf(p.from_id), to: st.nameOf(p.to_id), amount: p.amount,
    spent_at: p.spent_at, created_at: p.created_at, updated_at: p.updated_at, recorder: st.nameOf(p.recorder_id) };
}

async function sourceOf(db, L) {
  const rows = await db.all("SELECT target, source, action FROM audit_log WHERE ledger_id=? AND action IN ('expense.add','settlement.add')", L);
  return new Map(rows.map((r) => [r.target, r.source]));
}

function ledgerFlags(st, me) {
  const readOnly = me.status === "left" || st.ledger.status !== "active";
  return { can_write: !readOnly, member_left: me.status === "left", ledger_status: st.ledger.status };
}

// ---------- handlers ----------
async function getLedger(db, st, me) {
  const rep = report(st);
  const mine = rep.rows.get(me.id) ?? { paid: 0, owed: 0, net: 0, out: 0, in: 0 };
  const rows = settleRows(st, rep);
  const oweTo = rows.filter((r) => !r.done && r.from === me.id).length;
  const creditors = rep.transfers.filter((t) => t.from === me.id);
  const debtors = rep.transfers.filter((t) => t.to === me.id);
  let state = mine.net > 0 ? "receive" : mine.net < 0 ? "pay" : "settled";
  const recovered = mine.net > 0 ? Math.max(0, mine.in - mine.out) : 0;
  const shares = [...shareText(st).values()];
  const entries = [...st.live.map((e) => ({ t: e.spent_at, seq: e.seq, v: entryView(st, e) })), ...st.settlements.map((p) => ({ t: p.spent_at, seq: p.seq, v: payView(st, p) }))]
    .sort((a, b) => b.t.localeCompare(a.t) || b.seq - a.seq);
  const counts = new Map(st.members.map((m) => [m.id, { paid_count: 0, share_count: 0, repay_count: 0 }]));
  for (const e of st.live) {
    if (counts.has(e.payer_id)) counts.get(e.payer_id).paid_count++;
    for (const id of e.participants) if (counts.has(id)) counts.get(id).share_count++;
  }
  for (const p of st.settlements) for (const id of new Set([p.from_id, p.to_id])) if (counts.has(id)) counts.get(id).repay_count++;
  return {
    ledger: { name: st.ledger.name, settle: st.settle, status: st.ledger.status, token: st.ledger.web_token },
    me: { id: me.id, name: me.display_name },
    ...ledgerFlags(st, me),
    summary: {
      state, net: mine.net, paid: mine.paid, share: mine.owed,
      recovered, remaining: mine.net > 0 ? mine.net : 0,
      owe_count: oweTo, creditors: creditors.map((t) => st.nameOf(t.to)), debtors: debtors.map((t) => st.nameOf(t.from)),
    },
    total: rep.total, count: st.live.length, people: st.members.length,
    share_note: shareNote(st), share_groups: shareGroups(st),
    per_person: st.members.map((m) => ({ id: m.id, name: m.display_name, share: shareText(st).get(m.id) ?? 0 })),
    categories: largestRemainder(rep.byCategory, rep.total),
    members: st.members.map((m) => { const r = rep.rows.get(m.id); return { id: m.id, name: m.display_name, status: m.status, net: r.net, paid: r.paid, owed: r.owed,
      repaid_out: r.out, received_in: r.in, ...counts.get(m.id) }; }),
    in_members: st.inMembers.map((m) => ({ id: m.id, name: m.display_name })),
    recent: entries.slice(0, 3).map((x) => x.v),
    entry_count: entries.length,
    currencies: Object.keys(CURRENCIES), rates: st.rates, categories_list: CATEGORIES,
  };
}

async function getEntries(db, st, url) {
  const member = url.searchParams.get("member"), category = url.searchParams.get("category"), q = (url.searchParams.get("q") ?? "").trim();
  let list = [...st.live.map((e) => entryView(st, e)), ...st.settlements.map((p) => payView(st, p))];
  if (member) list = list.filter((x) => x.kind === "expense" ? x.payer_id === Number(member) || x.participants.includes(Number(member)) : x.from_id === Number(member) || x.to_id === Number(member));
  if (category) list = list.filter((x) => x.kind === "expense" && x.category === category);
  if (q) {
    const n = q.replace(/,/g, "");
    list = list.filter((x) => {
      const name = x.kind === "expense" ? x.item : `還款 ${x.from} ${x.to}`;
      if (name.includes(q)) return true;
      if (/^\d+(\.\d+)?$/.test(n)) {
        const vals = x.kind === "expense" ? [fmtMajor(x.amount, x.currency), fmtMajor(x.converted, st.settle)] : [fmtMajor(x.amount, st.settle)];
        return vals.some((v) => v.replace(/,/g, "").includes(n));
      }
      return false;
    });
  }
  list.sort((a, b) => b.spent_at.localeCompare(a.spent_at) || b.no - a.no);
  const groups = [];
  for (const x of list) {
    const day = new Date(Date.parse(x.spent_at) + 8 * 3600e3).toISOString().slice(0, 10);
    let g = groups.find((y) => y.day === day);
    if (!g) groups.push((g = { day, subtotal: 0, items: [] }));
    g.items.push(x);
    if (x.kind === "expense") g.subtotal += x.converted;
  }
  return { groups, settle: st.settle };
}

async function getEntry(db, st, no) {
  const e = st.live.find((x) => x.seq === no);
  const src = await sourceOf(db, st.ledger.id);
  if (e) return { ...entryView(st, e), source: src.get(`#${no}`) === "web" ? "web" : "chat" };
  const p = st.settlements.find((x) => x.seq === no);
  if (p) return { ...payView(st, p), source: src.get(`#${no}`) === "web" ? "web" : "chat" };
  bad("找不到這一筆", 404);
}

async function addEntry(db, st, me, body, now) {
  writeGuard(st, me);
  const cur = (body.currency ?? st.settle).toUpperCase();
  const rate = rateFor(st, cur);
  const minor = amountOf(body.amount, cur);
  const item = String(body.item ?? "").trim();
  if (!item) bad("請填內容");
  const payer = body.payer_id == null ? me : memberIn(st, body.payer_id);
  const parts = participantsOf(st, body.participants);
  const category = CATEGORIES.includes(body.category) ? body.category : guessCategory(item);
  const spent = checkDate(body.spent_at, now);
  const converted = convert(minor, cur, rate, st.settle);
  if (overCap(converted, st.settle)) bad("金額太大");
  if (converted < 1) bad("換算後不到最小單位，請確認金額與匯率");
  const seq = await nextSeq(db, st.ledger.id);
  const e = { seq, item, orig_amount: minor, currency: cur, rate, converted_amount: converted, payer_id: payer.id, participants: parts, category, spent_at: spent };
  await db.batch(core.expenseInsertStmts(db, st, whoOf(st, me, now), e));
  return { no: seq };
}

async function patchEntry(db, st, me, no, body, now) {
  writeGuard(st, me);
  const e = st.live.find((x) => x.seq === no);
  if (!e) {
    const p = st.settlements.find((x) => x.seq === no);
    if (!p) bad("找不到這一筆", 404);
    return patchPay(db, st, me, p, body, now);
  }
  if (!body.base_updated_at) bad("請重新載入這一筆再修改", 400);
  if (body.base_updated_at !== e.updated_at) bad("這筆剛被別人改過", 409);
  const n = { ...e };
  if (body.currency && body.currency.toUpperCase() !== e.currency) {
    const cur = body.currency.toUpperCase();
    n.rate = rateFor(st, cur);
    const od = CURRENCIES[e.currency], nd = CURRENCIES[cur];
    if (body.amount == null) {
      if (nd >= od) n.orig_amount = e.orig_amount * 10 ** (nd - od);
      else { const f = 10 ** (od - nd); if (e.orig_amount % f) bad("這筆有小數，不能直接換成沒有小數的幣別，請同時指定金額"); n.orig_amount = e.orig_amount / f; }
    }
    n.currency = cur;
  }
  if (body.amount != null) n.orig_amount = amountOf(body.amount, n.currency);
  if (body.item != null) { n.item = String(body.item).trim(); if (!n.item) bad("請填內容"); }
  if (body.category != null && CATEGORIES.includes(body.category)) n.category = body.category;
  if (body.payer_id != null) n.payer_id = memberIn(st, body.payer_id).id;
  if (body.participants != null) n.participants = participantsOf(st, body.participants);
  if (body.spent_at != null) n.spent_at = checkDate(body.spent_at, now);
  n.converted_amount = convert(n.orig_amount, n.currency, n.rate, st.settle);
  if (overCap(n.converted_amount, st.settle)) bad("金額太大");
  if (n.converted_amount < 1) bad("換算後不到最小單位，請確認金額與匯率");
  const before = snap(st, e), after = snap(st, n);
  if (JSON.stringify(before) === JSON.stringify(after)) return { no, unchanged: true };
  const res = await db.batch(core.expenseUpdateStmts(db, st, whoOf(st, me, now), no, e, n, { sql: "updated_at=?", args: [body.base_updated_at] }));
  if (!res[0].meta.changes) bad("這筆剛被別人改過", 409);
  return { no };
}

async function patchPay(db, st, me, p, body, now) {
  if (!body.base_updated_at) bad("請重新載入這一筆再修改", 400);
  if (body.base_updated_at !== p.updated_at) bad("這筆剛被別人改過", 409);
  const n = { ...p };
  if (body.amount != null) n.amount = amountOf(body.amount, st.settle);
  if (overCap(n.amount, st.settle)) bad("金額太大");
  if (body.spent_at != null) n.spent_at = checkDate(body.spent_at, now);
  if (body.from_id != null) n.from_id = memberIn(st, body.from_id).id;
  if (body.to_id != null) n.to_id = memberIn(st, body.to_id).id;
  if (n.from_id === n.to_id) bad("不能還給自己");
  if (n.amount === p.amount && n.spent_at === p.spent_at && n.from_id === p.from_id && n.to_id === p.to_id) return { no: p.seq, unchanged: true };
  // Parties changed: the repayment no longer belongs to the settlement row it came from.
  const key = n.from_id === p.from_id && n.to_id === p.to_id ? p.transfer_key ?? null : null;
  const res = await db.batch(core.payUpdateStmts(db, st, whoOf(st, me, now), p, { ...n, transfer_key: key }, { sql: "COALESCE(updated_at, created_at)=?", args: [p.updated_at] }));
  if (!res[0].meta.changes) bad("這筆剛被別人改過", 409);
  return { no: p.seq };
}

async function deleteEntry(db, st, me, no, now) {
  writeGuard(st, me);
  const e = st.live.find((x) => x.seq === no);
  if (e) {
    await db.batch(core.expenseDeleteStmts(db, st, whoOf(st, me, now), e, "expense.delete"));
    return { no };
  }
  const p = st.settlements.find((x) => x.seq === no);
  if (!p) bad("找不到這一筆", 404);
  await db.batch(core.payDeleteStmts(db, st, whoOf(st, me, now), p, "settlement.delete"));
  return { no };
}

function webParse(text, st) {
  const t = String(text ?? "").normalize("NFKC").trim().replace(/\s+/g, " ");
  const tok = t.split(" ");
  // replace a Chinese currency name right after the amount
  for (let i = 2; i < tok.length; i++) if (CN_CUR[tok[i]] && /\d$/.test(tok[i - 1].replace(/[,元塊]/g, ""))) { tok[i] = CN_CUR[tok[i]]; break; }
  const cmd = parse(tok.join(" "), undefined, st.members.map((m) => m.display_name));
  if (!cmd || cmd.type !== "expense") return { ok: false, error: "看不懂這筆，請用下面的欄位填" };
  const cur = cmd.cur ?? st.settle;
  const payer = cmd.payer ? st.members.find((m) => m.display_name === cmd.payer) : null;
  let participants = null;
  if (cmd.mode) {
    const ids = cmd.names.map((n) => st.members.find((m) => m.display_name === n)?.id);
    if (ids.some((x) => !x)) return { ok: false, error: "看不懂這筆，請用下面的欄位填" };
    participants = cmd.mode === "only" ? ids : st.inMembers.map((m) => m.id).filter((id) => !ids.includes(id));
  }
  return { ok: true, item: cmd.item, amount: cmd.amount, currency: cur, payer_id: payer?.id ?? null, participants, category: cmd.category ?? guessCategory(cmd.item) };
}

async function getSettle(db, st, me, url, env) {
  const rep = report(st);
  const rows = settleRows(st, rep);
  const done = rows.filter((r) => r.done).length;
  const link = st.ledger.web_token && env.LIFF_ID ? `https://liff.line.me/${env.LIFF_ID}?l=${st.ledger.web_token}` : "";
  const open = rows.filter((r) => !r.done);
  const reminder = ["還沒完成的轉帳：", ...open.map((r) => `${r.from_name} → ${r.to_name} ${money(r.owed, st.settle)}`), `打開網頁看結算：${link}`].join("\n");
  return {
    settle: st.settle, ...ledgerFlags(st, me), me: { id: me.id, name: me.display_name },
    total_rows: rows.length, done_rows: done,
    rows: rows.map((r) => ({ ...r, mine: r.from === me.id || r.to === me.id, role: r.from === me.id ? "payer" : r.to === me.id ? "receiver" : "other" })),
    reminder, empty: st.live.length === 0 && st.settlements.length === 0,
  };
}

async function repay(db, st, me, body, now) {
  writeGuard(st, me);
  const rep = report(st);
  const rows = settleRows(st, rep);
  // Any in-ledger member may register a repayment for others （代登記）;
  // from/to may be given explicitly instead of (or checked against) the row key.
  let key = body.key;
  if (body.from_id != null || body.to_id != null) {
    const from = st.members.find((m) => m.id === Number(body.from_id));
    const to = st.members.find((m) => m.id === Number(body.to_id));
    if (!from || !to) bad("付款人或收款人不在這本帳裡", 400);
    if (from.id === to.id) bad("付款人和收款人不能是同一個人", 400);
    const k = `${from.id}:${to.id}`;
    if (key && key !== k) bad("清單已更新", 409, { stale: true });
    key = k;
  }
  const row = rows.find((r) => r.key === key);
  if (!row || row.done || row.owed <= 0) bad("這一列已經還清了", 409, { stale: true });
  if (body.seen_owed == null || body.seen_owed === "" || !Number.isFinite(Number(body.seen_owed))) bad("請重新打開確認框再送出", 400, { stale: true, owed: row.owed });
  if (Number(body.seen_owed) !== row.owed) bad("清單已更新", 409, { stale: true, owed: row.owed });
  const amount = body.amount == null || body.amount === "" ? row.owed : amountOf(body.amount, st.settle);
  if (amount > row.owed) bad(`不能超過還欠的 ${money(row.owed, st.settle)}`);
  const seq = await nextSeq(db, st.ledger.id);
  // Conditional insert: only if the row is unchanged is guaranteed by re-checking inside the batch via a guard row.
  // D1 batches are atomic; recompute right before and use a WHERE on ledger revision (count of audit rows) to reject races.
  const rev = (await db.first("SELECT COUNT(*) AS c FROM audit_log WHERE ledger_id=?", st.ledger.id)).c;
  const res = await db.batch(core.repayInsertStmts(db, st, whoOf(st, me, now), { seq, from_id: row.from, to_id: row.to, amount, transfer_key: row.key },
    { sql: "(SELECT COUNT(*) FROM audit_log WHERE ledger_id=?)=?", args: [st.ledger.id, rev] }));
  if (!res[0].meta.changes) bad("清單已更新", 409, { stale: true });
  return { no: seq };
}

async function close(db, st, me, now) {
  writeGuard(st, me);
  await db.batch(core.archiveStmts(db, st, whoOf(st, me, now)));
  return { ok: true };
}

// Same rules as chat 加人: manual member (no LINE binding); a left member with
// the same name comes back instead of a duplicate row.
async function addMember(db, st, me, body, now) {
  writeGuard(st, me);
  const name = String(body.name ?? "").replace(/\s+/g, "").slice(0, 20);
  if (!name) bad("請填名字");
  const ex = st.members.find((m) => m.display_name === name);
  if (ex?.status === "in") bad(`「${name}」已經是成員了`, 409);
  const who = whoOf(st, me, now);
  try {
    if (ex) {
      await db.batch([
        db.prep("UPDATE members SET status='in' WHERE id=?", ex.id),
        core.auditStmt(db, who, "member.add", ex.display_name, { status: "left" }, { status: "in" }),
      ]);
      return { name: ex.display_name, readded: true };
    }
    await db.batch([
      db.prep("INSERT INTO members(ledger_id,line_user_id,display_name,status,join_order,joined_at) VALUES(?,NULL,?, 'in', (SELECT COALESCE(MAX(join_order),0)+1 FROM members WHERE ledger_id=?), ?)",
        st.ledger.id, name, st.ledger.id, now),
      core.auditStmt(db, who, "member.add", name, null, { name, manual: true }),
    ]);
  } catch (e) {
    if (/UNIQUE/i.test(String(e?.message ?? e))) bad(`「${name}」已經是成員了`, 409);
    throw e;
  }
  return { name };
}

// Same rule as chat 開帳: one active ledger per group — the current book must
// be 結清 (archived) or deleted before a new one can open.
async function newBook(db, st, me, body, now) {
  if (me.status === "left") bad(`${me.display_name}已經不在這本帳裡`, 403);
  const active = await db.first("SELECT * FROM ledgers WHERE group_id=? AND status='active'", st.ledger.group_id);
  if (active) bad(`已經有帳本「${active.name}」，結清後才能開新帳本`, 409);
  const name = String(body.name ?? "").trim().replace(/\s+/g, " ") || "分帳";
  if (["支出", "還款", "成員"].includes(name)) bad(`「${name}」是紀錄的篩選詞，請換一個帳本名稱`);
  const cur = String(body.currency ?? "TWD").toUpperCase();
  if (CURRENCIES[cur] === undefined) bad(`不支援的幣別 ${cur}（支援：${Object.keys(CURRENCIES).join("、")}）`);
  const token = newToken();
  try {
    await db.batch([
      db.prep("INSERT INTO ledgers(group_id,name,settle_currency,status,created_at,web_token) VALUES(?,?,?, 'active', ?, ?)",
        st.ledger.group_id, name, cur, now, token),
      db.prep("INSERT INTO members(ledger_id,line_user_id,display_name,status,join_order,joined_at) SELECT id,?,?, 'in', 1, ? FROM ledgers WHERE web_token=?",
        me.line_user_id, me.display_name, now, token),
      db.prep("INSERT INTO audit_log(ledger_id,time,actor,actor_user_id,action,target,before_json,after_json,source) SELECT id,?,?,?,?,?,?,?, 'web' FROM ledgers WHERE web_token=?",
        now, me.display_name, me.line_user_id ?? null, "ledger.create", name, null, JSON.stringify({ name, settle_currency: cur }), token),
    ]);
  } catch (e) {
    if (/UNIQUE/i.test(String(e?.message ?? e))) bad("已經有進行中的帳本，結清後才能開新帳本", 409);
    throw e;
  }
  return { token, name, settle: cur };
}

async function books(db, st, me) {
  const rows = await db.all("SELECT * FROM ledgers WHERE group_id=? ORDER BY id DESC", st.ledger.group_id);
  const out = (await Promise.all(rows.map(async (l) => {
    const m = await db.first("SELECT * FROM members WHERE ledger_id=? AND line_user_id=?", l.id, me.line_user_id);
    if (!m) return null;
    if (!l.web_token) { l.web_token = newToken(); await db.prep("UPDATE ledgers SET web_token=? WHERE id=?", l.web_token, l.id).run(); }
    const s = await load(db, l);
    const rep = report(s);
    return { token: l.web_token, name: l.name, status: l.status, people: s.members.length, count: s.live.length, total: rep.total,
      date: l.created_at, net: rep.rows.get(m.id)?.net ?? 0, current: l.id === st.ledger.id, member_status: m.status };
  }))).filter(Boolean);
  return { books: out, settle: st.settle };
}

const KIND = (a) => a.startsWith("expense") ? "expense" : a.startsWith("settlement") ? "settlement" : a.startsWith("member") ? "member" : a.startsWith("rate") ? "rate" : "ledger";
const LABEL = { "expense.add": "新增支出", "expense.edit": "修改支出", "expense.delete": "刪除支出", "expense.cancel": "取消支出", "settlement.add": "還款", "settlement.edit": "修改還款", "settlement.delete": "刪除還款", "settlement.cancel": "取消還款", "ledger.delete": "刪除帳本",
  "member.add": "成員加入", "member.rename": "改名", "member.remove": "移除成員", "rate.update": "更新匯率", "ledger.create": "開帳", "ledger.archive": "結清帳本" };

async function log(db, st, url) {
  const actor = url.searchParams.get("actor"), kind = url.searchParams.get("kind");
  const rows = await db.all("SELECT * FROM audit_log WHERE ledger_id=? ORDER BY id DESC", st.ledger.id);
  const before = Number(url.searchParams.get("before")) || Infinity;
  const limit = Math.min(100, Number(url.searchParams.get("limit")) || 30);
  const all = rows.map((r) => ({ id: r.id, time: r.time, actor: r.actor, actor_user_id: r.actor_user_id, action: r.action, label: LABEL[r.action] ?? r.action,
    kind: KIND(r.action), target: r.target, source: r.source ?? "chat",
    before: r.before_json ? JSON.parse(r.before_json) : null, after: r.after_json ? JSON.parse(r.after_json) : null }))
    .filter((r) => r.id < before && (!actor || r.actor_user_id === actor || String(r.actor) === actor) && (!kind || r.kind === kind));
  const out = all.slice(0, limit);
  // W-32: a ledger with no entry yet (not even a deleted one) shows 「還沒有更動紀錄」, even though 開帳/成員加入 are logged.
  const empty_book = st.expenses.length === 0 && st.pays.length === 0;
  return { empty_book, log: out, next_before: all.length > limit ? out[out.length - 1].id : null, settle: st.settle, members: st.members.map((m) => ({ id: m.id, name: m.display_name, user_id: m.line_user_id })) };
}

// ---------- router ----------
export async function handleApi(request, env, url) {
  const db = new Db(env.DB);
  const now = (env.clock?.() ?? new Date()).toISOString();
  try {
    const auth = request.headers.get("authorization") ?? "";
    const token = url.searchParams.get("l") ?? "";
    // Verify (a LINE round-trip) and the ledger lookup run in parallel, but
    // the error order is unchanged: 401 before 403, and a bad token learns
    // nothing about whether the ledger exists.
    const [uid, ledger] = await Promise.all([
      verifyIdToken(env, auth.startsWith("Bearer ") ? auth.slice(7) : ""),
      token ? db.first("SELECT * FROM ledgers WHERE web_token=?", token) : null,
    ]);
    if (!uid) return json({ error: "請重新登入" }, 401);
    if (!ledger) return json({ error: NOT_YOURS[0], lines: NOT_YOURS }, 403);
    const st = await load(db, ledger);
    const me = st.members.find((m) => m.line_user_id && m.line_user_id === uid);
    if (!me) return json({ error: NOT_YOURS[0], lines: NOT_YOURS }, 403);

    const path = url.pathname.replace(/^\/api/, "");
    const m = request.method;
    const body = m === "POST" || m === "PATCH" || m === "DELETE" ? await request.json().catch(() => ({})) : {};
    const one = /^\/entries\/(\d+)$/.exec(path);
    if (path === "/ledger" && m === "GET") return json(await getLedger(db, st, me));
    if (path === "/entries" && m === "GET") return json(await getEntries(db, st, url));
    if (path === "/entries" && m === "POST") return json(await addEntry(db, st, me, body, now));
    if (one && m === "GET") return json(await getEntry(db, st, Number(one[1])));
    if (one && m === "PATCH") return json(await patchEntry(db, st, me, Number(one[1]), body, now));
    if (one && m === "DELETE") return json(await deleteEntry(db, st, me, Number(one[1]), now));
    if (path === "/parse" && m === "POST") return json(webParse(body.text, st));
    if (path === "/settle" && m === "GET") return json(await getSettle(db, st, me, url, env));
    if (path === "/repay" && m === "POST") return json(await repay(db, st, me, body, now));
    if (path === "/close" && m === "POST") return json(await close(db, st, me, now));
    if (path === "/members" && m === "POST") return json(await addMember(db, st, me, body, now));
    if (path === "/books" && m === "GET") return json(await books(db, st, me));
    if (path === "/books" && m === "POST") return json(await newBook(db, st, me, body, now));
    if (path === "/log" && m === "GET") return json(await log(db, st, url));
    return json({ error: "not found" }, 404);
  } catch (e) {
    if (e instanceof ApiError) return json({ error: e.message, ...(e.extra ?? {}) }, e.status);
    console.log("api error", String(e?.stack ?? e));
    return json({ error: "伺服器錯誤" }, 500);
  }
}

export async function ensureToken(db, ledger) {
  if (ledger.web_token) return ledger.web_token;
  const t = newToken();
  await db.prep("UPDATE ledgers SET web_token=? WHERE id=? AND web_token IS NULL", t, ledger.id).run();
  return (await db.first("SELECT web_token FROM ledgers WHERE id=?", ledger.id)).web_token;
}
