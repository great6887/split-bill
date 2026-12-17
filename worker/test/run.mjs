// node test/run.mjs  — fixtures (M1..M19), chat corpus, dedupe, signature, misc.
// QA fixtures are not in this repo. Put fixtures_money.json + chat_corpus.tsv in
// worker/test/fixtures/, or point SPLIT_BILL_QA_DIR at the folder holding them.
// Missing files skip only those two sections (loudly); everything else still runs.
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
    else if (op.op === "delete") { await sim.chat(lead, `刪 #${op.no}`); last = await sim.press(lead, `act=delyes&no=${op.no}`); }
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
      const no = [...live][rnd(live.size)]; await sim.chat(who, `刪 #${no}`); await sim.press(who, `act=delyes&no=${no}`); live.delete(no);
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
  await sim.chat("小美", "刪 #1"); await sim.press("小美", "act=delyes&no=1");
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
  const ev5 = sim.postback("小明", "act=undo&no=1");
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
  const pk = await sim.press("小美", "act=pick&no=1"), pj = JSON.stringify(pk.msgs[0]);
  check("behaviour", "pick card: names + 2 typed examples + only 全員均分 button", pk.msgs[0].type === "text" && (pk.msgs[0].quickReply?.items ?? []).length === 1 && /小明/.test(pj) && /#1 不含/.test(pj) && /#1 只有/.test(pj) && (pj.match(/"type":"button"/g) ?? []).length === 0 && !/act=toggle/.test(pj));
  await sim.chat("小明", "匯率 JPY 0.21"); const jp = await sim.chat("小明", "拉麵 1250 JPY");
  check("behaviour", "foreign display ¥1,250（約 NT$263）", /¥1,250（約 NT\$263）/.test(textOf(jp)));
  const und = await sim.press("小美", "act=undo&no=2");
  check("behaviour", "cancel = soft delete + audit", /已取消 #2/.test(textOf(und)) && sim.q("SELECT deleted FROM expenses WHERE seq=2")[0].deleted === 1 && sim.q("SELECT COUNT(*) c FROM audit_log WHERE action='expense.cancel'")[0].c === 1);
  const dc = await sim.chat("小明", "刪 #1"); check("behaviour", "刪 asks confirm first (no write)", dc.msgs[0].type === "template" && sim.q("SELECT deleted FROM expenses WHERE seq=1")[0].deleted === 0);
  await sim.chat("小明", "加人 阿嬤"); await sim.chat("小明", "拉麵 90 阿嬤付 不含 小美");
  check("behaviour", "manual member + proxy payer + 不含", sim.q("SELECT payer_id, participants FROM expenses WHERE seq=3")[0].participants === "[1,3]" && sim.q("SELECT payer_id p FROM expenses WHERE seq=3")[0].p === 3);
  const lg = textOf(await sim.chat("小明", "紀錄 成員")); check("behaviour", "紀錄 filter 成員", /成員加入/.test(lg) && !/新增支出/.test(lg));
  let threw = false; try { sim.env.DB.raw.exec("UPDATE audit_log SET actor='x'"); } catch { threw = true; }
  let threw2 = false; try { sim.env.DB.raw.exec("DELETE FROM audit_log"); } catch { threw2 = true; }
  check("behaviour", "audit_log append-only (UPDATE/DELETE blocked)", threw && threw2);
  const cl = await sim.chat("小明", "結清"); const ar = await sim.press("小明", "act=archiveyes");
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
  check("seg2", "repay gets shared #3 and cancel button", /#3 /.test(textOf(rp)) && JSON.stringify(rp.msgs).includes("act=undo&no=3"), textOf(rp));
  const ed = await sim.chat("小明", "改 #3 金額 200");
  check("seg2", "改 repayment amount", /200/.test(textOf(ed)) && sim.q("SELECT amount FROM settlements WHERE seq=3")[0].amount === 200 && sim.q("SELECT COUNT(*) c FROM audit_log WHERE action='settlement.edit'")[0].c === 1, textOf(ed));
  const ed2 = await sim.chat("小明", "改 #3 項目 午餐");
  check("seg2", "改 repayment other field -> clear error", /只能改金額/.test(textOf(ed2)), textOf(ed2));
  const lv = textOf(await sim.chat("小明", "看帳")), sv = textOf(await sim.chat("小明", "結算"));
  check("seg2", "看帳 and 結算 show repayment with #N", /#3 還款/.test(lv) && /#3 小美 → 小明/.test(sv), lv + "\n---\n" + sv);
  const un = await sim.press("小美", "act=undo&no=3");
  check("seg2", "cancel button on repayment soft-deletes it", sim.q("SELECT deleted FROM settlements WHERE seq=3")[0].deleted === 1 && /已取消 #3 還款/.test(textOf(un)), textOf(un));
  // ledger delete: duplicate postback / redelivery
  const ask = await sim.chat("小明", "刪帳本");
  check("seg2", "刪帳本 asks confirm", ask.msgs[0]?.type === "template" && sim.q("SELECT status FROM ledgers")[0].status === "active");
  const pb = sim.postback("小明", "act=ledgerdelyes");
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
    await sim.chat("小明", "刪帳本"); await sim.press("小明", "act=ledgerdelyes");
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
  await sim.chat("小美", "刪帳本"); await sim.press("小美", "act=ledgerdelyes");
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
  await sim.chat("小明", "刪帳本"); await sim.press("小明", "act=ledgerdelyes");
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
  await sim.chat("小明", "刪帳本"); await sim.press("小明", "act=ledgerdelyes");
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

console.log(`\n${Object.entries(sections).map(([k, v]) => `${k} ${v.ok}/${v.ok + v.bad}`).join("　")}`);
if (skipped.length) console.log(`SKIPPED SECTIONS: ${skipped.join("; ")} — set SPLIT_BILL_QA_DIR or add the files under worker/test/fixtures/ to run them.`);
console.log(failed ? `FAILED: ${failed} check(s)` : `ALL ${pass} CHECKS PASSED${skipped.length ? " (with skipped sections above)" : ""}`);
process.exit(failed ? 1 : 0);
