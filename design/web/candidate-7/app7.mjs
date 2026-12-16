// 候選 5：版型與風格都依 ui-ux-pro-max 建議重做（Expense Splitter / Bill Split）
// 風格：Flat Design + Vibrant & Block-based（主）＋ Minimalism & Swiss（次）＋ Micro-interactions
// 版型規則：Balance focused、每頁一個主要按鈕、底部導覽 ≤5 且有文字、主次導覽分開、數字等寬、新增頁漸進展開、無陰影、150ms 轉場、觸控 ≥44px
// 圖表：5 類且有 <5% 的小類 → skill 不建議圓餅，改用 100% 堆疊色塊條＋直接標示
import { readFileSync, writeFileSync } from "node:fs";
const src0 = readFileSync(new URL("../app.mjs", import.meta.url), "utf8");
const IC = eval("(" + src0.match(/const IC=(\{[\s\S]*?\});\nconst I=/)[1] + ")");
IC.chev = '<path d="M9 6l6 6-6 6"/>';IC.chd = '<path d="M6 9l6 6 6-6"/>';
const LG = eval(src0.match(/const LG=(\[[\s\S]*?\]\]\]\]);/)[1]);
const I = (k, z = 20) => `<svg class="ico" width="${z}" height="${z}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k]}</svg>`;
const f = n => n.toLocaleString("en-US");
const AV = { 小明: "a1", 小美: "a2", 阿華: "a3", Amy: "a4" };
const av = (n, s = 32) => `<span class="av ${AV[n]}" style="width:${s}px;height:${s}px;font-size:${Math.round(s * .44)}px" aria-hidden="true">${n[0]}</span>`;
const CK = { 住宿: 1, 交通: 2, 餐飲: 3, 門票活動: 4, 購物: 5, 其他: 6 };
const E = [["晚餐 燒肉","小明",3000,"餐飲","12/14","21:05"],["計程車","阿華",600,"交通","12/14","20:30"],["拉麵","小明",900,"餐飲","12/13","13:10","JPY 4,500"],["藥妝","小美",2400,"購物","12/13","16:40"],["民宿 1 晚","Amy",6000,"住宿","12/13","10:00"],["海鮮丼","小美",6300,"餐飲","12/12","19:20"],["咖啡","Amy",900,"餐飲","12/12","15:00"],["旭山動物園","小美",3600,"門票活動","12/12","10:30"],["JR 周遊券","阿華",9300,"交通","12/11","09:40"],["機場接送","Amy",3000,"交通","12/11","08:30"],["飯店 2 晚","小明",18000,"住宿","12/11","08:00"]];
const TOT = E.reduce((a, e) => a + e[2], 0), M = ["小明","小美","阿華","Amy"], SH = TOT / 4;
const paid = n => E.filter(e => e[1] === n).reduce((a, e) => a + e[2], 0);
const NET = M.map(n => [n, paid(n) - SH]);
const catAmt = Object.keys(CK).map(k => [k, E.filter(e => e[3] === k).reduce((a, e) => a + e[2], 0)]).filter(x => x[1]);
const pct = (() => { const r = catAmt.map(([k, a]) => { const x = a * 100 / TOT; return [k, Math.floor(x), x - Math.floor(x), a] }); let left = 100 - r.reduce((s, x) => s + x[1], 0); [...r].sort((a, b) => b[2] - a[2]).slice(0, left).forEach(x => x[1]++); return r.sort((a, b) => b[3] - a[3]) })();
const cat = (k, z = 40) => `<span class="ct k${CK[k]}" style="width:${z}px;height:${z}px">${I(k, z >= 40 ? 24 : 16)}</span>`;
const top = (t = "北海道之旅", right = "") => `<header class="top"><button class="book" onclick="go('books')" aria-label="切換帳本">${I("book",20)}<b>${t}</b><span class="dn">${I("chd",16)}</span></button>${right}</header>`;
const tabs = on => `<nav class="tb" aria-label="主要頁面">${[["總覽","home","eye"],["明細","list","rec"],["","add","plus"],["結算","settle","cash"],["紀錄","log","clock"]].map(([t, k, ic]) => k === "add" ? `<button class="tadd" onclick="go('add')" aria-label="記一筆">${I("plus",24)}</button>` : `<button class="${k === on ? "on" : ""}" onclick="go('${k}')" ${k === on ? 'aria-current="page"' : ""}>${I(ic,24)}<span>${t}</span></button>`).join("")}</nav>`;
const row = e => `<button class="it" onclick="go('edit')">${cat(e[3])}<span class="t"><b>${e[0]}</b><small>${av(e[1],16)}${e[1]} 付・${e[5]}${e[6] ? `・<em>${e[6]}</em>` : ""}</small></span><span class="amt num">${f(e[2])}</span></button>`;
const note = t => `<p class="note">${t}</p>`;
const S = {};

// ── 總覽：以「我的餘額」為主角（Balance focused）
const W = [
  { c: "rcv", lab: "小明，大家要還你", amt: 8400, sub: "你付了 21,900・你的份 13,500", cta: "看誰還沒還", go: "settle", prog: [1200, 8400], n: "小明" },
  { c: "pay", lab: "小美，你要還小明", amt: 1200, sub: "你付了 12,300・你的份 13,500", cta: "去轉帳給小明", go: "settle", n: "小美" },
  { c: "done", lab: "小美，你已經結清了", amt: 0, sub: "你付了 13,500・你的份 13,500", cta: "", n: "小美" }];
