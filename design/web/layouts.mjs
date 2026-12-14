// F 北歐暖灰風格下的 3 種版型（純畫面、假資料、無外部資源）
import { writeFileSync } from "node:fs";
const L="--bg:#F5F3EF;--card:#FDFCFA;--tx:#2B2A27;--mt:#8C877E;--ln:#ECE8E1;--pri:#3F5E4E;--pos:#3E7D52;--neg:#B5473A;--chip:#EFECE6;--sel:#E7EEE9;--hero:#3F5E4E;--herotx:#F5F3EF;--acc:#C08B5C";
const D="--bg:#1B1C1A;--card:#242522;--tx:#ECE9E2;--mt:#9A958B;--ln:#30312D;--pri:#9DBBA8;--pos:#7FC596;--neg:#E08A7C;--chip:#2C2D29;--sel:#2C3A31;--hero:#2C3A31;--herotx:#ECE9E2;--acc:#D9A77A";
const C={小明:"#5B7B6A",小美:"#C08B5C",阿華:"#8E7CA8",Amy:"#6E8FA8"};
const av=(n,s=30)=>`<span class="av" style="background:${C[n]};width:${s}px;height:${s}px;font-size:${s*.42}px">${n[0]}</span>`;
const net=[["小美",-1200],["阿華",-3600],["Amy",-3600]];
const exps=[["🍖","晚餐 燒肉","小明",3000,"12/14"],["🚕","計程車","阿華",600,"12/14"],["🍜","拉麵","小明",315,"12/13"],["🏨","飯店 2 晚","Amy",24000,"12/13"],["🎟️","旭山動物園","小美",3600,"12/12"]];
const cats=[["住宿",44,"#5B7B6A"],["餐飲",34,"#C08B5C"],["交通",11,"#A3B5A6"],["門票",7,"#D9C3A5"],["購物",4,"#B8B2A7"]];
const f=n=>n.toLocaleString("en-US");
const stack=`<div class="stack">${cats.map(c=>`<i style="width:${c[1]}%;background:${c[2]}"></i>`).join("")}</div><div class="lg">${cats.map(c=>`<span><i style="background:${c[2]}"></i>${c[0]} <b class="num">${c[1]}%</b></span>`).join("")}</div>`;
const row=e=>`<div class="r"><span class="em">${e[0]}</span><span class="t"><b>${e[1]}</b><small>${e[2]} 付・${e[4]}</small></span><span class="num">${f(e[3])}</span></div>`;

const v1=`<div class="v" id="v1">
<div class="hd"><div><div class="tt">北海道之旅</div><div class="mt">4 人・進行中</div></div>${av("小明",34)}</div>
<div class="quick"><span class="qi">記一筆，例如「晚餐 3000」</span><button class="qb">＋</button></div>
<div class="sum"><div><small>你可以收回</small><div class="big num pos">8,400</div></div><div class="vr"></div><div><small>總花費</small><div class="mid num">54,000</div></div></div>
<div class="sec">要轉的錢 <a>全部 3 筆</a></div>
<div class="card">${net.map(([n,v])=>`<div class="r">${av(n)}<span class="t"><b>${n} → 你</b><small>還沒還</small></span><span class="num pos">${f(-v)}</span></div>`).join("")}</div>
<div class="sec">最近 <a>明細</a></div>
<div class="card">${exps.slice(0,4).map(row).join("")}</div>
<div class="sec">分類</div><div class="card pad">${stack}</div>
<div class="note">版型 1｜單頁捲動：所有東西在一頁往下滑，最上面直接打字記帳，跟在 LINE 打字一樣；沒有底部分頁。</div>
</div>`;

