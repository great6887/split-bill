import { CURRENCIES, parseAmount, parseRate, convert, overCap, largestRemainder, splitEqual } from "./money.mjs";
import { computeReport } from "./settle.mjs";
import { parse, parsePostback, guessCategory } from "./parse.mjs";
import { Db } from "./db.mjs";
import { HttpLineClient } from "./line.mjs";
import * as R from "./replies.mjs";
import { ensureToken } from "./web.mjs";
import * as core from "./core.mjs";
import { shortItem, shortName, wrapList, width } from "./width.mjs";

class UserError extends Error {}
class DupEvent extends Error {}
const fail = (m) => { throw new UserError(m); };
const T = R.text;
const NO_LEDGER_MSG = "這個群組還沒有帳本\n打「開帳 名稱」開始";
// explicit commands (and their variants) that answer when there is no ledger
const NO_LEDGER_REPLY = new Set(["ledger", "settle", "log", "repay", "edit", "delete", "split", "deleteLedger", "rate", "rates", "close", "rename", "addMember", "removeMember"]);
const VIEW_ONLY = new Set(["ledger", "settle", "log", "books", "help"]);
const WRITE_FREE = new Set(["ledger", "settle", "log", "rates", "help", "open"]); // allowed on archived ledgers

// ---------- state ----------
async function loadState(db, ledger) {
  const [members, ex, st, rt] = await Promise.all([
    db.all("SELECT * FROM members WHERE ledger_id=? ORDER BY join_order", ledger.id),
    db.all("SELECT * FROM expenses WHERE ledger_id=? ORDER BY seq", ledger.id),
    db.all("SELECT * FROM settlements WHERE ledger_id=? ORDER BY seq", ledger.id),
    db.all("SELECT * FROM rates WHERE ledger_id=?", ledger.id),
  ]);
  const byId = new Map(members.map((m) => [m.id, m]));
  const expenses = ex.map((r) => ({ ...r, participants: JSON.parse(r.participants), deleted: !!r.deleted }));
  const pays = st.map((r) => ({ ...r, deleted: !!r.deleted }));
  return {
    ledger, members, byId, expenses, live: expenses.filter((e) => !e.deleted),
    pays, settlements: pays.filter((x) => !x.deleted),
    rates: Object.fromEntries(rt.map((r) => [r.currency, r.rate])),
    inMembers: members.filter((m) => m.status === "in"),
    nameOf: (id) => byId.get(id)?.display_name ?? "?",
    settle: ledger.settle_currency,
  };
}
const report = (st) => computeReport({ members: st.members, expenses: st.live, settlements: st.settlements });
const findMember = (st, name) => st.members.find((m) => m.display_name === name);
const unknownName = (st, n) => { const names = st.inMembers.map((m) => m.display_name); return `找不到「${n}」\n` + wrapList("目前成員：", names); };
const memberOrFail = (st, n) => findMember(st, n) ?? fail(unknownName(st, n));
const snapPay = (st, p) => ({ no: p.seq, kind: "還款", from: st.nameOf(p.from_id), to: st.nameOf(p.to_id), amount: p.amount });
// live expense or repayment with this #N (shared numbering)
const findNo = (st, no) => {
  const e = st.live.find((x) => x.seq === no); if (e) return { kind: "expense", row: e };
  const p = st.settlements.find((x) => x.seq === no); if (p) return { kind: "pay", row: p };
  return null;
};
const nextSeqStmt = (ctx, L) => ctx.db.prep("UPDATE ledgers SET next_seq=next_seq+1 WHERE id=?", L);
const snap = (st, e) => ({ no: e.seq, item: e.item, amount: e.orig_amount, cur: e.currency, rate: e.rate, converted: e.converted_amount,
  payer: st.nameOf(e.payer_id), participants: e.participants.map(st.nameOf), category: e.category });

// ---------- context ----------
class Ctx {
  constructor(env, event) {
    this.env = env; this.event = event; this.src = event.source ?? {};
    this.db = new Db(env.DB);
    this.line = env.LINE ?? new HttpLineClient(env.LINE_CHANNEL_ACCESS_TOKEN);
    this.now = (env.clock?.() ?? new Date()).toISOString();
    this.me = null;
  }
  audit(ledgerId, action, target, before, after) {
    return core.auditStmt(this.db, this.who(ledgerId), action, target, before, after);
  }
  who(ledgerId) { return { ledgerId, now: this.now, actor: this.me?.display_name ?? "?", actorUserId: this.me?.line_user_id ?? null, memberId: this.me?.id, source: "chat" }; }
  // One atomic batch: dedupe row first (PK conflict aborts everything), then the money/audit statements.
  async commit(stmts) {
    const id = this.event.webhookEventId ?? ("local-" + crypto.randomUUID());
    try { await this.db.batch([this.db.prep("INSERT INTO processed_events(event_id,processed_at) VALUES(?,?)", id, this.now), ...stmts]); }
    catch (e) {
      if (await this.db.first("SELECT 1 AS x FROM processed_events WHERE event_id=?", id)) throw new DupEvent();
      throw e;
    }
  }
  async seen() {
    const id = this.event.webhookEventId;
    return !!id && !!(await this.db.first("SELECT 1 AS x FROM processed_events WHERE event_id=?", id));
  }
}

// ---------- entry ----------
export async function handleEvent(env, event) {
  const ctx = new Ctx(env, event);
  try {
    const out = await route(ctx);
    if (!out) return;
    const replies = Array.isArray(out.replies) ? out.replies : [out.replies];
    if (event.replyToken && replies.length) {
      try { await ctx.line.reply(event.replyToken, replies.slice(0, 5)); } catch (e) { console.log("reply failed", String(e.message ?? e)); }
    }
    if (out.after) { try { await out.after(); } catch (e) { console.log("after failed", String(e.message ?? e)); } }
  } catch (e) {
    if (e instanceof DupEvent) return;
    throw e;
  }
}

