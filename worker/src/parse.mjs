// Text -> command. Returns null (plain chat: stay silent), or {type:'error', msg}, or a command object.
import { CURRENCIES } from "./money.mjs";

const EXACT = { 看帳: "ledger", 結算: "settle", 說明: "help", 結清: "close", 帳本列表: "books" };
const COMMAND_WORDS = new Set(["刪帳本", "開帳", "看帳", "結算", "還款", "刪", "改", "紀錄", "匯率", "說明", "結清", "改名", "加人", "移除", "帳本列表"]);
// Chat that has the "word number" shape but is obviously not an expense.
const STOP_PREFIX = /^(我等|等等|等|到了|明天|今天|昨天|後天|還要|還有|哈|好|第)/;
const STOP_SUFFIX = /(號|樓|房間|房號|電話|座位|集合|訂位)$/;
const bad = (msg) => ({ type: "error", msg });
const clean = (n) => n.replace(/^@/, "");

export const parsePostback = (data) => {
  const p = new URLSearchParams(data ?? "");
  const act = p.get("act");
  if (!act) return null;
  return { type: "postback", act, no: p.has("no") ? Number(p.get("no")) : null, lid: p.has("lid") ? Number(p.get("lid")) : null };
};

// 'num' | 'zero' (looks like a record with amount 0 -> error) | 'ignore'
function classifyAmount(t) {
  if (/^\+/.test(t)) return "ignore";                         // "好 +1"
  if (/^-\d+(\.\d+)?$/.test(t)) return "bad";                 // "-5"
  if (/^\d[\d,]*(\.\d+)?(元|塊)?$/.test(t)) {
    const d = t.replace(/,/g, "").replace(/(元|塊)$/, "");
    if (/^0\d+$/.test(d)) return "ignore";                    // 0830, phone numbers
    if (/^0+(\.0+)?$/.test(d)) return "zero";                 // "0"
    if (BigInt(d.split(".")[0]) > BigInt(Number.MAX_SAFE_INTEGER)) return "huge";   // beyond safe-integer range -> 「金額太大」
    return "num";
  }
  return "ignore";
}

// mention: LINE message.mention (spans of @mentions are ignored when deciding "lowercase English = chat")
const CHAT_WORDS = new Set(["lol", "lmao", "ok", "okay", "kk", "haha", "xd", "thx", "thanks", "yes", "no", "hi", "hello", "bye", "+1", "-1", "哈", "哈哈", "哈哈哈", "笑死", "好", "好的", "收到", "讚", "推"]);
const CATS = new Set(["餐飲", "住宿", "交通", "門票活動", "購物", "其他"]);