const v2=`<div class="v" id="v2">
<div class="hd"><div class="tt">北海道之旅</div><button class="ic">⚙︎</button></div>
<div class="as">示範：誰打開 <span class="on" onclick="who(0)">小明</span><span onclick="who(1)">小美</span><span onclick="who(2)">小美已結清</span></div>
<div class="seg"><span class="on">總覽</span><span>明細</span><span>結算</span><span>帳本</span></div>
<div class="grid">
 <div class="tile hero2" id="me"><div class="who2">${av("小明",26)}<small>小明，你可以收回</small></div><div class="big num">8,400</div><small>你已付 20,000・你該分 11,600</small></div>
 <div class="tile"><small>總花費</small><div class="mid num">54,000</div><small>8 筆</small></div>
 <div class="tile"><small>待轉帳</small><div class="mid num">3 <span class="u">筆</span></div><small>最少轉帳數</small></div>
 <div class="tile wide"><small>分類</small>${(()=>{let a=0;const g=cats.map(c=>{const s=`${c[2]} ${a}% ${a+c[1]}%`;a+=c[1];return s}).join(",");return `<div class="pie"><div class="pc" style="background:conic-gradient(${g})"><span><small>總花費</small><b class="num">54,000</b></span></div><ul>${cats.map(c=>`<li><i style="background:${c[2]}"></i>${c[0]}<b class="num">${c[1]}%</b></li>`).join("")}</ul></div>`})()}</div>
 <div class="tile wide"><small>每人淨額</small>${[["小明",8400],...net].map(([n,v])=>`<div class="pr">${av(n,24)}<span>${n}</span><span class="bar"><i class="${v>0?"g":"r"}" style="width:${Math.abs(v)/84}%"></i></span><b class="num ${v>0?"pos":"neg"}">${v>0?"+":"−"}${f(Math.abs(v))}</b></div>`).join("")}</div>
</div>
<button class="fab">＋ 新增一筆</button>
<div class="note">版型 2｜儀表板：上方分段切換頁面，總覽是 2 欄的數字方塊；分類改成圓餅圖。最上面那格是「打開的人自己的」金額：網頁從 LINE 打開時知道你是誰，所以每個人看到的是自己的數字，旁邊寫名字避免誤會；全體的帳看下面的「每人淨額」。上方可以切換小明（要收錢）、小美（要付錢）、小美轉帳後（已結清）三種狀態。</div>
</div>`;

const v3=`<div class="v" id="v3">
<div class="hd"><div><div class="tt">北海道之旅</div><div class="mt">點一個人看你們之間的帳</div></div></div>
<div class="ppl">${[["小明",8400,1],["小美",-1200],["阿華",-3600],["Amy",-3600]].map(([n,v,me])=>`<div class="p ${me?"on":""}">${av(n,52)}<b>${me?"你":n}</b><small class="num ${v>0?"pos":"neg"}">${v>0?"+":"−"}${f(Math.abs(v))}</small></div>`).join("")}</div>
<div class="card pad rel"><div class="rt">你和大家</div>${net.map(([n,v])=>`<div class="rl">${av(n,26)}<span>${n} 要給你</span><b class="num pos">${f(-v)}</b><button class="mini">提醒</button></div>`).join("")}<div class="tot"><span>合計可收回</span><b class="num pos">8,400</b></div></div>
<div class="sec">你付過的</div><div class="card">${exps.filter(e=>e[2]==="小明").map(row).join("")}</div>
<div class="sheet"><div class="grab"></div><div class="st">新增一筆</div><div class="amt"><span>NT$</span><b class="num">3,000</b></div><div class="chips">${["餐飲","住宿","交通","門票"].map((c,i)=>`<span class="${i?"":"on"}">${c}</span>`).join("")}</div><div class="who">誰要分 ${["小明","小美","阿華","Amy"].map(n=>av(n,26)).join("")}<em>每人 750</em></div><button class="cta">儲存</button></div>
<div class="note">版型 3｜以人為中心：上方是成員頭像，直接看「誰欠你、你欠誰」；新增用底部彈出的面板，不用換頁。</div>
</div>`;