async function route(ctx) {
  const { event, src, db } = ctx;
  // 1:1 chat (or follow): help only, never touch ledgers.
  if (event.type === "follow" || (src.type === "user" && event.type === "message")) {
    if (await ctx.seen()) return null;
    await ctx.commit([]);
    return { replies: T(R.HELP_1ON1) };
  }
  if (src.type !== "group" && src.type !== "room") return null;
  const groupKey = src.groupId ?? src.roomId;

  // Someone left (or was removed from) the LINE group: mark them left in every
  // non-deleted ledger of this group, so web write access ends too. No reply.
  if (event.type === "memberLeft") {
    if (await ctx.seen()) return null;
    const stmts = [];
    for (const m of event.left?.members ?? []) {
      if (!m.userId) continue;
      const rows = await db.all("SELECT mem.id, mem.display_name, mem.ledger_id FROM members mem JOIN ledgers l ON l.id=mem.ledger_id WHERE l.group_id=? AND l.status!='deleted' AND mem.line_user_id=? AND mem.status='in'", groupKey, m.userId);
      for (const r of rows) {
        stmts.push(db.prep("UPDATE members SET status='left' WHERE id=? AND status='in'", r.id));
        stmts.push(core.auditStmt(db, { ledgerId: r.ledger_id, now: ctx.now, actor: r.display_name, actorUserId: m.userId, source: "chat" },
          "member.remove", r.display_name, { status: "in" }, { status: "left", via: "memberLeft" }));
      }
    }
    await ctx.commit(stmts);
    return null;
  }

  let cmd = null;
  const isText = event.type === "message" && event.message?.type === "text";
  if (isText) { cmd = parse(event.message.text, event.message.mention); ctx.mention = event.message.mention; }
  else if (event.type === "postback") cmd = parsePostback(event.postback?.data);
  else return null;

  let ledger = await db.first("SELECT * FROM ledgers WHERE group_id=? AND status!='deleted' ORDER BY id DESC LIMIT 1", groupKey);
  if (cmd?.book !== undefined) {
    if (await ctx.seen()) return null;
    await ctx.commit([]);
    return showBook(ctx, groupKey, cmd);
  }
  if (cmd?.type === "books") {
    if (await ctx.seen()) return null;
    await ctx.commit([]);
    return listBooks(ctx, groupKey);
  }
  if (!ledger || (ledger.status === "archived" && cmd?.type === "open")) {
    if (cmd?.type === "open") return guarded(ctx, () => openLedger(ctx, groupKey, cmd));
    // Spec 4.10: after a ledger is deleted its log stays readable. 紀錄 shows the most recently deleted ledger.
    if (cmd?.type === "log" && (!ledger || ledger.status !== "archived")) {
      const gone = await db.first("SELECT * FROM ledgers WHERE group_id=? AND status='deleted' ORDER BY id DESC LIMIT 1", groupKey);
      if (gone) {
        if (await ctx.seen()) return null;
        const out = await showLog(ctx, await loadState(db, gone), cmd.filter);   // newest first, like the normal 紀錄: the deletion is right below the heading
        out.replies.text = "已刪除的帳本：" + gone.name + "\n" + out.replies.text.replace(/^🧾 最近操作\n/, "");   // deletion entry directly under the heading
        return out;
      }
    }
    // No ledger (never opened, or deleted): explicit commands say so; expense-shaped lines and chat stay silent.
    if (cmd && NO_LEDGER_REPLY.has(cmd.type)) {
      if (await ctx.seen()) return null;
      await ctx.commit([]);
      return { replies: T(NO_LEDGER_MSG) };
    }
    return cmd?.type === "help" ? { replies: T(R.HELP) } : null;   // no ledger: plain chat/commands stay silent
  }
  // Quietly register whoever speaks (no reply).
  if (src.userId) {
    ctx.me = await db.first("SELECT * FROM members WHERE ledger_id=? AND line_user_id=?", ledger.id, src.userId);
    if (!ctx.me && ledger.status === "active") ctx.me = await quietJoin(ctx, ledger);
  }
  // T-05: parse again with this ledger's member names, so a name after the amount is read as the payer.
  if (isText) {
    const names = (await db.all("SELECT display_name FROM members WHERE ledger_id=?", ledger.id)).map((r) => r.display_name);
    cmd = parse(event.message.text, event.message.mention, names);
  }
  if (!cmd) return null;
  // T-10 (R-MEM-10): a removed member can still look, but cannot write, and is not added back automatically.
  if (ctx.me?.status === "left" && !(VIEW_ONLY.has(cmd.type) || (cmd.type === "rates"))) {
    if (await ctx.seen()) return null;
    await ctx.commit([]);
    return { replies: T(`⚠️ ${ctx.me.display_name}已經不在這本帳裡\n要回來，請別人打「加人 ${ctx.me.display_name}」`) };
  }
  if (await ctx.seen()) return null;                       // duplicate / redelivered event
  if (!ctx.me && !WRITE_FREE.has(cmd.type)) return null;   // cannot attribute the action
  if (ledger.status === "archived" && !WRITE_FREE.has(cmd.type)) return { replies: T("⚠️ 這本帳已封存（唯讀）\n打「開帳」開新的一本") };
  // Buttons carry the ledger id they were issued for. A card from an old ledger
  // (or from before this binding existed) must not act on the current ledger.
  if (cmd.type === "postback" && cmd.act !== "noop" && cmd.lid !== ledger.id) {
    await ctx.commit([]);
    return { replies: T("⚠️ 這是舊帳本的按鈕\n請重新打指令，不要按舊卡片") };
  }
  const out = await guarded(ctx, async () => {
    for (let attempt = 0; ; attempt++) {
      try { return await run(ctx, ledger, cmd); }
      catch (e) { if (e instanceof UserError || e instanceof DupEvent || attempt >= 1) throw e; }  // retry once (e.g. #N race)
    }
  });
  // R-WEB-01: 看帳 / 結算 end with the web link (only when LIFF_ID is configured).
  if (out?.replies && (cmd.type === "ledger" || cmd.type === "settle") && ctx.env.LIFF_ID && ctx.src.type === "group" && !Array.isArray(out.replies) && out.replies.type === "text") {
    const token = await ensureToken(ctx.db, ledger);
    out.replies.text += `\n\n打開網頁看帳：https://liff.line.me/${ctx.env.LIFF_ID}?l=${token}`;
  }
  return out;
}

