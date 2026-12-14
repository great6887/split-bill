// 產生 3 種風格的 LIFF 網頁畫面（純畫面、假資料、無外部資源）
import { writeFileSync } from "node:fs";
const M = [["小明","#3B82F6"],["小美","#EC4899"],["阿華","#F59E0B"],["Amy","#10B981"]];
const net = [["小明",8400],["小美",-1200],["阿華",-3600],["Amy",-3600]];
const cats = [["住宿",24000],["餐飲",18320],["交通",6000],["門票",3600],["購物",2080]];
const total = cats.reduce((a,c)=>a+c[1],0);
const exps = [
 ["12/14","晚餐 燒肉","餐飲","小明",3000,"🍖",4],["12/14","計程車","交通","阿華",600,"🚕",4],
 ["12/13","拉麵","餐飲","小明",315,"🍜",2,"¥1,500"],["12/13","還款","還款","小美→小明",800,"💵",0],
 ["12/13","飯店 2 晚","住宿","Amy",24000,"🏨",4],["12/12","門票 旭山動物園","門票","小美",3600,"🎟️",4],
 ["12/12","便利商店","購物","阿華",2080,"🛒",3],["12/12","機場接送","交通","小明",5400,"🚐",4]];
const transfers = [["阿華","小明",3600],["Amy","小明",3600],["小美","小明",1200]];
const f = n => n.toLocaleString("en-US");
const sg = n => (n>0?"+":n<0?"−":"")+f(Math.abs(n));
const col = Object.fromEntries(M);
const av = (n,s="") => `<span class="av ${s}" style="--c:${col[n]||'#94A3B8'}">${n[0]}</span>`;
function donut(pal){let a=0,r=42,C=2*Math.PI*r;return `<svg viewBox="0 0 100 100" class="donut" aria-label="分類圖">`+cats.map((c,i)=>{const l=c[1]/total*C;const s=`<circle r="${r}" cx="50" cy="50" fill="none" stroke="${pal[i]}" stroke-width="14" stroke-dasharray="${l-1.2} ${C}" stroke-dashoffset="${-a}" transform="rotate(-90 50 50)"/>`;a+=l;return s}).join("")+`<text x="50" y="47" class="dt1">總花費</text><text x="50" y="60" class="dt2">${f(total)}</text></svg>`;}
function pct(){let p=cats.map(c=>c[1]/total*100),fl=p.map(Math.floor),rem=100-fl.reduce((a,b)=>a+b,0);p.map((v,i)=>[v-fl[i],i]).sort((a,b)=>b[0]-a[0]).slice(0,rem).forEach(([,i])=>fl[i]++);return fl;}
const P = pct();
function pages(t){const me=net[0][1];return `
<section id="home" class="page on">
 <header class="top"><div><div class="ledger">北海道之旅</div><div class="sub">4 人・TWD・進行中</div></div>${av("小明","me")}</header>
 <div class="hero ${me>=0?'pos':'neg'}"><div class="hl">${me>=0?"你可以收回":"你要付出"}</div><div class="hv num">NT$ ${f(Math.abs(me))}</div><div class="hs">已付 20,000・應分 11,600</div><button class="cta" onclick="go('settle')">看怎麼結算 →</button></div>
 <h3>每人淨額</h3><div class="card list">${net.map(([n,v])=>`<div class="row">${av(n)}<span class="nm">${n}</span><span class="bar"><i style="width:${Math.abs(v)/84}%" class="${v>=0?'g':'r'}"></i></span><span class="num ${v>=0?'pos':'neg'}">${sg(v)}</span></div>`).join("")}</div>
 <h3>分類</h3><div class="card chart">${donut(t.pal)}<ul class="legend">${cats.map((c,i)=>`<li><i style="background:${t.pal[i]}"></i>${c[0]}<span class="num">${P[i]}%</span></li>`).join("")}</ul></div>
</section>
<section id="list" class="page">
 <header class="top"><div><div class="ledger">明細</div><div class="sub">8 筆・共 NT$ ${f(total)}</div></div><button class="ic" aria-label="搜尋">⌕</button></header>
 <div class="chips"><span class="chip on">全部</span><span class="chip">支出</span><span class="chip">還款</span><span class="chip">我付的</span></div>
 ${["12/14","12/13","12/12"].map(d=>`<div class="day">${d}</div><div class="card list">${exps.filter(e=>e[0]===d).map(e=>`<div class="row tap" onclick="go('edit')"><span class="em">${e[5]}</span><span class="nm2"><b>${e[1]}</b><small>${e[3]}${e[6]?` 付・${e[6]} 人分`:""}${e[7]?`・${e[7]}`:""}</small></span><span class="num amt">${f(e[4])}</span></div>`).join("")}</div>`).join("")}
</section>
<section id="edit" class="page">
 <header class="top"><button class="ic" onclick="go('list')" aria-label="返回">‹</button><div class="ledger c">編輯 #14</div><button class="ic del" aria-label="刪除">🗑</button></header>
 <div class="amtin"><span class="cur">NT$</span><span class="num big">3,000</span></div>
 <div class="card form">
  <label>項目<input value="晚餐 燒肉"></label>
  <label>幣別<div class="seg"><span class="on">TWD</span><span>JPY</span><span>USD</span></div></label>
  <label>分類<div class="chips wrap">${["餐飲","住宿","交通","門票","購物","其他"].map((c,i)=>`<span class="chip ${i?"":"on"}">${c}</span>`).join("")}</div></label>
  <label>誰付的<div class="pick">${M.map(([n],i)=>`<span class="pk ${i?"":"on"}">${av(n)}${n}</span>`).join("")}</div></label>
  <label>誰要分<div class="pick">${M.map(([n])=>`<span class="pk on">${av(n)}${n}<em>750</em></span>`).join("")}</div></label>
 </div>
 <div class="foot"><button class="ghost" onclick="go('list')">取消</button><button class="cta" onclick="go('list')">儲存</button></div>
</section>
<section id="settle" class="page">
 <header class="top"><div><div class="ledger">結算</div><div class="sub">最少 3 筆轉帳就能結清</div></div></header>
 ${transfers.map(([a,b,v])=>`<div class="card tr"><div class="who">${av(a)}<span class="arr">→</span>${av(b)}</div><div class="trt"><b>${a} 轉給 ${b}</b><small>${a==="小美"?"還沒還":"還沒還"}</small></div><div class="num neg tv">${f(v)}</div><button class="mini">標記已還</button></div>`).join("")}
 <div class="card done"><span>💵</span><div><b>小美 → 小明 800</b><small>12/13 已還款</small></div><span class="num pos">✓</span></div>
 <button class="cta wide">結清並封存這本帳</button>
 <p class="note">結清後帳本變成唯讀，機器人留在群組。舊帳本在「帳本」分頁查看。</p>
</section>`;}
const nav = `<nav class="tab">${[["home","⌂","首頁"],["list","☰","明細"],["edit","＋","新增"],["settle","⇄","結算"]].map(([id,i,l])=>`<button data-p="${id}" class="${id==="home"?"on":""} ${id==="edit"?"add":""}" onclick="go('${id}')"><span>${i}</span>${l}</button>`).join("")}</nav>`;
const base = `*{box-sizing:border-box;margin:0;padding:0}html,body{overflow-x:hidden}body{font-family:-apple-system,"PingFang TC","Noto Sans TC","Microsoft JhengHei",system-ui,sans-serif;background:var(--bg);color:var(--tx);-webkit-font-smoothing:antialiased}
.num{font-variant-numeric:tabular-nums;font-feature-settings:"tnum";font-family:var(--numf,inherit)}
.app{max-width:430px;margin:0 auto;min-height:100vh;padding:12px 16px 96px;position:relative}
.page{display:none}.page.on{display:block;animation:in .25s ease}@keyframes in{from{opacity:0;transform:translateY(6px)}}
.top{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 0 14px}.ledger{font-size:22px;font-weight:800;letter-spacing:-.01em}.ledger.c{flex:1;text-align:center;font-size:18px}.sub,small{color:var(--mt);font-size:13px}
.av{--c:#999;display:inline-grid;place-items:center;width:30px;height:30px;border-radius:50%;background:var(--c);color:#fff;font-size:13px;font-weight:700;flex:none}.av.me{width:36px;height:36px}
h3{font-size:14px;color:var(--mt);font-weight:700;margin:22px 2px 8px}
.card{background:var(--card);border-radius:var(--r);box-shadow:var(--sh);border:var(--bd)}
.list .row{display:flex;align-items:center;gap:10px;padding:12px 14px}.list .row+.row{border-top:1px solid var(--ln)}
.nm{width:44px;font-weight:600}.bar{flex:1;height:6px;background:var(--ln);border-radius:9px;overflow:hidden}.bar i{display:block;height:100%;border-radius:9px}.bar .g{background:var(--pos)}.bar .r{background:var(--neg)}
.pos{color:var(--pos)}.neg{color:var(--neg)}.list .num{width:64px;text-align:right;font-weight:700}
.hero{border-radius:var(--r);padding:20px;background:var(--hero);color:var(--herotx);box-shadow:var(--sh)}.hl{font-size:14px;opacity:.85}.hv{font-size:40px;font-weight:800;letter-spacing:-.02em;margin:4px 0}.hs{font-size:13px;opacity:.8}
.hero .cta{margin-top:14px;background:var(--herobtn);color:var(--herobtntx)}
.cta{border:0;border-radius:var(--br);background:var(--pri);color:#fff;font-weight:700;font-size:15px;padding:11px 16px;font-family:inherit}.cta.wide{width:100%;margin-top:18px;padding:14px}
.ghost{border:var(--bd2);border-radius:var(--br);background:transparent;color:var(--tx);font-weight:600;font-size:15px;padding:11px 16px;font-family:inherit}
.chart{display:flex;align-items:center;gap:16px;padding:16px}.donut{width:132px;flex:none}.dt1{font-size:8px;fill:var(--mt);text-anchor:middle}.dt2{font-size:11px;font-weight:800;fill:var(--tx);text-anchor:middle;font-variant-numeric:tabular-nums}
.legend{list-style:none;flex:1;display:grid;gap:7px;font-size:14px}.legend li{display:flex;align-items:center;gap:8px}.legend i{width:10px;height:10px;border-radius:3px}.legend .num{margin-left:auto;color:var(--mt)}
.chips{display:flex;gap:8px;overflow-x:auto;padding-bottom:4px;scrollbar-width:none}.chips.wrap{flex-wrap:wrap;overflow:visible}.chip{white-space:nowrap;padding:7px 13px;border-radius:999px;background:var(--chip);color:var(--tx);font-size:14px}.chip.on{background:var(--pri);color:#fff}
.day{font-size:13px;color:var(--mt);margin:16px 2px 6px;font-weight:600}.em{font-size:20px;width:34px;height:34px;display:grid;place-items:center;background:var(--chip);border-radius:10px;flex:none}
.nm2{flex:1;min-width:0;display:flex;flex-direction:column}.nm2 b{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.list .amt{width:auto;color:var(--tx)}
.ic{border:0;background:var(--chip);color:var(--tx);width:36px;height:36px;border-radius:12px;font-size:18px}.ic.del{color:var(--neg)}
.amtin{text-align:center;padding:10px 0 18px}.cur{color:var(--mt);font-size:18px;margin-right:6px}.big{font-size:48px;font-weight:800}
.form{padding:6px 14px}.form label{display:block;padding:12px 0;font-size:13px;color:var(--mt);font-weight:600}.form label+label{border-top:1px solid var(--ln)}
.form input{display:block;width:100%;margin-top:6px;border:0;background:var(--chip);border-radius:10px;padding:11px;font:inherit;font-size:16px;color:var(--tx)}
.form .chips,.seg,.pick{margin-top:8px}.seg{display:flex;background:var(--chip);border-radius:10px;padding:3px}.seg span{flex:1;text-align:center;padding:7px;border-radius:8px;color:var(--tx);font-size:14px}.seg .on{background:var(--card);box-shadow:0 1px 3px #0002;font-weight:700}
.pick{display:grid;grid-template-columns:1fr 1fr;gap:8px}.pk{display:flex;align-items:center;gap:8px;padding:8px;border-radius:12px;border:1.5px solid var(--ln);color:var(--tx);font-size:14px;font-weight:600}.pk.on{border-color:var(--pri);background:var(--sel)}.pk em{margin-left:auto;font-style:normal;color:var(--mt);font-variant-numeric:tabular-nums}
.foot{display:grid;grid-template-columns:1fr 2fr;gap:10px;margin-top:16px}
.tr{display:grid;grid-template-columns:auto 1fr auto;grid-template-areas:"w t v" "w t b";align-items:center;gap:4px 12px;padding:14px;margin-bottom:10px}.who{grid-area:w;display:flex;align-items:center;gap:2px}.arr{color:var(--mt)}.trt{grid-area:t;display:flex;flex-direction:column;min-width:0}.tv{grid-area:v;font-size:20px;font-weight:800;text-align:right}.mini{grid-area:b;border:0;background:var(--sel);color:var(--pri);border-radius:8px;font-size:12px;font-weight:700;padding:5px 8px;font-family:inherit}
.done{display:flex;align-items:center;gap:12px;padding:14px;opacity:.7}.done div{flex:1;display:flex;flex-direction:column}.note{font-size:13px;color:var(--mt);text-align:center;margin-top:10px;line-height:1.6}
.tab{position:fixed;bottom:0;left:50%;transform:translateX(-50%);width:100%;max-width:430px;display:grid;grid-template-columns:repeat(4,1fr);background:var(--navbg);backdrop-filter:blur(14px);border-top:1px solid var(--ln);padding:6px 6px calc(8px + env(safe-area-inset-bottom))}
.tab button{border:0;background:none;color:var(--mt);font-size:11px;display:flex;flex-direction:column;align-items:center;gap:2px;padding:4px;font-family:inherit}.tab span{font-size:20px;line-height:1}.tab .on{color:var(--pri);font-weight:700}
.theme{position:fixed;bottom:96px;right:max(12px,calc(50% - 203px));z-index:5;border:0;border-radius:999px;background:var(--chip);color:var(--tx);font-size:12px;padding:5px 10px;opacity:.85;font-family:inherit}
`;
const T = {
 a:{name:"A 乾淨極簡",file:"a-minimal.html",pal:["#2563EB","#60A5FA","#93C5FD","#1E3A8A","#CBD5E1"],
  light:"--bg:#F7F8FA;--card:#fff;--tx:#14171C;--mt:#6B7280;--ln:#ECEEF2;--pri:#2563EB;--pos:#15803D;--neg:#C62D32;--chip:#F1F3F6;--sel:#EEF4FF;--hero:#fff;--herotx:#14171C;--herobtn:#2563EB;--herobtntx:#fff;--navbg:#ffffffE6;--r:14px;--br:10px;--sh:none;--bd:1px solid #ECEEF2;--bd2:1px solid #D9DDE3",
  dark:"--bg:#0B0D10;--card:#15181D;--tx:#F3F4F6;--mt:#9CA3AF;--ln:#23272E;--pri:#60A5FA;--pos:#4ADE80;--neg:#F87171;--chip:#1E2228;--sel:#172235;--hero:#15181D;--herotx:#F3F4F6;--herobtn:#60A5FA;--herobtntx:#0B0D10;--navbg:#0B0D10E6;--bd:1px solid #23272E;--bd2:1px solid #333",
  extra:".hero{border:var(--bd)}.hero.pos .hv{color:var(--pos)}.hero.neg .hv{color:var(--neg)}"},
 b:{name:"B 柔和卡片",file:"b-soft.html",pal:["#8B5CF6","#F472B6","#FBBF24","#34D399","#94A3B8"],
  light:"--bg:#F4F1FA;--card:#fff;--tx:#2A2540;--mt:#857F99;--ln:#EFEAF7;--pri:#7C5CE0;--pos:#16A34A;--neg:#E0475B;--chip:#F3EFFB;--sel:#F1ECFF;--hero:linear-gradient(135deg,#A78BFA,#F0ABFC);--herotx:#fff;--herobtn:#ffffffE0;--herobtntx:#5B3FC4;--navbg:#ffffffD9;--r:22px;--br:999px;--sh:0 6px 24px #6D4AC71A;--bd:0",
  dark:"--bg:#16131F;--card:#211D2E;--tx:#EEEAF7;--mt:#A39DB8;--ln:#2E2940;--pri:#A78BFA;--pos:#4ADE80;--neg:#FB7185;--chip:#2A2539;--sel:#2D2547;--hero:linear-gradient(135deg,#5B3FC4,#A3489E);--herobtn:#ffffff26;--herobtntx:#fff;--navbg:#16131FD9;--sh:0 6px 24px #0006",
  extra:".hero{position:relative;overflow:hidden}.hero:after{content:'';position:absolute;right:-30px;top:-30px;width:140px;height:140px;border-radius:50%;background:#ffffff22}.em{border-radius:50%}.tab{left:50%;bottom:10px;width:calc(100% - 24px);max-width:406px;border-radius:24px;border:0;box-shadow:var(--sh)}"},
 c:{name:"C 大膽配色",file:"c-bold.html",pal:["#FF5A1F","#111111","#FFC800","#3D5AFE","#9E9E9E"],
  light:"--bg:#FFF8EC;--card:#fff;--tx:#111;--mt:#5E5A52;--ln:#111;--pri:#FF5A1F;--pos:#00875A;--neg:#E5232F;--chip:#FFEFD1;--sel:#FFE3D6;--hero:#111;--herotx:#FFC800;--herobtn:#FFC800;--herobtntx:#111;--navbg:#FFF8EC;--r:16px;--br:12px;--sh:4px 4px 0 #111;--bd:2px solid #111;--bd2:2px solid #111;--numf:ui-monospace,'SF Mono',Menlo,monospace",
  dark:"--bg:#0E0E0E;--card:#1A1A1A;--tx:#FFF8EC;--mt:#B8B2A6;--ln:#FFF8EC;--pri:#FF7A45;--pos:#3DDC97;--neg:#FF5964;--chip:#2A2520;--sel:#3A2216;--hero:#FFC800;--herotx:#111;--herobtn:#111;--herobtntx:#FFC800;--navbg:#0E0E0E;--sh:4px 4px 0 #FF7A45;--bd:2px solid #FFF8EC;--bd2:2px solid #FFF8EC",
  extra:".ledger{text-transform:uppercase;font-weight:900}.hv{font-size:44px}.list .row+.row{border-top:2px solid var(--ln)}.bar{border:1.5px solid var(--ln);height:10px;background:transparent}.chip{border:2px solid var(--tx);font-weight:700}.cta{border:2px solid #111;box-shadow:3px 3px 0 #111}.hero .cta{box-shadow:none}.tab{border-top:2px solid var(--ln)}.tab .add span{background:var(--pri);color:#fff;border:2px solid var(--tx);border-radius:10px;width:34px;height:26px;display:grid;place-items:center}.form label+label{border-top:2px dashed var(--ln)}.pk{border-width:2px}"}};