const css=`:root{${L}}@media(prefers-color-scheme:dark){:root:not(.light){${D}}}:root.dark{${D}}
*{box-sizing:border-box;margin:0;padding:0}html,body{overflow-x:hidden}body{font-family:-apple-system,"PingFang TC","Noto Sans TC",system-ui,sans-serif;background:var(--bg);color:var(--tx);-webkit-font-smoothing:antialiased}
.num{font-variant-numeric:tabular-nums}.pos{color:var(--pos)}.neg{color:var(--neg)}small,.mt{color:var(--mt);font-size:13px}
.bar0{max-width:430px;margin:0 auto;display:flex;gap:6px;padding:10px 20px 0}.bar0 button{flex:1;border:1px solid var(--ln);background:var(--chip);color:var(--tx);border-radius:999px;font:inherit;font-size:13px;padding:7px}.bar0 .on{background:var(--pri);color:var(--bg);border-color:var(--pri);font-weight:700}
.wrap{max-width:430px;margin:0 auto;padding:6px 20px 120px}.v{display:none}.v.on{display:block}
.hd{display:flex;justify-content:space-between;align-items:center;padding:14px 0}.tt{font-size:24px;font-weight:600;letter-spacing:-.01em}
.av{display:inline-grid;place-items:center;border-radius:50%;color:#fff;font-weight:700;flex:none}
.card{background:var(--card);border-radius:24px;box-shadow:0 1px 2px #0000000A}.pad{padding:16px 18px}
.r{display:flex;align-items:center;gap:12px;padding:13px 18px}.r+.r{border-top:1px solid var(--ln)}.t{flex:1;min-width:0;display:flex;flex-direction:column}.t b{font-weight:500}.r .num{font-weight:600}
.em{width:34px;height:34px;border-radius:50%;background:var(--chip);display:grid;place-items:center;font-size:18px;flex:none}
.sec{display:flex;justify-content:space-between;font-size:14px;font-weight:600;color:var(--mt);margin:24px 4px 10px}.sec a{color:var(--pri);font-weight:500}
.quick{display:flex;align-items:center;gap:8px;background:var(--card);border-radius:999px;padding:6px 6px 6px 18px;border:1px solid var(--ln)}.qi{flex:1;color:var(--mt);font-size:15px}.qb{width:40px;height:40px;border-radius:50%;border:0;background:var(--pri);color:var(--bg);font-size:22px}
.sum{display:flex;align-items:center;gap:18px;padding:24px 4px 4px}.big{font-size:44px;font-weight:600;letter-spacing:-.02em}.mid{font-size:26px;font-weight:600}.vr{width:1px;align-self:stretch;background:var(--ln)}.u{font-size:14px;color:var(--mt)}
.stack{display:flex;height:10px;border-radius:9px;overflow:hidden;gap:2px;margin:10px 0}.stack i{display:block}.lg{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:13px;color:var(--mt)}.lg span{display:flex;align-items:center;gap:5px}.lg i{width:8px;height:8px;border-radius:50%}.lg b{color:var(--tx);font-weight:500}
.note{margin-top:22px;font-size:13px;line-height:1.7;color:var(--mt);background:var(--chip);border-radius:16px;padding:12px 14px}
.ic{border:0;background:var(--chip);color:var(--tx);width:38px;height:38px;border-radius:50%;font-size:18px}
.seg{display:flex;background:var(--chip);border-radius:999px;padding:4px;margin-bottom:16px}.seg span{flex:1;text-align:center;padding:8px 0;border-radius:999px;font-size:14px;color:var(--mt)}.seg .on{background:var(--card);color:var(--tx);font-weight:600;box-shadow:0 1px 3px #0001}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.tile{background:var(--card);border-radius:24px;padding:16px;display:flex;flex-direction:column;gap:4px;min-width:0}.tile.wide,.hero2{grid-column:1/-1}.hero2{background:var(--hero);color:var(--herotx)}.hero2 small{color:var(--herotx);opacity:.75}
.pr{display:flex;align-items:center;gap:8px;padding:6px 0;font-size:14px}.pr span:nth-child(2){width:36px}.pr b{width:58px;text-align:right;font-weight:600}.bar{flex:1;height:4px;background:var(--ln);border-radius:9px;overflow:hidden}.bar i{display:block;height:100%}.bar .g{background:var(--pos)}.bar .r{background:var(--neg)}
.fab{position:fixed;right:max(20px,calc(50% - 195px));bottom:24px;border:0;background:var(--pri);color:var(--bg);font:inherit;font-weight:600;font-size:15px;padding:14px 20px;border-radius:999px;box-shadow:0 6px 20px #3F5E4E40}
.ppl{display:flex;gap:14px;overflow-x:auto;padding:4px 2px 16px;scrollbar-width:none}.p{display:flex;flex-direction:column;align-items:center;gap:4px;min-width:64px;padding:10px 6px;border-radius:20px}.p.on{background:var(--sel)}.p b{font-size:14px;font-weight:600}
.rt{font-weight:600;margin-bottom:8px}.rl{display:flex;align-items:center;gap:10px;padding:9px 0;font-size:15px}.rl>span:not(.av){flex:1}.rl b{font-weight:600}.mini{border:0;background:var(--chip);color:var(--pri);border-radius:999px;font:inherit;font-size:12px;padding:5px 10px}.tot{display:flex;justify-content:space-between;border-top:1px solid var(--ln);margin-top:6px;padding-top:12px;font-weight:600}
.sheet{margin-top:22px;background:var(--card);border-radius:28px 28px 0 0;padding:10px 20px 20px;box-shadow:0 -8px 30px #0000001A}.grab{width:40px;height:5px;border-radius:9px;background:var(--ln);margin:0 auto 12px}.st{font-weight:600;text-align:center}.amt{text-align:center;padding:12px 0}.amt span{color:var(--mt);margin-right:6px}.amt b{font-size:40px;font-weight:600}
.chips{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}.chips span{padding:7px 14px;border-radius:999px;background:var(--chip);font-size:14px}.chips .on{background:var(--pri);color:var(--bg)}
.who{display:flex;align-items:center;gap:4px;margin:14px 0;font-size:14px;color:var(--mt)}.who em{margin-left:auto;font-style:normal;color:var(--tx);font-variant-numeric:tabular-nums}
.cta{width:100%;border:0;background:var(--pri);color:var(--bg);font:inherit;font-weight:600;font-size:16px;padding:14px;border-radius:999px}
.pie{display:flex;align-items:center;gap:18px;margin-top:8px}.pc{width:124px;height:124px;border-radius:50%;flex:none;display:grid;place-items:center}.pc span{width:72px;height:72px;border-radius:50%;background:var(--card);display:flex;flex-direction:column;align-items:center;justify-content:center}.pc small{font-size:11px}.pc b{font-size:15px;font-weight:600}.pie ul{list-style:none;flex:1;display:grid;gap:7px;font-size:14px}.pie li{display:flex;align-items:center;gap:8px}.pie li i{width:9px;height:9px;border-radius:50%}.pie li b{margin-left:auto;font-weight:500;color:var(--mt)}
.who2{display:flex;align-items:center;gap:8px}.hero2.neg2{background:var(--card);color:var(--tx);border:1.5px solid var(--neg)}.hero2.neg2 small{color:var(--mt);opacity:1}.hero2.neg2 .big{color:var(--neg)}.hero2.set2{background:var(--card);color:var(--tx);border:1.5px solid var(--ln)}.hero2.set2 small{color:var(--mt);opacity:1}.hero2.set2 .big{color:var(--mt)}
.as{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--mt);margin:-4px 0 12px}.as span{white-space:nowrap;padding:4px 10px;border-radius:999px;background:var(--chip);color:var(--tx);cursor:pointer}.as .on{background:var(--pri);color:var(--bg)}
.theme{position:fixed;left:max(16px,calc(50% - 199px));bottom:24px;border:0;border-radius:999px;background:var(--chip);color:var(--tx);font:inherit;font-size:12px;padding:6px 11px}`;
const html=`<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="color-scheme" content="light dark"><title>分帳 網頁 F 風格 3 種版型</title><style>${css}</style></head><body>
<div class="bar0">${[1,2,3].map(i=>`<button data-v="${i}" onclick="sv(${i})">版型 ${i}</button>`).join("")}</div>
<div class="wrap">${v1}${v2}${v3}</div><button class="theme" onclick="tg()">◐ 深淺</button>
<script>function sv(i){document.querySelectorAll('.v').forEach(e=>e.classList.toggle('on',e.id==='v'+i));document.querySelectorAll('.bar0 button').forEach(b=>b.classList.toggle('on',b.dataset.v==i));document.querySelector('.fab').style.display=i==2?'':'none';scrollTo(0,0)}
const W=[["小明","#5B7B6A","小明，你可以收回","8,400","你已付 20,000・你該分 11,600",0],["小美","#C08B5C","小美，你要付","1,200","你已付 10,400・你該分 11,600",1],["小美","#C08B5C","小美，你已經結清了","0","你已付 11,600・你該分 11,600",2]];
function who(i){const w=W[i],m=document.getElementById('me');m.classList.toggle('neg2',w[5]===1);m.classList.toggle('set2',w[5]===2);m.querySelector('.av').textContent=w[0][0];m.querySelector('.av').style.background=w[1];m.querySelector('.who2 small').textContent=w[2];m.querySelector('.big').textContent=w[3];m.querySelector(':scope>small').textContent=w[4];document.querySelectorAll('.as span').forEach((s,j)=>s.classList.toggle('on',j===i))}
function tg(){const r=document.documentElement,d=r.classList.contains('dark')||(!r.classList.contains('light')&&matchMedia('(prefers-color-scheme:dark)').matches);r.classList.remove('dark','light');r.classList.add(d?'light':'dark')}
const q=new URLSearchParams(location.search);sv(q.get('v')||1);if(q.get('w'))who(+q.get('w'));if(q.get('t'))document.documentElement.classList.add(q.get('t'))</script></body></html>`;
writeFileSync(new URL("f-layouts.html",import.meta.url),html);console.log("f-layouts.html",html.length);