async function guarded(ctx, fn) {
  try { return await fn(); }
  catch (e) { if (e instanceof UserError) return { replies: T(errText(e.message)) }; throw e; }
}

async function quietJoin(ctx, ledger) {
  const { db, src } = ctx, uid = src.userId;
  const prof = await ctx.line.getMemberProfile(src, uid).catch(() => null);
  const base = (prof?.displayName ?? "").replace(/\s+/g, "").slice(0, 20) || ("成員" + uid.slice(-4));
  for (let i = 0; i < 2; i++) {
    const names = new Set((await db.all("SELECT display_name FROM members WHERE ledger_id=?", ledger.id)).map((r) => r.display_name));
    let name = base, n = 2;
    while (names.has(name)) name = base + n++;
    ctx.me = { display_name: name, line_user_id: uid };
    try {
      await db.batch([
        db.prep("INSERT INTO members(ledger_id,line_user_id,display_name,status,join_order,joined_at) VALUES(?,?,?, 'in', (SELECT COALESCE(MAX(join_order),0)+1 FROM members WHERE ledger_id=?), ?)", ledger.id, uid, name, ledger.id, ctx.now),
        ctx.audit(ledger.id, "member.add", name, null, { name, auto: true }),
      ]);
      break;
    } catch { /* name/user race: re-read and retry */ }
  }
  return db.first("SELECT * FROM members WHERE ledger_id=? AND line_user_id=?", ledger.id, uid);
}

const STATUS_TEXT = { active: "進行中", archived: "已結清", deleted: "已刪除" };
const taipeiDate = (iso) => { const d = new Date(Date.parse(iso) + 8 * 3600e3).toISOString(); return `${d.slice(5, 7)}/${d.slice(8, 10)}`; };
async function showBook(ctx, groupKey, cmd) {
  const books = await groupBooks(ctx, groupKey);
  const b = cmd.book >= 1 ? books[cmd.book - 1] : null;
  if (!b) return { replies: T(`⚠️ 找不到第${cmd.book}本\n打「帳本列表」看有哪些帳本`) };
  const row = await ctx.db.first("SELECT * FROM ledgers WHERE id=?", b.id);
  const st = await loadState(ctx.db, row);
  const tag = b.status === "active" ? "" : `（${STATUS_TEXT[b.status]}）`;
  const head = `第${cmd.book}本 ${b.name}${tag}`;
  if (cmd.type === "log") {
    const out = await showLog(ctx, st, cmd.filter);
    out.replies.text = `🧾 ${head}\n` + out.replies.text.replace(/^🧾 最近操作\n/, "");
    return out;
  }
  const out = await ledgerView(st);
  out.replies.text = out.replies.text.replace(/^📒 [^\n]*/, `📒 ${head}`);
  if (ctx.env.LIFF_ID && ctx.src.type === "group") {
    const token = await ensureToken(ctx.db, row);
    out.replies.text += `\n\n打開網頁看帳：https://liff.line.me/${ctx.env.LIFF_ID}?l=${token}`;
  }
  return out;
}

async function ledgerView(st) {
      const rep = report(st);
      const people = st.members.filter((m) => m.status === "in" || rep.rows.get(m.id).paid || rep.rows.get(m.id).owed)
        .map((m) => ({ name: shortName(m.display_name), paid: rep.rows.get(m.id).paid, owe: rep.rows.get(m.id).owed }));
      const recent = [...st.live.map((e) => ({ seq: e.seq, r: { no: e.seq, item: shortItem(e.item), amount: e.orig_amount, cur: e.currency, payer: st.nameOf(e.payer_id) } })),
        ...st.settlements.map((p) => ({ seq: p.seq, r: { no: p.seq, item: "還款", amount: p.amount, cur: st.settle, payer: `${st.nameOf(p.from_id)}→${st.nameOf(p.to_id)}` } }))]
        .sort((a, b) => b.seq - a.seq).slice(0, 5).map((x) => x.r);
      const listed = st.members.filter((m) => m.status === "in" || rep.rows.get(m.id).paid || rep.rows.get(m.id).owed);
      const cats = largestRemainder(rep.byCategory, rep.total);
      // T-09 (R-SET-10): more than 12 listed members -> net only, one line each. Categories and recent 5 stay.
      const msg = R.ledgerLines({ name: st.ledger.name, settleCur: st.settle, total: rep.total, people, recent, cats,
        nets: listed.length > 12 ? listed.map((m) => ({ name: shortName(m.display_name), net: rep.rows.get(m.id).net })) : null });
      return { replies: msg };
    }

async function groupBooks(ctx, groupKey) {
  return ctx.db.all("SELECT id, name, status, created_at FROM ledgers WHERE group_id=? ORDER BY id", groupKey);
}
async function listBooks(ctx, groupKey) {
  const books = await groupBooks(ctx, groupKey);
  if (!books.length) return { replies: T(NO_LEDGER_MSG) };
  const lines = [`📚 帳本列表（${books.length} 本）`];
  books.forEach((b, i) => lines.push(`第${i + 1}本 ${shortItem(b.name)}`, `　${STATUS_TEXT[b.status]}・${taipeiDate(b.created_at)} 開帳`));
  lines.push("看某一本：看帳 第2本");
  return { replies: T(lines.join("\n")) };
}

