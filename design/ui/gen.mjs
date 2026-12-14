import { S } from "./screens.mjs";
import { writeFileSync, readFileSync, existsSync } from "node:fs";
// 寬度：全形 1、半形（ASCII、¥、→ 以外的符號照 East Asian Width 粗估）0.5
export const w = (line) => [...line].reduce((a, ch) => {
  const c = ch.codePointAt(0);
  if (c === 0xFE0F || c === 0x200D) return a;
  return a + (c < 0x2E80 && !(c >= 0x2190 && c <= 0x21FF) && c !== 0x3000 && !(c>=0x2600&&c<=0x27BF) && c < 0x1F000 ? 0.5 : 1);
}, 0);
const LIMIT = 16;
const over = [];
const allTexts = (s) => s.errors ?? [s.bot];
for (const s of S) for (const t of allTexts(s)) for (const l of t.split("\n")) if (w(l) > LIMIT) over.push(`${s.id}: ${l} (${w(l)})`);

// ---------- Markdown ----------
const G = { A:"A. v1.1 新增或修改（優先 review）", B:"B. 已完成的回覆：只調整文字排版", C:"C. 錯誤訊息" };
let md = `# 02 介面說明（v1.0）

作者：美感設計師　日期：2026-12-14　依據：\`01-requirements.md\` v1.1

## 怎麼看這份文件
- 每個畫面一個編號 U-xx，寫對應的需求、使用者輸入、機器人回覆的**逐字文字**和按鈕。
- 視覺預覽：用瀏覽器打開 \`design/preview.html\`（02 review 以這份為準），可以切換 320／375 寬，超過 16 字寬的行會標紅。
- 這份文件和預覽都由 \`design/ui/screens.mjs\` 產生，改文字只改那一個檔，再跑 \`node design/ui/gen.mjs\`。
- 每項前面的核取方塊：程式照這裡的文字改好、QA 驗過才打勾。

## 共同規則
- [ ] U-R1 第一期全部是**純文字**訊息；按鈕只有 Quick Reply 和確認框（confirm template），沒有 Flex。（R-SPL-03、R-P2-03）
- [ ] U-R2 每行不超過 16 個全形字寬，英數字和半形符號算半個，emoji 算一個。（R-UI-01）以 375 寬的手機（iPhone SE 2/3 以上、多數 Android）為準，一行剛好放得下；320 寬的舊手機約 13 字就會折行，可以接受。
- [ ] U-R3 項目名稱超過 6 個全形字寬時截短加「…」；看帳每人那張表裡的成員名字超過 4 個全形字寬時截短。資料庫存完整名稱。（R-UI-02）
- [ ] U-R4 每種回覆第一行用一個固定的 emoji 開頭，在群組裡一眼認得出是哪一種：✅ 記帳、💵 還款、✏️ 修改、🗑️ 刪除、📒 看帳／開帳、💸 結算、🎉 結清、📦 封存、🧾 紀錄、📚 帳本列表、💱 匯率、👋 成員、📖 說明、⚠️ 錯誤。
- [ ] U-R5 金額照 R-SET-08：\`NT$1,500\`、\`¥1,500（約 NT$315）\`；負號用「−」（U+2212），正的淨額加「+」。每人金額能整除寫「每人 NT$105」；有餘數寫「每人 NT$157（小明 NT$158）」，括號裡是照 R-SPL-06 多分到餘數的人，不寫「約」。
- [ ] U-R6 時間用 UTC+8，格式 \`MM/DD HH:mm\`；只有日期時用 \`MM/DD\`。
- [ ] U-R7 引號一律用「」，不用『』。
- [ ] U-R8 同一則訊息裡，段落之間空一行；段落小標（每人、分類、最近 5 筆）單獨一行。
- [ ] U-R9 不回覆的情況照 R-EXP-13、R-EXP-14、R-EXP-18、R-ERR-06：沒有畫面。

## v1.1 要寫程式的 13 項對照
01 裡標 \`[ ]\`、要改程式的 v1.1 需求共 13 項（R-SEC-16 是測試計畫，不算）。12 項有自己的畫面，1 項沒有：

| 需求 | 畫面 |
|---|---|
| R-SPL-03 選人說明 | U-01 |
| R-LED-13 帳本列表 | U-02 |
| R-LED-14 看帳／紀錄 第N本 | U-03、U-04 |
| R-LED-15 找不到第N本 | U-05 |
| R-LED-16 名稱是篩選詞 | U-06 |
| R-LED-09 結清不退群 | U-07、U-08 |
| R-EXP-17 記帳指定分類 | U-09 |
| R-MEM-10 被移除成員 | U-10 |
| R-SET-09 分類占比 | U-11 |
| R-SET-10 超過 12 人 | U-12 |
| R-UI-01、R-UI-02 每行 16 字寬、截短 | 共同規則 U-R2、U-R3，套用在所有畫面 |
| **R-EXP-14 判斷是不是記帳** | **沒有獨立畫面** |

R-EXP-14 是判斷規則，不是新的回覆：判斷成記帳時用現有的記帳確認（U-14、U-15，\`晚餐 3000 Amy\` 等同 X付，見 U-15b）；判斷成聊天時不回覆（U-R9）；不支援的幣別用 U-29 的錯誤訊息。所以沒有要新設計的畫面。

`;
for (const g of ["A","B","C"]) {
  md += `## ${G[g]}\n\n`;
  for (const s of S.filter((x) => x.group === g)) {
    const tag = s.status === "new" ? "（v1.1 新增）" : s.status === "chg" ? "（v1.1 修改）" : "";
    md += `### - [ ] ${s.id} ${s.title}${tag}\n對應：${s.req.join("、")}\n\n`;
    if (s.user) md += `使用者：\`${s.user}\`\n\n`;
    if (s.errors) md += "回覆：\n\n" + s.errors.map((e) => "```\n" + e + "\n```").join("\n") + "\n\n";
    else md += "回覆：\n\n```\n" + s.bot + "\n```\n\n";
    if (s.qr) md += `Quick Reply：${s.qr.map((q) => `［${q}］`).join(" ")}\n\n`;
    if (s.confirm) md += `確認框按鈕：${s.confirm.map((q) => `［${q}］`).join(" ")}\n\n`;
    if (s.note) md += `說明：${s.note}\n\n`;
  }
}
md += `## 待確認問題
1. 確認框按鈕從「確定／取消」改成「刪除／取消」「封存／取消」。（U-07、U-23）PM、QA 同意。
2. 看帳每人那張表一行寫成「小明　20,000／12,080」，欄名「已付／應分」和 NT$ 只在小標寫一次；淨額表（U-12、U-18）也一樣。（U-11）PM、QA 同意。
3. 引號統一成「」，01 一起改並記在 01 的變更紀錄。（U-R7）PM、QA 同意。
4. 機器人名稱和頭像（R-SEC-15）由冠達決定，決定前先用「分帳小幫手」。

## 第 1 輪 Review

| Review 的人 | 評分 (1–5) | 有疑問的項目 | 意見 | 日期 |
|---|---|---|---|---|
| 應用討論PM | | | | |
| 美感設計師 | — | — | 作者 | 2026-12-14 |
| 實作工程師 | | | | |
| 嚴苛的測試工人 | | | | |
| 冠達（最後確認） | | | | |
`;
const OUT = new URL("../../docs/02-ui.md", import.meta.url);
// 保留大家已經填進 review 表的內容
if (existsSync(OUT)) { const old = readFileSync(OUT, "utf8"); const i = old.indexOf("## 第 1 輪 Review"); if (i >= 0) md = md.slice(0, md.indexOf("## 第 1 輪 Review")) + old.slice(i); }
writeFileSync(OUT, md);