// memberNames: display names of this ledger (any status). Needed to tell a payer name from chat after the amount.
export function parse(raw, mention, memberNames = []) {
  let src = String(raw ?? "");
  for (const m of [...(mention?.mentionees ?? [])].sort((a, b) => b.index - a.index)) src = src.slice(0, m.index) + " " + src.slice(m.index + m.length);
  const t = src.normalize("NFKC").trim().replace(/\s+/g, " ");
  if (!t) return null;
  const tok = t.split(" ");
  const head = tok[0];
  if (tok.length === 1 && EXACT[head]) return { type: EXACT[head] };
  if (tok.length === 1 && head === "刪帳本") return { type: "deleteLedger" };

  if (head === "開帳") {
    let rest = tok.slice(1), cur = null;
    const last = rest[rest.length - 1];
    if (last && /^[A-Za-z]{3}$/.test(last) && CURRENCIES[last.toUpperCase()] !== undefined) { cur = last.toUpperCase(); rest = rest.slice(0, -1); }
    return { type: "open", name: rest.join(" "), cur };
  }
  const bk = /^第(\d+)本$/.exec(tok[1] ?? "");
  if (head === "看帳" && tok.length === 2 && bk) return { type: "ledger", book: Number(bk[1]) };
  if (head === "紀錄" && bk && (tok.length === 2 || tok.length === 3)) {
    const f = { 支出: "expense", 還款: "settlement", 成員: "member" }[tok[2]];
    if (tok[2] && !f) return null;
    return { type: "log", book: Number(bk[1]), filter: f ?? null };
  }
  if (head === "紀錄" && tok.length <= 2) {
    const f = { 支出: "expense", 還款: "settlement", 成員: "member" }[tok[1]];
    if (tok[1] && !f) return null;
    return { type: "log", filter: f ?? null };
  }
  if (head === "匯率") {
    if (tok.length === 1) return { type: "rates" };
    if (tok.length === 3) return { type: "rate", cur: tok[1].toUpperCase(), rate: tok[2] };
    return bad("格式：匯率 JPY 0.21");
  }
  if (head === "還款") {
    // 還款 對象 金額 = 我還對象；還款 付款人 收款人 金額 = 代別人登記
    const amt = (x) => /^-?[\d,]+(\.\d+)?(元|塊)?$/.test(x);
    if (tok.length === 3 && amt(tok[2])) return { type: "repay", to: clean(tok[1]), amount: tok[2] };
    if (tok.length === 4 && amt(tok[3])) return { type: "repay", from: clean(tok[1]), to: clean(tok[2]), amount: tok[3] };
    return bad("格式：還款 對象 金額（我還對象），例如 還款 小明 500\n代別人登記：還款 付款人 收款人 金額，例如 還款 小明 小美 500");
  }
  if (head === "刪") {
    const m = /^#(\d+)$/.exec(tok[1] ?? "");
    return m && tok.length === 2 ? { type: "delete", no: Number(m[1]) } : null;
  }
  if (head === "改") {
    const m = /^#(\d+)$/.exec(tok[1] ?? "");
    if (!m) return null;
    const pairs = tok.slice(2);
    if (!pairs.length || pairs.length % 2) return bad("格式：改 #12 金額 1800（可改：金額、幣別、項目、分類、付款）");
    const changes = {};
    const keys = { 金額: "amount", 幣別: "cur", 項目: "item", 分類: "category", 付款: "payer" };
    for (let i = 0; i < pairs.length; i += 2) {
      const k = keys[pairs[i]];
      if (!k) return bad("可改的欄位：金額、幣別、項目、分類、付款");
      changes[k] = pairs[i + 1];
    }
    return { type: "edit", no: Number(m[1]), changes };
  }
  const sp = /^#(\d+)$/.exec(head);
  if (sp && (tok[1] === "不含" || tok[1] === "只有")) {
    const names = tok.slice(2).map(clean);
    if (!names.length) return bad("格式：#12 不含 小明　或　#12 只有 小明 小美");
    return { type: "split", no: Number(sp[1]), mode: tok[1] === "不含" ? "exclude" : "only", names };
  }
  if (head === "改名" && (tok.length === 2 || tok.length === 3)) return tok.length === 2 ? { type: "rename", to: tok[1] } : { type: "rename", from: tok[1], to: tok[2] };
  if (head === "加人" && tok.length === 2) return { type: "addMember", name: tok[1] };
  if (head === "移除" && tok.length === 2) return { type: "removeMember", name: clean(tok[1]) };

  // expense: 項目 金額 [幣別] [@某人 | X付] [不含|只有 名字...]
  // Anything that doesn't clearly look like a record is chat -> silent (we'd rather miss a record than reply to chat).
  if (tok.length < 2 || COMMAND_WORDS.has(head) || head.startsWith("#") || head.startsWith("@")) return null;
  if (STOP_PREFIX.test(head) || STOP_SUFFIX.test(head)) return null;
  const kind = classifyAmount(tok[1]);
  if (kind === "ignore") return null;
  if (kind === "zero") return bad("金額要大於 0");
  if (kind === "huge") return bad("金額太大");
  if (/^-/.test(tok[1])) return bad("金額要大於 0");
  if (CHAT_WORDS.has(head.toLowerCase())) return null;
  const member = (x) => memberNames.find((n) => n.toLowerCase() === x.replace(/^@/, "").toLowerCase());
  const cmd = { type: "expense", item: head, amount: tok[1], cur: null, curBad: null, payer: null, payerMention: null, mode: null, names: [], badNames: [], category: null };
  for (let i = 2; i < tok.length; i++) {
    let x = tok[i];
    if (x === "不含" || x === "只有") {
      cmd.mode = x === "不含" ? "exclude" : "only";
      cmd.names = tok.slice(i + 1).map((n) => member(n) ?? n.replace(/^@/, ""));
      // no names / wrong names: reported by the service (which knows the members)
      break;
    }
    // order: supported currency, unsupported UPPERCASE code (unless it is a member name), @name, X付, member name, category
    if (/^[A-Za-z]{3}$/.test(x) && !cmd.cur && !cmd.curBad && CURRENCIES[x.toUpperCase()] !== undefined) cmd.cur = x.toUpperCase();
    else if (/^[A-Z]{3}$/.test(x) && !cmd.cur && !cmd.curBad && !member(x)) cmd.curBad = x;
    else if (x.startsWith("@") && x.length >= 2 && !cmd.payer) { cmd.payer = member(x) ?? x.slice(1); cmd.payerMention = x; }
    else if (x.length >= 2 && x.endsWith("付") && !cmd.payer) cmd.payer = member(x.slice(0, -1)) ?? x.slice(0, -1);
    else if (!cmd.payer && member(x)) cmd.payer = member(x);
    else if (!cmd.category && CATS.has(x)) cmd.category = x;
    else return null; // not an expense, just chat ("等 5 分鐘")
  }
  return cmd;
}

export const guessCategory = (item) => {
  if (/飯店|民宿|旅館|住宿|訂房|房費|旅社/.test(item)) return "住宿";
  if (/門票|入場|樂園|體驗|展覽|票券|活動/.test(item)) return "門票活動";
  if (/車|機票|高鐵|電車|計程|油|停車|捷運|巴士|船|交通|過路|新幹線|票/.test(item)) return "交通";
  if (/買|伴手禮|藥妝|購物|紀念品|禮|衣/.test(item)) return "購物";
  if (/餐|吃|飯|麵|酒|咖啡|飲|茶|宵夜|早|午|晚|燒|鍋|壽司|拉|肉|冰|甜|小吃/.test(item)) return "餐飲";
  return "其他";
};