// ---------- commands ----------
async function openLedger(ctx, groupKey, cmd) {
  const { db, src } = ctx;
  const active = await db.first("SELECT * FROM ledgers WHERE group_id=? AND status='active'", groupKey);
  if (active) fail(`⚠️ 已經有帳本「${active.name}」\n直接打「拉麵 1500」記帳`);
  const name = cmd.name || "分帳", cur = cmd.cur ?? "TWD";
  if (["支出", "還款", "成員"].includes(name.trim())) fail(`⚠️「${name.trim()}」是紀錄的篩選詞\n請換一個帳本名稱`);
  let creator = null;
  if (src.userId) {
    const prof = await ctx.line.getMemberProfile(src, src.userId).catch(() => null);
    creator = (prof?.displayName ?? "").replace(/\s+/g, "").slice(0, 20) || ("成員" + src.userId.slice(-4));
  }
  const lid = "(SELECT id FROM ledgers WHERE group_id=? AND status='active')";
  const actor = creator ?? "?";
  const stmts = [db.prep("INSERT INTO ledgers(group_id,name,settle_currency,status,created_at) VALUES(?,?,?, 'active', ?)", groupKey, name, cur, ctx.now)];
  if (creator) stmts.push(db.prep(`INSERT INTO members(ledger_id,line_user_id,display_name,status,join_order,joined_at) VALUES(${lid},?,?, 'in', 1, ?)`, groupKey, src.userId, creator, ctx.now));
  stmts.push(db.prep(`INSERT INTO audit_log(ledger_id,time,actor,actor_user_id,action,target,before_json,after_json) VALUES(${lid},?,?,?,?,?,?,?)`,
    groupKey, ctx.now, actor, src.userId ?? null, "ledger.create", name, null, JSON.stringify({ name, settle_currency: cur })));
  await ctx.commit(stmts);
  return { replies: T(`📒 已開帳「${name}」\n結算幣別 ${cur}\n記帳：拉麵 1500\n外幣先設匯率：匯率 JPY 0.21\n打「說明」看全部指令`) };
}