// ── 第 2 批：更現代、更簡約 ──
Object.assign(T, {
 d:{name:"D 黑白單色",file:"d-mono.html",pal:["#111","#6B6B6B","#9A9A9A","#BDBDBD","#D9D9D9"],
  light:"--bg:#fff;--card:#fff;--tx:#0A0A0A;--mt:#8A8A8A;--ln:#EFEFEF;--pri:#0A0A0A;--pos:#16A34A;--neg:#DC2626;--chip:#F5F5F5;--sel:#F5F5F5;--hero:transparent;--herotx:#0A0A0A;--herobtn:#0A0A0A;--herobtntx:#fff;--navbg:#ffffffEE;--r:0px;--br:999px;--sh:none;--bd:0;--bd2:1px solid #E5E5E5",
  dark:"--bg:#000;--card:#000;--tx:#FAFAFA;--mt:#7A7A7A;--ln:#1C1C1C;--pri:#FAFAFA;--pos:#22C55E;--neg:#EF4444;--chip:#141414;--sel:#141414;--herotx:#FAFAFA;--herobtn:#FAFAFA;--herobtntx:#000;--navbg:#000000EE;--bd2:1px solid #262626",
  pald:["#FAFAFA","#A3A3A3","#737373","#525252","#333"],
  extra:S=>`${S}.hero{padding:8px 2px 4px}${S}.hv{font-size:52px;font-weight:700;letter-spacing:-.04em}${S}.hero.pos .hv{color:var(--pos)}${S}.hero.neg .hv{color:var(--neg)}${S}.hl{opacity:1;color:var(--mt)}${S}h3{text-transform:none;font-size:12px;letter-spacing:.08em;margin-top:30px}${S}.list .row{padding:14px 2px}${S}.form{padding:0}${S}.tr{padding:16px 2px;margin:0;border-bottom:1px solid var(--ln)}${S}.done{padding:16px 2px}${S}.chart{padding:8px 0}${S}.em{background:none;font-size:22px}${S}.chip.on{color:var(--bg)}${S}.cta{color:var(--bg)}${S}.mini{background:var(--chip);color:var(--tx)}${S}.ledger{font-weight:700;font-size:26px;letter-spacing:-.03em}${S}.av{--c:#0A0A0A!important;background:var(--chip);color:var(--tx);border:1px solid var(--ln)}${S}.pk.on{border-color:var(--tx)}${S}.donut circle:nth-of-type(1),${S}.legend li:first-child i{stroke:var(--tx);background:var(--tx)!important}`},
 e:{name:"E 霧面玻璃",file:"e-glass.html",pal:["#0EA5E9","#6366F1","#22D3EE","#A78BFA","#CBD5E1"],
  light:"--bg:radial-gradient(120% 60% at 0% 0%,#DCEBFF 0%,transparent 60%),radial-gradient(100% 60% at 100% 30%,#EDE4FF 0%,transparent 60%),#F6F8FC;--card:#FFFFFFB3;--tx:#0F172A;--mt:#64748B;--ln:#E2E8F080;--pri:#4F46E5;--pos:#059669;--neg:#E11D48;--chip:#FFFFFF99;--sel:#EEF2FFCC;--hero:#FFFFFFB3;--herotx:#0F172A;--herobtn:#0F172A;--herobtntx:#fff;--navbg:#FFFFFF99;--r:24px;--br:16px;--sh:0 8px 32px #1E293B12,inset 0 1px 0 #fff;--bd:1px solid #FFFFFFCC;--bd2:1px solid #CBD5E1",
  dark:"--bg:radial-gradient(120% 60% at 0% 0%,#1E2A5A 0%,transparent 60%),radial-gradient(100% 60% at 100% 30%,#3B1E5A 0%,transparent 60%),#070A14;--card:#FFFFFF0F;--tx:#F1F5F9;--mt:#94A3B8;--ln:#FFFFFF14;--pri:#818CF8;--pos:#34D399;--neg:#FB7185;--chip:#FFFFFF12;--sel:#818CF822;--hero:#FFFFFF0F;--herotx:#F1F5F9;--herobtn:#F1F5F9;--herobtntx:#070A14;--navbg:#070A1499;--sh:0 8px 32px #0008,inset 0 1px 0 #FFFFFF14;--bd:1px solid #FFFFFF1A;--bd2:1px solid #FFFFFF26",
  extra:S=>`${S}body{background-attachment:fixed}${S}.card,${S}.hero{backdrop-filter:blur(20px) saturate(1.4);-webkit-backdrop-filter:blur(20px) saturate(1.4)}${S}.hero{border:var(--bd)}${S}.hero.pos .hv{color:var(--pos)}${S}.hero.neg .hv{color:var(--neg)}${S}.hv{font-weight:700}${S}.tab{bottom:12px;width:calc(100% - 32px);max-width:398px;border-radius:22px;border:var(--bd);box-shadow:var(--sh)}${S}.em{border-radius:12px}`},
 f:{name:"F 北歐暖灰",file:"f-nordic.html",pal:["#5B7B6A","#C08B5C","#A3B5A6","#D9C3A5","#B8B2A7"],
  light:"--bg:#F5F3EF;--card:#FDFCFA;--tx:#2B2A27;--mt:#8C877E;--ln:#ECE8E1;--pri:#3F5E4E;--pos:#3E7D52;--neg:#B5473A;--chip:#EFECE6;--sel:#E7EEE9;--hero:#3F5E4E;--herotx:#F5F3EF;--herobtn:#F5F3EF;--herobtntx:#3F5E4E;--navbg:#F5F3EFEE;--r:28px;--br:999px;--sh:0 1px 2px #2B2A270A;--bd:0;--bd2:1px solid #DCD6CC",
  dark:"--bg:#1B1C1A;--card:#242522;--tx:#ECE9E2;--mt:#9A958B;--ln:#30312D;--pri:#9DBBA8;--pos:#7FC596;--neg:#E08A7C;--chip:#2C2D29;--sel:#2C3A31;--hero:#2C3A31;--herotx:#ECE9E2;--herobtn:#9DBBA8;--herobtntx:#1B1C1A;--navbg:#1B1C1AEE;--bd2:1px solid #3A3B36",
  extra:S=>`${S}body{font-weight:400}${S}.app{padding-left:20px;padding-right:20px}${S}.hero{padding:26px 24px}${S}.hv{font-weight:600;font-size:42px}${S}.hero.pos .hv{color:#CDEBD5}${S}.ledger{font-weight:600}${S}h3{font-weight:600;margin-top:28px}${S}.list .row{padding:14px 18px}${S}.em{border-radius:50%}${S}.bar{height:4px}`}
});
const NEW=["d","e","f"];
function css(t,S){const root=S?`:root[data-s=${S}]`:":root";const sc=S?`[data-s=${S}] `:"";return `${root}{${t.light}}@media(prefers-color-scheme:dark){${root}:not(.light){${t.dark}}}${root}.dark{${t.dark}}`+(typeof t.extra==="function"?t.extra(sc):t.extra);}
for (const [k,t] of Object.entries(T)) {
 const html = `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="color-scheme" content="light dark"><title>分帳 網頁 ${t.name}</title>
<style>${base}${css(t,'')}</style></head><body>
<button class="theme" onclick="tg()">◐ 深淺</button><div class="app">${pages(t)}</div>${nav}
<script>function go(p){document.querySelectorAll('.page').forEach(e=>e.classList.toggle('on',e.id===p));document.querySelectorAll('.tab button').forEach(b=>b.classList.toggle('on',b.dataset.p===p));scrollTo(0,0)}
function tg(){const r=document.documentElement,d=r.classList.contains('dark')||(!r.classList.contains('light')&&matchMedia('(prefers-color-scheme:dark)').matches);r.classList.remove('dark','light');r.classList.add(d?'light':'dark')}
const q=new URLSearchParams(location.search);if(q.get('p'))go(q.get('p'));if(q.get('t'))document.documentElement.classList.add(q.get('t'))</script></body></html>`;
 writeFileSync(new URL(t.file, import.meta.url), html);
 console.log(t.file, html.length);
}
// 一個檔案切換 D/E/F，方便在聊天室一次比較
{const pk=`<div class="sw">${NEW.map(k=>`<button onclick="ss('${k}')" data-k="${k}">${T[k].name}</button>`).join("")}</div>`;
const html=`<!doctype html><html lang="zh-Hant" data-s="d"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="color-scheme" content="light dark"><title>分帳 網頁 現代簡約 D／E／F</title>
<style>${base}${NEW.map(k=>css(T[k],k)).join("")}.sw{display:flex;gap:6px;max-width:430px;margin:0 auto;padding:10px 16px 0}.sw button{flex:1;border:1px solid var(--ln);background:var(--chip);color:var(--tx);border-radius:999px;font:inherit;font-size:12px;padding:7px 4px}.sw .on{background:var(--pri);color:var(--bg);border-color:var(--pri);font-weight:700}</style></head><body>
${pk}<button class="theme" onclick="tg()">◐ 深淺</button><div class="app">${pages(T.d)}</div>${nav}
<script>const PAL=${JSON.stringify(Object.fromEntries(NEW.map(k=>[k,T[k].pal])))};function ss(k){document.documentElement.dataset.s=k;document.querySelectorAll('.sw button').forEach(b=>b.classList.toggle('on',b.dataset.k===k));const p=PAL[k];document.querySelectorAll('.donut circle').forEach((c,i)=>c.setAttribute('stroke',p[i]));document.querySelectorAll('.legend i').forEach((e,i)=>e.style.background=p[i])}
function go(p){document.querySelectorAll('.page').forEach(e=>e.classList.toggle('on',e.id===p));document.querySelectorAll('.tab button').forEach(b=>b.classList.toggle('on',b.dataset.p===p));scrollTo(0,0)}
function tg(){const r=document.documentElement,d=r.classList.contains('dark')||(!r.classList.contains('light')&&matchMedia('(prefers-color-scheme:dark)').matches);r.classList.remove('dark','light');r.classList.add(d?'light':'dark')}
const q=new URLSearchParams(location.search);ss(q.get('s')||'d');if(q.get('p'))go(q.get('p'));if(q.get('t'))document.documentElement.classList.add(q.get('t'))</script></body></html>`;
writeFileSync(new URL("modern-def.html", import.meta.url), html);console.log("modern-def.html", html.length);}