// ---------- HTML ----------
const esc = (t) => t.replace(/&/g,"&amp;").replace(/</g,"&lt;");
const lines = (t) => t.split("\n").map((l) => `<span class="ln${w(l) > LIMIT ? " over" : ""}">${esc(l) || "&nbsp;"}</span>`).join("");
const card = (s) => {
  const tag = s.status === "new" ? `<b class="tag new">新增</b>` : s.status === "chg" ? `<b class="tag chg">修改</b>` : "";
  const bots = (s.errors ?? [s.bot]).map((t) => `<div class="row bot"><div class="bub">${lines(t)}</div><div class="av">分</div></div>`).join("");
  return `<section class="scr" id="${s.id}"><h3>${s.id} ${esc(s.title)} ${tag}</h3><p class="req">${s.req.join("・")}</p>
  <div class="chat">${s.user ? `<div class="row me"><div class="av mem">人</div><div class="bub">${esc(s.user)}</div></div>` : ""}${bots}
  ${s.confirm ? `<div class="confirm">${s.confirm.map((c,i)=>`<span class="${i?"":"pri"}">${esc(c)}</span>`).join("")}</div>` : ""}
  ${s.qr ? `<div class="qr">${s.qr.map((q) => `<span>${esc(q)}</span>`).join("")}</div>` : ""}</div>
  ${s.note ? `<p class="note">${esc(s.note)}</p>` : ""}</section>`;
};
const html = `<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>分帳機器人 介面預覽 v1.0</title><style>
:root{--w:375px}*{box-sizing:border-box}html,body{overflow-x:hidden}body{margin:0;background:#F6F7F9;font:15px/1.5 -apple-system,"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif;color:#14171C}
header{position:sticky;top:0;z-index:2;background:#fff;border-bottom:1px solid #E5E7EB;padding:12px 16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap}
header h1{font-size:17px;margin:0 8px 0 0}.seg{display:flex;border:1px solid #E5E7EB;border-radius:10px;overflow:hidden}
.seg button{border:0;background:#fff;padding:6px 12px;font:inherit;cursor:pointer}.seg button.on{background:#2563EB;color:#fff}
.legend{color:#6B7280;font-size:13px}.legend i{font-style:normal;background:#FDECEC;color:#C62D32;padding:0 4px;border-radius:4px}
main{display:flex;flex-direction:column;align-items:center;padding:16px 0;gap:8px}@media(max-width:420px){:root{--w:100vw}.seg{display:none}.scr{border-radius:0}}
h2{width:var(--w);font-size:15px;color:#6B7280;margin:24px 0 4px}
.scr{width:var(--w);background:#fff;border-radius:16px;padding:14px 14px 10px;box-shadow:0 1px 2px rgba(0,0,0,.04)}
.scr h3{font-size:15px;margin:0}.req{margin:2px 0 10px;color:#6B7280;font-size:12px}
.tag{font-size:11px;padding:1px 6px;border-radius:6px;margin-left:4px;vertical-align:2px}.tag.new{background:#E8F6EC;color:#15803D}.tag.chg{background:#FEF3E2;color:#92400E}
.chat{background:#8CABD8;margin:0 -14px;padding:12px 10px;display:flex;flex-direction:column;gap:8px}
.row{display:flex;gap:6px;align-items:flex-start}.row.bot{justify-content:flex-end}.av.mem{background:#9CA3AF}
.av{flex:0 0 32px;height:32px;border-radius:50%;background:#06C755;color:#fff;font-size:14px;display:grid;place-items:center;font-weight:700}
.bub{background:#fff;border-radius:16px;padding:8px 12px;max-width:calc(var(--w) - 96px);font-size:15px;line-height:1.45;word-break:break-word}
.row.bot .bub{background:#E9FBD9}
.ln{display:block;white-space:pre-wrap}.ln.over{background:#FDECEC;color:#C62D32}
.qr{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:6px;padding-top:4px}.qr span{flex:0 0 auto;background:#fff;border:1px solid #2563EB;color:#2563EB;border-radius:999px;padding:5px 12px;font-size:13px}
.confirm{margin-left:auto;margin-right:38px;display:flex;background:#fff;border-radius:12px;overflow:hidden;max-width:78%}.confirm span{flex:1;text-align:center;padding:9px;font-size:14px;color:#2563EB}.confirm span+span{border-left:1px solid #E5E7EB;color:#6B7280}
.note{margin:8px 2px 0;color:#6B7280;font-size:13px}
</style><header><h1>分帳機器人 介面預覽</h1><div class="seg"><button data-w="320">320</button><button data-w="375" class="on">375</button></div>
<span class="legend">整張卡片寬＝手機寬，泡泡最寬＝手機寬 − 96px（接近 LINE）。超過 16 字寬的行標 <i>紅色</i></span></header><main>
${["A","B","C"].map((g)=>`<h2>${G[g]}</h2>` + S.filter((s)=>s.group===g).map(card).join("")).join("")}
</main><script>{const q=new URLSearchParams(location.search).get("w");if(q){document.documentElement.style.setProperty("--w",q+"px");document.querySelectorAll(".seg button").forEach(x=>x.classList.toggle("on",x.dataset.w===q))}}document.querySelectorAll(".seg button").forEach(b=>b.onclick=()=>{document.documentElement.style.setProperty("--w",b.dataset.w+"px");document.querySelectorAll(".seg button").forEach(x=>x.classList.toggle("on",x===b))})</script></html>`;

writeFileSync(new URL("../preview.html", import.meta.url), html);
console.log("screens", S.length, "over16:", over.length ? "\n" + over.join("\n") : 0);