async function run(ctx, ledger, cmd) {
  const { db } = ctx;
  const st = await loadState(db, ledger);
  const L = ledger.id;
  switch (cmd.type) {
    case "help": return { replies: T(R.HELP) };
    case "error": fail(cmd.msg === "金額太大" ? tooBig(st) : cmd.msg);
    case "badAmount": fail(/^-|^0+(\.0+)?$/.test(cmd.amount) ? "⚠️ 金額要大於 0" : `⚠️ 金額要是數字\n例如「${cmd.item} 1500」`);
    case "open": fail(`⚠️ 已經有帳本「${ledger.name}」\n直接打「拉麵 1500」記帳`);

    case "expense": return recordExpense(ctx, st, cmd);
    case "edit": {
      const f = findNo(st, cmd.no);
      if (f?.kind === "pay") return editRepay(ctx, st, f.row, cmd.changes);
      if (!f && st.pays.some((x) => x.seq === cmd.no)) fail(`⚠️ #${cmd.no} 已經刪除了`);
      return editExpense(ctx, st, cmd.no, cmd.changes);
    }
    case "split": {
      if (!findNo(st, cmd.no) && st.pays.some((x) => x.seq === cmd.no)) fail(`⚠️ #${cmd.no} 是還款，沒有分攤人`);
      return editExpense(ctx, st, cmd.no, {}, resolveParticipants(st, cmd.mode, cmd.names));
    }

    case "delete": {
      const f = findNo(st, cmd.no) ?? fail(missing(cmd.no));
      const what = f.kind === "expense" ? `確定要刪除 #${cmd.no} ${shortItem(f.row.item)}？\n${R.money(f.row.orig_amount, f.row.currency)}・${st.nameOf(f.row.payer_id)}付`
        : `確定要刪除 #${cmd.no} 還款？\n${st.nameOf(f.row.from_id)} → ${st.nameOf(f.row.to_id)} ${R.money(f.row.amount, st.settle)}`;
      return { replies: R.confirmTemplate(what, `act=delyes&no=${cmd.no}&lid=${ledger.id}`, "act=noop", "刪除") };
    }
    case "deleteLedger":
      return { replies: R.confirmTemplate(`確定要刪除帳本「${ledger.name}」？\n刪除後不能再記帳\n紀錄還是查得到`, `act=ledgerdelyes&lid=${ledger.id}`, "act=noop", "刪除") };
    case "postback": return postback(ctx, st, cmd);

    case "repay": {
      // cmd.from set = 代別人登記 (還款 小明 小美 500); audit actor/recorder stays the sender.
      const resolve = (n) => ["自己", "我", "本人"].includes(n) ? ctx.me : memberOrFail(st, n);
      const from = cmd.from ? resolve(cmd.from) : ctx.me;
      const to = resolve(cmd.to);
      if (from.id === to.id) fail(cmd.from ? "⚠️ 付款人和收款人不能是同一個人" : "⚠️ 不能還給自己");
      const a = parseAmount(cmd.amount, st.settle);
      if (a.error) fail(a.error);
      if (overCap(a.minor, st.settle)) fail(tooBig(st));
      const seq = (await db.first("SELECT next_seq AS n FROM ledgers WHERE id=?", L)).n;
      await ctx.commit(core.repayInsertStmts(ctx.db, st, ctx.who(), { seq, from_id: from.id, to_id: to.id, amount: a.minor }));
      return { replies: { type: "text", text: `💵 #${seq} 還款\n${from.display_name} → ${to.display_name} ${R.money(a.minor, st.settle)}${from.id === ctx.me.id ? "" : `\n（${ctx.me.display_name} 代登記）`}\n打「結算」看最新清單`,
        quickReply: { items: [{ type: "action", action: { type: "postback", label: "記錯了，取消", data: `act=undo&no=${seq}&lid=${L}` } }] } } };
    }

    case "rates": {
      const lines = Object.entries(st.rates).map(([c, r]) => `1 ${c} = ${r} ${st.settle}`);
      return { replies: T(lines.length ? "💱 目前匯率\n" + lines.join("\n") : "💱 還沒設定匯率\n例如：匯率 JPY 0.21") };
    }
    case "rate": {
      if (CURRENCIES[cmd.cur] === undefined) fail(badCur(cmd.cur));
      if (cmd.cur === st.settle) fail(`${cmd.cur} 是結算幣別，不用設匯率`);
      const r = parseRate(cmd.rate) ?? fail("匯率要是大於 0 的數字，例如 匯率 JPY 0.21");
      await ctx.commit([
        db.prep("INSERT INTO rates(ledger_id,currency,rate,updated_at) VALUES(?,?,?,?) ON CONFLICT(ledger_id,currency) DO UPDATE SET rate=excluded.rate, updated_at=excluded.updated_at", L, cmd.cur, r.text, ctx.now),
        ctx.audit(L, "rate.update", cmd.cur, st.rates[cmd.cur] ? { rate: st.rates[cmd.cur] } : null, { rate: r.text }),
      ]);
      return { replies: T(`💱 1 ${cmd.cur} = ${r.text} ${st.settle}\n只影響之後的新支出`) };
    }

    case "ledger": return ledgerView(st);
    case "settle": {
      const rep = report(st);
      const nets = st.members.filter((m) => m.status === "in" || rep.rows.get(m.id).net).map((m) => ({ name: m.display_name, net: rep.rows.get(m.id).net }));
      const transfers = rep.transfers.map((t) => ({ from: st.nameOf(t.from), to: st.nameOf(t.to), amount: t.amount }));
      const msg = R.settleLines({ name: ledger.name, settleCur: st.settle, nets, transfers });
      if (st.settlements.length) msg.text += "\n\n已記錄的還款\n" + st.settlements.map((p) => `#${p.seq} ${st.nameOf(p.from_id)} → ${st.nameOf(p.to_id)}　${R.money(p.amount, st.settle)}`).join("\n");
      return { replies: msg };
    }
    case "log": return showLog(ctx, st, cmd.filter);
    case "close": {
      const n = report(st).transfers.length;
      const msg = `${n ? `還有 ${n} 筆轉帳沒結清` : "全部結清了"}\n仍要封存「${ledger.name}」嗎？\n封存後只能看，不能記帳`;
      return { replies: R.confirmTemplate(msg, `act=archiveyes&lid=${ledger.id}`, "act=noop", "封存") };
    }

    case "rename": {
      const who = cmd.from ? memberOrFail(st, cmd.from) : ctx.me;
      if (findMember(st, cmd.to)) fail(`⚠️ 名字「${cmd.to}」已經有人用了\n換一個`);
      await ctx.commit([
        db.prep("UPDATE members SET display_name=? WHERE id=?", cmd.to, who.id),
        ctx.audit(L, "member.rename", cmd.to, { name: who.display_name }, { name: cmd.to }),
      ]);
      return { replies: T(`✏️ ${who.display_name} 改名為 ${cmd.to}\n歷史帳目不變`) };
    }
    case "addMember": {
      const ex = findMember(st, cmd.name);
      if (ex?.status === "in") fail(`⚠️ 「${cmd.name}」已經是成員了`);
      if (ex) {
        await ctx.commit([db.prep("UPDATE members SET status='in' WHERE id=?", ex.id), ctx.audit(L, "member.add", ex.display_name, { status: "left" }, { status: "in" })]);
        return { replies: T(`👋 已把「${ex.display_name}」加回來`) };
      }
      await ctx.commit([
        db.prep("INSERT INTO members(ledger_id,line_user_id,display_name,status,join_order,joined_at) VALUES(?,NULL,?, 'in', (SELECT COALESCE(MAX(join_order),0)+1 FROM members WHERE ledger_id=?), ?)", L, cmd.name, L, ctx.now),
        ctx.audit(L, "member.add", cmd.name, null, { name: cmd.name, manual: true }),
      ]);
      return { replies: T(`👋 已新增成員「${cmd.name}」\n幫他記帳：拉麵 300 ${cmd.name}付`) };
    }
    case "removeMember": {
      const m = memberOrFail(st, cmd.name);
      if (m.status === "left") fail(`⚠️ 「${m.display_name}」已經不在帳內`);
      await ctx.commit([db.prep("UPDATE members SET status='left' WHERE id=?", m.id), ctx.audit(L, "member.remove", m.display_name, { status: "in" }, { status: "left" })]);
      return { replies: T(`👋 已移除「${m.display_name}」\n歷史帳目保留`) };
    }
  }
  return null;
}

const existsNo = (st, no) => st.expenses.some((x) => x.seq === no) || st.pays.some((x) => x.seq === no);
// T-13 (U-29, U-R4): every error starts with 「⚠️ 」; known one-line errors are split into what is wrong / what to do.
const ERR_SPLIT = [
  [/^金額要大於 0$/, "⚠️ 金額要大於 0"],
  [/^換算後不到最小單位，請確認金額與匯率$/, "⚠️ 換算後不到最小單位\n請確認金額與匯率"],
  [/^分攤的人不能是空的$/, "⚠️ 分攤的人不能是空的"],
];
const errText = (m) => {
  for (const [re, to] of ERR_SPLIT) if (re.test(m) && to) return to;
  return m.startsWith("⚠️") ? m : `⚠️ ${m}`;
};
const missing = (no) => `⚠️ 找不到 #${no}\n打「看帳」看目前編號`;
const tooBig = (st) => `⚠️ 金額太大\n上限 ${R.money(100_000_000 * 10 ** (CURRENCIES[st.settle] ?? 0), st.settle)}`;
const badCur = (c) => { const ks = Object.keys(CURRENCIES); return `⚠️ 不支援的幣別 ${c}\n可用：${ks.slice(0, 4).join(" ")}\n${ks.slice(4).join(" ")}`; };

