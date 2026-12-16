import { wrapList } from "./width.mjs";
// Reply builders. Money/text layouts come from design/flex-templates.mjs (read-only, imported as-is).
// Adapter notes: design's pickMembers (checkbox card) is NOT used — PM changed 選人 to typed commands, so pickCard()
// below renders names + two examples + a single 「全員均分」 button, reusing the design's colours/money().
import { money, expenseConfirmText, ledgerText, settlementText } from "../../design/flex-templates.mjs";
export { money, expenseConfirmText, ledgerText, settlementText };

export const text = (t) => ({ type: "text", text: t });

export const HELP = [
  "📖 分帳指令",
  "記帳：拉麵 1500　／　拉麵 1500 JPY　／　晚餐 3000 小明付",
  "選人：啤酒 600 不含 小美　／　#12 只有 小明 小美",
  "看帳　結算　紀錄 [支出|還款|成員]",
  "還款 小明 500　　匯率 JPY 0.21",
  "改 #12 金額 1800（可改 金額／幣別／項目／分類／付款）",
  "刪 #12　　改名 新名字　　加人 小華　　移除 小華",
  "開帳 北海道 [JPY]　　結清（封存）",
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
    quickReply: { items: [{ type: "action", action: { type: "postback", label: "全員均分", data: `act=pickall&no=${p.no}` } }] } };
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
      { type: "button", style: "secondary", height: "sm", action: { type: "postback", label: "全員均分", data: `act=pickall&no=${p.no}` } } ] } } };
}

export const taipeiTime = (iso) => new Date(Date.parse(iso) + 8 * 3600e3).toISOString().slice(5, 16).replace("T", " ");
