// 版型 2 + F 北歐暖灰：網頁全部頁面（純畫面、假資料、無外部資源）。共用樣式取自 f-layouts.html。
import { readFileSync, writeFileSync } from "node:fs";
const base=readFileSync(new URL("f-layouts.html",import.meta.url),"utf8").match(/<style>([\s\S]*?)<\/style>/)[1];
const C={小明:"#5B7B6A",小美:"#C08B5C",阿華:"#8E7CA8",Amy:"#6E8FA8"};
const av=(n,s=30)=>`<span class="av" style="background:${C[n]||"#B8B2A7"};width:${s}px;height:${s}px;font-size:${s*.42}px">${n[0]}</span>`;
const f=n=>n.toLocaleString("en-US");
const CAT={餐飲:["","#C08B5C","#C08B5C"],住宿:["","#5B7B6A","#5B7B6A"],交通:["","#A3B5A6","#7E9A84"],門票活動:["","#D9C3A5","#B39468"],購物:["","#B8B2A7","#8E877C"],其他:["","#CFC9BE","#A39E94"]};
// 項目, 付款人, 金額(TWD), 分類, 日期, 原幣別註記
const E=[["晚餐 燒肉","小明",3000,"餐飲","12/14"],["計程車","阿華",600,"交通","12/14"],["拉麵","小明",900,"餐飲","12/13","JPY 4,500"],["藥妝","小美",2400,"購物","12/13"],["民宿 1 晚","Amy",6000,"住宿","12/13"],["海鮮丼","小美",6300,"餐飲","12/12"],["咖啡","Amy",900,"餐飲","12/12"],["旭山動物園","小美",3600,"門票活動","12/12"],["JR 周遊券","阿華",9300,"交通","12/11"],["機場接送","Amy",3000,"交通","12/11"],["飯店 2 晚","小明",18000,"住宿","12/11"]];
const IC={餐飲:'<path d="M7 3v18M4.5 3v5a2.5 2.5 0 0 0 5 0V3M17 21V3c-2.2 1-3.5 3.5-3.5 7 0 1.5 1 2.5 3.5 2.5"/>',住宿:'<path d="M3 19V6M3 15h18v4M21 15v-3a3 3 0 0 0-3-3h-7v6"/><circle cx="7" cy="12" r="1.7"/>',交通:'<path d="M4 17h16v-4l-2.2-5H6.2L4 13zM6.5 17v2M17.5 17v2M4 13h16"/>',門票活動:'<path d="M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4zM14 7v2.5M14 11v2M14 15.5V17"/>',購物:'<path d="M5.5 8h13l-1 12h-11zM9 8V6.5a3 3 0 0 1 6 0V8"/>',其他:'<circle cx="6" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18" cy="12" r="1.2"/>',
search:'<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.3-4.3"/>',set:'<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',book:'<path d="M6 4h12v16H8a2 2 0 0 1-2-2zM6 16a2 2 0 0 1 2-2h10"/>',lock:'<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3"/>',rec:'<path d="M6 3.5h12v17l-2.4-1.5-2.4 1.5-2.4-1.5-2.4 1.5-2.4-1.5zM9.5 9h5M9.5 13h5"/>',info:'<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 7.8v.1"/>',warn:'<path d="M12 4l9 16H3zM12 10v4M12 17v.1"/>',eye:'<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',ref:'<path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v4h-4"/>',copy:'<rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/>',bell:'<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5h4"/>',more:'<circle cx="5.5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18.5" cy="12" r="1.3"/>',trash:'<path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13"/>',check:'<path d="M5 12.5l4.5 4.5L19 7.5"/>',plus:'<path d="M12 5v14M5 12h14"/>',pen:'<path d="M4 20l4-1 11-11-3-3L5 16zM14 7l3 3"/>',user:'<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',cash:'<rect x="3" y="6.5" width="18" height="11" rx="2.5"/><circle cx="12" cy="12" r="2.5"/>',fx:'<path d="M4 8h13l-3-3M20 16H7l3 3"/>',clock:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'};
const I=(k,z=20)=>`<svg class="ico" width="${z}" height="${z}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${IC[k]}</svg>`;
const ce=(k)=>`<span class="em ln">${I(k,22)}</span>`;
const TOT=E.reduce((a,e)=>a+e[2],0); // 54,000
const M=["小明","小美","阿華","Amy"],SH=TOT/4;
const paid=n=>E.filter(e=>e[1]===n).reduce((a,e)=>a+e[2],0);
const NET=M.map(n=>[n,paid(n)-SH]); // 小明 +8400、小美 −1200、阿華 −3600、Amy −3600
const TR=NET.filter(x=>x[1]<0).sort((a,b)=>a[1]-b[1]).map(([n,v])=>[n,"小明",-v]);
// 分類占比：最大餘數法（R-SET-09）
const catAmt=Object.keys(CAT).map(k=>[k,E.filter(e=>e[3]===k).reduce((a,e)=>a+e[2],0)]).filter(x=>x[1]);
const pct=(()=>{const r=catAmt.map(([k,a])=>{const x=a*100/TOT;return[k,Math.floor(x),x-Math.floor(x),a]});let left=100-r.reduce((s,x)=>s+x[1],0);[...r].sort((a,b)=>b[2]-a[2]).slice(0,left).forEach(x=>x[1]++);return r.sort((a,b)=>b[3]-a[3])})();
const row=(e,i)=>`<div class="r tap" onclick="go('edit')">${ce(e[3])}<span class="t"><b>${e[0]}</b><small>${e[1]} 付・${e[4]}${e[5]?"・"+e[5]:""}</small></span><span class="num">${f(e[2])}</span></div>`;
const hdr=(t,sub="",right=`<span class="hdi"><button class="ic" onclick="go('log')" title="更動紀錄">${I("clock")}</button><button class="ic">${I("set")}</button></span>`)=>`<div class="hd"><div><div class="tt">${t}</div>${sub?`<div class="mt">${sub}</div>`:""}</div>${right}</div>`;
const seg=on=>`<div class="seg">${[["總覽","home"],["明細","list"],["結算","settle"],["帳本","books"]].map(([t,k])=>`<span class="${k===on?"on":""}" onclick="go('${k}')">${t}</span>`).join("")}</div>`;
const fab=`<button class="fab2" onclick="go('add')">＋ 新增一筆</button>`;
const note=t=>`<div class="note">${t}</div>`;

const S={};
S.home=`${hdr("北海道之旅")}
<div class="as">示範：誰打開 <span class="on" onclick="who(0)">小明</span><span onclick="who(1)">小美</span><span onclick="who(2)">小美已結清</span></div>
${seg("home")}<div class="grid">
<div class="tile hero2" id="me"><div class="who2">${av("小明",26)}<small>小明，你可以收回</small></div><div class="big num">8,400</div><small>你已付 21,900・你該分 13,500</small></div>
<div class="tile"><small>總花費</small><div class="mid num">${f(TOT)}</div><small>${E.length} 筆</small></div>
<div class="tile"><small>待轉帳</small><div class="mid num">${TR.length} <span class="u">筆</span></div><small>最少轉帳數</small></div>
<div class="tile wide"><small>分類</small>${(()=>{let a=0;const g=pct.map(c=>{const s=`${CAT[c[0]][1]} ${a}% ${a+c[1]}%`;a+=c[1];return s}).join(",");return `<div class="pie"><div class="pc" style="background:conic-gradient(${g})"><span><small>總花費</small><b class="num">${f(TOT)}</b></span></div><ul>${pct.map(c=>`<li><i style="background:${CAT[c[0]][1]}"></i>${c[0]}<b class="num">${c[1]}%</b></li>`).join("")}</ul></div>`})()}</div>
<div class="tile wide"><small>每人淨額</small>${NET.map(([n,v])=>`<div class="pr">${av(n,24)}<span>${n}</span><span class="bar"><i class="${v>0?"g":"r"}" style="width:${Math.abs(v)/84}%"></i></span><b class="num ${v>0?"pos":"neg"}">${v>0?"+":"−"}${f(Math.abs(v))}</b></div>`).join("")}</div>
</div>${fab}
${note("總覽：最上面那格是打開的人自己的金額，標題帶名字；結清的人看到灰色的「你已經結清了」。分類占比用最大餘數法，加起來剛好 100%。")}`;

S.list=`${hdr("北海道之旅")}${seg("list")}
<div class="search">${I("search",18)}<span>搜尋項目，例如「拉麵」</span></div>
<div class="fl"><b>付款人</b><span class="on">全部</span>${M.map(n=>`<span>${n}</span>`).join("")}</div>
<div class="fl"><b>分類</b><span class="on">全部</span>${catAmt.map(c=>`<span>${c[0]}</span>`).join("")}</div>
${["12/14","12/13","12/12","12/11"].map(d=>{const g=E.filter(e=>e[4]===d);return `<div class="sec"><span>${d}</span><span class="num">${f(g.reduce((a,e)=>a+e[2],0))}</span></div><div class="card">${g.map(row).join("")}</div>`}).join("")}
${fab}${note("明細：依付款人或分類篩選，可以搜尋；依日期分組，右邊是當天小計。外幣那筆在小字寫原幣金額。點任一筆打開編輯面板。")}`;

S.filter=`${hdr("北海道之旅")}${seg("list")}
<div class="search on">${I("search",18)}<span class="tx">拉麵</span><em>✕</em></div>
<div class="fl"><b>付款人</b><span>全部</span><span class="on">小明</span>${M.slice(1).map(n=>`<span>${n}</span>`).join("")}</div>
<div class="fl"><b>分類</b><span>全部</span><span class="on">餐飲</span>${catAmt.filter(c=>c[0]!=="餐飲").map(c=>`<span>${c[0]}</span>`).join("")}</div>
<div class="res"><span>找到 1 筆</span><a>清除篩選</a></div>
<div class="card">${row(E[2])}</div>
<div class="empty sm"><div class="ei">${I("search",24)}</div><b>其他條件沒有結果時</b><small>這裡顯示「沒有符合的項目」和「清除篩選」</small></div>
${note("篩選與搜尋後：上方顯示找到幾筆和「清除篩選」。")}`;

const sheetBody=(edit)=>`<div class="quick in"><span class="qi">${edit?"拉麵 4500 JPY 餐飲":"打字也可以，例如「晚餐 3000 餐飲」"}</span></div>
<div class="amt"><span class="cur">${edit?"JPY":"NT$"} ▾</span><b class="num">${edit?"4,500":"3,000"}</b>${edit?`<small class="cv">約 NT$900・匯率 0.2</small>`:""}</div>
<label class="lb">項目</label><div class="inp">${edit?"拉麵":"晚餐 燒肉"}</div>
<label class="lb">分類</label><div class="chips l">${Object.keys(CAT).map(k=>`<span class="${k==="餐飲"?"on":""}">${I(k,16)} ${k}</span>`).join("")}</div>
<label class="lb">誰付的</label><div class="pick">${M.map((n,i)=>`<span class="${i===0?"on":""}">${av(n,24)}${n}</span>`).join("")}</div>
<label class="lb">誰要分 <a>全選</a></label><div class="pick">${M.map((n,i)=>`<span class="${edit&&i===3?"":"on"} chk">${av(n,24)}${n}</span>`).join("")}</div>
<div class="split">${edit?"3 人分・每人 NT$300":"4 人分・每人 NT$750"}</div>`;
S.add=`<div class="dim">${hdr("北海道之旅")}${seg("home")}<div class="tile hero2"><small>小明，你可以收回</small><div class="big num">8,400</div></div></div>
<div class="sheet2"><div class="grab"></div><div class="sth"><a onclick="go('home')">取消</a><b>新增一筆</b><span></span></div>${sheetBody(false)}<button class="cta">儲存</button></div>
${note("新增：從底部彈出，最上面保留打字框，打「晚餐 3000 餐飲」會自動帶入下面各欄；也可以直接點選。幣別點金額左邊切換。")}`;
S.edit=`<div class="dim">${hdr("北海道之旅")}${seg("list")}<div class="card">${row(E[2])}</div></div>
<div class="sheet2"><div class="grab"></div><div class="sth"><a onclick="go('list')">取消</a><b>編輯 #3</b><button class="ic sm3" onclick="go('editmenu')">${I("more",18)}</button></div><div class="mt cen2" style="margin:-8px 0 10px">小明 記・12/13</div>${sheetBody(true)}<button class="cta">儲存修改</button></div>
${note("編輯：同一個面板，標題帶編號與記帳者，底部只有「儲存修改」一顆主按鈕；刪除收進右上角「⋯」。這筆示範外幣：金額旁顯示換算成台幣和匯率，Amy 不分攤，所以 3 人分。")}`;
S.editmenu=`<div class="dim">${hdr("北海道之旅")}${seg("list")}<div class="card">${row(E[2])}</div></div>
<div class="sheet2"><div class="grab"></div><div class="sth"><a>取消</a><b>編輯 #3</b><button class="ic sm3 on">${I("more",18)}</button></div><div class="pop"><a class="red" onclick="go('del')">${I("trash",17)} 刪除這一筆</a></div><div class="mt cen2" style="margin:-8px 0 10px">小明 記・12/13</div>${sheetBody(true)}<button class="cta">儲存修改</button></div>
${note("編輯的「⋯」選單：目前只有「刪除這一筆」，按了跳刪除確認。以後有次要動作也放這裡。")}`;
S.del=`<div class="dim">${hdr("北海道之旅")}${seg("list")}<div class="card">${E.slice(0,3).map(row).join("")}</div></div>
<div class="dlg"><div class="dt">刪除「拉麵」？</div><div class="dd">JPY 4,500（約 NT$900）・小明 付・12/13<br>刪除後大家的金額會重算，紀錄裡會留下這次刪除。</div><div class="db"><button onclick="go('editmenu')">先不要</button><button class="dz">刪除</button></div></div>
${note("刪除確認：再問一次，寫出要刪的是哪一筆；紅色按鈕放右邊，左邊是「先不要」。")}`;

const amt=(v,cp)=>`<span class="amtc ${cp?"cp":""}">${cp?`<i>${I("copy",13)}</i>`:""}<b class="num">NT$${f(v)}</b></span>`;
const todo=(a,b,v,btn,o={})=>`<div class="td ${o.chg?"chg":""}"><div class="trh">${av(a,28)}<span class="arr">→</span>${av(b,28)}<b class="nm">${a} → ${b}</b>${amt(v,o.copy)}</div>${o.sub?`<div class="tsub">${o.sub}</div>`:""}<button class="cta s" onclick="go('repay')">${btn}</button></div>`;
const tline=(a,b,v,st="還沒還",o={})=>`<div class="tl ${o.done?"done":""} ${o.chg?"chg":""}"><span class="nm">${a} → ${b}</span><small>${st}</small><b class="num">NT$${f(v)}</b></div>`;
const netc=(rows)=>`<div class="sec"><span>每人淨額</span><span>NT$</span></div><div class="card pad">${rows.map(([n,v])=>`<div class="pr">${av(n,24)}<span>${n}</span><span class="bar"><i class="${v>0?"g":"r"}" style="width:${Math.abs(v)/84}%"></i></span><b class="num ${v>0?"pos":v<0?"neg":""}">${v>0?"+":v<0?"−":""}${f(Math.abs(v))}</b></div>`).join("")}</div>`;
const remind=(off)=>`<button class="out ${off?"off":""}" ${off?"disabled":""}>${I("bell",16)} 提醒大家</button>${off?`<div class="why c">${I("info",14)} 要從 LINE 群組打開才能提醒。回群組點機器人貼的連結就可以。</div>`:""}`;
S.settle=`${hdr("北海道之旅")}${seg("settle")}
<div class="card todo"><div class="tdh">你要做的事<small>小明</small></div>${todo("阿華","小明",3600,"確認收到")}${todo("小美","小明",1200,"確認收到")}</div>
<div class="sec"><span>全部轉帳</span><span>還剩 2 筆</span></div>
<div class="card">${tline("阿華","小明",3600)}${tline("小美","小明",1200)}${tline("Amy","小明",3600,"已還・還款 #12",{done:1})}</div>
${netc(NET.map(([n,v])=>[n,n==="Amy"?0:n==="小明"?v-3600:v]))}
${remind(false)}
${note("結算（小明打開，他是收錢的人）：最上面一張「你要做的事」，只列跟他有關、還沒完成的轉帳，每行一顆「確認收到」。下面「全部轉帳」只是文字，沒有按鈕。整頁底部只有一顆「提醒大家」。結清這本帳移到帳本頁的「⋯」。")}`;
S.settle2=`${hdr("北海道之旅")}${seg("settle")}
<div class="upd"><span class="ut">${I("ref",15)} 清單已更新・21:40</span><small>阿華新增了「晚餐 8,000」，轉帳對象有變，請照這份轉</small></div>
<div class="card todo"><div class="tdh">你要做的事<small>小美</small></div>${todo("小美","阿華",2400,"我已轉帳",{chg:1,copy:1,sub:`<span class="tag">收款人有變</span>原本給小明`})}${todo("小美","小明",800,"我已轉帳",{copy:1})}</div>
<div class="sec"><span>全部轉帳</span><span>3 筆</span></div>
<div class="card">${tline("Amy","小明",5600)}${tline("小美","阿華",2400,"收款人有變",{chg:1})}${tline("小美","小明",800)}</div>
${remind(false)}
${note("轉錢的人視角（小美打開）＋清單重算後：她的兩筆在「你要做的事」，按鈕是「我已轉帳」；金額旁的小圖示表示點金額就複製。收款人變了的那筆有底色和標籤，下面全部轉帳裡也標出來。")}`;
S.nogroup=`${hdr("北海道之旅")}${seg("settle")}
<div class="card todo"><div class="tdh">你要做的事<small>小明</small></div>${todo("阿華","小明",3600,"確認收到")}${todo("小美","小明",1200,"確認收到")}</div>
<div class="sec"><span>全部轉帳</span><span>還剩 2 筆</span></div>
<div class="card">${tline("阿華","小明",3600)}${tline("小美","小明",1200)}</div>
${remind(true)}
${note("不在群組打開（手機瀏覽器或一對一聊天）：底部「提醒大家」變灰，下面一行說明怎麼做；「確認收到」照常可以按。")}`;
const BK=[["北海道之旅","進行中","4 人・54,000",1],["墾丁三天兩夜","已結清 2026/08","5 人・23,400"],["公司聚餐","已結清 2026/05","8 人・9,600"],["合租電費","已結清 2026/02","3 人・4,512"]];
S.books=`${hdr("北海道之旅")}${seg("books")}
<div class="sec"><span>這個群組的帳本</span></div>
<div class="card">${BK.map(([n,s,m,cur])=>`<div class="r tap" onclick="${cur?"go('home')":"go('old')"}"><span class="em ln ${cur?"":"mtc"}">${I("book",22)}</span><span class="t"><b>${n}</b><small>${m}</small></span><span class="st ${cur?"live":""}">${s}</span>${cur?`<button class="ic sm3" onclick="event.stopPropagation();go('bookmenu')">${I("more",18)}</button>`:`<span class="chev">›</span>`}</div>`).join("")}</div>
${note("帳本：進行中那本右邊有「⋯」，裡面放「結清這本帳」。列出這個群組所有帳本和狀態，進行中的排最上面。點舊帳本看當時的帳，只能看不能改。")}`;
S.bookmenu=`${hdr("北海道之旅")}${seg("books")}
<div class="sec"><span>這個群組的帳本</span></div>
<div class="card rel">${BK.slice(0,1).map(([n,s,m])=>`<div class="r"><span class="em ln">${I("book",22)}</span><span class="t"><b>${n}</b><small>${m}</small></span><span class="st live">${s}</span><button class="ic sm3 on">${I("more",18)}</button></div>`).join("")}<div class="pop r2"><a onclick="go('closeconf')">${I("check",17)} 結清這本帳</a></div>${BK.slice(1).map(([n,s,m])=>`<div class="r"><span class="em ln mtc">${I("book",22)}</span><span class="t"><b>${n}</b><small>${m}</small></span><span class="st">${s}</span><span class="chev">›</span></div>`).join("")}</div>
${note("帳本的「⋯」選單：只有「結清這本帳」，不放在結算頁，避免誤按；按了還要再確認一次。")}`;
S.closeconf=`<div class="dim">${hdr("北海道之旅")}${seg("books")}<div class="card">${BK.slice(0,2).map(([n,s,m])=>`<div class="r"><span class="em ln">${I("book",22)}</span><span class="t"><b>${n}</b><small>${m}</small></span></div>`).join("")}</div></div>
<div class="dlg"><div class="dt">結清「北海道之旅」？</div><div class="dd">還有 2 筆轉帳沒標記完成。<br>結清後這本帳只能看，不能再記帳或修改。</div><div class="db"><button onclick="go('books')">先不要</button><button class="dp">結清</button></div></div>
${note("結清確認：寫出還剩幾筆沒完成，以及結清後的影響。這裡不是刪除，所以確認鍵用墨綠，不用紅色。")}`;
S.old=`<div class="hd"><button class="ic" onclick="go('books')">‹</button><div class="ctr"><div class="tt s">墾丁三天兩夜</div><div class="mt">2026/08/02 結清</div></div><span style="width:38px"></span></div>
<div class="ban">${I("book",18)}這本帳已結清，只能看，不能改</div>
<div class="grid"><div class="tile"><small>總花費</small><div class="mid num">23,400</div><small>14 筆</small></div><div class="tile"><small>每人</small><div class="mid num">4,680</div><small>5 人均分</small></div>
<div class="tile wide"><small>當時的轉帳</small>${[["小美","小明",2100],["阿華","Amy",880]].map(([a,b,v])=>`<div class="rl">${av(a,24)}<span>${a} → ${b}</span><b class="num">NT$${f(v)}</b><span class="ok">已還</span></div>`).join("")}</div></div>
<div class="sec"><span>明細</span></div><div class="card">${[["民宿 2 晚","Amy",12000,"住宿","08/01"],["海產店","小明",4200,"餐飲","08/01"],["浮潛","小美",3600,"門票活動","07/31"]].map(e=>`<div class="r">${ce(e[3])}<span class="t"><b>${e[0]}</b><small>${e[1]} 付・${e[4]}</small></span><span class="num">${f(e[2])}</span></div>`).join("")}</div>
${note("舊帳：頂端換成返回鍵與結清日期，橫幅說明只能看；沒有「＋ 新增一筆」，明細點了也不會開編輯。")}`;

S.nomem=`${hdr("北海道之旅","",`<span></span>`)}
<div class="empty"><div class="ei big2">${I("lock",34)}</div><b>你不在這本帳裡</b><small>這本帳只有成員能看。在群組裡說一句話，就會自動加入這本帳。</small><button class="cta sm2">回到 LINE 群組</button></div>
${note("不是成員：不顯示任何金額或名字，只說明怎麼加入（照 R-MEM-01，在群組發言就自動加入）。")}`;
S.empty=`${hdr("北海道之旅","1 人・剛開帳")}${seg("home")}
<div class="empty"><div class="ei big2">${I("rec",34)}</div><b>還沒有任何一筆</b><small>按下面的按鈕新增，或直接在群組打「晚餐 3000」。</small><button class="cta sm2" onclick="go('add')">＋ 新增第一筆</button></div>
${note("空帳本：沒有數字方塊和圓餅圖，只留一句說明和一顆主要按鈕；分段切換保留，其他頁也顯示各自的空白狀態。")}`;
S.removed=`${hdr("北海道之旅")}${seg("home")}
<div class="ban warn">${I("eye",18)}你已被移出這本帳，只能看，不能改。要回來請成員在群組打「加人 你的名字」。</div>
<div class="grid"><div class="tile hero2 set2"><div class="who2">${av("Amy",26)}<small>Amy，你被移出前的帳</small></div><div class="big num neg">−3,600</div><small>已付 9,900・該分 13,500</small></div>
<div class="tile"><small>總花費</small><div class="mid num">${f(TOT)}</div></div><div class="tile"><small>待轉帳</small><div class="mid num">3 <span class="u">筆</span></div></div></div>
<div class="sec"><span>最近</span></div><div class="card">${E.slice(0,3).map(e=>`<div class="r">${ce(e[3])}<span class="t"><b>${e[0]}</b><small>${e[1]} 付・${e[4]}</small></span><span class="num">${f(e[2])}</span></div>`).join("")}</div>
${note("被移出的成員：頂端黃色橫幅說明；沒有「＋ 新增一筆」，明細點了不開編輯，結算頁的按鈕全部隱藏。還欠的錢照樣顯示。")}`;

S.repay=`<div class="dim">${hdr("北海道之旅")}${seg("settle")}<div class="card"><div class="tr"><div class="trh">${av("阿華",30)}<span class="arr">→</span>${av("小明",30)}<span class="t"><b>阿華 → 小明</b></span></div></div></div></div>
<div class="sheet2"><div class="grab"></div><div class="sth"><a onclick="go('settle')">取消</a><b>確認還款</b><span></span></div>
<div class="trh cen">${av("阿華",36)}<span class="arr">→</span>${av("小明",36)}</div><div class="mt cen2">阿華 還給 小明</div>
<div class="amt"><span>NT$</span><b class="num edt">3,600</b></div><div class="mt cen2">預設是整筆。只先還一部分的話，點金額直接改</div>
<div style="height:18px"></div>
<button class="cta">確認</button><div class="mt cen2" style="margin-top:10px">會新增「還款 #12」，跟在群組打「還款」一樣，明細和紀錄裡查得到，也能改或刪。</div></div>
${note("還款確認：按「確認收到」或「我已轉帳」後從底部彈出，只有一顆主要按鈕，金額預設帶整筆，可以改成部分金額。送出後新增一筆還款紀錄，不是只打勾。")}`;
S.parseerr=`<div class="dim">${hdr("北海道之旅")}${seg("home")}<div class="tile hero2"><small>小明，你可以收回</small><div class="big num">8,400</div></div></div>
<div class="sheet2"><div class="grab"></div><div class="sth"><a onclick="go('home')">取消</a><b>新增一筆</b><span></span></div>
<div class="quick in bad"><span class="qi tx2">昨天那個好好吃</span></div><div class="hint">${I("warn",14)} 看不懂這筆，請用下面的欄位填</div>
<div class="amt"><span class="cur">NT$ ▾</span><b class="num ph">0</b></div>
<label class="lb">項目</label><div class="inp ph">例如：晚餐</div>
<label class="lb">分類</label><div class="chips l">${Object.keys(CAT).map(k=>`<span>${I(k,16)} ${k}</span>`).join("")}</div>
<button class="cta off" disabled>儲存</button></div>
${note("打字看不懂：聊天室會安靜不回，但網頁要說話。框變紅，下面一行提示，欄位保持空白讓人手動填；金額沒填前「儲存」不能按。")}`;

S.settle3=`${hdr("北海道之旅")}${seg("settle")}
<div class="card todo"><div class="tdh">你要做的事<small>小明</small></div>${todo("阿華","小明",3600,"確認收到")}
<div class="td dn tap" onclick="go('repayedit')"><div class="trh">${av("小美",28)}<span class="arr">→</span>${av("小明",28)}<b class="nm">小美 → 小明</b><b class="num">NT$1,200</b></div><div class="tdone">${I("check",15)} 已還・還款 #12・小美 21:40<span class="chev">›</span></div></div></div>
<div class="sec"><span>全部轉帳</span><span>還剩 1 筆</span></div>
<div class="card">${tline("阿華","小明",3600)}${tline("小美","小明",1200,"已還・#12",{done:1})}</div>
${remind(false)}
${note("對方已標記（小明打開）：小美先按了「我已轉帳」，只記一筆還款 #12。小明這一行的按鈕換成一行字「已還・還款 #12・小美 21:40」，兩個人都不能再按。金額有錯就點這一行，打開還款 #12 的編輯面板修改或刪除。")}`;
S.repayedit=`<div class="dim">${hdr("北海道之旅")}${seg("settle")}<div class="card"><div class="tl"><span class="nm">小美 → 小明</span></div></div></div>
<div class="sheet2"><div class="grab"></div><div class="sth"><a onclick="go('settle3')">取消</a><b>還款 #12</b><button class="ic sm3">${I("more",18)}</button></div><div class="mt cen2" style="margin:-8px 0 10px">小美 記・12/14 21:40</div>
<div class="trh cen">${av("小美",36)}<span class="arr">→</span>${av("小明",36)}</div><div class="mt cen2">小美 還給 小明</div>
<div class="amt"><span>NT$</span><b class="num edt">1,200</b></div><div class="mt cen2" style="margin-bottom:18px">金額不對就點數字修改；要刪除在右上角「⋯」</div>
<button class="cta">儲存修改</button></div>
${note("還款的編輯面板：和支出的編輯面板一樣，只有一顆主按鈕，刪除收在「⋯」。改或刪都會寫進更動紀錄。")}`;
const src=x=>`<span class="srcb ${x==="網頁"?"w":""}">${x}</span>`;
const LG=[["12/14",[
 ["pen","小美","修改 #1 晚餐 燒肉",["金額 NT$2,800 → NT$3,000","付款人 阿華 → 小明"],"21:52","網頁"],
 ["cash","小美","新增 還款 #12",["小美 → 小明 NT$1,200"],"21:40","網頁"],
 ["trash","阿華","刪除 #9 便利商店",[],"21:15","LINE 聊天室",{open:["項目 便利商店","金額 NT$320・分類 其他","阿華 付・4 人分","原本 12/13 20:05 阿華 記"]}],
 ["plus","阿華","新增 #10 計程車",["NT$600・阿華 付・4 人分"],"20:30","LINE 聊天室"],
 ["pen","Amy","修改 #8 咖啡",["分攤 4 人 → 3 人（不含 小明）"],"18:02","網頁"]]],
 ["12/13",[
 ["pen","小明","修改 #7 拉麵",["幣別 TWD → JPY","金額 NT$900 → JPY 4,500（匯率 0.20，約 NT$900）"],"23:30","網頁"],
 ["fx","小明","匯率變更 JPY",["0.21 → 0.20"],"23:10","LINE 聊天室"],
 ["user","小明","改名",["阿華華 → 阿華"],"22:47","LINE 聊天室"]]],
 ["12/11",[
 ["user","Amy","加入帳本",["第 4 位成員"],"09:12","LINE 聊天室"],
 ["book","小明","建立帳本 北海道之旅",[],"09:00","LINE 聊天室"]]]];
S.log=`<div class="hd"><button class="ic" onclick="go('home')">‹</button><div class="ctr"><div class="tt s">更動紀錄</div><div class="mt">北海道之旅・只能看，不能改</div></div><span style="width:38px"></span></div>
<div class="fl"><b>人</b><span class="on">全部</span>${M.map(n=>`<span class="pa">${av(n,18)}${n}</span>`).join("")}</div>
<div class="fl"><b>類型</b><span class="on">全部</span><span>支出</span><span>還款</span><span>成員</span><span>匯率</span><span>帳本</span></div>
${LG.map(([d,xs])=>`<div class="sec"><span>${d}</span></div><div class="card">${xs.map(([ic,who,what,det,t,from,o={}])=>`<div class="lg2"><span class="em ln ${ic==="trash"?"red":""}">${I(ic,20)}</span><span class="t"><b>${what}</b>${det.map(x=>`<small class="df">${x.replace(/ → /g,' <i>→</i> ')}</small>`).join("")}${o.open?`<div class="orig"><div class="oh">刪除前的內容 <a>收起</a></div>${o.open.map(x=>`<small>${x}</small>`).join("")}</div>`:""}<small class="by">${av(who,16)}${who}・${t}${src(from)}</small></span></div>`).join("")}</div>`).join("")}
<div class="endl">${I("lock",14)} 這份紀錄只能新增，不能修改或刪除；跟在聊天室打「紀錄」看到的是同一份。</div>
${note("更動紀錄：每頁右上角的時鐘圖示進來，不佔分段標籤。每一筆寫出做了什麼、改之前和改之後（箭頭左邊舊、右邊新）、誰、幾點，以及是從「LINE 聊天室」還是「網頁」做的（網頁用墨綠色標籤）。改幣別時寫出匯率。刪除的那筆點開可以看刪除前的完整內容（示範是展開的樣子）。可以依人或類型篩選，新的在最上面。整頁沒有任何編輯按鈕。")}`;

const NAV=[["總覽","home"],["明細","list"],["篩選後","filter"],["更動紀錄","log"],["新增","add"],["編輯","edit"],["編輯「⋯」選單","editmenu"],["刪除確認","del"],["結算（收錢的人）","settle"],["還款確認","repay"],["結算（對方已標記）","settle3"],["還款 #12 編輯","repayedit"],["結算（轉錢的人・清單更新）","settle2"],["結算（不在群組）","nogroup"],["新增（打字看不懂）","parseerr"],["帳本","books"],["帳本「⋯」選單","bookmenu"],["結清確認","closeconf"],["舊帳","old"],["不是成員","nomem"],["空帳本","empty"],["被移出","removed"]];
const css=base+`
.bar0{overflow-x:auto;scrollbar-width:none;flex-wrap:nowrap}.bar0 button{flex:none;padding:7px 12px}
.fab{display:none}.fab2{position:fixed;right:max(20px,calc(50% - 195px));bottom:24px;border:0;background:var(--pri);color:var(--bg);font:inherit;font-weight:600;font-size:15px;padding:14px 20px;border-radius:999px;box-shadow:0 6px 20px #3F5E4E40}
.seg span{cursor:pointer}.tap{cursor:pointer}
.search{display:flex;align-items:center;gap:10px;background:var(--card);border:1px solid var(--ln);border-radius:999px;padding:11px 16px;font-size:15px;color:var(--mt)}.search .tx{color:var(--tx);flex:1}.search em{font-style:normal}.search.on{border-color:var(--pri)}
.fl{display:flex;align-items:center;gap:6px;overflow-x:auto;scrollbar-width:none;margin-top:10px}.fl b{font-size:12px;color:var(--mt);font-weight:500;flex:none;width:40px}.fl span{flex:none;padding:6px 12px;border-radius:999px;background:var(--chip);font-size:13px}.fl .on{background:var(--pri);color:var(--bg)}
.sec .num{font-weight:500}.res{display:flex;justify-content:space-between;font-size:13px;color:var(--mt);margin:16px 4px 10px}.res a{color:var(--pri)}
.empty{display:flex;flex-direction:column;align-items:center;text-align:center;gap:8px;padding:48px 24px}.empty.sm{padding:24px;opacity:.7}.ei{width:56px;height:56px;border-radius:50%;background:var(--chip);display:grid;place-items:center;font-size:24px}.ei.big2{width:84px;height:84px;font-size:36px;margin-bottom:6px}.empty b{font-size:18px;font-weight:600}.empty small{line-height:1.6;max-width:260px}.cta.sm2{width:auto;padding:12px 26px;margin-top:12px}
.dim{opacity:.35;pointer-events:none;max-height:200px;overflow:hidden}
.sheet2{background:var(--card);border-radius:28px 28px 0 0;padding:10px 20px 24px;box-shadow:0 -8px 30px #0000001F;margin:-30px -20px 0;position:relative}
.sth{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;margin-bottom:14px}.sth a{color:var(--pri);font-size:15px;cursor:pointer}.sth span{text-align:right;font-size:12px}
.quick.in{padding:12px 18px}.amt{display:flex;align-items:baseline;justify-content:center;gap:8px;flex-wrap:wrap;padding:16px 0 6px}.cur{background:var(--chip);color:var(--tx)!important;border-radius:999px;padding:4px 10px;font-size:13px;margin:0!important}.cv{width:100%;text-align:center}
.lb{display:flex;justify-content:space-between;font-size:13px;color:var(--mt);margin:14px 2px 8px}.lb a{color:var(--pri)}.inp{background:var(--bg);border-radius:14px;padding:11px 14px;font-size:15px}
.chips.l{justify-content:flex-start}.chips.l span{font-size:13px;padding:6px 11px}
.pick{display:flex;gap:6px;flex-wrap:wrap}.pick span{display:flex;align-items:center;gap:6px;padding:4px 12px 4px 4px;border-radius:999px;background:var(--chip);font-size:14px;border:1.5px solid transparent}.pick .on{background:var(--sel);border-color:var(--pri)}.pick .chk:not(.on){opacity:.5}
.split{text-align:center;font-size:14px;color:var(--mt);margin:16px 0 12px;font-variant-numeric:tabular-nums}
.del{width:100%;border:0;background:none;color:var(--neg);font:inherit;font-size:15px;padding:14px 0 0}
.dlg{position:relative;margin:-60px 12px 0;background:var(--card);border-radius:24px;padding:22px 20px 16px;box-shadow:0 12px 40px #00000033}.dt{font-size:18px;font-weight:600;text-align:center}.dd{font-size:14px;color:var(--mt);text-align:center;line-height:1.7;margin:10px 0 18px}.db{display:flex;gap:10px}.db button{flex:1;border:0;border-radius:999px;font:inherit;font-weight:600;padding:12px;background:var(--chip);color:var(--tx)}.db .dz{background:var(--neg);color:#fff}
.tr{padding:14px 16px}.tr+.tr{border-top:1px solid var(--ln)}.trh{display:flex;align-items:center;gap:6px}.trh .t{margin-left:6px}.trh>b{font-weight:600}.arr{color:var(--mt);font-size:13px}.tb{display:flex;gap:6px;margin:10px 0 0 74px;flex-wrap:wrap}.mini.ghost{background:none;border:1px solid var(--ln)}.tr.done .trh{opacity:.45}.tr.done .trh b{text-decoration:line-through}
.out{width:100%;margin-top:18px;border:1.5px solid var(--pri);background:none;color:var(--pri);font:inherit;font-weight:600;border-radius:999px;padding:13px}
.st{font-size:12px;color:var(--mt);white-space:nowrap}.st.live{color:var(--pos);background:var(--sel);padding:3px 9px;border-radius:999px}.chev{color:var(--mt);font-size:20px}
.ctr{text-align:center}.tt.s{font-size:18px}.ban{background:var(--sel);border-radius:16px;padding:12px 14px;font-size:14px;line-height:1.6;margin-bottom:14px}.ban.warn{background:#F3E7CF;color:#6B5320}:root.dark .ban.warn{background:#3A3322;color:#E8D3A0}@media(prefers-color-scheme:dark){:root:not(.light) .ban.warn{background:#3A3322;color:#E8D3A0}}
.ok{font-size:12px;color:var(--pos)}.rl .num{font-weight:600}
.sm{font-size:12px}.cen{justify-content:center;margin-top:4px}.cen2{text-align:center;font-size:13px;line-height:1.6}.edt{border-bottom:2px solid var(--pri)}
.upd{background:var(--sel);border-left:4px solid var(--pri);border-radius:14px;padding:11px 14px;font-weight:600;font-size:14px;display:flex;flex-direction:column;gap:3px}.upd small{font-weight:400}
.tr.chg{background:var(--sel)}.tag{background:var(--acc);color:#fff;border-radius:6px;padding:1px 6px;font-size:11px;margin-right:4px}
.mini.off,.cta.off{opacity:.4}.bad{border-color:var(--neg)!important}.tx2{color:var(--tx)!important}.hint{color:var(--neg);font-size:13px;margin:8px 6px 0}.ph{color:var(--mt)}
.bar0{align-items:center;gap:10px}.bar0 label{font-size:12px;color:var(--mt);flex:none}.bar0 select{flex:1;min-width:0;font:inherit;font-size:14px;color:var(--tx);background:var(--chip);border:1px solid var(--ln);border-radius:999px;padding:7px 12px}
.ico{display:inline-block;vertical-align:middle;flex:none}.em{background:var(--chip)}.ic{display:grid;place-items:center}.ban,.why,.hint,.upd{display:flex;gap:8px;align-items:flex-start}.ban .ico,.why .ico{margin-top:3px}.upd{flex-direction:column}.chips .ico{margin:-2px 2px 0 0}
.lnk{display:flex;align-items:center;gap:4px;color:var(--pri);font-weight:500;cursor:pointer}.lnk.off{color:var(--mt);opacity:.5}.why{font-size:12px;color:var(--mt);margin:-4px 4px 10px;font-weight:400}
.trh .t{min-width:0}.amtc{display:flex;flex-direction:column;align-items:flex-end;gap:2px}.amtc i{color:var(--mt);line-height:0}.act{border:0;background:var(--pri);color:var(--bg);font:inherit;font-size:13px;font-weight:600;border-radius:999px;padding:7px 12px;margin-left:8px;flex:none;white-space:nowrap}.tr.done .trh b{text-decoration:none}
.trh .nm{flex:1;min-width:0;margin-left:6px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.amtc{flex-direction:row;align-items:center;gap:4px}.amtc b{font-weight:600}.tb2{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:8px 0 0 72px;min-height:30px}.tb2 small{display:flex;align-items:center;gap:4px;flex-wrap:wrap}.ut{display:flex;align-items:center;gap:6px}.tr.done .tb2,.tr.done .trh{opacity:.5}
.em.ln{background:none;color:var(--pri);width:30px}.em.ln.mtc{color:var(--mt)}
.todo{padding:6px 16px 16px;border:1.5px solid var(--pri)}.tdh{display:flex;justify-content:space-between;align-items:baseline;font-weight:600;padding:10px 0 4px}.td{padding:12px 0}.td+.td{border-top:1px solid var(--ln)}.td.chg{background:var(--sel);margin:0 -16px;padding:12px 16px}.tsub{font-size:12px;color:var(--mt);margin:6px 0 0 70px;display:flex;align-items:center;gap:4px}.cta.s{margin-top:10px;padding:11px;font-size:15px}
.amtc.cp{cursor:copy}.amtc.cp b{border-bottom:1px dashed var(--mt)}
.tl{display:flex;align-items:center;gap:10px;padding:12px 18px;font-size:14px}.tl+.tl{border-top:1px solid var(--ln)}.tl .nm{flex:1;min-width:0;white-space:nowrap}.tl b{font-weight:500}.tl.done{opacity:.45}.tl.chg small{color:var(--acc)}
.out{display:flex;align-items:center;justify-content:center;gap:6px}.out.off{opacity:.4}.why.c{justify-content:center;margin:10px 0 0}
.ic.sm3{width:32px;height:32px;justify-self:end;background:none}.ic.sm3.on{background:var(--chip)}.rel{position:relative}
.pop{position:absolute;right:16px;top:52px;z-index:3;background:var(--card);border-radius:16px;box-shadow:0 10px 30px #00000026;padding:6px;min-width:170px}.pop a{display:flex;align-items:center;gap:10px;padding:11px 12px;border-radius:12px;font-size:15px;cursor:pointer}.pop a.red{color:var(--neg)}.pop.r2{top:56px;right:12px}
.db .dp{background:var(--pri);color:var(--bg)}
.chips .ico{color:var(--pri)}.chips .on .ico{color:inherit}
.sub2{display:flex;gap:18px;margin:-4px 4px 14px;font-size:15px}.sub2 span{color:var(--mt);padding-bottom:4px;cursor:pointer}.sub2 .on{color:var(--tx);font-weight:600;border-bottom:2px solid var(--pri)}
.tdone{display:flex;align-items:center;gap:6px;margin:8px 0 0 70px;font-size:13px;color:var(--pos)}.tdone .chev{margin-left:auto;font-size:18px}.td.dn .trh{opacity:.6}
.lg2{display:flex;gap:10px;padding:12px 16px}.lg2+.lg2{border-top:1px solid var(--ln)}.lg2 .t{gap:2px}.lg2 .by{display:flex;align-items:center;gap:5px;font-size:12px;margin-top:2px}.em.ln.red{color:var(--neg)}
.hdi{display:flex;gap:8px}.fl .pa{display:flex;align-items:center;gap:4px;padding:3px 10px 3px 3px}
.df{color:var(--tx)!important;font-size:13px}.df i{font-style:normal;color:var(--mt);margin:0 2px}.srcb{margin-left:6px;font-size:11px;padding:1px 7px;border-radius:999px;background:var(--chip);color:var(--mt)}.srcb.w{background:var(--sel);color:var(--pri)}
.orig{background:var(--bg);border-radius:12px;padding:8px 10px;margin-top:6px;display:flex;flex-direction:column;gap:2px}.oh{font-size:12px;color:var(--neg);display:flex;justify-content:space-between}.oh a{color:var(--pri)}
.endl{display:flex;gap:6px;align-items:center;justify-content:center;font-size:12px;color:var(--mt);margin:16px 0 0;text-align:center}
@media(max-width:340px){.tdone{margin-left:0}.tsub{margin-left:0}.trh .av,.trh .arr{display:none}.trh .nm{margin-left:0}.tb2{margin-left:0}.sec{flex-wrap:wrap;gap:4px}.tb{margin-left:0}.pie{gap:12px}.pc{width:108px;height:108px}}`;
const html=`<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="color-scheme" content="light dark"><title>分帳 網頁 全部頁面（版型 2・F 風格）</title><style>${css}</style></head><body>
<div class="bar0"><label>示範畫面</label><select id="nav" onchange="go(this.value)">${NAV.map(([t,k])=>`<option value="${k}">${t}</option>`).join("")}</select></div>
<div class="wrap">${NAV.map(([,k])=>`<div class="v" id="v-${k}">${S[k]}</div>`).join("")}</div><button class="theme" onclick="tg()">◐ 深淺</button>
<script>function go(k){document.querySelectorAll('.v').forEach(e=>e.classList.toggle('on',e.id==='v-'+k));document.getElementById('nav').value=k;document.querySelectorAll('.fab2').forEach(b=>b.style.display=b.closest('.v.on')?'':'none');scrollTo(0,0)}
const W=[["小明","#5B7B6A","小明，你可以收回","8,400","你已付 21,900・你該分 13,500",0],["小美","#C08B5C","小美，你要付","1,200","你已付 12,300・你該分 13,500",1],["小美","#C08B5C","小美，你已經結清了","0","你已付 13,500・你該分 13,500",2]];
function who(i){const w=W[i],m=document.getElementById('me');m.classList.toggle('neg2',w[5]===1);m.classList.toggle('set2',w[5]===2);m.querySelector('.av').textContent=w[0][0];m.querySelector('.av').style.background=w[1];m.querySelector('.who2 small').textContent=w[2];m.querySelector('.big').textContent=w[3];m.querySelector(':scope>small').textContent=w[4];document.querySelectorAll('#v-home .as span').forEach((s,j)=>s.classList.toggle('on',j===i))}
function tg(){const r=document.documentElement,d=r.classList.contains('dark')||(!r.classList.contains('light')&&matchMedia('(prefers-color-scheme:dark)').matches);r.classList.remove('dark','light');r.classList.add(d?'light':'dark')}
const q=new URLSearchParams(location.search);go(q.get('p')||'home');if(q.get('w'))who(+q.get('w'));if(q.get('t'))document.documentElement.classList.add(q.get('t'))</script></body></html>`;
writeFileSync(new URL("f-app.html",import.meta.url),html);console.log("f-app.html",html.length,"total",TOT,JSON.stringify(NET),JSON.stringify(pct));