async function resolvePayer(ctx, st, cmd) {
  const mentions = (ctx.mention?.mentionees ?? []).filter((m) => m.type !== "all");
  if (!cmd.payer && mentions.length === 1 && mentions[0].userId) { cmd.payerMention = "*"; cmd.payer = "?"; }
  if (!cmd.payer) return ctx.me;
  if (cmd.payerMention) {
    const raw = ctx.event.message?.text ?? "";
    const hit = (ctx.mention?.mentionees ?? []).find((m) => m.type !== "all" && (cmd.payerMention === "*" || raw.slice(m.index, m.index + m.length).replace(/\s+/g, "") === cmd.payerMention));
    if (hit?.userId) {
      const m = st.members.find((x) => x.line_user_id === hit.userId);
      if (m) return m;
      // mentioned person never spoke: register them quietly by userId
      const prof = await ctx.line.getMemberProfile(ctx.src, hit.userId).catch(() => null);
      const base = (prof?.displayName ?? cmd.payer).replace(/\s+/g, "").slice(0, 20) || cmd.payer;
      const names = new Set(st.members.map((x) => x.display_name));
      let name = base, n = 2; while (names.has(name)) name = base + n++;
      await ctx.db.batch([
        ctx.db.prep("INSERT INTO members(ledger_id,line_user_id,display_name,status,join_order,joined_at) VALUES(?,?,?, 'in', (SELECT COALESCE(MAX(join_order),0)+1 FROM members WHERE ledger_id=?), ?)", st.ledger.id, hit.userId, name, st.ledger.id, ctx.now),
        ctx.audit(st.ledger.id, "member.add", name, null, { name, auto: true, via: "mention" }),
      ]);
      const row = await ctx.db.first("SELECT * FROM members WHERE ledger_id=? AND line_user_id=?", st.ledger.id, hit.userId);
      st.members.push(row); st.byId.set(row.id, row); st.inMembers.push(row);
      return row;
    }
  }
  return memberOrFail(st, cmd.payer);
}

function resolveParticipants(st, mode, names) {
  const ids = [...new Set(names)].map((n) => memberOrFail(st, n).id);
  const pick = mode === "only" ? ids : st.inMembers.map((m) => m.id).filter((id) => !ids.includes(id));
  if (!pick.length) fail("⚠️ 分攤的人不能是空的");
  return st.members.map((m) => m.id).filter((id) => pick.includes(id));
}

// T-12 (U-R5): 「每人 NT$105」 when equal; otherwise 「每人 NT$157（小明 NT$158）」 listing who got more.
function shareLine(st, e) {
  const shares = splitEqual(e.converted_amount, e.participants, e.payer_id);
  const vals = e.participants.map((id) => shares.get(id));
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const base = `每人 ${R.money(lo, st.settle)}`;
  if (lo === hi) return base;
  const more = e.participants.filter((id) => shares.get(id) > lo);
  const groups = [];
  for (const id of more) { const v = shares.get(id); const g = groups.find((x) => x.v === v); if (g) g.names.push(st.nameOf(id)); else groups.push({ v, names: [st.nameOf(id)] }); }
  return `${base}（${groups.map((g) => `${g.names.join("、")} ${R.money(g.v, st.settle)}`).join("、")}）`;
}

function confirmMsg(st, e, icon) {
  const k = e.participants.length, share = Math.floor(e.converted_amount / k);
  const shareText = shareLine(st, e);
  const all = st.inMembers.every((m) => e.participants.includes(m.id)) && k === st.inMembers.length;
  return R.expenseText({ lid: st.ledger.id, no: e.seq, item: shortItem(e.item), amount: e.orig_amount, cur: e.currency, twd: e.converted_amount, settleCur: st.settle,
    payer: st.nameOf(e.payer_id), splitNames: e.participants.map(st.nameOf), splitAll: all, category: e.category }, shareText, icon ?? "✅");
}

function currencyAndRate(st, cur) {
  if (CURRENCIES[cur] === undefined) fail(badCur(cur));
  if (cur === st.settle) return "1";
  return st.rates[cur] ?? fail(`⚠️ 還沒設定 ${cur} 匯率\n請先打：匯率 ${cur} 0.21`);
}

async function recordExpense(ctx, st, cmd) {
  if (cmd.curBad) fail(badCur(cmd.curBad));
  const cur = cmd.cur ?? st.settle;
  if (CURRENCIES[cur] === undefined) fail(badCur(cur));
  const a = parseAmount(cmd.amount, cur);
  if (a.error) fail(a.error);
  const rate = currencyAndRate(st, cur);
  const payer = await resolvePayer(ctx, st, cmd);
  const parts = cmd.mode ? resolveParticipants(st, cmd.mode, cmd.names) : st.inMembers.map((m) => m.id);
  if (!parts.length) fail("還沒有成員可以分攤");
  const converted = convert(a.minor, cur, rate, st.settle);
  if (overCap(converted, st.settle)) fail(tooBig(st));
  if (converted < 1) fail("⚠️ 換算後不到最小單位\n請確認金額與匯率");
  const seq = (await ctx.db.first("SELECT next_seq AS n FROM ledgers WHERE id=?", st.ledger.id)).n;
  const e = { seq, item: cmd.item, orig_amount: a.minor, currency: cur, rate, converted_amount: converted, payer_id: payer.id,
    participants: parts, category: cmd.category ?? guessCategory(cmd.item) };
  await ctx.commit(core.expenseInsertStmts(ctx.db, st, ctx.who(), e));
  return { replies: confirmMsg(st, e) };
}