const bal = (w, i) => `<section class="bal ${w.c}" id="w${i}" ${i ? 'hidden' : ''}><div class="bh">${av(w.n,28)}<span>${w.lab}</span></div><div class="big num">${w.c === "pay" ? "−" : ""}${f(w.amt)}<small>NT$</small></div><p class="bs">${w.sub}</p>${w.prog ? `<div class="pg" role="img" aria-label="已收回 ${f(w.prog[0])}，共 ${f(w.prog[1])}"><i style="width:${w.prog[0] * 100 / w.prog[1]}%"></i></div><p class="bs">已收回 ${f(w.prog[0])}・還差 ${f(w.prog[1] - w.prog[0])}</p>` : ""}${w.cta ? `<button class="cta" onclick="go('${w.go}')">${w.cta} ${I("chev",20)}</button>` : `<p class="bs ok">${I("check",16)} 沒有要做的事了</p>`}</section>`;
const mx = Math.max(...NET.map(x => Math.abs(x[1])));
S.home = `${top()}
<div class="demo">示範：誰打開　<span class="on" onclick="who(0)">小明</span><span onclick="who(1)">小美</span><span onclick="who(2)">小美已結清</span></div>
${W.map(bal).join("")}
<div class="duo"><div class="blk y"><small>總花費</small><b class="num">${f(TOT)}</b><small>11 筆・4 人</small></div><div class="blk b"><small>每人的份</small><b class="num">${f(SH)}</b><small>平均分攤</small></div></div>
<h2 class="h2">花在哪裡</h2>
<div class="pane"><div class="pie"><div class="donut" role="img" aria-label="分類占比：${pct.map(c => c[0] + " " + c[1] + "%").join("、")}" style="background:conic-gradient(${(() => { let a = 0; return pct.map(c => { const r = `var(--k${CK[c[0]]}) ${a}% ${a + c[1]}%`; a += c[1]; return r }).join(",") })()})"><span><small>總花費</small><b class="num">${f(TOT)}</b></span></div><div class="lgs">
${pct.map(c => `<div class="lg"><i class="k${CK[c[0]]}"></i><span>${c[0]}</span><span class="num mt">${f(c[3])}</span><b class="num">${c[1]}%</b></div>`).join("")}</div></div></div>
<h2 class="h2">每個人的狀況</h2>
<div class="pane">${NET.map(([n, v]) => `<div class="nb">${av(n,28)}<span class="nm">${n}</span><span class="bar"><span class="l">${v < 0 ? `<i class="neg" style="width:${-v * 100 / mx}%"></i>` : ""}</span><span class="r">${v > 0 ? `<i class="pos" style="width:${v * 100 / mx}%"></i>` : ""}</span></span><b class="num ${v > 0 ? "pos" : v < 0 ? "neg" : ""}">${v > 0 ? "+" : v < 0 ? "−" : ""}${f(Math.abs(v))}</b></div>`).join("")}<p class="cap"><span class="pos">＋ 要收回</span>　<span class="neg">− 要付出</span></p></div>
<h2 class="h2">最近記的<a onclick="go('list')">全部 11 筆 ${I("chev",16)}</a></h2>
<div class="pane l">${E.slice(0, 3).map(row).join("")}</div>
${note("候選 7 以 Muse 那張圖為標準：白底細框卡片、不用色塊；大數字用細體、NT$ 小字淡色；綠紅只用在金額數字。餘額仍放最上面當主角，裡面只有一個主要按鈕。分類照團隊規定用圓餅圖；因為最小一類只有 4%，依 skill 的無障礙建議，每一類旁邊都直接寫名稱、金額和百分比，不只靠顏色分辨。")}
${tabs("home")}`;

// ── 明細
const days = [...new Set(E.map(e => e[4]))];
S.list = `${top()}
<label class="srch">${I("search",20)}<input placeholder="搜尋項目或金額" aria-label="搜尋"></label>
<div class="fc" role="group" aria-label="依人篩選"><button class="on" aria-pressed="true">全部</button>${M.map(n => `<button aria-pressed="false">${av(n,20)}${n}</button>`).join("")}</div>
<div class="fc" role="group" aria-label="依分類篩選">${["全部分類", ...pct.map(c => c[0])].map((c, i) => `<button class="${i ? "" : "on"}" aria-pressed="${!i}">${i ? cat(c, 24) : ""}${c}</button>`).join("")}</div>
${days.map(d => { const xs = E.filter(e => e[4] === d); return `<h2 class="dh"><span>${d}</span><span class="num">${f(xs.reduce((a, e) => a + e[2], 0))}</span></h2><div class="pane l">${xs.map(row).join("")}</div>` }).join("")}
${note("依 skill：日期標題會黏在頂端，金額靠右、數字等寬好對齊。篩選標籤會自動換行，不會左右捲動。")}
${tabs("list")}`;

// ── 新增／編輯：金額為主角，其餘漸進展開
const form = (ed) => `<header class="top sub"><button class="txt" onclick="go('${ed ? "list" : "home"}')">取消</button><b>${ed ? "編輯 #3" : "記一筆"}</b>${ed ? `<button class="ic" aria-label="更多">${I("more",24)}</button>` : `<span class="sp"></span>`}</header>
<div class="amtin"><button class="cur">${ed ? "JPY" : "TWD"} ${I("chd",16)}</button><label class="sr" for="amt${ed ? 2 : 1}">金額</label><input id="amt${ed ? 2 : 1}" class="num" inputmode="decimal" value="${ed ? "4,500" : "3,000"}">${ed ? `<small>約 NT$900・匯率 0.20</small>` : ""}</div>
<label class="fld"><span>內容</span><input aria-describedby="hint1" value="${ed ? "拉麵" : "晚餐 燒肉"}"></label>
${ed ? "" : `<p class="hint" id="hint1">${I("info",16)} 也可以直接打：拉麵 4500 日圓 小明付</p>`}
<div class="fld" role="group" aria-label="分類"><span>分類</span><div class="cg">${Object.keys(CK).map(k => `<button class="${k === "餐飲" ? "on" : ""} k${CK[k]}" aria-pressed="${k === "餐飲"}">${I(k,24)}<small>${k}</small></button>`).join("")}</div></div>
<div class="fld" role="group" aria-label="誰付的"><span>誰付的</span><div class="pp">${M.map(n => `<button class="${n === "小明" ? "on" : ""}" aria-pressed="${n === "小明"}">${av(n,24)}${n}</button>`).join("")}</div></div>
<button class="more">${I("user",20)}<span><b>怎麼分</b><small>4 人平分・每人 ${ed ? "225" : "750"}</small></span>${I("chev",20)}</button>
<button class="more">${I("clock",20)}<span><b>日期</b><small>${ed ? "12/13 13:10" : "今天 21:05"}</small></span>${I("chev",20)}</button>
${ed ? `<p class="meta">小明 12/13 13:10 記・來自 LINE 聊天室・<a onclick="go('log')">看更動紀錄</a></p>` : ""}
<div class="dock"><button class="cta w">${ed ? "儲存修改" : "儲存"}</button></div>
${note(ed ? "編輯和新增同一個版面。刪除放在右上角「⋯」裡，不跟儲存擺在一起。" : "依 skill 的「漸進展開」：先只問金額、內容、分類、誰付；「怎麼分」和日期有預設值，要改再點開。整頁只有一個主要按鈕，固定在拇指好按的底部。")}`;
S.add = form(false); S.edit = form(true);

