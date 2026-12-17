// node test/run.mjs  — fixtures (M1..M19), chat corpus, dedupe, signature, misc.
// QA fixtures are not in this repo. Put fixtures_money.json + chat_corpus.tsv in
// worker/test/fixtures/, or point SPLIT_BILL_QA_DIR at the folder holding them.
// Missing files skip only those two sections (loudly); everything else still runs.
// A skipped run FAILS (non-zero exit) unless SPLIT_BILL_ALLOW_SKIP_FIXTURES=1 is set
// explicitly, so CI can never go green with 44 fixture/corpus items unrun.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Sim } from "../sim/simulator.mjs";
import { reportByName } from "../src/service.mjs";
import { convert, parseRate, splitEqual } from "../src/money.mjs";
import { HttpLineClient } from "../src/line.mjs";

const QA_DIR = process.env.SPLIT_BILL_QA_DIR || fileURLToPath(new URL("./fixtures/", import.meta.url));
const fixturesPath = join(QA_DIR, "fixtures_money.json");
const corpusPath = join(QA_DIR, "chat_corpus.tsv");
const skipped = [];
const ALLOW_SKIP = process.env.SPLIT_BILL_ALLOW_SKIP_FIXTURES === "1";
const fixtures = existsSync(fixturesPath) ? JSON.parse(readFileSync(fixturesPath, "utf8")) : null;
if (!fixtures) skipped.push(`fixtures M1..M19 (no ${fixturesPath})`);
let pass = 0, failed = 0;
const NL = "這個群組還沒有帳本\n打「開帳 名稱」開始";
const sections = {};
function check(section, name, ok, detail = "") {
  (sections[section] ??= { ok: 0, bad: 0 })[ok ? "ok" : "bad"]++;
  if (ok) pass++; else { failed++; console.log(`  ✗ [${section}] ${name} ${detail}`); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const textOf = (r) => r.msgs.map((m) => m.text ?? m.altText ?? "").join("\n");
const counts = (sim) => ["expenses", "settlements", "audit_log", "members", "processed_events"].map((t) => sim.q(`SELECT COUNT(*) c FROM ${t}`)[0].c);

// ---------- unit: integer money ----------
check("unit", "1250 JPY x 0.21 = 263", convert(1250, "JPY", "0.21", "TWD") === 263);
check("unit", "1234 JPY x 0.21 = 259", convert(1234, "JPY", "0.21", "TWD") === 259);
check("unit", "20 USD x 32.5 = 650", convert(2000, "USD", "32.5", "TWD") === 650);
check("unit", "half-up .5 and below", convert(5, "JPY", "0.1", "TWD") === 1 && convert(4, "JPY", "0.1", "TWD") === 0);
check("unit", "float traps: 100 x 0.285 = 29, 100 x 1.005 = 101", convert(100, "JPY", "0.285", "TWD") === 29 && convert(100, "JPY", "1.005", "TWD") === 101);
check("unit", "rate text normalised", parseRate("0.2100").text === "0.21" && parseRate("32.50").text === "32.5" && parseRate("abc") === null && parseRate("0") === null);
check("unit", "split remainder to payer", eq([...splitEqual(1001, [1, 2], 1)], [[1, 501], [2, 500]]));
check("unit", "payer not participant: remainder to earliest-joined participants, payer owes 0", eq([...splitEqual(100, [2, 3, 4], 1)], [[2, 34], [3, 33], [4, 33]]));
check("unit", "payer not participant: remainder 2 goes to first two participants", eq([...splitEqual(1001, [3, 1, 2], 9)], [[3, 334], [1, 334], [2, 333]]));

// ---------- fixtures M1..M10 through the webhook ----------
const byId = Object.fromEntries((fixtures?.cases ?? []).map((c) => [c.id, c]));
const flatten = (c) => c.base ? (({ members, ops }) => ({ members: members ?? c.members, ops: [...ops, ...(c.ops ?? [])] }))(flatten(byId[c.base])) : { members: c.members, ops: c.ops ?? [] };

async function runCase(c) {
  const f = flatten(c), ops = f.ops;
  const members = f.members ?? [...new Set(ops.flatMap((o) => [o.payer, ...(o.split ?? [])].filter(Boolean)))];
  const sim = new Sim(); sim.log = [];
  const lead = members?.[0] ?? ops[0]?.from ?? "小明";
  await sim.chat(lead, "開帳 測試");
  for (const m of members ?? []) await sim.chat(m, "大家好");      // join quietly by speaking
  let last = null, n = 0;
  for (const op of ops) {
    if (op.op === "rate") last = await sim.chat(lead, `匯率 ${op.cur} ${op.rate}`);
    else if (op.op === "expense") {
      const all = op.split.length === members.length;
      const t = `項目${++n} ${op.amount}${op.cur !== "TWD" ? " " + op.cur : ""}${op.payer !== lead ? " " + op.payer + "付" : ""}${all ? "" : " 只有 " + op.split.join(" ")}`;
      last = await sim.chat(lead, t);
      if (op.no) check("fixtures", `${c.id} expense no ${op.no}`, textOf(last).includes(`#${op.no} `), textOf(last));
    }
    else if (op.op === "text") {
      let ev = sim.say(op.from, op.text);
      if (op.mention_userId) {   // QA gives a placeholder id: map it to the LINE user whose name follows @
        const who = /@(\S+)/.exec(op.text)[1], i = op.text.indexOf("@");
        ev.message.mention = { mentionees: [{ index: i, length: who.length + 1, userId: sim.uid(who), type: "user" }] };
      }
      last = await sim.send(ev); sim.log.push(last);
    }
    else if (op.op === "confirm" || op.op === "cancel") {
      const tpl = [...sim.log].reverse().find((r) => r?.msgs[0]?.type === "template")?.msgs[0];
      const data = tpl.template.actions[op.op === "confirm" ? 0 : 1].data;
      last = await sim.press(lead, data); sim.log.push(last);
    }
    else if (op.op === "repay") last = await sim.chat(op.from, `還款 ${op.to} ${op.amount}`);
    else if (op.op === "delete") { await sim.chat(lead, `刪 #${op.no}`); last = await sim.press(lead, `act=delyes&no=${op.no}&lid=1`); }
    else if (op.op === "edit") last = await sim.chat(lead, `改 #${op.no}${op.cur ? " 幣別 " + op.cur : ""}${op.amount ? " 金額 " + op.amount : ""}`);
  }
  sim.log.push(last);
  return { sim, last };
}

for (const c of fixtures?.cases ?? []) {
  if (c.id.startsWith("M7")) continue;
  let r;
  if (c.id.startsWith("M10")) {
    // two different LINE users who are both called 小明, then a rename that collides
    const sim = new Sim();
    await sim.chat("小明#1", "開帳 測試");
    await sim.chat("小明#2", "大家好");
    const rr = await sim.chat("小明#2", "改名 小明2 小明");
    const rep = await reportByName(sim.env.DB, sim.groupId);
    check("fixtures", `${c.id} members${JSON.stringify(rep.members)}`, eq(rep.members, c.expect.members));
    check("fixtures", `${c.id} rename rejected`, /已經有人用/.test(textOf(rr)) && eq(rep.members, c.expect.members), textOf(rr));
    const ok = await sim.chat("小明#2", "改名 小華");
    check("fixtures", `${c.id} free rename ok`, (await reportByName(sim.env.DB, sim.groupId)).members.includes("小華"));
    continue;
  }
  r = await runCase(c);
  if (c.id.startsWith("M17")) { /* ledger deleted: checked below via sim */ }
  const rep = c.id.startsWith("M17") ? { net: {}, members: [] } : await reportByName(r.sim.env.DB, r.sim.groupId), e = c.expect;
  for (const k of ["share", "net", "paid"]) if (e[k]) check("fixtures", `${c.id} ${k}`, eq(e[k], Object.fromEntries(Object.keys(e[k]).map((n) => [n, rep[k][n]]))), JSON.stringify(rep[k]));
  if (e.transfers) check("fixtures", `${c.id} transfers`, eq(e.transfers, rep.transfers), JSON.stringify(rep.transfers));
  if (e.converted) {
    const got = Array.isArray(e.converted) ? Object.values(rep.converted) : Object.fromEntries(Object.keys(e.converted).map((k) => [k, rep.converted[k]]));
    check("fixtures", `${c.id} converted`, eq(got, e.converted), JSON.stringify(got));
  }
  if (e.share_of_4) {
    const ex = rep.state.live.find((x) => x.seq === 4);
    const sh = Object.fromEntries([...splitEqual(ex.converted_amount, ex.participants, ex.payer_id)].map(([id, v]) => [rep.state.nameOf(id), v]));
    check("fixtures", `${c.id} share_of_4`, eq(sh, e.share_of_4), JSON.stringify(sh));
  }
  if (e.audit_rate) {
    const row = r.sim.q("SELECT after_json FROM audit_log WHERE action='expense.edit' ORDER BY id DESC LIMIT 1")[0];
    check("fixtures", `${c.id} audit rate`, row && JSON.parse(row.after_json).rate === e.audit_rate, row?.after_json);
  }
  if (e.audit_has_snapshot_of && !c.id.startsWith("M16")) {
    const row = r.sim.q("SELECT before_json FROM audit_log WHERE action='expense.delete' AND target=?", `#${e.audit_has_snapshot_of}`)[0];
    const b = row && JSON.parse(row.before_json);
    check("fixtures", `${c.id} delete snapshot`, b && b.no === e.audit_has_snapshot_of && b.item && b.amount > 0, row?.before_json);
  }
  const sumNet = Object.values(rep.net).reduce((a, b) => a + b, 0);
  check("fixtures", `${c.id} nets sum 0`, sumNet === 0);
  const sim = r.sim;
  if (e.audit) {
    const row = sim.q("SELECT before_json, after_json FROM audit_log WHERE action='expense.edit' ORDER BY id DESC LIMIT 1")[0];
    check("fixtures", `${c.id} audit before/after participants`, row && JSON.stringify(JSON.parse(row.before_json).participants) !== JSON.stringify(JSON.parse(row.after_json).participants), row && row.before_json + row.after_json);
  }
  if (e.numbers) {
    const got = {};
    for (const x of sim.q("SELECT seq, item FROM expenses")) got[x.item] = x.seq;
    if (sim.q("SELECT seq FROM settlements").length) got["還款"] = sim.q("SELECT seq FROM settlements")[0].seq;
    check("fixtures", `${c.id} shared numbers ${JSON.stringify(got)}`, Object.keys(e.numbers).every((k) => got[k] === e.numbers[k]));
  }
  if (e.audit_has_snapshot_of && c.id.startsWith("M16")) {
    const row = sim.q("SELECT before_json FROM audit_log WHERE action='settlement.delete' AND target=?", `#${e.audit_has_snapshot_of}`)[0];
    const b = row && JSON.parse(row.before_json);
    check("fixtures", `${c.id} repay delete snapshot`, b && b.kind === "還款" && b.amount === 300, row?.before_json);
  }
  if (e.next_number) {
    const nx = await sim.chat("小明", "點心 30");
    check("fixtures", `${c.id} next number ${e.next_number} (deleted numbers not reused)`, textOf(nx).includes(`#${e.next_number} `), textOf(nx));
    const again = await sim.chat("小明", "刪 #2");
    check("fixtures", `${c.id} 刪 deleted repayment -> not found`, /找不到 #2|已經刪除/.test(textOf(again)), textOf(again));
  }
  if (c.id.startsWith("M17")) {
    const L = sim.q("SELECT id, status FROM ledgers ORDER BY id")[0];
    const logs = sim.q("SELECT COUNT(*) c FROM audit_log WHERE ledger_id=?", L.id)[0].c;
    check("fixtures", `${c.id} after confirm ledger soft-deleted`, L.status === "deleted", L.status);
    const v = await sim.chat("小美", "看帳"), w = await sim.chat("小美", "拉麵 100");
    check("fixtures", `${c.id} after delete: 看帳 says no ledger, 記帳 silent, nothing written`, textOf(v) === NL && w.msgs.length === 0 && sim.q("SELECT COUNT(*) c FROM expenses")[0].c === 1, textOf(v));
    check("fixtures", `${c.id} cancel did not delete (only one ledger.delete audit)`, sim.q("SELECT COUNT(*) c FROM audit_log WHERE action='ledger.delete'")[0].c === 1);
    const lg = await sim.chat("小美", "紀錄");
    const lines = textOf(lg).split("\n");
    check("fixtures", `${c.id} 紀錄 after delete shows deleted ledger log, first line names it`, logs > 0 && lines[0] === "已刪除的帳本：" + sim.q("SELECT name FROM ledgers WHERE id=?", L.id)[0].name, textOf(lg));
    check("fixtures", `${c.id} entry right below the heading is the ledger deletion (who + UTC+8 time), newest first`, /^\d\d\/\d\d \d\d:\d\d \S+$/.test(lines[1] ?? ""), JSON.stringify(lines.slice(0,3)));
    const re = await sim.chat("小明", "開帳 新帳");
    check("fixtures", `${c.id} can open a fresh ledger`, /已開帳「新帳」/.test(textOf(re)), textOf(re));
  }
  if (e.payers) {
    const rows = sim.q("SELECT e.seq, m.display_name payer, r.display_name rec FROM expenses e JOIN members m ON m.id=e.payer_id JOIN members r ON r.id=e.recorder_id ORDER BY e.seq");
    check("fixtures", `${c.id} payers ${JSON.stringify(rows.map((x) => x.payer))}`, eq(rows.map((x) => x.payer), e.payers) && rows.every((x) => x.rec === e.recorder), JSON.stringify(rows));
  }
  if (e.replies !== undefined) {
    check("fixtures", `${c.id} members ${JSON.stringify(rep.members)}`, eq(rep.members, e.members));
    check("fixtures", `${c.id} replies == ${e.replies}`, sim.replies.length - 1 === e.replies, String(sim.replies.length - 1) + " (excluding the 開帳 reply)");
  }
}

// M7: 13 people, 200 random operations, invariants
{
  const sim = new Sim(); let seed = 20261214;
  const rnd = (n) => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed % n; };
  const names = Array.from({ length: 13 }, (_, i) => `人${i + 1}`);
  await sim.chat(names[0], "開帳 十三人");
  for (const n of names) await sim.chat(n, "到齊");
  for (const [c, r] of [["JPY", "0.21"], ["USD", "32.5"], ["KRW", "0.024"]]) await sim.chat(names[0], `匯率 ${c} ${r}`);
  const live = new Set(); let seq = 0, bad = null;
  for (let i = 0; i < 200; i++) {
    const roll = rnd(100), who = names[rnd(13)];
    if (roll < 80) {
      const cur = ["TWD", "TWD", "JPY", "USD", "KRW"][rnd(5)];
      const amt = cur === "USD" ? `${1 + rnd(900)}.${String(rnd(100)).padStart(2, "0")}` : String(1 + rnd(99999));
      const pick = names.filter(() => rnd(3) === 0).slice(0, 6);
      const mode = rnd(3), sub = pick.length ? (mode === 0 ? " 只有 " + pick.join(" ") : mode === 1 ? " 不含 " + pick.slice(0, 4).join(" ") : "") : "";
      const payer = rnd(3) === 0 ? " " + names[rnd(13)] + "付" : "";
      const r = await sim.chat(who, `品${i} ${amt} ${cur}${payer}${sub}`);
      if (textOf(r).includes("✅")) live.add(Number(/#(\d+)/.exec(textOf(r))[1])); else if (!/分攤的人不能是空的/.test(textOf(r))) bad ??= textOf(r) + " <- " + `品${i} ${amt} ${cur}${payer}${sub}`;
    } else if (roll < 90) {
      const to = names[(names.indexOf(who) + 1 + rnd(12)) % 13];
      const r = await sim.chat(who, `還款 ${to} ${1 + rnd(500)}`); if (!textOf(r).includes("💵")) bad ??= textOf(r);
    } else if (live.size) {
      const no = [...live][rnd(live.size)]; await sim.chat(who, `刪 #${no}`); await sim.press(who, `act=delyes&no=${no}&lid=1`); live.delete(no);
    }
  }
  check("fixtures", "M7 all 200 ops accepted", bad === null, bad ?? "");
  const rep = await reportByName(sim.env.DB, sim.groupId), n = rep.members.length;
  const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  const froms = new Set(rep.transfers.map((t) => t[0])), tos = new Set(rep.transfers.map((t) => t[1]));
  const left = { ...rep.net }; for (const [f, t, a] of rep.transfers) { left[f] += a; left[t] -= a; }
  check("fixtures", "M7 nets sum 0", sum(rep.net) === 0);
  check("fixtures", `M7 transfers <= n-1 (${rep.transfers.length}/${n - 1})`, rep.transfers.length <= n - 1);
  check("fixtures", "M7 nobody both pays and receives", ![...froms].some((x) => tos.has(x)));
  check("fixtures", "M7 transfers clear everyone", Object.values(left).every((v) => v === 0));
  check("fixtures", "M7 paid = owed = total", sum(rep.paid) === rep.total && sum(rep.share) === rep.total);
  check("fixtures", "M7 category sum = total", sum(rep.byCategory) === rep.total);
  const view = textOf(await sim.chat(names[0], "看帳"));
  check("fixtures", "M7 看帳 shows total", view.includes("總花費"));
  check("fixtures", "M7 nets sum 0 / live count", rep.state.live.length === live.size);
}
{ const s = sections.fixtures; console.log(fixtures ? `fixtures: ${fixtures.cases.length} scenarios, ${s.ok}/${s.ok + s.bad} checks passed` : `fixtures: SKIPPED (M1..M19 not run; M7 invariants ${s.ok}/${s.ok + s.bad} still ran)`); }

// ---------- chat corpus ----------
if (!existsSync(corpusPath)) { skipped.push(`chat corpus (no ${corpusPath})`); console.log("corpus: SKIPPED (chat_corpus.tsv not found)"); }
else {
  const rows = readFileSync(corpusPath, "utf8").split("\n").slice(1).filter(Boolean).map((l) => l.split("\t"));
  const sim = new Sim(); await sim.chat("小明", "開帳 語料"); await sim.chat("小美", "大家好"); await sim.chat("小明", "匯率 JPY 0.21");
  let amb = [];
  for (const [text, expected] of rows) {
    const before = counts(sim)[0], r = await sim.chat("小美", text), recorded = counts(sim)[0] > before;
    if (expected === "record") check("corpus", `record: ${text}`, recorded && textOf(r).includes("✅") && JSON.stringify(r.msgs).includes("act=undo"), textOf(r));
    else if (expected === "no") check("corpus", `ignore: ${text}`, !recorded && r.msgs.length === 0, textOf(r));
    else if (expected === "error") check("corpus", `error: ${text}`, !recorded && r.msgs.length === 1 && /不支援的幣別/.test(textOf(r)), textOf(r));
    else amb.push(`${text} -> ${recorded ? "recorded" : r.msgs.length ? "replied" : "silent"}`);
  }
  const s = sections.corpus; console.log(`corpus: ${s.ok}/${s.ok + s.bad} lines as expected (${rows.length} lines; ambiguous: ${amb.join("; ")})`);
}

// ---------- error cases: reply, no write ----------
{
  const sim = new Sim(); await sim.chat("小明", "開帳 錯誤"); await sim.chat("小美", "大家好"); await sim.chat("小美", "拉麵 100");
  await sim.chat("小美", "刪 #1"); await sim.press("小美", "act=delyes&no=1&lid=1");
  { const b = counts(sim), r = await sim.chat("小美", "#1 不含 小明"); check("errors", "deleted #1 不含 -> not found", /#1/.test(textOf(r)) && eq(b, counts(sim)), textOf(r)); }
  const silent = ["拉麵 abc", "ok 5"];   // 「晚餐 3000 ok付」: T-05 reads X付 as a payer, so an unknown name now gets 「找不到」
  for (const t of silent) { const b = counts(sim), r = await sim.chat("小美", t); check("errors", `silent: ${t}`, r.msgs.length === 0 && eq(b, counts(sim)), textOf(r)); }
  const cases = [["拉麵 1500 XYZ", /不支援的幣別/], ["拉麵 -5", /大於 0/], ["拉麵 0", /大於 0/], ["拉麵 12.5", /沒有小數/],
    ["拉麵 1500 JPY", /還沒設定 JPY 匯率/], ["刪 #999", /找不到 #999/], ["改 #999 金額 10", /找不到 #999/], ["還款 自己 100", /不能還給自己/],
    ["還款 小美 100", /不能還給自己/], ["還款 不存在的人 100", /小明、小美/], ["還款 小明 0", /大於 0/], ["拉麵 100 不含 路人", /找不到「路人」/],
    ["#1 只有 路人", /找不到「路人」/], ["拉麵 100 路人付", /找不到「路人」/], ["#1 不含 小明 小美", /不能是空的/], ["匯率 XYZ 1", /不支援/], ["改名 小明", /已經有人用/],
    ["拉麵 1500 JPN", /不支援的幣別/], ["啤酒 600 不含 小名", /找不到「小名」[\s\S]*目前成員：/], ["#1 只有 小名", /找不到「小名」/],
    ["#1 只有 小明 小名", /找不到「小名」/], ["啤酒 600 不含 小明 小美", /分攤的人不能是空的/], ["#1 只有", /格式/], ["#999 不含 小明", /找不到 #999/], ["晚餐 3000 ok付", /找不到「ok」/]];
  for (const [t, re] of cases) {
    const b = counts(sim), r = await sim.chat("小美", t);
    check("errors", t, re.test(textOf(r)) && eq(b, counts(sim)), textOf(r));
  }
}

// ---------- dedupe / redelivery / signature / sources ----------
{
  const sim = new Sim(); await sim.chat("小明", "開帳 去重");
  const ev = sim.say("小明", "拉麵 1500");
  const a = await sim.send(ev), b = await sim.send(ev);
  check("dedupe", "same webhookEventId twice -> 1 expense", counts(sim)[0] === 1 && a.msgs.length === 1 && b.msgs.length === 0);
  const c = await sim.resend(ev);
  check("dedupe", "isRedelivery=true of processed event ignored", counts(sim)[0] === 1 && c.msgs.length === 0);
  const ev2 = { ...sim.say("小明", "咖啡 100"), webhookEventId: "EVT-LOST" };
  const d = await sim.send(sim.redeliver(ev2));
  check("dedupe", "isRedelivery of never-processed event is processed once", counts(sim)[0] === 2 && d.msgs.length === 1);
  const ev3 = sim.say("小明", "車票 50");
  await sim.post([ev3, { ...ev3, replyToken: "other" }]);
  check("dedupe", "same event twice in one body -> 1 expense", counts(sim)[0] === 3);
  const ev4 = sim.say("小明", "點心 20");
  await Promise.all([sim.post([ev4]), sim.post([{ ...ev4, replyToken: "x2" }])]);
  check("dedupe", "concurrent duplicate posts -> 1 expense", counts(sim)[0] === 4);
  const ev5 = sim.postback("小明", "act=undo&no=1&lid=1");
  await sim.send(ev5); const f = await sim.send(ev5);
  check("dedupe", "duplicate postback (undo) applied once", f.msgs.length === 0 && sim.q("SELECT COUNT(*) c FROM audit_log WHERE action='expense.cancel'")[0].c === 1);
}
{
  const sim = new Sim(); await sim.chat("小明", "開帳 簽章"); const base = counts(sim), n0 = sim.replies.length;
  const raw = JSON.stringify({ events: [sim.say("小明", "拉麵 1500")] });
  const r1 = await sim.post(null, { body: raw, sig: "AAAA" });
  const r2 = await sim.post(null, { body: raw, sig: sim.sign(raw + " ") });
  const r3 = await sim.post(null, { body: raw, sig: "" });
  const other = new Sim({ secret: "other" }); const r4 = await sim.post(null, { body: raw, sig: other.sign(raw) });
  check("signature", "bad / tampered / empty / wrong-secret -> 401", [r1, r2, r3, r4].every((r) => r.status === 401));
  check("signature", "401 writes nothing and replies nothing", eq(base, counts(sim)) && sim.replies.length === n0);
  const ok = await sim.post(null, { body: raw });
  check("signature", "valid signature accepted", ok.status === 200 && counts(sim)[0] === 1);
  const empty = await sim.post([]); check("signature", "LINE verify (empty events) -> 200", empty.status === 200);
  const bj = "not json"; check("signature", "valid sig + bad json -> 400", (await sim.post(null, { body: bj })).status === 400);
}
{
  const sim = new Sim({ sourceType: "user" });
  const r = await sim.chat("小明", "開帳 私訊");
  check("sources", "1:1 text -> help reply, no ledger", r.msgs.length === 1 && /邀進/.test(textOf(r)) && sim.q("SELECT COUNT(*) c FROM ledgers")[0].c === 0);
  const room = new Sim({ sourceType: "room" }); await room.chat("小明", "開帳 房"); const rr = await room.chat("小明", "拉麵 100");
  check("sources", "room source works", textOf(rr).includes("✅"));
  const g = new Sim(); const x = await g.chat("小明", "拉麵 100");
  check("sources", "no ledger yet: record-looking chat stays silent", x.msgs.length === 0 && counts(g)[0] === 0);
  const img = await g.send({ ...g.base("小明"), type: "message", message: { type: "image", id: "1" } }); check("sources", "non-text message ignored", img.msgs.length === 0);
}

// ---------- behaviours ----------
{
  const sim = new Sim(); await sim.chat("小明", "開帳 行為");
  const q = await sim.chat("小美", "大家好"); const mem = sim.q("SELECT display_name FROM members").map((r) => r.display_name);
  check("behaviour", "speaking joins quietly (no reply)", q.msgs.length === 0 && eq(mem, ["小明", "小美"]));
  check("behaviour", "開帳 twice rejected", /已經有帳本/.test(textOf(await sim.chat("小明", "開帳 again"))));
  const rec = await sim.chat("小明", "拉麵 1500"); const m0 = rec.msgs[0];
  check("behaviour", "confirm has cancel + 全員均分 buttons", /act=undo&no=1/.test(JSON.stringify(m0)) && /全員均分/.test(JSON.stringify(m0)) && /NT\$1,500/.test(m0.text));
  const pk = await sim.press("小美", "act=pick&no=1&lid=1"), pj = JSON.stringify(pk.msgs[0]);
  check("behaviour", "pick card: names + 2 typed examples + only 全員均分 button", pk.msgs[0].type === "text" && (pk.msgs[0].quickReply?.items ?? []).length === 1 && /小明/.test(pj) && /#1 不含/.test(pj) && /#1 只有/.test(pj) && (pj.match(/"type":"button"/g) ?? []).length === 0 && !/act=toggle/.test(pj));
  await sim.chat("小明", "匯率 JPY 0.21"); const jp = await sim.chat("小明", "拉麵 1250 JPY");
  check("behaviour", "foreign display ¥1,250（約 NT$263）", /¥1,250（約 NT\$263）/.test(textOf(jp)));
  const und = await sim.press("小美", "act=undo&no=2&lid=1");
  check("behaviour", "cancel = soft delete + audit", /已取消 #2/.test(textOf(und)) && sim.q("SELECT deleted FROM expenses WHERE seq=2")[0].deleted === 1 && sim.q("SELECT COUNT(*) c FROM audit_log WHERE action='expense.cancel'")[0].c === 1);
  const dc = await sim.chat("小明", "刪 #1"); check("behaviour", "刪 asks confirm first (no write)", dc.msgs[0].type === "template" && sim.q("SELECT deleted FROM expenses WHERE seq=1")[0].deleted === 0);
  await sim.chat("小明", "加人 阿嬤"); await sim.chat("小明", "拉麵 90 阿嬤付 不含 小美");
  check("behaviour", "manual member + proxy payer + 不含", sim.q("SELECT payer_id, participants FROM expenses WHERE seq=3")[0].participants === "[1,3]" && sim.q("SELECT payer_id p FROM expenses WHERE seq=3")[0].p === 3);
  const lg = textOf(await sim.chat("小明", "紀錄 成員")); check("behaviour", "紀錄 filter 成員", /成員加入/.test(lg) && !/新增支出/.test(lg));
  let threw = false; try { sim.env.DB.raw.exec("UPDATE audit_log SET actor='x'"); } catch { threw = true; }
  let threw2 = false; try { sim.env.DB.raw.exec("DELETE FROM audit_log"); } catch { threw2 = true; }
  check("behaviour", "audit_log append-only (UPDATE/DELETE blocked)", threw && threw2);
  const cl = await sim.chat("小明", "結清"); const ar = await sim.press("小明", "act=archiveyes&lid=1");
  check("behaviour", "結清: confirm, then archive, bot stays in the group (no leave)", cl.msgs[0].type === "template" && sim.leaves.length === 0 && /已封存/.test(textOf(ar)) && !/退出/.test(textOf(ar) + textOf(cl)));
  check("behaviour", "archived: writes refused, 看帳 still works", /唯讀/.test(textOf(await sim.chat("小明", "拉麵 1"))) && /總花費/.test(textOf(await sim.chat("小明", "看帳"))));
}
{
  // LINE client: Reply API only, never push
  const calls = []; const c = new HttpLineClient("TOKEN", async (url, init) => { calls.push([url, init]); return { ok: true, json: async () => ({ displayName: "x" }) }; });
  await c.reply("rt", [{ type: "text", text: "hi" }]);
  const src = ["index", "service", "line", "replies"].map((f) => readFileSync(new URL(`../src/${f}.mjs`, import.meta.url), "utf8")).join("\n");
  check("line", "reply goes to /message/reply with bearer token", calls[0][0].endsWith("/v2/bot/message/reply") && calls[0][1].headers.Authorization === "Bearer TOKEN" && JSON.parse(calls[0][1].body).replyToken === "rt");
  check("line", "no push endpoint anywhere in src", !/\/message\/(push|multicast|broadcast)/.test(src));
}

// ---------- segment 2 extras ----------
{
  const sim = new Sim();
  await sim.chat("小明", "開帳 二段"); await sim.chat("小美", "大家好"); await sim.chat("阿華", "大家好");
  // mention resolves by userId even when the typed text differs from the ledger name
  const ev = sim.say("小美", "晚餐 3000 @Ming"); const i = ev.message.text.indexOf("@");
  ev.message.mention = { mentionees: [{ index: i, length: 5, userId: sim.uid("小明"), type: "user" }] };
  await sim.send(ev);
  check("seg2", "@mention payer resolved by userId", sim.q("SELECT payer_id p FROM expenses WHERE seq=1")[0].p === 1);
  await sim.chat("小美", "晚餐 100 @阿嬤");   // @ typed, no mention object, unknown name -> error listing members
  check("seg2", "@name of unknown person -> error, no write", sim.q("SELECT COUNT(*) c FROM expenses")[0].c === 1);
  await sim.chat("小明", "加人 阿嬤"); await sim.chat("小美", "門票 90 @阿嬤");
  check("seg2", "@name of manual member resolved by name", sim.q("SELECT payer_id p FROM expenses WHERE seq=2")[0].p === 4);
  const rp = await sim.chat("小美", "還款 小明 300");
  check("seg2", "repay gets shared #3 and cancel button", /#3 /.test(textOf(rp)) && JSON.stringify(rp.msgs).includes("act=undo&no=3&lid=1"), textOf(rp));
  const ed = await sim.chat("小明", "改 #3 金額 200");
  check("seg2", "改 repayment amount", /200/.test(textOf(ed)) && sim.q("SELECT amount FROM settlements WHERE seq=3")[0].amount === 200 && sim.q("SELECT COUNT(*) c FROM audit_log WHERE action='settlement.edit'")[0].c === 1, textOf(ed));
  const ed2 = await sim.chat("小明", "改 #3 項目 午餐");
  check("seg2", "改 repayment other field -> clear error", /只能改金額/.test(textOf(ed2)), textOf(ed2));
  const lv = textOf(await sim.chat("小明", "看帳")), sv = textOf(await sim.chat("小明", "結算"));
  check("seg2", "看帳 and 結算 show repayment with #N", /#3 還款/.test(lv) && /#3 小美 → 小明/.test(sv), lv + "\n---\n" + sv);
  const un = await sim.press("小美", "act=undo&no=3&lid=1");
  check("seg2", "cancel button on repayment soft-deletes it", sim.q("SELECT deleted FROM settlements WHERE seq=3")[0].deleted === 1 && /已取消 #3 還款/.test(textOf(un)), textOf(un));
  // ledger delete: duplicate postback / redelivery
  const ask = await sim.chat("小明", "刪帳本");
  check("seg2", "刪帳本 asks confirm", ask.msgs[0]?.type === "template" && sim.q("SELECT status FROM ledgers")[0].status === "active");
  const pb = sim.postback("小明", "act=ledgerdelyes&lid=1");
  const d1 = await sim.send(pb), d2 = await sim.send(pb), d3 = await sim.send(sim.redeliver(pb));
  check("seg2", "confirm deletes once; duplicate/redelivered confirm no-op", d1.msgs.length === 1 && d2.msgs.length === 0 && d3.msgs.length === 0 && sim.q("SELECT COUNT(*) c FROM audit_log WHERE action='ledger.delete'")[0].c === 1);
  check("seg2", "deleted ledger data kept (soft delete)", sim.q("SELECT COUNT(*) c FROM expenses")[0].c === 2 && sim.q("SELECT status FROM ledgers")[0].status === "deleted");
}

// ---------- segment 3 ----------
{
  const sim = new Sim(); await sim.chat("小明", "開帳 幣別"); await sim.chat("小明", "匯率 JPY 0.21"); await sim.chat("小明", "匯率 USD 32.5");
  for (const [t, re] of [["拉麵 1500 jpy", /¥1,500（約 NT\$315）/], ["拉麵 1500 Jpy", /約 NT\$315/], ["拉麵 20 usd", /US\$20/], ["拉麵 1500 jpy 小明付", /約 NT\$315/]]) {
    const r = await sim.chat("小明", t); check("seg3", "record: " + t, re.test(textOf(r)), textOf(r));
  }
  check("seg3", "lowercase currency stored as JPY", sim.q("SELECT COUNT(*) c FROM expenses WHERE currency='JPY'")[0].c === 3);
  for (const t of ["拉麵 1500 abc", "拉麵 1500 jpn", "拉麵 1500 jpy ok", "ok 1500 jpy", "拉麵 abc jpy", "lol 666"]) {
    const b = counts(sim), r = await sim.chat("小明", t);
    check("seg3", "silent: " + t, r.msgs.length === 0 && eq(b, counts(sim)), textOf(r));
  }
  const jpn = await sim.chat("小明", "拉麵 1500 JPN"); check("seg3", "拉麵 1500 JPN -> 不支援的幣別", /不支援的幣別 JPN/.test(textOf(jpn)), textOf(jpn));
}
for (const state of ["never opened", "after 刪帳本"]) {
  const sim = new Sim();
  if (state === "after 刪帳本") {
    await sim.chat("小明", "開帳 舊"); await sim.chat("小明", "晚餐 900");
    await sim.chat("小明", "刪帳本"); await sim.press("小明", "act=ledgerdelyes&lid=1");
  }
  for (const t of ["看帳", "結算", ...(state === "never opened" ? ["紀錄", "紀錄 支出"] : []), "還款 小明 100", "改 #1 金額 10", "刪 #1", "#1 不含 小明", "刪帳本", "匯率 JPY 0.21", "結清"]) {
    const b = counts(sim), r = await sim.chat("小美", t);
    check("seg3", state + ": " + t + " -> no-ledger reply", textOf(r) === NL && r.msgs.length === 1 && eq(b.slice(0, 4), counts(sim).slice(0, 4)), textOf(r));
  }
  for (const t of ["拉麵 1500", "晚餐 3000 小明付", "拉麵 1500 JPY", "大家好", "拉麵 1500 JPN", "拉麵 -5"]) {
    const r = await sim.chat("小美", t);
    check("seg3", state + ": expense-shaped/chat " + t + " stays silent", r.msgs.length === 0, textOf(r));
  }
  check("seg3", state + ": nothing written to expenses", sim.q("SELECT COUNT(*) c FROM expenses")[0].c === (state === "after 刪帳本" ? 1 : 0));
  const o = await sim.chat("小美", "開帳 新"); check("seg3", state + ": 開帳 still works", /已開帳/.test(textOf(o)), textOf(o));
}
{
  const sim = new Sim(); await sim.chat("小明", "開帳 邊界"); await sim.chat("小美", "嗨"); await sim.chat("小明", "拉麵 100");
  for (const t of ["拉麵 99999999999", "拉麵 1,000,000,000", "拉麵 9007199254740993"]) {
    const b = counts(sim), r = await sim.chat("小明", t);
    check("seg3", t + " -> 金額太大, no write", textOf(r) === "⚠️ 金額太大\n上限 NT$100,000,000" && eq(b, counts(sim)), textOf(r));
  }
  const ok = await sim.chat("小明", "拉麵 99999999"); check("seg3", "amount under cap accepted", /✅/.test(textOf(ok)), textOf(ok));
  const big = await sim.chat("小明", "改 #1 金額 99999999999"); check("seg3", "改 amount huge -> 金額太大", textOf(big) === "⚠️ 金額太大\n上限 NT$100,000,000", textOf(big));
  for (const t of ["改 #1 金額 -5", "還款 小美 -5"]) {
    const b = counts(sim), r = await sim.chat("小明", t);
    check("seg3", t + " -> 金額要大於 0", textOf(r) === "⚠️ 金額要大於 0" && eq(b, counts(sim)), textOf(r));
  }
  const ph = await sim.chat("小明", "電話 0912345678"); check("seg3", "phone number stays silent", ph.msgs.length === 0);
}


// ---------- cap: 1億 in settle currency ----------
{
  const sim = new Sim(); await sim.chat("小明", "開帳 上限"); await sim.chat("小美", "嗨");
  const cnt = () => sim.q("SELECT COUNT(*) c FROM expenses")[0].c + sim.q("SELECT COUNT(*) c FROM settlements")[0].c;
  let r = await sim.chat("小明", "拉麵 100000000"); check("cap", "TWD 100000000 OK", /✅/.test(textOf(r)), textOf(r));
  let b = cnt(); r = await sim.chat("小明", "拉麵 100000001"); check("cap", "TWD 100000001 -> 金額太大, no write", textOf(r) === "⚠️ 金額太大\n上限 NT$100,000,000" && cnt() === b, textOf(r));
  r = await sim.chat("小明", "拉麵 999999999"); check("cap", "TWD 999999999 -> 金額太大", textOf(r) === "⚠️ 金額太大\n上限 NT$100,000,000", textOf(r));
  await sim.chat("小明", "匯率 JPY 0.21");
  r = await sim.chat("小明", "拉麵 476190476 JPY"); check("cap", "JPY 476190476 -> OK", /✅/.test(textOf(r)), textOf(r));
  b = cnt(); r = await sim.chat("小明", "拉麵 476190479 JPY"); check("cap", "JPY 476190479 crosses cap only after conversion -> 金額太大", textOf(r) === "⚠️ 金額太大\n上限 NT$100,000,000" && cnt() === b, textOf(r));
  r = await sim.chat("小明", "拉麵 400000000 JPY"); check("cap", "JPY 400000000 = NT$84,000,000 OK", /✅/.test(textOf(r)), textOf(r));
  r = await sim.chat("小明", "改 #1 金額 100000001"); check("cap", "改 金額 100000001 -> 金額太大", textOf(r) === "⚠️ 金額太大\n上限 NT$100,000,000" && sim.q("SELECT orig_amount a FROM expenses WHERE seq=1")[0].a === 100000000, textOf(r));
  r = await sim.chat("小明", "改 #1 金額 100000000"); check("cap", "改 金額 100000000 OK", /沒有變動|✏️/.test(textOf(r)), textOf(r));
  await sim.chat("小明", "匯率 USD 32.5");
  r = await sim.chat("小明", "改 #3 幣別 USD"); check("cap", "改 幣別 pushing converted over cap -> 金額太大", textOf(r) === "⚠️ 金額太大\n上限 NT$100,000,000" && sim.q("SELECT currency c FROM expenses WHERE seq=3")[0].c === "JPY", textOf(r));
  r = await sim.chat("小明", "拉麵 1000 JPY"); const j = sim.q("SELECT MAX(seq) s FROM expenses")[0].s; r = await sim.chat("小明", "改 #" + j + " 幣別 USD"); check("cap", "改 幣別 under cap OK", /✏️/.test(textOf(r)), textOf(r));
  b = cnt(); r = await sim.chat("小美", "還款 小明 100000001"); check("cap", "還款 100000001 -> 金額太大", textOf(r) === "⚠️ 金額太大\n上限 NT$100,000,000" && cnt() === b, textOf(r));
  r = await sim.chat("小美", "還款 小明 100000000"); check("cap", "還款 100000000 OK", /💵/.test(textOf(r)), textOf(r));
  const pno = sim.q("SELECT seq FROM settlements")[0].seq;
  r = await sim.chat("小美", "改 #" + pno + " 金額 100000001"); check("cap", "改 repayment 100000001 -> 金額太大", textOf(r) === "⚠️ 金額太大\n上限 NT$100,000,000" && sim.q("SELECT amount FROM settlements")[0].amount === 100000000, textOf(r));
  r = await sim.chat("小明", "拉麵 999999999 KRW"); check("cap", "foreign without rate -> set rate first", /還沒設定 KRW 匯率/.test(textOf(r)), textOf(r));
  r = await sim.chat("小明", "拉麵 99999999999999999999 KRW"); check("cap", "absurdly long without rate -> 金額太大", textOf(r) === "⚠️ 金額太大\n上限 NT$100,000,000", textOf(r));
  r = await sim.chat("小明", "拉麵 9007199254740993"); check("cap", "beyond safe integer -> 金額太大", textOf(r) === "⚠️ 金額太大\n上限 NT$100,000,000", textOf(r));
  r = await sim.chat("小明", "拉麵 0"); check("cap", "zero -> 金額要大於 0", textOf(r) === "⚠️ 金額要大於 0", textOf(r));
}
// ---------- 紀錄 after ledger deletion ----------
{
  const sim = new Sim();
  let r = await sim.chat("小明", "紀錄"); check("dellog", "never had a ledger: 紀錄 -> no-ledger reply", textOf(r) === NL, textOf(r));
  await sim.chat("小明", "開帳 北海道"); await sim.chat("小美", "嗨"); await sim.chat("小明", "拉麵 100");
  await sim.chat("小美", "刪帳本"); await sim.press("小美", "act=ledgerdelyes&lid=1");
  const lg = textOf(await sim.chat("小明", "紀錄")), lines = lg.split("\n");
  check("dellog", "first line 已刪除的帳本：北海道", lines[0] === "已刪除的帳本：北海道", lg);
  const del = sim.q("SELECT actor, time FROM audit_log WHERE action='ledger.delete'")[0];
  const want = new Date(Date.parse(del.time) + 8 * 3600e3).toISOString().slice(5, 16).replace("T", " ").replace("-", "/");
  check("dellog", "entry right below heading = deletion by 小美 at UTC+8 time", (lines[1] ?? "") === want + " 小美" && (lines[2] ?? "") === "　刪除帳本 北海道", JSON.stringify(lines.slice(0,3)) + " | want " + want + " 小美");
  check("dellog", "newest first: entries descend in time, max 10", (lines.length - 1) / 2 <= 10 && lines.slice(1).filter((_, i) => i % 2 === 0).every((l, i, arr) => i === 0 || arr[i-1].slice(0, 11) >= l.slice(0, 11)), lg);
  const f = textOf(await sim.chat("小明", "紀錄 支出")); check("dellog", "紀錄 支出 on deleted ledger also headed", f.startsWith("已刪除的帳本：北海道"), f);
  r = await sim.chat("小明", "看帳"); check("dellog", "看帳 still no-ledger reply", textOf(r) === NL, textOf(r));
  await sim.chat("小明", "開帳 第二本"); await sim.chat("小明", "咖啡 50");
  const cur = textOf(await sim.chat("小明", "紀錄")); check("dellog", "with a new active ledger, 紀錄 shows the active one", !/已刪除的帳本/.test(cur) && /咖啡/.test(cur), cur);
  await sim.chat("小明", "刪帳本"); await sim.press("小明", "act=ledgerdelyes&lid=2");
  const lg2 = textOf(await sim.chat("小明", "紀錄")); check("dellog", "shows the most recently deleted ledger", lg2.startsWith("已刪除的帳本：第二本"), lg2);
}


// ---------- probe4: deleted ledger with more than 10 operations ----------
{
  const sim = new Sim();
  const script = ["開帳 北海道", "匯率 JPY 0.21", "拉麵 100000000", "拉麵 100000001", "拉麵 476190476 JPY", "拉麵 476190479 JPY", "拉麵 50000000",
    "改 #3 金額 100000001", "改 #3 幣別 USD", "匯率 USD 32", "改 #3 幣別 USD", "還款 小美 100000001",
    ...Array.from({ length: 14 }, (_, i) => "飯" + (i + 1) + " " + (101 + i))];
  for (const t of script) await sim.chat("小明", t);
  await sim.chat("小美", "嗨");
  await sim.chat("小明", "刪帳本"); await sim.press("小明", "act=ledgerdelyes&lid=1");
  const lid = sim.q("SELECT id, status FROM ledgers WHERE name='北海道'")[0];
  const total = sim.q("SELECT COUNT(*) c FROM audit_log WHERE ledger_id=?", lid.id)[0].c;
  check("probe4", "ledger deleted and has more than 10 audited operations (" + total + ")", lid.status === "deleted" && total > 10);
  const lines = textOf(await sim.chat("小美", "紀錄")).split("\n");
  const entries = []; for (let i = 1; i < lines.length; i += 2) entries.push(lines[i] + "\n" + (lines[i + 1] ?? ""));
  check("probe4", "line 1 is 已刪除的帳本：北海道", lines[0] === "已刪除的帳本：北海道", lines[0]);
  check("probe4", "line 2 is the deletion entry", /小明$/.test(lines[1] ?? "") && lines[2] === "　刪除帳本 北海道", lines[1] + " / " + lines[2]);
  check("probe4", "exactly 10 entries", entries.length === 10, String(entries.length));
  const ids = sim.q("SELECT id FROM audit_log WHERE ledger_id=? ORDER BY id DESC LIMIT 10", lid.id).map((x) => x.id);
  const all = sim.q("SELECT id, action, target FROM audit_log WHERE ledger_id=? ORDER BY id DESC", lid.id);
  const expectLines = all.slice(0, 10);
  check("probe4", "entries are the newest 10, newest first", ids.length === 10 && entries.every((l, i) => (expectLines[i].action !== "expense.add" || l.includes(expectLines[i].target + " "))), entries.join(" | "));
  check("probe4", "開帳 entry not shown", !entries.some((l) => /開帳/.test(l)), entries.join(" | "));
}

// ---------- regression: T-MONEY-20/21 remainder display (U-R5) ----------
{
  const sim = new Sim(); await sim.chat("小明", "開帳 餘數");
  for (const n of ["小美", "阿華", "阿哲"]) await sim.chat(n, "嗨");
  const r4 = textOf(await sim.chat("小明", "晚餐 315"));
  check("regression", "T-MONEY-20 315/4 每人 NT$78（小明 NT$81）", r4.includes("每人 NT$78（小明 NT$81）"), r4);
  const r2 = textOf(await sim.chat("小明", "晚餐 315 只有 小明 小美"));
  check("regression", "T-MONEY-20 315/2 每人 NT$157（小明 NT$158）", r2.includes("每人 NT$157（小明 NT$158）"), r2);
  const r3 = textOf(await sim.chat("小明", "晚餐 315 只有 小明 小美 阿華"));
  check("regression", "T-MONEY-20 315/3 每人 NT$105, no 約", r3.includes("每人 NT$105") && !r3.includes("約"), r3);
  // payer not a participant, remainder 2: earliest-joined participants absorb it
  const r21 = textOf(await sim.chat("阿哲", "門票 1000 只有 小明 小美 阿華"));
  check("regression", "T-MONEY-21 remainder>1, payer outside: 每人 NT$333（小明 NT$334）", r21.includes("每人 NT$333（小明 NT$334）"), r21);
  const r21b = textOf(await sim.chat("阿哲", "門票 1001 只有 小明 小美 阿華"));
  check("regression", "T-MONEY-21 two people absorb: （小明、小美 NT$334）", r21b.includes("每人 NT$333（小明、小美 NT$334）"), r21b);
}

// ---------- regression: T-PARSE-26~29, 32 (English names/items, category suffix) ----------
{
  const sim = new Sim(); await sim.chat("Amy", "開帳 解析"); await sim.chat("小明", "嗨");
  const amyId = sim.q("SELECT id FROM members WHERE display_name='Amy'")[0].id;
  let r = await sim.chat("小明", "晚餐 3000 Amy付");
  check("regression", "T-PARSE-26 晚餐 3000 Amy付 records, Amy pays", textOf(r).includes("✅") && sim.q("SELECT payer_id p FROM expenses WHERE seq=1")[0].p === amyId, textOf(r));
  r = await sim.chat("小明", "啤酒 600 不含 Amy");
  check("regression", "T-PARSE-27 啤酒 600 不含 Amy records without Amy", textOf(r).includes("✅") && !JSON.parse(sim.q("SELECT participants FROM expenses WHERE seq=2")[0].participants).includes(amyId), textOf(r));
  r = await sim.chat("小明", "iPhone殼 500");
  check("regression", "T-PARSE-28 iPhone殼 500 records", textOf(r).includes("✅") && sim.q("SELECT item FROM expenses WHERE seq=3")[0].item === "iPhone殼", textOf(r));
  r = await sim.chat("小明", "晚餐 3000 Amy");
  check("regression", "T-PARSE-29 晚餐 3000 Amy: bare name = payer", textOf(r).includes("✅") && sim.q("SELECT payer_id p FROM expenses WHERE seq=4")[0].p === amyId, textOf(r));
  r = await sim.chat("小明", "機場接送 3000 交通");
  check("regression", "T-PARSE-32 category suffix 交通", textOf(r).includes("分類：交通") && sim.q("SELECT category c FROM expenses WHERE seq=5")[0].c === "交通", textOf(r));
  await sim.chat("小明", "匯率 JPY 0.21");
  r = await sim.chat("小明", "拉麵 1500 JPY 餐飲");
  check("regression", "T-PARSE-32 category after currency", sim.q("SELECT category c, currency cur FROM expenses WHERE seq=6")[0].c === "餐飲" && sim.q("SELECT currency cur FROM expenses WHERE seq=6")[0].cur === "JPY", textOf(r));
}

// ---------- regression: T-LEDGER-01~06, T-MEM-02 ----------
{
  const sim = new Sim();
  let r = await sim.chat("小明", "帳本列表");
  check("regression", "T-LEDGER-01 no books yet -> no-ledger reply", textOf(r) === NL, textOf(r));
  for (const w of ["支出", "還款", "成員"]) {
    r = await sim.chat("小明", `開帳 ${w}`);
    check("regression", `T-LEDGER-05 開帳 ${w} rejected (reserved)`, /篩選詞/.test(textOf(r)) && sim.q("SELECT COUNT(*) c FROM ledgers")[0].c === 0, textOf(r));
  }
  await sim.chat("小明", "開帳 第一本"); await sim.chat("小美", "嗨"); await sim.chat("小明", "拉麵 100");
  r = await sim.chat("小明", "帳本列表");
  check("regression", "T-LEDGER-01 list shows 第1本/進行中/date", /第1本 第一本/.test(textOf(r)) && /進行中・\d\d\/\d\d 開帳/.test(textOf(r)), textOf(r));
  r = await sim.chat("小明", "看帳 第1本");
  check("regression", "T-LEDGER-02 看帳 第1本", textOf(r).startsWith("📒 第1本 第一本") && textOf(r).includes("總花費 NT$100"), textOf(r));
  r = await sim.chat("小明", "紀錄 第1本");
  check("regression", "T-LEDGER-03 紀錄 第1本 newest first", textOf(r).startsWith("🧾 第1本 第一本") && textOf(r).indexOf("新增支出") < textOf(r).indexOf("開帳"), textOf(r));
  const b = counts(sim); r = await sim.chat("小明", "看帳 第5本");
  check("regression", "T-LEDGER-04 看帳 第5本 -> 找不到第5本, no write", /找不到第5本/.test(textOf(r)) && eq(b.slice(0, 4), counts(sim).slice(0, 4)), textOf(r));
  r = await sim.chat("小明", "紀錄 第5本");
  check("regression", "T-LEDGER-04 紀錄 第5本 -> 找不到第5本", /找不到第5本/.test(textOf(r)), textOf(r));
  // T-LEDGER-06: close archives, bot stays, still readable, new book can open
  const ask = await sim.chat("小明", "結清");
  check("regression", "T-LEDGER-06 結清 confirm warns 1 transfer left, no 退出 wording", /還有 1 筆轉帳沒結清/.test(ask.msgs[0].altText) && !/退出/.test(ask.msgs[0].altText), ask.msgs[0].altText);
  const data = ask.msgs[0].template.actions[0].data;
  r = await sim.press("小明", data);
  check("regression", "T-LEDGER-06 archived, bot did not leave", sim.leaves.length === 0 && sim.q("SELECT status FROM ledgers WHERE id=1")[0].status === "archived" && /已封存/.test(textOf(r)) && !/退出/.test(textOf(r)), textOf(r));
  check("regression", "T-LEDGER-06 archived book still readable", /總花費/.test(textOf(await sim.chat("小明", "看帳"))) && /最近操作/.test(textOf(await sim.chat("小明", "紀錄"))));
  await sim.chat("小明", "開帳 第二本"); await sim.chat("小明", "咖啡 50");
  r = await sim.chat("小明", "帳本列表");
  check("regression", "T-LEDGER-01/02 list marks 已結清, 看帳 第1本 still works", /第1本 第一本\n　已結清/.test(textOf(r)) && /第2本 第二本\n　進行中/.test(textOf(r)) && /第1本 第一本（已結清）/.test(textOf(await sim.chat("小明", "看帳 第1本"))), textOf(r));
}
{
  const sim = new Sim(); await sim.chat("小明", "開帳 成員測試"); await sim.chat("新人", "嗨"); await sim.chat("小明", "拉麵 100");
  await sim.chat("小明", "移除 新人");
  for (const t of ["咖啡 50", "改 #1 金額 10", "還款 小明 10", "刪 #1", "#1 不含 小明", "匯率 JPY 0.21"]) {
    const b = counts(sim), r = await sim.chat("新人", t);
    check("regression", `T-MEM-02 removed member write refused: ${t}`, /新人已經不在這本帳裡/.test(textOf(r)) && eq(b.slice(0, 4), counts(sim).slice(0, 4)), textOf(r));
  }
  const b = counts(sim), r = await sim.press("新人", "act=delyes&no=1&lid=1");
  check("regression", "T-MEM-02 removed member postback delete refused", /新人已經不在這本帳裡/.test(textOf(r)) && eq(b.slice(0, 4), counts(sim).slice(0, 4)) && sim.q("SELECT deleted FROM expenses WHERE seq=1")[0].deleted === 0, textOf(r));
  for (const t of ["看帳", "結算", "紀錄", "帳本列表"]) {
    const v = await sim.chat("新人", t);
    check("regression", `T-MEM-02 removed member can still view: ${t}`, v.msgs.length === 1 && !/不在這本帳/.test(textOf(v)), textOf(v));
  }
  check("regression", "T-MEM-02 not auto re-added by speaking", sim.q("SELECT status FROM members WHERE display_name='新人'")[0].status === "left");
}

// ---------- multi-group isolation (R-SEC-16 / T-SEC-03 / T-WEB-42) ----------
{
  const a = new Sim({ groupId: "CgroupA" }), b = new Sim({ groupId: "CgroupB" });
  // Share one DB, as in production: point B at A's database.
  b.env.DB = a.env.DB;
  await a.chat("小明", "開帳 A本"); await a.chat("小美", "嗨");
  await b.chat("阿華", "開帳 B本"); await b.chat("阿哲", "嗨");
  await a.chat("小明", "匯率 JPY 0.21"); await b.chat("阿華", "匯率 JPY 0.25");
  await a.chat("小明", "拉麵 1000 JPY"); await b.chat("阿華", "拉麵 1000 JPY");
  await a.chat("小明", "晚餐 500"); await b.chat("阿華", "晚餐 900");
  await a.chat("小明", "移除 小美");
  const ra = await reportByName(a.env.DB, "CgroupA"), rb = await reportByName(a.env.DB, "CgroupB");
  check("isolation", "T-SEC-03 ledgers separate (totals 210+500 vs 250+900)", ra.total === 710 && rb.total === 1150, `${ra.total}/${rb.total}`);
  check("isolation", "T-SEC-03 members separate", eq(ra.members, ["小明", "小美"]) && eq(rb.members, ["阿華", "阿哲"]), JSON.stringify([ra.members, rb.members]));
  check("isolation", "T-SEC-03 rates separate (JPY 0.21 vs 0.25)", ra.state.rates.JPY === "0.21" && rb.state.rates.JPY === "0.25");
  check("isolation", "T-SEC-03 member removal in A does not touch B", a.q("SELECT status FROM members WHERE display_name='阿哲'")[0].status === "in" && a.q("SELECT status FROM members WHERE display_name='小美'")[0].status === "left");
  const logA = textOf(await a.chat("小明", "紀錄")), logB = textOf(await b.chat("阿華", "紀錄"));
  check("isolation", "T-SEC-03 logs separate", logA.includes("A本") && !logA.includes("B本") && logB.includes("B本") && !logB.includes("A本"), logA + "---" + logB);
  const listA = textOf(await a.chat("小明", "帳本列表"));
  check("isolation", "T-SEC-03 book list only own group", listA.includes("A本") && !listA.includes("B本"), listA);
}

// ---------- memberLeft + stale confirm cards ----------
{
  const sim = new Sim(); await sim.chat("小明", "開帳 離開"); await sim.chat("小美", "嗨"); await sim.chat("小明", "晚餐 1000");
  const r = await sim.send(sim.memberLeft("小美"));
  check("memberLeft", "no reply, member marked left, audit written", r.msgs.length === 0
    && sim.q("SELECT status FROM members WHERE display_name='小美'")[0].status === "left"
    && sim.q("SELECT COUNT(*) c FROM audit_log WHERE action='member.remove' AND after_json LIKE '%memberLeft%'")[0].c === 1);
  const b = counts(sim), w = await sim.chat("小美", "咖啡 50");
  check("memberLeft", "left member cannot write afterwards", /小美已經不在這本帳裡/.test(textOf(w)) && eq(b.slice(0, 4), counts(sim).slice(0, 4)), textOf(w));
  const again = await sim.send(sim.memberLeft("小美"));
  check("memberLeft", "repeated memberLeft is a no-op (one audit row)", again.msgs.length === 0
    && sim.q("SELECT COUNT(*) c FROM audit_log WHERE action='member.remove'")[0].c === 1);
  const ghost = await sim.send(sim.memberLeft("路人"));
  check("memberLeft", "unknown user leaving: silent, nothing written", ghost.msgs.length === 0
    && sim.q("SELECT COUNT(*) c FROM audit_log WHERE action='member.remove'")[0].c === 1);
}
{
  // Old confirm card from ledger 1 must not delete ledger 2 / its #1.
  const sim = new Sim(); await sim.chat("小明", "開帳 舊本"); await sim.chat("小美", "嗨"); await sim.chat("小明", "拉麵 100");
  const delAsk = await sim.chat("小明", "刪 #1");
  const oldDel = delAsk.msgs[0].template.actions[0].data;
  const bookAsk = await sim.chat("小明", "刪帳本");
  const oldBookDel = bookAsk.msgs[0].template.actions[0].data;
  check("stalecard", "confirm cards carry lid", /lid=1/.test(oldDel) && /lid=1/.test(oldBookDel), oldDel + " " + oldBookDel);
  await sim.press("小明", oldBookDel);
  await sim.chat("小明", "開帳 新本"); await sim.chat("小明", "咖啡 50");
  let r = await sim.press("小明", oldDel);
  check("stalecard", "old 刪 #1 card does not delete new book's #1", /舊帳本的按鈕/.test(textOf(r))
    && sim.q("SELECT deleted FROM expenses WHERE ledger_id=2 AND seq=1")[0].deleted === 0, textOf(r));
  r = await sim.press("小明", oldBookDel);
  check("stalecard", "old 刪帳本 card does not delete new book", /舊帳本的按鈕/.test(textOf(r))
    && sim.q("SELECT status FROM ledgers WHERE id=2")[0].status === "active", textOf(r));
  r = await sim.press("小明", "act=ledgerdelyes");   // pre-binding card, no lid at all
  check("stalecard", "card without lid is refused too", /舊帳本的按鈕/.test(textOf(r))
    && sim.q("SELECT status FROM ledgers WHERE id=2")[0].status === "active", textOf(r));
  r = await sim.press("小明", "act=undo&no=1&lid=2");
  check("stalecard", "current book's own card still works", /已取消 #1/.test(textOf(r))
    && sim.q("SELECT deleted FROM expenses WHERE ledger_id=2 AND seq=1")[0].deleted === 1, textOf(r));
}

// ---------- web API (LIFF) automated: identity, concurrency, repay, close ----------
{
  const { handleApi } = await import("../src/web.mjs");
  const sim = new Sim(); await sim.chat("小明", "開帳 網頁"); await sim.chat("小美", "嗨"); await sim.chat("阿華", "嗨");
  await sim.chat("小明", "晚餐 1000");
  sim.env.LIFF_ID = "1234567890-AbCdEfGh";
  sim.env.WEB_VERIFY = async (t) => t === "tok-ming" ? sim.uid("小明") : t === "tok-mei" ? sim.uid("小美")
    : t === "tok-hua" ? sim.uid("阿華") : t === "tok-out" ? "Uoutsider0000000000000000000000" : null;
  const view = textOf(await sim.chat("小明", "看帳"));
  check("web", "T-WEB-01 看帳 reply carries LIFF link for this ledger", /https:\/\/liff\.line\.me\/1234567890-AbCdEfGh\?l=[\w-]+/.test(view), view);
  const settleView = textOf(await sim.chat("小明", "結算"));
  check("web", "T-WEB-01 結算 reply carries LIFF link", /liff\.line\.me\//.test(settleView), settleView);
  const token = /\?l=([\w-]+)/.exec(view)[1];
  const api = async (method, path, tok, body, l = token) => {
    const url = new URL("https://bot.example/api" + path); url.searchParams.set("l", l);
    const res = await handleApi(new Request(url, { method, headers: { authorization: "Bearer " + tok, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined }), sim.env, url);
    return { status: res.status, j: await res.json() };
  };
  let r = await api("GET", "/ledger", "bad-token");
  check("web", "T-WEB-02 invalid ID token -> 401", r.status === 401, JSON.stringify(r.j));
  r = await api("GET", "/ledger", "tok-out");
  check("web", "T-WEB-03/04 non-member with real link -> 403, no amounts/names", r.status === 403 && !JSON.stringify(r.j).includes("1000") && !JSON.stringify(r.j).includes("小明"), JSON.stringify(r.j));
  r = await api("GET", "/ledger", "tok-mei", null, "guessed-token");
  check("web", "T-WEB-03 guessed ledger token -> 403", r.status === 403, JSON.stringify(r.j));
  r = await api("GET", "/ledger", "tok-mei");
  check("web", "member can read own ledger", r.status === 200 && r.j.total === 1000 && r.j.can_write === true, JSON.stringify(r.j).slice(0, 200));
  check("web", "share_groups structured, largest group first (one person per line on card)",
    Array.isArray(r.j.share_groups) && r.j.share_groups.length === 2
    && r.j.share_groups[0].amount === 333 && r.j.share_groups[0].names.length === 2
    && r.j.share_groups[1].amount === 334 && r.j.share_groups[1].names.length === 1,
    JSON.stringify(r.j.share_groups));
  // optimistic lock: two editors, second one loses
  const g = await api("GET", "/entries/1", "tok-mei");
  const p1 = await api("PATCH", "/entries/1", "tok-mei", { amount: "1200", base_updated_at: g.j.updated_at });
  const p2 = await api("PATCH", "/entries/1", "tok-ming", { amount: "1300", base_updated_at: g.j.updated_at });
  check("web", "T-WEB-20 concurrent edit: first wins, second 409 這筆剛被別人改過", p1.status === 200 && p2.status === 409
    && /這筆剛被別人改過/.test(p2.j.error) && sim.q("SELECT orig_amount a FROM expenses WHERE seq=1")[0].a === 1200, JSON.stringify([p1, p2]));
  const p3 = await api("PATCH", "/entries/1", "tok-ming", { amount: "1300" });
  check("web", "T-WEB-20 edit without base_updated_at -> 400, no write", p3.status === 400 && sim.q("SELECT orig_amount a FROM expenses WHERE seq=1")[0].a === 1200);
  // audit source for web writes (R-WEB-39)
  const aud = sim.q("SELECT actor, actor_user_id, source FROM audit_log WHERE action='expense.edit' ORDER BY id DESC LIMIT 1")[0];
  check("web", "R-WEB-39 web edit audited with source=web and LINE userId", aud.source === "web" && aud.actor === "小美" && aud.actor_user_id === sim.uid("小美"), JSON.stringify(aud));
  // settle rows: 1200 split 3 ways, 小明 paid -> 小美/阿華 each owe 400
  let st = await api("GET", "/settle", "tok-mei");
  const row = st.j.rows.find((x) => x.from_name === "小美");
  check("web", "settle row for 小美 owes 400", !!row && row.owed === 400, JSON.stringify(st.j.rows));
  // partial repay, then remainder
  r = await api("POST", "/repay", "tok-mei", { key: row.key, amount: "150", seen_owed: row.owed });
  check("web", "T-WEB-24 partial repay accepted with own #N", r.status === 200 && r.j.no === 2, JSON.stringify(r.j));
  st = await api("GET", "/settle", "tok-mei");
  const row2 = st.j.rows.find((x) => x.key === row.key);
  check("web", "T-WEB-24 row shows partial: paid 150, still owes 250", row2.status === "partial" && row2.paid === 150 && row2.owed === 250, JSON.stringify(row2));
  r = await api("POST", "/repay", "tok-mei", { key: row.key, amount: "999", seen_owed: 250 });
  check("web", "T-WEB-25 repay over owed refused", r.status === 400 && /不能超過還欠的/.test(r.j.error), JSON.stringify(r.j));
  // both parties press at once for the remainder: exactly one lands
  const [ra, rb] = await Promise.all([
    api("POST", "/repay", "tok-mei", { key: row.key, amount: "250", seen_owed: 250 }),
    api("POST", "/repay", "tok-ming", { key: row.key, amount: "250", seen_owed: 250 }),
  ]);
  check("web", "T-WEB-26 simultaneous repay: one 200, one 409, one settlement row", [ra.status, rb.status].sort().join() === "200,409"
    && sim.q("SELECT COUNT(*) c FROM settlements WHERE transfer_key=? AND amount=250", row.key)[0].c === 1, JSON.stringify([ra, rb]));
  st = await api("GET", "/settle", "tok-mei");
  check("web", "T-WEB-23 row done after full repay", st.j.rows.find((x) => x.key === row.key)?.done === true, JSON.stringify(st.j.rows));
  // removed member: read-only on web
  await sim.chat("小明", "移除 小美");
  r = await api("GET", "/ledger", "tok-mei");
  check("web", "T-WEB-05 removed member can still read, can_write=false", r.status === 200 && r.j.can_write === false && r.j.member_left === true);
  r = await api("POST", "/entries", "tok-mei", { item: "咖啡", amount: "50" });
  check("web", "T-WEB-05 removed member write -> 403 不在這本帳裡", r.status === 403 && /小美已經不在這本帳裡/.test(r.j.error), JSON.stringify(r.j));
  // memberLeft also ends web write access
  await sim.send(sim.memberLeft("阿華"));
  r = await api("POST", "/entries", "tok-hua", { item: "咖啡", amount: "50" });
  check("web", "memberLeft member write -> 403", r.status === 403 && /阿華已經不在這本帳裡/.test(r.j.error), JSON.stringify(r.j));
  // close via web -> read-only for everyone; chat reflects web state (R-WEB-40)
  r = await api("POST", "/close", "tok-ming", {});
  check("web", "R-WEB-33 close via web archives", r.status === 200 && sim.q("SELECT status FROM ledgers WHERE id=1")[0].status === "archived");
  r = await api("POST", "/entries", "tok-ming", { item: "咖啡", amount: "50" });
  check("web", "T-WEB-07 archived ledger write -> 403 只能看", r.status === 403 && /已結清，只能看/.test(r.j.error), JSON.stringify(r.j));
  r = await api("GET", "/ledger", "tok-ming");
  check("web", "T-WEB-07 archived ledger still readable", r.status === 200 && r.j.ledger_status === "archived" && r.j.can_write === false);
  const chatView = textOf(await sim.chat("小明", "看帳"));
  check("web", "R-WEB-40 chat 看帳 reflects web edit (total 1200)", chatView.includes("總花費 NT$1,200"), chatView);
  // verify/ledger lookup run in parallel but 401 still wins over 403 (no existence leak)
  r = await api("GET", "/ledger", "bad-token", null, "guessed-token");
  check("web", "bad ID token + guessed ledger token -> 401, not 403", r.status === 401, JSON.stringify(r.j));
  r = await api("GET", "/books", "tok-ming");
  check("web", "/books lists the archived book with its token", r.status === 200 && r.j.books.length === 1
    && r.j.books[0].status === "archived" && r.j.books[0].token === token, JSON.stringify(r.j));
}

// ---------- web API: add manual member + open new book ----------
{
  const { handleApi } = await import("../src/web.mjs");
  const sim = new Sim(); await sim.chat("小明", "開帳 網頁加人"); await sim.chat("小美", "嗨");
  await sim.chat("小明", "晚餐 900");
  sim.env.LIFF_ID = "1234567890-AbCdEfGh";
  sim.env.WEB_VERIFY = async (t) => t === "tok-ming" ? sim.uid("小明") : t === "tok-mei" ? sim.uid("小美")
    : t === "tok-out" ? "Uoutsider0000000000000000000000" : null;
  const token = /\?l=([\w-]+)/.exec(textOf(await sim.chat("小明", "看帳")))[1];
  const api = async (method, path, tok, body, l = token) => {
    const url = new URL("https://bot.example/api" + path); url.searchParams.set("l", l);
    const res = await handleApi(new Request(url, { method, headers: { authorization: "Bearer " + tok, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined }), sim.env, url);
    return { status: res.status, j: await res.json() };
  };
  const memberCount = () => sim.q("SELECT COUNT(*) c FROM members WHERE ledger_id=1")[0].c;
  let r = await api("POST", "/members", "tok-out", { name: "小華" });
  check("web", "add member: non-member -> 403, no write", r.status === 403 && memberCount() === 2, JSON.stringify(r.j));
  r = await api("POST", "/members", "tok-ming", { name: " 小華 " });
  const hua = sim.q("SELECT * FROM members WHERE ledger_id=1 AND display_name='小華'")[0];
  check("web", "add member: manual member created without LINE binding", r.status === 200 && r.j.name === "小華"
    && hua.line_user_id === null && hua.status === "in", JSON.stringify(r.j));
  const aud = sim.q("SELECT actor, source, after_json FROM audit_log WHERE action='member.add' AND target='小華' ORDER BY id DESC LIMIT 1")[0];
  check("web", "add member: audited source=web manual=true", aud.source === "web" && aud.actor === "小明"
    && JSON.parse(aud.after_json).manual === true, JSON.stringify(aud));
  r = await api("POST", "/members", "tok-ming", { name: "小華" });
  check("web", "add member: duplicate -> 409, no second row", r.status === 409 && memberCount() === 3, JSON.stringify(r.j));
  r = await api("POST", "/members", "tok-ming", { name: "  " });
  check("web", "add member: empty name -> 400", r.status === 400, JSON.stringify(r.j));
  let led = await api("GET", "/ledger", "tok-ming");
  check("web", "add member: appears in in_members", led.j.in_members.some((m) => m.name === "小華"), JSON.stringify(led.j.in_members));
  const mingId = led.j.me.id;
  r = await api("POST", "/entries", "tok-ming", { item: "咖啡", amount: "300", payer_id: hua.id, participants: [mingId, hua.id] });
  check("web", "add member: manual member can pay/share on web", r.status === 200, JSON.stringify(r.j));
  // left member with same name is re-added, not duplicated (chat 加人 rule)
  await sim.chat("小明", "移除 小華");
  r = await api("POST", "/members", "tok-ming", { name: "小華" });
  const aud2 = sim.q("SELECT before_json, after_json FROM audit_log WHERE action='member.add' AND target='小華' ORDER BY id DESC LIMIT 1")[0];
  check("web", "add member: left member re-added with audit left->in", r.status === 200 && r.j.readded === true
    && memberCount() === 3 && sim.q("SELECT status FROM members WHERE id=?", hua.id)[0].status === "in"
    && JSON.parse(aud2.before_json).status === "left" && JSON.parse(aud2.after_json).status === "in", JSON.stringify(r.j));
  // open new book while current is active -> refused, same as chat 開帳
  r = await api("POST", "/books", "tok-ming", { name: "北海道", currency: "JPY" });
  check("web", "new book: active book exists -> 409, no new ledger", r.status === 409 && /已經有帳本/.test(r.j.error)
    && sim.q("SELECT COUNT(*) c FROM ledgers")[0].c === 1, JSON.stringify(r.j));
  // removed member: cannot add member, cannot open book
  await sim.chat("小明", "移除 小美");
  r = await api("POST", "/members", "tok-mei", { name: "阿哲" });
  check("web", "add member: removed member -> 403", r.status === 403 && /不在這本帳裡/.test(r.j.error) && memberCount() === 3, JSON.stringify(r.j));
  r = await api("POST", "/books", "tok-mei", { name: "北海道" });
  check("web", "new book: removed member -> 403", r.status === 403 && /不在這本帳裡/.test(r.j.error), JSON.stringify(r.j));
  // close, then archived book is read-only for add member
  r = await api("POST", "/close", "tok-ming", {});
  check("web", "close before new book", r.status === 200);
  r = await api("POST", "/members", "tok-ming", { name: "阿哲" });
  check("web", "add member: archived ledger -> 403 只能看", r.status === 403 && /已結清，只能看/.test(r.j.error) && memberCount() === 3, JSON.stringify(r.j));
  // now opening works; creator carried over, audit source=web, token switches
  r = await api("POST", "/books", "tok-ming", { name: "北海道", currency: "JPY" });
  const nb = sim.q("SELECT * FROM ledgers WHERE id=2")[0];
  check("web", "new book: opened after close with settle currency + token", r.status === 200 && r.j.name === "北海道"
    && r.j.settle === "JPY" && r.j.token && r.j.token !== token && nb.status === "active" && nb.settle_currency === "JPY"
    && nb.group_id === sim.q("SELECT group_id FROM ledgers WHERE id=1")[0].group_id, JSON.stringify(r.j));
  const creator = sim.q("SELECT * FROM members WHERE ledger_id=2")[0];
  const aud3 = sim.q("SELECT actor, source, after_json FROM audit_log WHERE ledger_id=2 AND action='ledger.create'")[0];
  check("web", "new book: creator is sole member, ledger.create audited source=web",
    creator.line_user_id === sim.uid("小明") && creator.display_name === "小明" && aud3.source === "web"
    && aud3.actor === "小明" && JSON.parse(aud3.after_json).settle_currency === "JPY", JSON.stringify([creator, aud3]));
  led = await api("GET", "/ledger", "tok-ming", null, r.j.token);
  check("web", "new book: readable via its token, empty + writable", led.status === 200 && led.j.ledger.name === "北海道"
    && led.j.entry_count === 0 && led.j.can_write === true, JSON.stringify(led.j).slice(0, 200));
  const token2 = r.j.token;
  r = await api("POST", "/books", "tok-ming", { name: "再一本" }, token2);
  check("web", "new book: second open while new book active -> 409", r.status === 409 && sim.q("SELECT COUNT(*) c FROM ledgers")[0].c === 2, JSON.stringify(r.j));
  // validation after closing again: reserved name, bad currency, default name
  await api("POST", "/close", "tok-ming", {}, token2);
  r = await api("POST", "/books", "tok-ming", { name: "支出" }, token2);
  check("web", "new book: reserved name -> 400", r.status === 400 && /篩選詞/.test(r.j.error), JSON.stringify(r.j));
  r = await api("POST", "/books", "tok-ming", { name: "沖繩", currency: "XXX" }, token2);
  check("web", "new book: unsupported currency -> 400", r.status === 400 && /不支援的幣別/.test(r.j.error), JSON.stringify(r.j));
  r = await api("POST", "/books", "tok-ming", { name: "" }, token2);
  check("web", "new book: blank name defaults to 分帳 / TWD", r.status === 200 && r.j.name === "分帳" && r.j.settle === "TWD", JSON.stringify(r.j));
}

// ---------- 代別人登記還款 (chat + web) ----------
{
  const { handleApi } = await import("../src/web.mjs");
  const sim = new Sim(); await sim.chat("小明", "開帳 代登記"); await sim.chat("小美", "嗨"); await sim.chat("阿華", "嗨");
  await sim.chat("小明", "晚餐 900");   // 小美、阿華各欠小明 300
  // chat: 阿華代登記小美還小明 100
  let r = await sim.chat("阿華", "還款 小美 小明 100");
  const pay = sim.q("SELECT * FROM settlements ORDER BY seq DESC LIMIT 1")[0];
  const mei = sim.q("SELECT id FROM members WHERE display_name='小美'")[0].id;
  const ming = sim.q("SELECT id FROM members WHERE display_name='小明'")[0].id;
  const hua = sim.q("SELECT id FROM members WHERE display_name='阿華'")[0].id;
  check("repay", "chat 代登記：小美→小明，登記人=阿華", /小美 → 小明/.test(textOf(r)) && /阿華 代登記/.test(textOf(r))
    && pay.from_id === mei && pay.to_id === ming && pay.amount === 100 && pay.recorder_id === hua, textOf(r));
  const aud = sim.q("SELECT actor, source FROM audit_log WHERE action='settlement.add' ORDER BY id DESC LIMIT 1")[0];
  check("repay", "chat 代登記 audit 記登記人", aud.actor === "阿華" && aud.source === "chat", JSON.stringify(aud));
  // old format still works: 我還對象
  r = await sim.chat("阿華", "還款 小明 50");
  check("repay", "chat 舊格式還款 對象 金額相容", /阿華 → 小明/.test(textOf(r))
    && sim.q("SELECT from_id f FROM settlements ORDER BY seq DESC LIMIT 1")[0].f === hua, textOf(r));
  // errors: same person, unknown name, bad shape — no writes
  const cnt = () => sim.q("SELECT COUNT(*) c FROM settlements")[0].c;
  const before = cnt();
  r = await sim.chat("阿華", "還款 小美 小美 100");
  check("repay", "chat 代登記同一個人 -> 錯誤不寫入", /不能是同一個人/.test(textOf(r)) && cnt() === before, textOf(r));
  r = await sim.chat("阿華", "還款 路人 小明 100");
  check("repay", "chat 代登記找不到付款人 -> 列成員不寫入", /找不到「路人」/.test(textOf(r)) && cnt() === before, textOf(r));
  r = await sim.chat("阿華", "還款 小美 小明");
  check("repay", "chat 還款格式錯誤 -> 兩種格式說明", /還款 小明 500/.test(textOf(r)) && /還款 小明 小美 500/.test(textOf(r)) && cnt() === before, textOf(r));
  // web: 阿華代登記小美剩下的 200 (from/to explicit)
  sim.env.LIFF_ID = "1234567890-AbCdEfGh";
  sim.env.WEB_VERIFY = async (t) => t === "tok-ming" ? sim.uid("小明") : t === "tok-mei" ? sim.uid("小美")
    : t === "tok-hua" ? sim.uid("阿華") : t === "tok-out" ? "Uoutsider0000000000000000000000" : null;
  const token = /\?l=([\w-]+)/.exec(textOf(await sim.chat("小明", "看帳")))[1];
  const api = async (method, path, tok, body) => {
    const url = new URL("https://bot.example/api" + path); url.searchParams.set("l", token);
    const res = await handleApi(new Request(url, { method, headers: { authorization: "Bearer " + tok, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined }), sim.env, url);
    return { status: res.status, j: await res.json() };
  };
  let st = await api("GET", "/settle", "tok-hua");
  const row = st.j.rows.find((x) => x.from_name === "小美");
  check("repay", "web 代登記：小美列對阿華是 other 且還欠 200", !!row && row.role === "other" && row.owed === 200, JSON.stringify(st.j.rows));
  let w = await api("POST", "/repay", "tok-hua", { from_id: mei, to_id: ming, amount: "999", seen_owed: 200 });
  check("repay", "web 代登記超還 -> 400 不寫入", w.status === 400 && /不能超過還欠的/.test(w.j.error) && cnt() === before, JSON.stringify(w.j));
  w = await api("POST", "/repay", "tok-hua", { from_id: 99999, to_id: ming, amount: "10", seen_owed: 200 });
  check("repay", "web 代登記 from 不在帳 -> 400", w.status === 400 && /不在這本帳裡/.test(w.j.error) && cnt() === before, JSON.stringify(w.j));
  w = await api("POST", "/repay", "tok-out", { from_id: mei, to_id: ming, amount: "10", seen_owed: 200 });
  check("repay", "web 代登記非成員 -> 403 不寫入", w.status === 403 && cnt() === before, JSON.stringify(w.j));
  w = await api("POST", "/repay", "tok-hua", { key: row.key, from_id: mei, to_id: ming, amount: "200", seen_owed: 200 });
  const wpay = sim.q("SELECT * FROM settlements ORDER BY seq DESC LIMIT 1")[0];
  const waud = sim.q("SELECT actor, source FROM audit_log WHERE action='settlement.add' ORDER BY id DESC LIMIT 1")[0];
  check("repay", "web 代登記成功，登記人=阿華", w.status === 200 && wpay.from_id === mei && wpay.to_id === ming
    && wpay.recorder_id === hua && waud.actor === "阿華" && waud.source === "web", JSON.stringify(w.j));
  // removed member cannot 代登記； archived ledger read-only
  await sim.chat("小明", "移除 阿華");
  st = await api("GET", "/settle", "tok-ming");
  const huaRow = st.j.rows.find((x) => x.from_name === "阿華");
  w = await api("POST", "/repay", "tok-hua", { from_id: hua, to_id: ming, amount: "10", seen_owed: huaRow.owed });
  check("repay", "web 被移除成員代登記 -> 403", w.status === 403 && /不在這本帳裡/.test(w.j.error), JSON.stringify(w.j));
  await api("POST", "/close", "tok-ming", {});
  w = await api("POST", "/repay", "tok-ming", { from_id: hua, to_id: ming, amount: "10", seen_owed: huaRow.owed });
  check("repay", "web 結清後代登記 -> 403 只能看", w.status === 403 && /已結清，只能看/.test(w.j.error), JSON.stringify(w.j));
}

// ---------- web API: entry shares/excluded + member in/out & counts ----------
{
  const { handleApi } = await import("../src/web.mjs");
  const sim = new Sim(); await sim.chat("小明", "開帳 明細強化"); await sim.chat("小美", "嗨"); await sim.chat("阿華", "嗨"); await sim.chat("阿哲", "嗨");
  await sim.chat("小明", "晚餐 1001");   // 4 人均分，付款人小明吸收餘數 1
  sim.env.LIFF_ID = "1234567890-AbCdEfGh";
  sim.env.WEB_VERIFY = async (t) => t === "tok-ming" ? sim.uid("小明") : t === "tok-mei" ? sim.uid("小美") : null;
  const token = /\?l=([\w-]+)/.exec(textOf(await sim.chat("小明", "看帳")))[1];
  const api = async (method, path, tok, body) => {
    const url = new URL("https://bot.example/api" + path); url.searchParams.set("l", token);
    const res = await handleApi(new Request(url, { method, headers: { authorization: "Bearer " + tok, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined }), sim.env, url);
    return { status: res.status, j: await res.json() };
  };
  const idOf = (n) => sim.q("SELECT id FROM members WHERE display_name=?", n)[0].id;
  const [ming, mei, hua, zhe] = ["小明", "小美", "阿華", "阿哲"].map(idOf);
  // 付款人沒分：小明幫小美、阿華付咖啡 300
  let r = await api("POST", "/entries", "tok-ming", { item: "咖啡", amount: "300", payer_id: ming, participants: [mei, hua] });
  check("webdetail", "payer-not-participant entry added", r.status === 200, JSON.stringify(r.j));
  // 付款人吸收餘數：小美付計程車 100，小明/小美/阿華分
  r = await api("POST", "/entries", "tok-ming", { item: "計程車", amount: "100", payer_id: mei, participants: [ming, mei, hua] });
  check("webdetail", "remainder entry added", r.status === 200, JSON.stringify(r.j));
  // 付款人沒分且有餘數：小明付 101，小美/阿華/阿哲分，餘數依 participants 順序各 +1
  r = await api("POST", "/entries", "tok-ming", { item: "門票", amount: "101", payer_id: ming, participants: [mei, hua, zhe] });
  check("webdetail", "payer-out remainder entry added", r.status === 200, JSON.stringify(r.j));
  await sim.chat("小美", "還款 小明 100");

  const list = (await api("GET", "/entries", "tok-ming")).j.groups.flatMap((g) => g.items);
  const byItem = Object.fromEntries(list.filter((x) => x.kind === "expense").map((x) => [x.item, x]));
  check("webdetail", "shares: payer absorbs remainder, participants order kept",
    eq(byItem["晚餐"].shares, [{ id: ming, name: "小明", amount: 251 }, { id: mei, name: "小美", amount: 250 },
      { id: hua, name: "阿華", amount: 250 }, { id: zhe, name: "阿哲", amount: 250 }])
    && byItem["晚餐"].split_all === true && eq(byItem["晚餐"].excluded, []), JSON.stringify(byItem["晚餐"]));
  check("webdetail", "shares: payer absorbs remainder when not first participant",
    eq(byItem["計程車"].shares.map((s) => [s.name, s.amount]), [["小明", 33], ["小美", 34], ["阿華", 33]])
    && eq(byItem["計程車"].excluded, [{ id: zhe, name: "阿哲" }]) && byItem["計程車"].split_all === false,
    JSON.stringify(byItem["計程車"]));
  check("webdetail", "excluded includes payer who did not share",
    eq(byItem["咖啡"].shares.map((s) => [s.name, s.amount]), [["小美", 150], ["阿華", 150]])
    && eq(byItem["咖啡"].excluded.map((s) => s.name), ["小明", "阿哲"]) && byItem["咖啡"].split_all === false,
    JSON.stringify(byItem["咖啡"]));
  check("webdetail", "shares: payer-out remainder goes +1 in participants order",
    eq(byItem["門票"].shares.map((s) => [s.name, s.amount]), [["小美", 34], ["阿華", 34], ["阿哲", 33]]),
    JSON.stringify(byItem["門票"].shares));
  const one = await api("GET", "/entries/1", "tok-ming");
  check("webdetail", "single entry view also carries shares/excluded/split_all",
    one.j.shares?.[0]?.amount === 251 && one.j.split_all === true && eq(one.j.excluded, []), JSON.stringify(one.j).slice(0, 300));

  const led = (await api("GET", "/ledger", "tok-ming")).j;
  const mem = Object.fromEntries(led.members.map((m) => [m.name, m]));
  check("webdetail", "members repaid_out/received_in from report rows",
    mem["小明"].received_in === 100 && mem["小明"].repaid_out === 0
    && mem["小美"].repaid_out === 100 && mem["小美"].received_in === 0
    && mem["阿華"].repaid_out === 0 && mem["阿華"].received_in === 0, JSON.stringify(led.members));
  check("webdetail", "members paid/share/repay counts",
    eq([mem["小明"].paid_count, mem["小明"].share_count, mem["小明"].repay_count], [3, 2, 1])
    && eq([mem["小美"].paid_count, mem["小美"].share_count, mem["小美"].repay_count], [1, 4, 1])
    && eq([mem["阿華"].paid_count, mem["阿華"].share_count, mem["阿華"].repay_count], [0, 4, 0])
    && eq([mem["阿哲"].paid_count, mem["阿哲"].share_count, mem["阿哲"].repay_count], [0, 2, 0]),
    JSON.stringify(led.members));
  check("webdetail", "summary.debtors are people who owe me (t.to===me), creditors empty",
    eq(led.summary.debtors, ["阿華", "阿哲", "小美"]) && eq(led.summary.creditors, []), JSON.stringify(led.summary));
  const ledMei = (await api("GET", "/ledger", "tok-mei")).j;
  check("webdetail", "summary for a debtor: creditors=[小明], debtors empty",
    eq(ledMei.summary.creditors, ["小明"]) && eq(ledMei.summary.debtors, []), JSON.stringify(ledMei.summary));
  check("webdetail", "recent entries carry shares too",
    led.recent.every((x) => x.kind !== "expense" || Array.isArray(x.shares)), JSON.stringify(led.recent).slice(0, 300));
  // Relation-line signs (+幫別人付/+已還出, −要分攤/−已收到) must sum, per
  // person over every entry, to that person's net on the personal card.
  const relSum = (id) => list.reduce((s, x) => {
    if (x.kind === "pay") return s + (x.from_id === id ? x.amount : x.to_id === id ? -x.amount : 0);
    const mine = x.shares.find((y) => y.id === id);
    return s + (x.payer_id === id ? x.converted - (mine?.amount ?? 0) : mine ? -mine.amount : 0);
  }, 0);
  check("webdetail", "relation amounts (+還出/−收到) sum to each member's net",
    led.members.every((m) => relSum(m.id) === m.net),
    JSON.stringify(led.members.map((m) => [m.name, relSum(m.id), m.net])));
}

// ---------- static app: ETag revalidation ----------
{
  const worker = (await import("../src/index.mjs")).default;
  const get = (path, headers = {}) => worker.fetch(new Request("https://bot.example" + path, { headers }), {});
  const first = await get("/app/app.js");
  const etag = first.headers.get("etag");
  check("static", "app.js served with ETag + no-cache", first.status === 200 && !!etag
    && first.headers.get("cache-control") === "no-cache", etag);
  const second = await get("/app/app.js", { "if-none-match": etag });
  check("static", "If-None-Match hit -> 304 with empty body", second.status === 304 && (await second.text()) === "");
  const stale = await get("/app/app.js", { "if-none-match": '"stale-etag"' });
  const appJs = await stale.text();
  check("static", "If-None-Match miss -> 200 full body", stale.status === 200 && appJs.length > 1000);
  check("static", "amount input has no centered 0 placeholder (caret must not cross it)",
    !appJs.includes('placeholder="0"') && appJs.includes('id="amount" inputmode="decimal" aria-label="金額"'));
  check("static", "currency is a dropdown select, not tap-to-cycle",
    appJs.includes('<select class="chip cursel" id="currencySel"') && appJs.includes("L.currencies.map")
    && !appJs.includes('data-act="currency"'));
  check("static", "overview stat card: shared hierarchy + share note one person per line, capped",
    appJs.includes('class="stat-label"') && appJs.includes("shareNoteHtml(L.share_groups, cur, L.share_note)")
    && appJs.includes("多數人") && appJs.includes("其餘") && appJs.includes('class="share-line"'));
  check("static", "detail rows: article + sub sentence + plates, collapse over 8, compact recent",
    appJs.includes('<article class="entry"><button class="entry-main"') && appJs.includes("只有自己分")
    && appJs.includes("看分攤") && appJs.includes("entryRow(x, cur, { compact: true })")
    && appJs.includes("幫別人付") && appJs.includes("要分攤"));
  check("static", "member filter: 全部人 first, aria-pressed, personal card, relation lines",
    appJs.includes("全部人") && appJs.includes('aria-pressed="${String(m.id) === f.member}"')
    && appJs.includes("personCard(sel, cur)") && appJs.includes("的相關明細（")
    && appJs.includes("+${money(x.amount, cur)} 已還出") && appJs.includes("−${money(x.amount, cur)} 已收到")
    && !appJs.includes("−${money(x.amount, cur)} 已還出") && !appJs.includes("+${money(x.amount, cur)} 已收到"));
  check("static", "chip scrollIntoView only on member tap, not on plain render (search/expand)",
    (appJs.match(/\.scrollIntoView\(\{/g) ?? []).length === 1
    && appJs.includes('if (scrollChip && page === "entries")')
    && (appJs.match(/render\(\{ scrollChip: true \}\)/g) ?? []).length === 1
    && appJs.includes("state.filter.member = ds.member; return render({ scrollChip: true });"));
  const idx = await get("/app");
  const idxBody = await idx.text();
  check("static", "index.html no-cache + ETag + viewport-fit + skeleton",
    idx.headers.get("cache-control") === "no-cache" && !!idx.headers.get("etag")
    && idxBody.includes("viewport-fit=cover") && idxBody.includes("sk-wrap"));
}

console.log(`\n${Object.entries(sections).map(([k, v]) => `${k} ${v.ok}/${v.ok + v.bad}`).join("　")}`);
if (skipped.length) console.log(`SKIPPED SECTIONS: ${skipped.join("; ")} — set SPLIT_BILL_QA_DIR or add the files under worker/test/fixtures/ to run them.`);
console.log(failed ? `FAILED: ${failed} check(s)` : `ALL ${pass} CHECKS PASSED${skipped.length ? " (with skipped sections above)" : ""}`);
if (skipped.length && !ALLOW_SKIP) console.log("FAIL: fixture/corpus sections were skipped. Add the files (see worker/test/fixtures/README.md) or set SPLIT_BILL_ALLOW_SKIP_FIXTURES=1 to allow a partial run.");
process.exit(failed || (skipped.length && !ALLOW_SKIP) ? 1 : 0);