async function editExpense(ctx, st, no, changes, participants) {
  const e = st.live.find((x) => x.seq === no) ?? fail(missing(no));
  const n = { ...e, participants: participants ?? e.participants };
  if (changes.cur) {
    const cur = changes.cur.toUpperCase();
    const rate = currencyAndRate(st, cur);                    // current rate of the new currency
    if (cur !== e.currency) {                                 // keep the same face value: 3000 JPY -> 3000 USD
      const od = CURRENCIES[e.currency], nd = CURRENCIES[cur];
      if (nd >= od) n.orig_amount = e.orig_amount * 10 ** (nd - od);
      else { const f = 10 ** (od - nd); if (e.orig_amount % f) fail("這筆有小數，不能直接換成沒有小數的幣別，請同時指定金額"); n.orig_amount = e.orig_amount / f; }
      n.currency = cur; n.rate = rate;
    }
  }
  if (changes.amount) { const a = parseAmount(changes.amount, n.currency); if (a.error) fail(a.error); n.orig_amount = a.minor; }
  if (changes.item) n.item = changes.item;
  if (changes.category) n.category = changes.category;
  if (changes.payer) n.payer_id = memberOrFail(st, changes.payer).id;
  n.converted_amount = convert(n.orig_amount, n.currency, n.rate, st.settle);   // rate frozen unless the currency changed
  if (overCap(n.converted_amount, st.settle)) fail(tooBig(st));                  // covers 改 金額 and 改 幣別
  if (n.converted_amount < 1) fail("⚠️ 換算後不到最小單位\n請確認金額與匯率");
  const before = snap(st, e), after = snap(st, n);
  if (JSON.stringify(before) === JSON.stringify(after)) return { replies: T(`#${no} 沒有變動`) };
  await ctx.commit(core.expenseUpdateStmts(ctx.db, st, ctx.who(), no, e, n));
  if (participants) {
    // U-16: split result
    const k = n.participants.length;
    return { replies: T([`✏️ #${no} ${shortItem(n.item)} 改成 ${k} 人分`, wrapList("分攤：", n.participants.map(st.nameOf)), shareLine(st, n)].join("\n")) };
  }
  // U-25: edit result lists what changed
  const lines = [`✏️ #${no} ${shortItem(n.item)} 已修改`];
  if (e.item !== n.item) lines.push(`項目 ${shortItem(e.item)} → ${shortItem(n.item)}`);
  if (e.currency !== n.currency) lines.push(`幣別 ${e.currency} → ${n.currency}`);
  if (e.orig_amount !== n.orig_amount || e.currency !== n.currency) lines.push(`金額 ${R.money(e.orig_amount, e.currency)} → ${R.money(n.orig_amount, n.currency)}`);
  if (e.payer_id !== n.payer_id) lines.push(`付款 ${st.nameOf(e.payer_id)} → ${st.nameOf(n.payer_id)}`);
  if (e.category !== n.category) lines.push(`分類 ${e.category} → ${n.category}`);
  if (n.currency !== st.settle) lines.push(`約 ${R.money(n.converted_amount, st.settle)}（${e.currency !== n.currency ? "用目前匯率" : "沿用原匯率"}）`);
  return { replies: T(lines.join("\n")) };
}

async function editRepay(ctx, st, p, changes) {
  const keys = Object.keys(changes);
  if (keys.length !== 1 || keys[0] !== "amount") fail(`⚠️ #${p.seq} 是還款，只能改金額\n例如：改 #${p.seq} 金額 300`);
  const a = parseAmount(changes.amount, st.settle);
  if (a.error) fail(a.error);
  if (overCap(a.minor, st.settle)) fail(tooBig(st));
  if (a.minor === p.amount) return { replies: T(`#${p.seq} 沒有變動`) };
  await ctx.commit(core.payUpdateStmts(ctx.db, st, ctx.who(), p, { amount: a.minor }));
  return { replies: T(`✏️ #${p.seq} 還款 已修改\n${st.nameOf(p.from_id)} → ${st.nameOf(p.to_id)}\n${R.money(p.amount, st.settle)} → ${R.money(a.minor, st.settle)}`) };
}

async function softDelete(ctx, st, no, action) {
  const f = findNo(st, no);
  if (!f) return { replies: T(existsNo(st, no) ? `⚠️ #${no} 已經刪除了` : missing(no)) };
  if (f.kind === "pay") {
    const p = f.row;
    await ctx.commit(core.payDeleteStmts(ctx.db, st, ctx.who(), p, action));
    return { replies: T(`🗑️ 已${action === "expense.cancel" ? "取消" : "刪除"} #${no} 還款\n${st.nameOf(p.from_id)} → ${st.nameOf(p.to_id)} ${R.money(p.amount, st.settle)}\n可在「紀錄」查到`) };
  }
  const e = f.row;
  await ctx.commit(core.expenseDeleteStmts(ctx.db, st, ctx.who(), e, action));   // full snapshot kept in 'before'
  return { replies: T(`🗑️ 已${action === "expense.cancel" ? "取消" : "刪除"} #${no} ${shortItem(e.item)}\n${R.money(e.orig_amount, e.currency)}\n可在「紀錄」查到`) };
}

