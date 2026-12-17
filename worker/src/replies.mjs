import { wrapList } from "./width.mjs";
// Reply builders. Money/text layouts come from design/flex-templates.mjs (read-only, imported as-is).
// Adapter notes: design's pickMembers (checkbox card) is NOT used — PM changed 選人 to typed commands, so pickCard()
// below renders names + two examples + a single 「全員均分」 button, reusing the design's colours/money().
import { money, expenseConfirmText, ledgerText, settlementText } from "../../design/flex-templates.mjs";
export { money, expenseConfirmText, ledgerText, settlementText };

export const text = (t) => ({ type: "text", text: t });

export const HELP = [
  "📖 分帳指令",
  "【記帳】",
  "拉麵 1500",
  "拉麵 1500 JPY",
  "晚餐 3000 小明付",
  "機場接送 3000 交通",
  "【選人】",
  "啤酒 600 不含 小美",
  "#12 只有 小明 小美",
  "【查看】",
  "看帳　結算　紀錄",
  "帳本列表　看帳 第2本",
  "【修改】",
  "改 #12 金額 1800",
  "刪 #12",
  "【其他】",
  "還款 小明 500（我還小明）",
  "還款 小明 小美 500（代登記）",
  "匯率 JPY 0.21",
  "改名 新名字",
  "加人 小華　移除 小華",
  "開帳 北海道 JPY",
  "結清　刪帳本",
].join("\n");

export const HELP_1ON1 = "我是群組分帳機器人。請把我邀進旅行或聚餐的群組，在群組輸入「開帳」開始。\n\n" + HELP;

export function confirmTemplate(msg, yesData, noData = "act=noop", yesLabel = "確定") {
  return { type: "template", altText: msg, template: { type: "confirm", text: msg.slice(0, 240), actions: [
    { type: "postback", label: yesLabel, data: yesData }, { type: "postback", label: "取消", data: noData } ] } };
}

// p: { no, item, names[], share, settleCur }
export function pickCard(p) {
  const t = (s, o = {}) => ({ type: "text", text: s, wrap: true, size: "sm", color: "#14171C", ...o });
  const a = p.names[0] ?? "小明", b = p.names[1] ?? "小美";
  // T-07 (R-SPL-03): plain text + one Quick Reply, no Flex. p.shareText is the U-R5 per-person line.
  return { type: "text", text: [`#${p.no} ${p.item}　要誰分？`, "目前全員均分", p.shareText ?? `每人 ${money(p.share, p.settleCur)}`,
    wrapList("成員：", p.names), "只要部分人分，直接打：", `#${p.no} 不含 ${a}`, `#${p.no} 只有 ${a} ${b}`].join("\n"),
    quickReply: { items: [{ type: "action", action: { type: "postback", label: "全員均分", data: `act=pickall&no=${p.no}&lid=${p.lid}` } }] } };
  return { type: "flex", altText: `#${p.no} ${p.item}：要誰分攤？打 #${p.no} 不含 ${a}`, contents: { type: "bubble", size: "mega",
    body: { type: "box", layout: "vertical", spacing: "sm", paddingAll: "16px", contents: [
      t(`#${p.no}　${p.item}`, { weight: "bold", size: "lg" }),
      t(`目前全員均分，每人約 ${money(p.share, p.settleCur)}`, { color: "#6B7280" }),
      { type: "separator", color: "#E5E7EB", margin: "lg" },
      t(wrapList("成員：", p.names), { margin: "lg" }),
      t("要改成部分人分攤，直接打：", { color: "#6B7280", margin: "lg" }),
      t(`#${p.no} 不含 ${a}`, { weight: "bold" }),
      t(`#${p.no} 只有 ${a} ${b}`, { weight: "bold" }),
    ] },
    footer: { type: "box", layout: "vertical", paddingAll: "12px", contents: [
      { type: "button", style: "secondary", height: "sm", action: { type: "postback", label: "全員均分", data: `act=pickall&no=${p.no}&lid=${p.lid}` } } ] } } };
}

export const taipeiTime = (iso) => new Date(Date.parse(iso) + 8 * 3600e3).toISOString().slice(5, 16).replace("T", " ").replace("-", "/");

// T-13: chat reply layouts follow 02 U-13～U-29. The design templates above stay untouched.
const bare = (minor, cur) => money(minor, cur).replace(/^[^\d−]*/, "");
export function expenseText(e, shareText, icon = "✅") {
  const foreign = e.cur !== e.settleCur;
  const amt = foreign ? `${money(e.amount, e.cur)}（約 ${money(e.twd, e.settleCur)}）` : money(e.twd, e.settleCur);
  const n = e.splitNames.length;
  const lines = [`${icon} #${e.no} ${e.item}`, amt, `${e.payer}付・${e.splitAll ? `全員 ${n} 人分` : `${n} 人分`}`];
  if (!e.splitAll) lines.push(wrapList("分攤：", e.splitNames));
  lines.push(shareText, `分類：${e.category}`);
  return { type: "text", text: lines.join("\n"),
    quickReply: { items: [["全員均分", `act=pickall&no=${e.no}&lid=${e.lid}`], ["選人分攤", `act=pick&no=${e.no}&lid=${e.lid}`], ["記錯了，取消", `act=undo&no=${e.no}&lid=${e.lid}`]]
      .map(([label, data]) => ({ type: "action", action: { type: "postback", label, data } })) } };
}
export function ledgerLines(b) {
  const num = (v) => bare(v, b.settleCur);
  const L = [`📒 ${b.name}`, `總花費 ${money(b.total, b.settleCur)}`, ""];
  if (b.nets) L.push(`每人淨額（${money(0, b.settleCur).replace(/[\d,.]+$/, "")}）`, ...b.nets.map((n) => `${n.name}　${n.net > 0 ? "+" : n.net < 0 ? "−" : ""}${num(Math.abs(n.net))}`));
  else L.push(`每人 已付／應分（${money(0, b.settleCur).replace(/[\d,.]+$/, "")}）`, ...b.people.map((p) => `${p.name}　${num(p.paid)}／${num(p.owe)}`));
  if (b.cats?.length) L.push("", "分類", ...b.cats.map((c) => `${c.category} ${money(c.amount, b.settleCur)}　${c.pct}%`));
  if (b.recent.length) L.push("", "最近 5 筆", ...b.recent.slice(0, 5).map((r) => r.item === "還款"
    ? `#${r.no} 還款 ${r.payer} ${money(r.amount, r.cur)}` : `#${r.no} ${r.item} ${money(r.amount, r.cur)}・${r.payer}`));
  return { type: "text", text: L.join("\n") };
}
export function settleLines(s) {
  if (!s.transfers.length) return { type: "text", text: `🎉 ${s.name} 全部結清\n可以打「結清」封存帳本` };
  const L = [`💸 ${s.name} 結算`, `要轉 ${s.transfers.length} 筆：`,
    ...s.transfers.map((t) => `${t.from} → ${t.to}　${money(t.amount, s.settleCur)}`), "",
    `每人淨額（${money(0, s.settleCur).replace(/[\d,.]+$/, "")}）`,
    ...s.nets.map((n) => `${n.name}　${n.net === 0 ? "已結清" : (n.net > 0 ? "+" : "−") + bare(Math.abs(n.net), s.settleCur)}`)];
  return { type: "text", text: L.join("\n") };
}