// ── 結算：先說「幾筆就能結清」，自己的事放最上面
const TR = [["阿華","小明",3600,""],["Amy","小明",3600,""],["小美","小明",1200,"#12"]];
S.settle = `${top()}
<section class="bal sum"><div class="bh">${I("cash",24)}<span>只要 3 筆轉帳就能全部結清</span></div><div class="big num">1<small>/ 3 完成</small></div><div class="pg"><i style="width:33.3%"></i></div></section>
<h2 class="h2">你要做的事</h2>
${TR.filter(t => !t[3]).map(([a, b, v], i) => `<div class="tr">${av(a,36)}<span class="t"><b>${a} 轉給你</b><small>還沒標記</small></span><b class="num big2">${f(v)}</b><button class="${i ? "out" : "cta"} s">確認收到</button></div>`).join("")}
<h2 class="h2">全部轉帳</h2>
<div class="pane">${TR.map(([a, b, v, d]) => `<div class="tl ${d ? "dn2" : ""}"><span>${a} → ${b}</span><span class="num">${f(v)}</span><span class="pill ${d ? "ok" : ""}">${d ? `已還・${d}` : "未完成"}</span></div>`).join("")}</div>
<button class="out w">${I("bell",20)} 在群組提醒大家</button>
${note("依 skill：每頁一個主要按鈕，所以只有第一筆是實心，其餘是外框；完成進度用色條表示。按「確認收到」會記一筆還款，跟候選 1 的規則一樣。")}
${tabs("settle")}`;

// ── 帳本
S.books = `<header class="top sub"><button class="txt" onclick="go('home')">‹ 返回</button><b>帳本</b><span class="sp"></span></header>
<section class="bal rcv bk"><div class="bh">${I("book",20)}<span>進行中</span></div><div class="bt">北海道之旅</div><p class="bs">4 人・11 筆・總花費 ${f(TOT)}</p><p class="bs"><b>你可以收回 8,400</b></p><button class="cta" onclick="go('home')">打開 ${I("chev",20)}</button></section>
<h2 class="h2">之前的帳本</h2>
<div class="pane l">${[["墾丁三天兩夜","5 人","23,400","2026/09"],["公司聚餐","8 人","9,600","2026/05"],["合租電費","3 人","4,512","2026/02"]].map(([n, p, a, d]) => `<button class="it">${`<span class="ct k6" style="width:40px;height:40px">${I("lock",20)}</span>`}<span class="t"><b>${n}</b><small>${p}・${a}・${d}</small></span><span class="pill ok">已結清</span></button>`).join("")}</div>
${note("帳本切換屬於次要導覽，所以從每頁左上角的帳本名稱進來，不放在底部導覽。舊帳本只能看。開新帳本在 LINE 群組裡打「開帳」。")}`;

// ── 更動紀錄
const srcb = x => `<span class="src ${x === "網頁" ? "w" : ""}">${x}</span>`;
S.log = `${top()}
<div class="fc" role="group" aria-label="依人篩選"><b>人</b><button class="on" aria-pressed="true">全部</button>${M.map(n => `<button aria-pressed="false">${av(n,20)}${n}</button>`).join("")}</div>
<div class="fc" role="group" aria-label="依類型篩選"><b>類型</b>${["全部","支出","還款","成員","匯率","帳本"].map((t, i) => `<button class="${i ? "" : "on"}" aria-pressed="${!i}">${t}</button>`).join("")}</div>
${LG.map(([d, xs]) => `<h2 class="dh"><span>${d}</span></h2><ol class="tlx">${xs.map(([ic, who, what, det, t, from, o = {}]) => `<li><span class="dot ${ic === "trash" ? "red" : ""}">${I(ic,16)}</span><div><b>${what}</b>${det.map(x => `<small class="df">${x.replace(/ → /g, ' <i>→</i> ')}</small>`).join("")}${o.open ? `<details open><summary>刪除前的內容</summary>${o.open.map(x => `<small>${x}</small>`).join("")}</details>` : ""}<small class="by">${av(who,16)}${who}・${t}${srcb(from)}</small></div></li>`).join("")}</ol>`).join("")}
<p class="endl">${I("lock",16)} 只能新增，不能修改或刪除；跟聊天室打「紀錄」看到的是同一份。</p>
${note("依 skill 的主次導覽分層：更動紀錄改成底部導覽的一頁，用時間軸呈現。內容規則跟候選 1 一樣：來源標籤、改前改後、匯率、刪除可展開、依人或類型篩選、沒有編輯按鈕。")}
${tabs("log")}`;