async function postback(ctx, st, cmd) {
  switch (cmd.act) {
    case "undo": return softDelete(ctx, st, cmd.no, "expense.cancel");
    case "delyes": return softDelete(ctx, st, cmd.no, "expense.delete");
    case "pickall": {
      const e = st.live.find((x) => x.seq === cmd.no) ?? fail(missing(cmd.no));
      return editExpense(ctx, st, cmd.no, {}, st.inMembers.map((m) => m.id)).then((r) => r.replies?.text?.includes("沒有變動") ? { replies: confirmMsg(st, e) } : r);
    }
    case "pick": {
      const e = st.live.find((x) => x.seq === cmd.no) ?? fail(missing(cmd.no));
      return { replies: R.pickCard({ lid: st.ledger.id, no: e.seq, item: shortItem(e.item), names: st.inMembers.map((m) => m.display_name), share: Math.floor(e.converted_amount / e.participants.length), settleCur: st.settle, shareText: shareLine(st, e) }) };
    }
    case "ledgerdelyes": {
      await ctx.commit([ctx.db.prep("UPDATE ledgers SET status='deleted' WHERE id=?", st.ledger.id), ctx.audit(st.ledger.id, "ledger.delete", st.ledger.name, { status: st.ledger.status }, { status: "deleted" })]);
      return { replies: T(`🗑️ 帳本「${st.ledger.name}」已刪除\n紀錄還是查得到\n打「開帳」開新的一本`) };
    }
    case "archiveyes": {
      if (st.ledger.status !== "active") return null;
      await ctx.commit(core.archiveStmts(ctx.db, st, ctx.who()));
      return { replies: T(`📦「${st.ledger.name}」已封存\n還是可以看帳、結算、紀錄\n打「開帳」開新的一本`) };
    }
    default: return null;
  }
}

const LABEL = { "expense.add": "新增支出", "expense.edit": "修改", "expense.delete": "刪除支出", "expense.cancel": "取消支出", "settlement.add": "還款", "settlement.edit": "修改還款", "settlement.delete": "刪除還款", "settlement.cancel": "取消還款", "ledger.delete": "刪除帳本",
  "member.add": "成員加入", "member.rename": "改名", "member.remove": "移除成員", "rate.update": "更新匯率", "ledger.create": "開帳", "ledger.archive": "封存" };
function describe(r, st) {
  const b = r.before_json ? JSON.parse(r.before_json) : null, a = r.after_json ? JSON.parse(r.after_json) : null;
  const m = (x) => R.money(x.amount, x.cur);
  switch (r.action) {
    case "expense.add": return `${r.target} ${shortItem(a.item)} ${m(a)}`;
    case "expense.delete": case "expense.cancel": return `${r.target} ${shortItem(b.item)} ${m(b)}`;
    case "expense.edit": {
      const d = [];
      const KN = { item: "項目", amount: "金額", cur: "幣別", rate: "匯率", payer: "付款", category: "分類" };
      for (const k of ["item", "amount", "cur", "rate", "payer", "category"]) if (JSON.stringify(b[k]) !== JSON.stringify(a[k])) d.push(`${KN[k]} ${k === "amount" ? `${R.money(b[k], b.cur)}→${R.money(a[k], a.cur)}` : `${b[k]}→${a[k]}`}`);
      if (JSON.stringify(b.participants) !== JSON.stringify(a.participants)) d.push(`分攤 ${a.participants.join("、")}`);
      return `${r.target} ${d.join("，")}`;
    }
    case "settlement.add": return `${r.target} ${a.from}→${a.to} ${R.money(a.amount, st.settle)}`;
    case "settlement.edit": return `${r.target} 金額 ${R.money(b.amount, st.settle)}→${R.money(a.amount, st.settle)}`;
    case "settlement.delete": case "settlement.cancel": return `${r.target} ${b.from}→${b.to} ${R.money(b.amount, st.settle)}`;
    case "rate.update": return `1 ${r.target} = ${b ? b.rate + "→" : ""}${a.rate}`;
    default: return r.target ?? "";
  }
}
// T-13 (U-R2): a log action line wider than 16 puts its detail on a second indented line.
function logAction(label, detail) {
  const one = `　${label}${detail ? " " + detail : ""}`;
  if (!detail || width(one) <= 16) return one;
  if (detail.includes("、")) return `　${label}\n` + wrapList("　　", detail.split("、")).split("\n").map((l, i) => i && !l.startsWith("　　") ? "　" + l : l).join("\n");
  return `　${label}\n　　${detail}`;
}
async function showLog(ctx, st, filter) {
  const rows = filter
    ? await ctx.db.all(`SELECT * FROM audit_log WHERE ledger_id=? AND (action LIKE ? OR (? = 'expense' AND action = 'ledger.delete')) ORDER BY id DESC LIMIT 10`, st.ledger.id, filter + ".%", filter)
    : await ctx.db.all(`SELECT * FROM audit_log WHERE ledger_id=? ORDER BY id DESC LIMIT 10`, st.ledger.id);
  if (!rows.length) return { replies: T("還沒有紀錄") };
  return { replies: T("🧾 最近操作\n" + rows.map((r) => `${R.taipeiTime(r.time)} ${r.actor}\n${logAction(LABEL[r.action] ?? r.action, describe(r, st))}`).join("\n")) };
}

// ---------- read-only view used by tests / tooling ----------
export async function reportByName(d1, groupKey) {
  const db = new Db(d1);
  const ledger = await db.first("SELECT * FROM ledgers WHERE group_id=? AND status!='deleted' ORDER BY id DESC LIMIT 1", groupKey);
  const st = await loadState(db, ledger), rep = report(st), by = (f) => Object.fromEntries(st.members.map((m) => [m.display_name, rep.rows.get(m.id)[f]]));
  return { members: st.members.map((m) => m.display_name), paid: by("paid"), share: by("owed"), net: by("net"), total: rep.total, byCategory: rep.byCategory,
    transfers: rep.transfers.map((t) => [st.nameOf(t.from), st.nameOf(t.to), t.amount]),
    converted: Object.fromEntries(st.live.map((e) => [e.seq, e.converted_amount])), state: st };
}
