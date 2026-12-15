// 由 f-app.html 產生 f-themes.html：同一套畫面，四種風格（候選 1–4）
// 候選 2–4 依 ui-ux-pro-max 對「Expense Splitter / Bill Split」的建議：Flat + Vibrant Block、Minimalism & Swiss、Dark Mode (OLED)
import { readFileSync, writeFileSync } from "node:fs";
let h = readFileSync(new URL("f-app.html", import.meta.url), "utf8");
const K = { C08B5C: 1, "5B7B6A": 2, A3B5A6: 3, D9C3A5: 4, B8B2A7: 5, CFC9BE: 6 };
const kv = s => s.replace(/#([0-9A-F]{6})/g, (m, x) => K[x] ? `var(--k${K[x]})` : m);
h = h.replace(/conic-gradient\(([^)]*)\)/g, (m, g) => `conic-gradient(${kv(g)})`)
     .replace(/<li><i style="background:(#[0-9A-F]{6})">/g, (m, c) => `<li><i style="background:${kv(c)}">`);
const tok = o => Object.entries(o).map(([k, v]) => `--${k}:${v}`).join(";");
const T = {
  2: { // 清爽瑞士：Minimalism & Swiss
    L: { bg: "#F8FAFC", card: "#FFFFFF", tx: "#0F172A", mt: "#475569", ln: "#E2E8F0", pri: "#047857", pos: "#047857", neg: "#DC2626", chip: "#F1F5F9", sel: "#ECFDF5", hero: "#0F172A", herotx: "#F8FAFC", acc: "#0284C7", k1: "#F59E0B", k2: "#047857", k3: "#0EA5E9", k4: "#8B5CF6", k5: "#94A3B8", k6: "#CBD5E1" },
    D: { bg: "#0B1120", card: "#111827", tx: "#F1F5F9", mt: "#94A3B8", ln: "#1F2937", pri: "#34D399", pos: "#34D399", neg: "#F87171", chip: "#1E293B", sel: "#064E3B", hero: "#1E293B", herotx: "#F1F5F9", acc: "#38BDF8", k1: "#FBBF24", k2: "#34D399", k3: "#38BDF8", k4: "#A78BFA", k5: "#64748B", k6: "#334155" },
    X: `body{font-family:Inter,-apple-system,"PingFang TC","Noto Sans TC",system-ui,sans-serif}.card,.tile,.todo{border-radius:12px!important;box-shadow:none!important;border:1px solid var(--ln)}.hero2{border:0}.big{font-weight:700;letter-spacing:-.03em}.tt{font-weight:700;letter-spacing:-.02em}.cta,.fab2,.db button,.chips span,.mini{border-radius:10px!important}.fab2{box-shadow:none!important}.sheet2{border-radius:16px 16px 0 0!important}.dlg{border-radius:14px!important}.sec{text-transform:none;letter-spacing:.02em;font-size:13px}`
  },
  3: { // 活力色塊：Flat + Vibrant Block
    L: { bg: "#FFFFFF", card: "#F4F4F5", tx: "#18181B", mt: "#52525B", ln: "#E4E4E7", pri: "#18181B", pos: "#047857", neg: "#DC2626", chip: "#F4F4F5", sel: "#D1FAE5", hero: "#10B981", herotx: "#052E16", acc: "#F59E0B", k1: "#F59E0B", k2: "#10B981", k3: "#3B82F6", k4: "#EC4899", k5: "#8B5CF6", k6: "#A1A1AA" },
    D: { bg: "#09090B", card: "#18181B", tx: "#FAFAFA", mt: "#A1A1AA", ln: "#27272A", pri: "#FAFAFA", pos: "#34D399", neg: "#F87171", chip: "#27272A", sel: "#064E3B", hero: "#10B981", herotx: "#052E16", acc: "#FBBF24", k1: "#FBBF24", k2: "#10B981", k3: "#60A5FA", k4: "#F472B6", k5: "#A78BFA", k6: "#52525B" },
    X: `body{font-family:Nunito,"Varela Round",-apple-system,"PingFang TC","Noto Sans TC",system-ui,sans-serif}.card,.tile,.todo{border-radius:28px!important;box-shadow:none!important}.big,.tile b.num{font-weight:800;letter-spacing:-.02em}.tt{font-weight:800}.fab2{box-shadow:none!important}html[data-th="3"]:not(.dark) .grid .tile:not(.hero2):not(.wide):nth-of-type(2){background:#FEF3C7}html[data-th="3"]:not(.dark) .grid .tile:not(.hero2):not(.wide):nth-of-type(3){background:#DBEAFE}@media(prefers-color-scheme:dark){html[data-th="3"]:not(.light) .grid .tile:not(.hero2):not(.wide):nth-of-type(n){background:var(--card)}}`
  },
  4: { // 深色 OLED
    L: null,
    D: { bg: "#000000", card: "#121212", tx: "#F5F5F5", mt: "#A3A3A3", ln: "#262626", pri: "#34D399", pos: "#34D399", neg: "#F87171", chip: "#1F1F1F", sel: "#052E1F", hero: "#0B2A1F", herotx: "#ECFDF5", acc: "#FBBF24", k1: "#FBBF24", k2: "#34D399", k3: "#60A5FA", k4: "#F472B6", k5: "#A78BFA", k6: "#525252" },
    X: `html[data-th="4"]{color-scheme:dark}.card,.tile,.todo{border-radius:20px!important;box-shadow:none!important;border:1px solid #1F1F1F}.hero2{border:1px solid #14532D}.big{font-weight:700}.fab2{box-shadow:0 0 0 1px #34D39955!important}.ban.warn{background:#3A3322!important;color:#E8D3A0!important}`
  }
};
let css = `.hero2.neg2,.card.neg2,.tile.neg2{border:1.5px solid var(--neg)!important}:root{--k1:#C08B5C;--k2:#5B7B6A;--k3:#A3B5A6;--k4:#D9C3A5;--k5:#B8B2A7;--k6:#CFC9BE}`;
for (const [n, t] of Object.entries(T)) {
  const s = `html[data-th="${n}"]`, L = t.L || t.D;
  css += `${s}:not(.dark){${tok(L)}}${s}.dark{${tok(t.D)}}@media(prefers-color-scheme:dark){${s}:not(.light):not(.dark){${tok(t.D)}}}`;
  css += t.X.replace(/(^|\})\s*([^@{}][^{}]*)\{/g, (m, b, sel) => sel.startsWith("html[") ? m : `${b}${sel.split(",").map(x => `${s} ${x.trim()}`).join(",")}{`);
}
const sel = `<label>風格</label><select id="th" onchange="th(this.value)"><option value="1">候選 1・北歐暖灰</option><option value="2">候選 2・清爽瑞士</option><option value="3">候選 3・活力色塊</option><option value="4">候選 4・深色 OLED</option></select></div><div class="bar0">`;
h = h.replace("</style>", css + "</style>")
     .replace('<div class="bar0"><label>示範畫面</label>', `<div class="bar0">${sel}<label>示範畫面</label>`)
     .replace("<script>", `<script>function th(n){const r=document.documentElement;if(n==='4'){if(!r.classList.contains('dark'))r.dataset.f=1;r.classList.remove('light');r.classList.add('dark')}else if(r.dataset.f){r.classList.remove('dark');delete r.dataset.f}r.dataset.th=n;document.getElementById('th').value=n}`)
     .replace("</script></body>", `;th(q.get('th')||'1')</script></body>`)
     .replace(/<title>[^<]*<\/title>/, "<title>分帳 網頁 候選風格 1–4</title>");
writeFileSync(new URL("f-themes.html", import.meta.url), h);
console.log("ok", h.length);
// 每個候選各出一份獨立檔：固定風格、拿掉風格選單
import { mkdirSync } from "node:fs";
for (const n of ["2", "3", "4"]) {
  const d = new URL(`candidate-${n}/`, import.meta.url); mkdirSync(d, { recursive: true });
  const s = h.replace(/<label>風格<\/label><select id="th"[\s\S]*?<\/select><\/div><div class="bar0">/, "")
             .replace("function th(n){", "function th(n){n='" + n + "';")
             .replace("document.getElementById('th').value=n", "0")
             .replace(/<title>[^<]*<\/title>/, `<title>分帳 網頁 候選 ${n}</title>`);
  writeFileSync(new URL("f-app.html", d), s);
}