const css = `
:root{--bg:#FFFFFF;--sf:#F4F4F5;--tx:#18181B;--mt:#52525B;--ln:#E4E4E7;--pri:#18181B;--onp:#FFFFFF;--pos:#047857;--neg:#DC2626;
--g:#10B981;--gi:#052E16;--r:#FEE2E2;--ri:#7F1D1D;--gy:#F4F4F5;--y:#FEF3C7;--yi:#78350F;--b:#DBEAFE;--bi:#1E3A8A;
--k1:#10B981;--k2:#3B82F6;--k3:#F59E0B;--k4:#EC4899;--k5:#8B5CF6;--k6:#A1A1AA;--t1:#D1FAE5;--t2:#DBEAFE;--t3:#FEF3C7;--t4:#FCE7F3;--t5:#EDE9FE;--t6:#F4F4F5;--i1:#065F46;--i2:#1E40AF;--i3:#92400E;--i4:#9D174D;--i5:#5B21B6;--i6:#3F3F46}
@media(prefers-color-scheme:dark){:root:not(.light){--bg:#09090B;--sf:#18181B;--tx:#FAFAFA;--mt:#A1A1AA;--ln:#3F3F46;--pri:#FAFAFA;--onp:#09090B;--pos:#34D399;--neg:#F87171;--r:#3B0A0A;--ri:#FECACA;--gy:#18181B;--y:#3A2E0B;--yi:#FDE68A;--b:#172554;--bi:#BFDBFE;--t1:#064E3B;--t2:#1E3A8A;--t3:#451A03;--t4:#500724;--t5:#2E1065;--t6:#27272A;--i1:#A7F3D0;--i2:#BFDBFE;--i3:#FDE68A;--i4:#FBCFE8;--i5:#DDD6FE;--i6:#E4E4E7}}
:root.dark{--bg:#09090B;--sf:#18181B;--tx:#FAFAFA;--mt:#A1A1AA;--ln:#3F3F46;--pri:#FAFAFA;--onp:#09090B;--pos:#34D399;--neg:#F87171;--r:#3B0A0A;--ri:#FECACA;--gy:#18181B;--y:#3A2E0B;--yi:#FDE68A;--b:#172554;--bi:#BFDBFE;--t1:#064E3B;--t2:#1E3A8A;--t3:#451A03;--t4:#500724;--t5:#2E1065;--t6:#27272A;--i1:#A7F3D0;--i2:#BFDBFE;--i3:#FDE68A;--i4:#FBCFE8;--i5:#DDD6FE;--i6:#E4E4E7}
*{box-sizing:border-box;margin:0;padding:0}.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}html,body{overflow-x:hidden}
body{font-family:Inter,-apple-system,"PingFang TC","Noto Sans TC",system-ui,sans-serif;background:var(--bg);color:var(--tx);-webkit-font-smoothing:antialiased;font-size:1rem;line-height:1.5}
button{font:inherit;color:inherit;background:none;border:0;cursor:pointer;transition:background-color .15s,color .15s,opacity .15s;touch-action:manipulation}button:active{opacity:.7}
:focus-visible{outline:3px solid var(--k2);outline-offset:2px}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}
.num{font-variant-numeric:tabular-nums}.pos{color:var(--pos)}.neg{color:var(--neg)}.mt,small{color:var(--mt)}small{font-size:0.8125rem}
.ico{flex:none}
.bar0{max-width:430px;margin:0 auto;display:flex;align-items:center;gap:8px;padding:12px 16px 0}.bar0 label{font-size:0.75rem;color:var(--mt)}.bar0 select{flex:1;min-width:0;font:inherit;font-size:0.875rem;color:var(--tx);background:var(--sf);border:0;border-radius:12px;padding:8px 12px}
.wrap{max-width:430px;margin:0 auto;padding:0 16px 120px}.v{display:none}.v.on{display:block}
.top{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:56px}
.book{display:flex;align-items:center;gap:8px;min-height:44px;padding:0 4px;font-size:1.25rem;font-weight:800;letter-spacing:-.01em}.book .dn{font-size:0.75rem;color:var(--mt)}
.top.sub b{font-size:1.0625rem;font-weight:700}.txt{min-height:44px;min-width:44px;font-size:1rem;color:var(--mt)}.ic{width:44px;height:44px;display:grid;place-items:center;border-radius:12px}.sp{width:44px}
.demo{font-size:0.75rem;color:var(--mt);display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin:0 0 12px}.demo span{padding:4px 12px;border-radius:999px;background:var(--sf);color:var(--tx);cursor:pointer;white-space:nowrap}.demo .on{background:var(--pri);color:var(--onp)}
.av{display:inline-grid;place-items:center;border-radius:50%;font-weight:800;flex:none}.a1{background:var(--t2);color:var(--i2)}.a2{background:var(--t3);color:var(--i3)}.a3{background:var(--t5);color:var(--i5)}.a4{background:var(--t4);color:var(--i4)}
.bal{border-radius:28px;padding:20px;margin-bottom:12px}.bal[hidden]{display:none}
.bal.rcv,.bal.sum{background:var(--g);color:var(--gi)}.bal.pay{background:var(--r);color:var(--ri)}.bal.done{background:var(--gy);color:var(--tx)}
.bal .bh{display:flex;align-items:center;gap:12px;font-weight:700;font-size:0.9375rem}.bal .bh .av{background:#FFFFFF99;color:inherit}
.big{font-size:3.5rem;font-weight:800;letter-spacing:-.03em;line-height:1.1;margin:12px 0 4px}.big small{font-size:1rem;font-weight:700;color:inherit;margin-left:6px;letter-spacing:0}
.bal.pay .big{color:var(--neg)}:root:not(.dark) .bal.pay .big{color:#B91C1C}.dark .bal.pay .big{color:var(--neg)}.bal.done .big{color:var(--mt)}
.bs{font-size:0.875rem}.bs.ok{display:flex;align-items:center;gap:8px;margin-top:12px;font-weight:600;opacity:1}
.pg{height:10px;border-radius:999px;background:#00000022;overflow:hidden;margin:16px 0 8px}.pg i{display:block;height:100%;background:var(--gi);border-radius:999px}
.cta{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:0 20px;border-radius:999px;background:var(--pri);color:var(--onp);font-weight:700;margin-top:16px}
.bal .cta{background:#18181B;color:#FFFFFF}
.cta.w,.out.w{width:100%}.cta.s,.out.s{min-height:44px;padding:0 16px;margin:0;font-size:0.875rem}
.out{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:0 20px;border-radius:999px;border:2px solid var(--ln);font-weight:700;margin-top:16px}
.duo{display:grid;grid-template-columns:1fr 1fr;gap:12px}.blk{border-radius:24px;padding:16px;display:flex;flex-direction:column;min-width:0}.blk b{font-size:1.625rem;font-weight:800;letter-spacing:-.02em}
.blk.y{background:var(--y);color:var(--yi)}.blk.b{background:var(--b);color:var(--bi)}.blk small{color:inherit}
.h2{display:flex;justify-content:space-between;align-items:center;font-size:1.125rem;font-weight:800;margin:28px 2px 12px}.h2 a{display:flex;align-items:center;gap:2px;font-size:0.875rem;font-weight:600;color:var(--mt);cursor:pointer;min-height:44px}
.pane{background:var(--sf);border-radius:24px;padding:16px 16px}.pane.l{padding:4px 0}
.nb{display:grid;grid-template-columns:28px 48px 1fr 72px;align-items:center;gap:12px;min-height:44px}.nm{font-weight:600;font-size:0.9375rem}.nb b{text-align:right;font-weight:800}
.bar{display:grid;grid-template-columns:1fr 1fr;height:12px}.bar .l{display:flex;justify-content:flex-end;border-right:2px solid var(--ln)}.bar i{display:block;height:100%}.bar i.pos{background:var(--g);border-radius:0 6px 6px 0}.bar i.neg{background:var(--neg);border-radius:6px 0 0 6px}
.cap{font-size:0.75rem;text-align:center;margin-top:6px}
.pie{display:flex;align-items:center;gap:16px;flex-wrap:wrap}.donut{width:136px;height:136px;border-radius:50%;display:grid;place-items:center;flex:none;margin:0 auto}.donut>span{width:88px;height:88px;border-radius:50%;background:var(--sf);display:flex;flex-direction:column;align-items:center;justify-content:center}.donut b{font-size:1rem;font-weight:800}.lgs{flex:1;min-width:180px}
.k1{background:var(--k1)}.k2{background:var(--k2)}.k3{background:var(--k3)}.k4{background:var(--k4)}.k5{background:var(--k5)}.k6{background:var(--k6)}
.lg{display:grid;grid-template-columns:14px 1fr auto 48px;align-items:center;gap:12px;min-height:36px;font-size:0.9375rem}.lg>i{width:14px;height:14px;border-radius:4px}.lg b{text-align:right;font-weight:800}
.ct{display:grid;place-items:center;border-radius:14px;flex:none}.ct.k1{background:var(--t1);color:var(--i1)}.ct.k2{background:var(--t2);color:var(--i2)}.ct.k3{background:var(--t3);color:var(--i3)}.ct.k4{background:var(--t4);color:var(--i4)}.ct.k5{background:var(--t5);color:var(--i5)}.ct.k6{background:var(--t6);color:var(--i6)}
.it{display:flex;align-items:center;gap:12px;width:100%;text-align:left;padding:12px 16px;min-height:64px}.it+.it{border-top:1px solid var(--ln)}.it:active{background:var(--ln)}
.t{flex:1;min-width:0;display:flex;flex-direction:column}.t b{font-weight:700;font-size:1rem}.t small{display:flex;align-items:center;gap:4px;flex-wrap:wrap}.t em{font-style:normal}
.amt{font-weight:800;font-size:1.0625rem}
.srch{display:flex;align-items:center;gap:12px;background:var(--sf);border-radius:16px;padding:0 16px;min-height:48px;color:var(--mt)}.srch input{flex:1;min-width:0;border:0;background:none;font:inherit;color:var(--tx);outline:0}
.fc{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;align-items:center}.fc>b{font-size:0.8125rem;color:var(--mt);width:32px}.fc button{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 12px;border-radius:999px;background:var(--sf);font-size:0.875rem;font-weight:600;white-space:nowrap;cursor:pointer}.fc button.on{background:var(--pri);color:var(--onp)}.fc .ct{border-radius:6px}
.dh{position:sticky;top:0;z-index:1;background:var(--bg);display:flex;justify-content:space-between;font-size:0.875rem;font-weight:800;color:var(--mt);padding:16px 4px 8px}
.amtin{text-align:center;padding:12px 0 20px}.amtin .num{display:block;width:100%;text-align:center;border:0;background:none;color:var(--tx);font-family:inherit;outline-offset:4px;font-size:4rem;font-weight:800;letter-spacing:-.03em;line-height:1.1}.cur{display:inline-flex;align-items:center;gap:4px;min-height:44px;padding:0 16px;border-radius:999px;background:var(--sf);font-weight:700;font-size:0.875rem}
.fld{display:block;margin-top:16px}.fld>span{display:block;font-size:0.8125rem;font-weight:700;color:var(--mt);margin:0 0 8px 2px}.fld input{width:100%;min-height:52px;border:2px solid var(--ln);border-radius:16px;padding:0 16px;font:inherit;font-size:1.0625rem;color:var(--tx);background:var(--bg)}
.hint{display:flex;gap:8px;align-items:center;font-size:0.8125rem;color:var(--mt);margin:8px 2px 0}
.cg{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.cg button{display:flex;flex-direction:column;align-items:center;gap:4px;min-height:68px;justify-content:center;border-radius:18px;background:var(--sf)}.cg small{font-weight:600;color:var(--tx)}
.cg .on.k3{background:var(--k3);color:#18181B}.cg .on small{color:#18181B}
.pp{display:flex;flex-wrap:wrap;gap:8px}.pp button{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 16px 0 8px;border-radius:999px;background:var(--sf);font-weight:600}.pp .on{background:var(--pri);color:var(--onp)}
.more{display:flex;align-items:center;gap:12px;width:100%;text-align:left;min-height:60px;margin-top:12px;padding:0 16px;border-radius:18px;background:var(--sf)}.more span{flex:1;display:flex;flex-direction:column}.more b{font-weight:700}
.meta{font-size:0.8125rem;color:var(--mt);margin:16px 2px 0}.meta a{color:var(--tx);font-weight:700;text-decoration:underline;cursor:pointer}
.dock{position:fixed;left:50%;transform:translateX(-50%);bottom:0;width:100%;max-width:430px;z-index:5;padding:16px 16px calc(12px + env(safe-area-inset-bottom));background:linear-gradient(transparent,var(--bg) 30%)}
.tr{display:grid;grid-template-columns:36px 1fr auto;grid-template-areas:"a t v" "b b b";align-items:center;gap:12px 12px;background:var(--sf);border-radius:24px;padding:16px;margin-bottom:10px}.tr>.av{grid-area:a}.tr>.t{grid-area:t}.tr>.big2{grid-area:v;font-size:1.375rem;font-weight:800}.tr>button{grid-area:b;width:100%}
.tl{display:grid;grid-template-columns:1fr auto auto;gap:12px;align-items:center;min-height:44px;font-size:0.9375rem}.tl+.tl{border-top:1px solid var(--ln)}.tl .num{font-weight:700}.tl.dn2>span:first-child,.tl.dn2 .num{color:var(--mt)}
.pill{font-size:0.75rem;font-weight:700;padding:4px 12px;border-radius:999px;background:var(--y);color:var(--yi);white-space:nowrap}.pill.ok{background:var(--t1);color:var(--i1)}
.bk .bt{font-size:1.875rem;font-weight:800;margin:8px 0 2px}
.tlx{list-style:none;position:relative;padding-left:4px}.tlx li{display:grid;grid-template-columns:32px 1fr;gap:12px;position:relative;padding-bottom:18px}.tlx li:before{content:"";position:absolute;left:15px;top:32px;bottom:0;width:2px;background:var(--ln)}.tlx li:last-child:before{display:none}
.dot{width:32px;height:32px;border-radius:50%;background:var(--sf);display:grid;place-items:center;color:var(--tx)}.dot.red{background:var(--r);color:var(--neg)}
.tlx b{display:block;font-weight:700;padding-top:4px}.df{display:block}.df i{font-style:normal;color:var(--tx);font-weight:700}
.tlx details{background:var(--r);color:var(--ri);border-radius:14px;padding:12px 12px;margin:8px 0}.tlx summary{font-size:0.8125rem;font-weight:700;cursor:pointer;min-height:44px;display:flex;align-items:center}.tlx details small{display:block;color:inherit}
.by{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:4px}.src{font-size:0.6875rem;font-weight:700;padding:1px 8px;border-radius:999px;background:var(--sf);color:var(--mt)}.src.w{background:var(--t1);color:var(--i1)}
.endl{display:flex;gap:8px;align-items:flex-start;font-size:0.8125rem;color:var(--mt);margin-top:8px}
.tb{position:fixed;left:50%;transform:translateX(-50%);bottom:0;width:100%;max-width:430px;display:grid;grid-template-columns:repeat(5,1fr);align-items:center;background:var(--bg);border-top:1px solid var(--ln);padding:8px 8px calc(6px + env(safe-area-inset-bottom));z-index:5}
.tb button{display:flex;flex-direction:column;align-items:center;gap:2px;min-height:52px;justify-content:center;color:var(--mt);font-size:0.6875rem;font-weight:600;border-radius:14px}.tb button.on{color:var(--tx)}.tb button.on span{font-weight:800}.tb button.on:before{content:"";position:absolute;top:0;width:24px;height:3px;border-radius:0 0 3px 3px;background:var(--tx)}.tb button{position:relative}
.tb .tadd{width:56px;height:56px;min-height:56px;margin:-16px auto 0;border-radius:50%;background:var(--bg);color:var(--tx);border:2px solid var(--tx)}
.note{font-size:0.8125rem;line-height:1.7;color:var(--mt);border-left:3px solid var(--k3);padding:8px 12px;margin:24px 0 0}
.mode{flex:none;font-size:0.8125rem;min-height:36px;padding:0 12px;border-radius:12px;background:var(--sf)}
@media(max-width:340px){.big{font-size:2.875rem}.amtin .num{font-size:3.25rem}.nb{grid-template-columns:28px 40px 1fr 64px;gap:8px}}
`;
const css7 = `
:root{--bg:#FAFAF9;--cd:#FFFFFF;--sf:#F3F2EF;--tx:#1C1C1A;--mt:#6B6A66;--ln:#ECEAE6;--pri:#1C1C1A;--onp:#FFFFFF;--pos:#2F7A4A;--neg:#B3433A;
--g:#FFFFFF;--gi:#1C1C1A;--r:#FFFFFF;--ri:#1C1C1A;--gy:#FFFFFF;--y:#FFFFFF;--yi:#1C1C1A;--b:#FFFFFF;--bi:#1C1C1A;
--k1:#7FA88B;--k2:#8AA0BC;--k3:#D2B48C;--k4:#C99A9A;--k5:#A99BB8;--k6:#BDBAB3;
--t1:#F3F2EF;--t2:#F3F2EF;--t3:#F3F2EF;--t4:#F3F2EF;--t5:#F3F2EF;--t6:#F3F2EF;--i1:#3F3E3A;--i2:#3F3E3A;--i3:#3F3E3A;--i4:#3F3E3A;--i5:#3F3E3A;--i6:#3F3E3A}
:root.dark{--bg:#111110;--cd:#1A1A19;--sf:#252523;--tx:#EDEDEA;--mt:#A3A29D;--ln:#2E2E2B;--pri:#EDEDEA;--onp:#111110;--pos:#7DC596;--neg:#E8897F;
--g:#1A1A19;--gi:#EDEDEA;--r:#1A1A19;--ri:#EDEDEA;--gy:#1A1A19;--y:#1A1A19;--yi:#EDEDEA;--b:#1A1A19;--bi:#EDEDEA;
--t1:#252523;--t2:#252523;--t3:#252523;--t4:#252523;--t5:#252523;--t6:#252523;--i1:#D6D5D0;--i2:#D6D5D0;--i3:#D6D5D0;--i4:#D6D5D0;--i5:#D6D5D0;--i6:#D6D5D0}
body{font-family:-apple-system,"SF Pro Text","PingFang TC","Noto Sans TC",Inter,system-ui,sans-serif;background:var(--bg)}
.wrap{padding-left:20px;padding-right:20px}
.book b{font-size:1.125rem;font-weight:600;letter-spacing:0}
.top.sub b{font-weight:600}
/* 卡片：白底細框，無色塊 */
.bal,.pane,.duo{background:var(--cd)!important;color:var(--tx)!important;border:1px solid var(--ln);border-radius:16px;box-shadow:none}
.bal{padding:24px 20px 20px;margin-bottom:16px}
.bal .bh{font-size:0.8125rem;font-weight:400;color:var(--mt);gap:8px}
.bal .bh .av{width:20px!important;height:20px!important;font-size:10px!important}
.bal .big{font-size:3.25rem;font-weight:300;letter-spacing:-.02em;color:var(--tx)!important;margin:4px 0 4px}
.bal.rcv .big{color:var(--pos)!important}.bal.sum .big{color:var(--tx)!important}
html:root .bal.pay .big{color:var(--neg)!important}
.bal.done .big{color:var(--tx)!important}
.bal .big{display:flex;align-items:baseline;flex-wrap:wrap}
html:root .bal.sum .big small{order:0;margin:0 0 0 8px}
.big small,.bal .big small{font-size:0.9375rem;font-weight:400;color:var(--mt)!important;order:-1;margin:0 6px 0 0}
.bal .bs,.bal small{color:var(--mt)}
.bal .bar,.bal .pg{background:var(--sf)!important;height:4px!important}.bal .pg i{background:var(--pos)!important}
.bal .cta{background:var(--pri);color:var(--onp);border-radius:12px;min-height:48px;font-weight:600;margin-top:16px}
.duo{display:grid;grid-template-columns:1fr 1fr;gap:0;padding:4px 0}
.blk{background:none!important;color:var(--tx)!important;border-radius:0;padding:16px 20px}
.blk+.blk{border-left:1px solid var(--ln)}
.blk>span,.blk small,.blk>i{color:var(--mt)!important;font-size:0.75rem;font-weight:400}
.blk b{font-size:1.5rem;font-weight:300;letter-spacing:-.01em;margin:4px 0}
.h2{font-size:0.9375rem;font-weight:600;margin:32px 4px 12px}
.h2 a{font-weight:400;font-size:0.8125rem}
.pane{padding:8px 20px}
.pane.l{padding:0}
.it{padding:16px 20px;border-top:1px solid var(--ln)}
.pane.l .it:first-child,.pane.l>*:first-child .it{border-top:0}
.it .t b{font-weight:500}
.it .num,.it>b{font-weight:500}
.ct{border-radius:10px;background:var(--sf)!important;color:var(--i1)!important}
.ct .ico,.dot .ico{stroke-width:1.5}
.av{font-weight:500}
.a1,.a2,.a3,.a4{background:var(--sf);color:var(--tx)}
/* 每個人 */
.nb{min-height:48px}.nb+.nb{border-top:1px solid var(--ln)}
.nb b{font-weight:500}
.bar{height:6px}.bar i.pos{background:var(--pos);border-radius:0 3px 3px 0}.bar i.neg{background:var(--neg);border-radius:3px 0 0 3px}.bar .l{border-right:1px solid var(--ln)}
/* 圓餅 */
.donut{width:148px;height:148px}.donut>span{width:116px;height:116px;background:var(--cd)}
.donut small{color:var(--mt);font-size:0.6875rem}.donut b{font-weight:300;font-size:1.25rem}
.pie{padding:12px 0}
.lg{min-height:44px;font-size:0.875rem}.lg+.lg{border-top:1px solid var(--ln)}.lg>i{width:8px;height:8px;border-radius:50%}
.lg b{font-weight:500}
/* 篩選、表單 */
.srch{background:var(--cd);border:1px solid var(--ln);border-radius:12px}
.fc button{background:var(--cd);border:1px solid var(--ln);font-weight:400;color:var(--mt)}
.fc button.on{background:var(--cd);border-color:var(--tx);color:var(--tx);font-weight:600}
.dh{background:var(--bg);font-weight:500;color:var(--mt)}
.amtin .num{font-weight:200;font-size:3.75rem;letter-spacing:-.02em}
.cur{background:var(--cd);border:1px solid var(--ln);font-weight:500}
.fld>span{font-weight:500}
.fld input{border:1px solid var(--ln);border-radius:12px;background:var(--cd)}
.cg button{background:var(--cd)!important;border:1px solid var(--ln);border-radius:12px;color:var(--mt)}
.cg button .ct{background:none!important}
.cg button.on{border-color:var(--tx);color:var(--tx);font-weight:600}
.pp button{background:var(--cd);border:1px solid var(--ln);font-weight:400}
.pp button.on{border-color:var(--tx);font-weight:600;background:var(--cd);color:var(--tx)}
.tr,.mode,.more{background:var(--cd)!important;border:1px solid var(--ln);box-shadow:none}
.tr .cta{border-radius:10px}.tr .num,.tr b.num{font-weight:500}
.dock{background:var(--bg);border-top:1px solid var(--ln)}
.dock .cta{border-radius:12px;font-weight:600}
.out{border:1px solid var(--ln)!important;border-radius:12px;font-weight:500}
.cta.s{border-radius:10px}
/* 結算 */
.tl+.tl{border-top:1px solid var(--ln)}.tl .num{font-weight:500}
.pill{background:none;border:1px solid var(--ln);color:var(--mt);font-weight:500}
.pill.ok{background:none;color:var(--mt);border-color:var(--ln)}
/* 帳本 */
.bk .bt{font-size:1.5rem;font-weight:400}
/* 紀錄 */
.dot{background:var(--sf);border-radius:10px}
.dot.red{background:var(--sf);color:var(--tx)}
.tlx li:before{width:1px;left:16px}
.tlx b{font-weight:500}
.tlx details{background:var(--cd)!important;color:var(--tx)!important;border:1px solid var(--ln);border-radius:12px}
.tlx summary{color:var(--mt);font-weight:500}
.src{background:none;border:1px solid var(--ln);font-weight:500}
.src.w{background:none;color:var(--mt)}
/* 分頁列 */
.tb{background:color-mix(in srgb,var(--bg) 92%,transparent);backdrop-filter:blur(12px);border-top:1px solid var(--ln)}
.tb button{font-weight:400}.tb button.on span{font-weight:600}.tb button.on:before{display:none}
.tb .tadd{background:var(--cd);border:1px solid var(--ln);color:var(--tx)}
.note{border-left:2px solid var(--ln);color:var(--mt)}
.bar0 select{background:var(--cd);border:1px solid var(--ln)}
.demo span{background:var(--cd);border:1px solid var(--ln)}
`;
const css7b = `
.pie{flex-wrap:nowrap;gap:16px;align-items:center}
.donut{width:128px;height:128px}.donut>span{width:98px;height:98px}
.donut b{font-size:1.125rem}
.lgs{min-width:0}
.lg{grid-template-columns:10px auto 1fr 40px;gap:8px;min-height:34px}
.lg>span:nth-child(2){white-space:nowrap}.lg>span:nth-child(3){text-align:right}
.bal{padding:20px}.bal .cta{margin-top:12px}
.duo .blk{padding:12px 20px}
.bar0{padding-top:8px}
.demo{margin-bottom:4px}
.bal{margin-top:8px;margin-bottom:12px;padding:16px 20px}
.bal .big{font-size:3rem;margin:2px 0}
.duo .blk{padding:10px 20px}
.h2{margin-top:16px;margin-bottom:8px}
.pie{padding:6px 0}
.donut{width:120px;height:120px}.donut>span{width:92px;height:92px}
.lg{min-height:32px}
.pane:has(.pie){padding-top:2px;padding-bottom:2px}
@media (max-width:359px){
.demo{flex-wrap:nowrap;gap:6px}.demo span{padding:4px 8px}
.bal{padding:12px 16px}.bal .big{font-size:2.75rem}.bal .cta{margin-top:8px}
.duo .blk{padding:8px 16px}
.h2{margin-top:12px}
.pie{gap:10px}
.donut{width:96px;height:96px}.donut>span{width:72px;height:72px}
.pane:has(.pie){padding-left:12px;padding-right:12px}
.lg{gap:6px;grid-template-columns:9px auto 1fr 36px;font-size:0.8125rem}
}
.lg>i{width:9px;height:9px}
.h2{margin-top:24px}
`;
const NAV = [["總覽（小明・要收）","home&w=0"],["總覽（小美・要付）","home&w=1"],["總覽（小美・已結清）","home&w=2"],["明細","list"],["記一筆","add"],["編輯","edit"],["結算","settle"],["帳本","books"],["更動紀錄","log"]];
const html = `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="color-scheme" content="light dark"><title>分帳 網頁 候選 7（極簡克制版）</title><style>${css}${css7}${css7b}</style></head><body>
<div class="bar0"><label>示範畫面</label><select id="nav" onchange="nv(this.value)">${NAV.map(([t, k]) => `<option value="${k}">${t}</option>`).join("")}</select><button class="mode" onclick="tg()">深淺</button></div>
<main class="wrap">${Object.entries(S).map(([k, v]) => `<div class="v" id="v-${k}"><h1 class="sr">${({home:"總覽",list:"明細",add:"記一筆",edit:"編輯",settle:"結算",books:"帳本",log:"更動紀錄"})[k]}</h1>${v}</div>`).join("")}</main>
<script>function go(k){document.querySelectorAll('.v').forEach(e=>e.classList.toggle('on',e.id==='v-'+k));document.querySelectorAll('.tb,.dock').forEach(t=>t.style.display=t.closest('.v.on')?'':'none');scrollTo(0,0)}
function who(i){[0,1,2].forEach(j=>document.getElementById('w'+j).hidden=j!==i);document.querySelectorAll('.demo span').forEach((s,j)=>s.classList.toggle('on',j===i))}
function nv(v){const [k,w]=v.split('&w=');go(k);if(w!==undefined)who(+w)}
function tg(){const r=document.documentElement,d=r.classList.contains('dark')||(!r.classList.contains('light')&&matchMedia('(prefers-color-scheme:dark)').matches);r.classList.remove('dark','light');r.classList.add(d?'light':'dark')}
const q=new URLSearchParams(location.search);const p=q.get('p')||'home';go(p);if(q.get('w'))who(+q.get('w'));document.getElementById('nav').value=p+(p==='home'?'&w='+(q.get('w')||0):'');if(q.get('t'))document.documentElement.classList.add(q.get('t'))</script></body></html>`;
writeFileSync(new URL("f-app.html", import.meta.url), html);
console.log("ok", html.length, TOT, JSON.stringify(NET), JSON.stringify(pct.map(x => x.slice(0, 2))));
