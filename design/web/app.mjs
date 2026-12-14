// 版型 2 + F 北歐暖灰：網頁全部頁面（純畫面、假資料、無外部資源）。共用樣式取自 f-layouts.html。
import { readFileSync, writeFileSync } from "node:fs";
const base=readFileSync(new URL("f-layouts.html",import.meta.url),"utf8").match(/<style>([\s\S]*?)<\/style>/)[1];
const C={小明:"#5B7B6A",小美:"#C08B5C",阿華:"#8E7CA8",Amy:"#6E8FA8"};
const av=(n,s=30)=>`<span class="av" style="background:${C[n]||"#B8B2A7"};width:${s}px;height:${s}px;font-size:${s*.42}px">${n[0]}</span>`;
const f=n=>n.toLocaleString("en-US");
const CAT={餐飲:["🍜","#C08B5C"],住宿:["🏨","#5B7B6A"],交通:["🚕","#A3B5A6"],門票活動:["🎟️","#D9C3A5"],購物:["🛍️","#B8B2A7"],其他:["📌","#CFC9BE"]};
// 項目, 付款人, 金額(TWD), 分類, 日期, 原幣別註記
const E=[["晚餐 燒肉","小明",3000,"餐飲","12/14"],["計程車","阿華",600,"交通","12/14"],["拉麵","小明",900,"餐飲","12/13","JPY 4,500"],["藥妝","小美",2400,"購物","12/13"],["民宿 1 晚","Amy",6000,"住宿","12/13"],["海鮮丼","小美",6300,"餐飲","12/12"],["咖啡","Amy",900,"餐飲","12/12"],["旭山動物園","小美",3600,"門票活動","12/12"],["JR 周遊券","阿華",9300,"交通","12/11"],["機場接送","Amy",3000,"交通","12/11"],["飯店 2 晚","小明",18000,"住宿","12/11"]];
const TOT=E.reduce((a,e)=>a+e[2],0); // 54,000
const M=["小明","小美","阿華","Amy"],SH=TOT/4;
const paid=n=>E.filter(e=>e[1]===n).reduce((a,e)=>a+e[2],0);
const NET=M.map(n=>[n,paid(n)-SH]); // 小明 +8400、小美 −1200、阿華 −3600、Amy −3600
const TR=NET.filter(x=>x[1]<0).sort((a,b)=>a[1]-b[1]).map(([n,v])=>[n,"小明",-v]);
// 分類占比：最大餘數法（R-SET-09）
const catAmt=Object.keys(CAT).map(k=>[k,E.filter(e=>e[3]===k).reduce((a,e)=>a+e[2],0)]).filter(x=>x[1]);
const pct=(()=>{const r=catAmt.map(([k,a])=>{const x=a*100/TOT;return[k,Math.floor(x),x-Math.floor(x),a]});let left=100-r.reduce((s,x)=>s+x[1],0);[...r].sort((a,b)=>b[2]-a[2]).slice(0,left).forEach(x=>x[1]++);return r.sort((a,b)=>b[3]-a[3])})();
const row=(e,i)=>`<div class="r tap" onclick="go('edit')"><span class="em">${CAT[e[3]][0]}</span><span class="t"><b>${e[0]}</b><small>${e[1]} 付・${e[4]}${e[5]?"・"+e[5]:""}</small></span><span class="num">${f(e[2])}</span></div>`;
const hdr=(t,sub="",right=`<button class="ic">⚙︎</button>`)=>`<div class="hd"><div><div class="tt">${t}</div>${sub?`<div class="mt">${sub}</div>`:""}</div>${right}</div>`;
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
<div class="search">🔍<span>搜尋項目，例如「拉麵」</span></div>
<div class="fl"><b>付款人</b><span class="on">全部</span>${M.map(n=>`<span>${n}</span>`).join("")}</div>
<div class="fl"><b>分類</b><span class="on">全部</span>${catAmt.map(c=>`<span>${c[0]}</span>`).join("")}</div>
${["12/14","12/13","12/12","12/11"].map(d=>{const g=E.filter(e=>e[4]===d);return `<div class="sec"><span>${d}</span><span class="num">${f(g.reduce((a,e)=>a+e[2],0))}</span></div><div class="card">${g.map(row).join("")}</div>`}).join("")}
${fab}${note("明細：依付款人或分類篩選，可以搜尋；依日期分組，右邊是當天小計。外幣那筆在小字寫原幣金額。點任一筆打開編輯面板。")}`;

S.filter=`${hdr("北海道之旅")}${seg("list")}
<div class="search on">🔍<span class="tx">拉麵</span><em>✕</em></div>
<div class="fl"><b>付款人</b><span>全部</span><span class="on">小明</span>${M.slice(1).map(n=>`<span>${n}</span>`).join("")}</div>
<div class="fl"><b>分類</b><span>全部</span><span class="on">餐飲</span>${catAmt.filter(c=>c[0]!=="餐飲").map(c=>`<span>${c[0]}</span>`).join("")}</div>
<div class="res"><span>找到 1 筆</span><a>清除篩選</a></div>
<div class="card">${row(E[2])}</div>
<div class="empty sm"><div class="ei">🔍</div><b>其他條件沒有結果時</b><small>這裡顯示「沒有符合的項目」和「清除篩選」</small></div>
${note("篩選與搜尋後：上方顯示找到幾筆和「清除篩選」。")}`;

const sheetBody=(edit)=>`<div class="quick in"><span class="qi">${edit?"拉麵 4500 JPY 餐飲":"打字也可以，例如「晚餐 3000 餐飲」"}</span></div>
<div class="amt"><span class="cur">${edit?"JPY":"NT$"} ▾</span><b class="num">${edit?"4,500":"3,000"}</b>${edit?`<small class="cv">約 NT$900・匯率 0.2</small>`:""}</div>
<label class="lb">項目</label><div class="inp">${edit?"拉麵":"晚餐 燒肉"}</div>
<label class="lb">分類</label><div class="chips l">${Object.keys(CAT).map(k=>`<span class="${k==="餐飲"?"on":""}">${CAT[k][0]} ${k}</span>`).join("")}</div>
<label class="lb">誰付的</label><div class="pick">${M.map((n,i)=>`<span class="${i===0?"on":""}">${av(n,24)}${n}</span>`).join("")}</div>
<label class="lb">誰要分 <a>全選</a></label><div class="pick">${M.map((n,i)=>`<span class="${edit&&i===3?"":"on"} chk">${av(n,24)}${n}</span>`).join("")}</div>
<div class="split">${edit?"3 人分・每人 NT$300":"4 人分・每人 NT$750"}</div>`;
S.add=`<div class="dim">${hdr("北海道之旅")}${seg("home")}<div class="tile hero2"><small>小明，你可以收回</small><div class="big num">8,400</div></div></div>
<div class="sheet2"><div class="grab"></div><div class="sth"><a onclick="go('home')">取消</a><b>新增一筆</b><span></span></div>${sheetBody(false)}<button class="cta">儲存</button></div>
${note("新增：從底部彈出，最上面保留打字框，打「晚餐 3000 餐飲」會自動帶入下面各欄；也可以直接點選。幣別點金額左邊切換。")}`;
S.edit=`<div class="dim">${hdr("北海道之旅")}${seg("list")}<div class="card">${row(E[2])}</div></div>
<div class="sheet2"><div class="grab"></div><div class="sth"><a onclick="go('list')">取消</a><b>編輯 #3</b><span class="mt">小明 記・12/13</span></div>${sheetBody(true)}<button class="cta">儲存修改</button><button class="del" onclick="go('del')">刪除這一筆</button></div>
${note("編輯：同一個面板，標題帶編號與記帳者，最下面多一顆紅字「刪除這一筆」。這筆示範外幣：金額旁顯示換算成台幣和匯率，Amy 不分攤，所以 3 人分。")}`;
S.del=`<div class="dim">${hdr("北海道之旅")}${seg("list")}<div class="card">${E.slice(0,3).map(row).join("")}</div></div>
<div class="dlg"><div class="dt">刪除「拉麵」？</div><div class="dd">JPY 4,500（約 NT$900）・小明 付・12/13<br>刪除後大家的金額會重算，紀錄裡會留下這次刪除。</div><div class="db"><button onclick="go('edit')">先不要</button><button class="dz">刪除</button></div></div>
${note("刪除確認：再問一次，寫出要刪的是哪一筆；紅色按鈕放右邊，左邊是「先不要」。")}`;

S.settle=`${hdr("北海道之旅")}${seg("settle")}
<div class="sec"><span>要轉的錢（還剩 2 筆）</span></div>
<div class="card">${TR.map(([a,b,v])=>{const i=a==="Amy"?2:0;return `<div class="tr ${i===2?"done":""}"><div class="trh">${av(a,30)}<span class="arr">→</span>${av(b,30)}<span class="t"><b>${a} → ${b}</b><small>${i===2?"已還 NT$3,600・還款 #12":"還沒還"}</small></span><b class="num">NT$${f(v)}</b></div><div class="tb">${i===2?`<span class="mt sm">在明細可以改或刪</span>`:`<button class="mini">複製金額</button><button class="mini" onclick="go('repay')">標記已還</button><button class="mini ghost">在群組提醒</button>`}</div></div>`}).join("")}</div>
<div class="sec"><span>每人淨額</span><span>NT$</span></div>
<div class="card pad">${NET.map(([n,v])=>[n,n==="Amy"?0:n==="小明"?v-3600:v]).map(([n,v])=>`<div class="pr">${av(n,24)}<span>${n}</span><span class="bar"><i class="${v>0?"g":"r"}" style="width:${Math.abs(v)/84}%"></i></span><b class="num ${v>0?"pos":v<0?"neg":""}">${v>0?"+":v<0?"−":""}${f(Math.abs(v))}</b></div>`).join("")}</div>
<button class="out">全部還完了，結清這本帳</button>
${note("結算：每一行有「複製金額」「標記已還」和「在群組提醒」。提醒是用你自己的身分在群組貼一句話，例如「@阿華 記得轉 NT$3,600 給小明」，不用機器人推播。這是小明打開的樣子，三行都跟他有關，所以每行都有按鈕。按「標記已還」等於記一筆還款（佔一個 #N），會先跳確認面板。示範的第二行是 Amy 已還：那行變淡，寫出還款編號，要改或刪去明細；下面淨額跟著更新（Amy 變 0，小明剩 +4,800）。轉帳清單保留 NT$，因為大家會複製；淨額只在小標寫 NT$。")}`;

const BK=[["北海道之旅","進行中","4 人・54,000",1],["墾丁三天兩夜","已結清 2026/08","5 人・23,400"],["公司聚餐","已結清 2026/05","8 人・9,600"],["合租電費","已結清 2026/02","3 人・4,512"]];
S.books=`${hdr("北海道之旅")}${seg("books")}
<div class="sec"><span>這個群組的帳本</span></div>
<div class="card">${BK.map(([n,s,m,cur])=>`<div class="r tap" onclick="${cur?"go('home')":"go('old')"}"><span class="em">${cur?"📒":"📗"}</span><span class="t"><b>${n}</b><small>${m}</small></span><span class="st ${cur?"live":""}">${s}</span><span class="chev">›</span></div>`).join("")}</div>
${note("帳本：列出這個群組所有帳本和狀態，進行中的排最上面。點舊帳本看當時的帳，只能看不能改。")}`;
S.old=`<div class="hd"><button class="ic" onclick="go('books')">‹</button><div class="ctr"><div class="tt s">墾丁三天兩夜</div><div class="mt">2026/08/02 結清</div></div><span style="width:38px"></span></div>
<div class="ban">📗 這本帳已結清，只能看，不能改</div>
<div class="grid"><div class="tile"><small>總花費</small><div class="mid num">23,400</div><small>14 筆</small></div><div class="tile"><small>每人</small><div class="mid num">4,680</div><small>5 人均分</small></div>
<div class="tile wide"><small>當時的轉帳</small>${[["小美","小明",2100],["阿華","Amy",880]].map(([a,b,v])=>`<div class="rl">${av(a,24)}<span>${a} → ${b}</span><b class="num">NT$${f(v)}</b><span class="ok">已還</span></div>`).join("")}</div></div>
<div class="sec"><span>明細</span></div><div class="card">${[["民宿 2 晚","Amy",12000,"住宿","08/01"],["海產店","小明",4200,"餐飲","08/01"],["浮潛","小美",3600,"門票活動","07/31"]].map(e=>`<div class="r"><span class="em">${CAT[e[3]][0]}</span><span class="t"><b>${e[0]}</b><small>${e[1]} 付・${e[4]}</small></span><span class="num">${f(e[2])}</span></div>`).join("")}</div>
${note("舊帳：頂端換成返回鍵與結清日期，橫幅說明只能看；沒有「＋ 新增一筆」，明細點了也不會開編輯。")}`;

S.nomem=`${hdr("北海道之旅","",`<span></span>`)}
<div class="empty"><div class="ei big2">🔒</div><b>你不在這本帳裡</b><small>這本帳只有成員能看。在群組裡說一句話，就會自動加入這本帳。</small><button class="cta sm2">回到 LINE 群組</button></div>
${note("不是成員：不顯示任何金額或名字，只說明怎麼加入（照 R-MEM-01，在群組發言就自動加入）。")}`;
S.empty=`${hdr("北海道之旅","1 人・剛開帳")}${seg("home")}
<div class="empty"><div class="ei big2">🧾</div><b>還沒有任何一筆</b><small>按下面的按鈕新增，或直接在群組打「晚餐 3000」。</small><button class="cta sm2" onclick="go('add')">＋ 新增第一筆</button></div>
${note("空帳本：沒有數字方塊和圓餅圖，只留一句說明和一顆主要按鈕；分段切換保留，其他頁也顯示各自的空白狀態。")}`;
S.removed=`${hdr("北海道之旅")}${seg("home")}
<div class="ban warn">👀 你已被移出這本帳，只能看，不能改。要回來請成員在群組打「加人 你的名字」。</div>
<div class="grid"><div class="tile hero2 set2"><div class="who2">${av("Amy",26)}<small>Amy，你被移出前的帳</small></div><div class="big num neg">−3,600</div><small>已付 9,900・該分 13,500</small></div>
<div class="tile"><small>總花費</small><div class="mid num">${f(TOT)}</div></div><div class="tile"><small>待轉帳</small><div class="mid num">3 <span class="u">筆</span></div></div></div>
<div class="sec"><span>最近</span></div><div class="card">${E.slice(0,3).map(e=>`<div class="r"><span class="em">${CAT[e[3]][0]}</span><span class="t"><b>${e[0]}</b><small>${e[1]} 付・${e[4]}</small></span><span class="num">${f(e[2])}</span></div>`).join("")}</div>
${note("被移出的成員：頂端黃色橫幅說明；沒有「＋ 新增一筆」，明細點了不開編輯，結算頁的按鈕全部隱藏。還欠的錢照樣顯示。")}`;

S.repay=`<div class="dim">${hdr("北海道之旅")}${seg("settle")}<div class="card"><div class="tr"><div class="trh">${av("阿華",30)}<span class="arr">→</span>${av("小明",30)}<span class="t"><b>阿華 → 小明</b></span></div></div></div></div>
<div class="sheet2"><div class="grab"></div><div class="sth"><a onclick="go('settle')">取消</a><b>記一筆還款</b><span></span></div>
<div class="trh cen">${av("阿華",36)}<span class="arr">→</span>${av("小明",36)}</div><div class="mt cen2">阿華 還給 小明</div>
<div class="amt"><span>NT$</span><b class="num edt">3,600</b></div><div class="mt cen2">預設是整筆，只先還一部分可以直接改金額</div>
<div class="chips" style="margin:14px 0 18px"><span class="on">全部 3,600</span><span>改成其他金額</span></div>
<button class="cta">記下還款</button><div class="mt cen2" style="margin-top:10px">會新增「還款 #12」，跟在群組打「還款」一樣，明細和紀錄裡查得到，也能改或刪。</div></div>
${note("還款確認：按「標記已還」後從底部彈出，金額預設帶整筆，可以改成部分金額。送出後新增一筆還款紀錄，不是只打勾。")}`;
S.settle2=`${hdr("北海道之旅")}${seg("settle")}
<div class="upd">↻ 清單已更新・21:40<small>阿華新增了「晚餐 8,000」，轉帳對象有變，請照這份轉</small></div>
<div class="sec"><span>要轉的錢（3 筆）</span><span>你是 小美</span></div>
<div class="card">
<div class="tr"><div class="trh">${av("Amy",30)}<span class="arr">→</span>${av("小明",30)}<span class="t"><b>Amy → 小明</b><small>還沒還</small></span><b class="num">NT$5,600</b></div><div class="tb"><span class="mt sm">跟你無關，只顯示</span></div></div>
<div class="tr chg"><div class="trh">${av("小美",30)}<span class="arr">→</span>${av("阿華",30)}<span class="t"><b>小美 → 阿華</b><small><span class="tag">收款人有變</span> 原本給小明</small></span><b class="num">NT$2,400</b></div><div class="tb"><button class="mini">複製金額</button><button class="mini" onclick="go('repay')">標記已還</button><button class="mini ghost">在群組提醒</button></div></div>
<div class="tr"><div class="trh">${av("小美",30)}<span class="arr">→</span>${av("小明",30)}<span class="t"><b>小美 → 小明</b><small>還沒還</small></span><b class="num">NT$800</b></div><div class="tb"><button class="mini">複製金額</button><button class="mini">標記已還</button><button class="mini ghost">在群組提醒</button></div></div>
</div>
${note("清單重算後＋旁人視角：最上方顯示「清單已更新」和時間，收款人變了的那行用色塊標出並寫原本給誰。這是小美打開的樣子：跟她有關的兩行才有按鈕，「Amy → 小明」那行只顯示。")}`;
S.nogroup=`${hdr("北海道之旅")}${seg("settle")}
<div class="ban">ℹ️ 你不是從 LINE 群組打開的，所以不能在群組提醒。要提醒請回群組，點機器人貼的連結再打開。</div>
<div class="card">${TR.filter(x=>x[0]!=="Amy").map(([a,b,v])=>`<div class="tr"><div class="trh">${av(a,30)}<span class="arr">→</span>${av(b,30)}<span class="t"><b>${a} → ${b}</b><small>還沒還</small></span><b class="num">NT$${f(v)}</b></div><div class="tb"><button class="mini">複製金額</button><button class="mini">標記已還</button><button class="mini off" disabled>在群組提醒</button></div></div>`).join("")}</div>
${note("不在群組打開（手機瀏覽器或一對一聊天）：「在群組提醒」變灰不能按，最上面一行說明原因和怎麼做；其他按鈕照常。")}`;
S.parseerr=`<div class="dim">${hdr("北海道之旅")}${seg("home")}<div class="tile hero2"><small>小明，你可以收回</small><div class="big num">8,400</div></div></div>
<div class="sheet2"><div class="grab"></div><div class="sth"><a onclick="go('home')">取消</a><b>新增一筆</b><span></span></div>
<div class="quick in bad"><span class="qi tx2">昨天那個好好吃</span></div><div class="hint">⚠︎ 看不懂這筆，請用下面的欄位填</div>
<div class="amt"><span class="cur">NT$ ▾</span><b class="num ph">0</b></div>
<label class="lb">項目</label><div class="inp ph">例如：晚餐</div>
<label class="lb">分類</label><div class="chips l">${Object.keys(CAT).map(k=>`<span>${CAT[k][0]} ${k}</span>`).join("")}</div>
<button class="cta off" disabled>儲存</button></div>
${note("打字看不懂：聊天室會安靜不回，但網頁要說話。框變紅，下面一行提示，欄位保持空白讓人手動填；金額沒填前「儲存」不能按。")}`;

const NAV=[["總覽","home"],["明細","list"],["篩選後","filter"],["新增","add"],["編輯","edit"],["刪除確認","del"],["結算","settle"],["還款確認","repay"],["清單更新","settle2"],["不在群組","nogroup"],["打字看不懂","parseerr"],["帳本","books"],["舊帳","old"],["不是成員","nomem"],["空帳本","empty"],["被移出","removed"]];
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
@media(max-width:340px){.tb{margin-left:0}.pie{gap:12px}.pc{width:108px;height:108px}}`;
const html=`<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="color-scheme" content="light dark"><title>分帳 網頁 全部頁面（版型 2・F 風格）</title><style>${css}</style></head><body>
<div class="bar0">${NAV.map(([t,k])=>`<button data-v="${k}" onclick="go('${k}')">${t}</button>`).join("")}</div>
<div class="wrap">${NAV.map(([,k])=>`<div class="v" id="v-${k}">${S[k]}</div>`).join("")}</div><button class="theme" onclick="tg()">◐ 深淺</button>
<script>function go(k){document.querySelectorAll('.v').forEach(e=>e.classList.toggle('on',e.id==='v-'+k));document.querySelectorAll('.bar0 button').forEach(b=>{b.classList.toggle('on',b.dataset.v==k);if(b.dataset.v==k)b.scrollIntoView({inline:'center',block:'nearest'})});document.querySelectorAll('.fab2').forEach(b=>b.style.display=b.closest('.v.on')?'':'none');scrollTo(0,0)}
const W=[["小明","#5B7B6A","小明，你可以收回","8,400","你已付 21,900・你該分 13,500",0],["小美","#C08B5C","小美，你要付","1,200","你已付 12,300・你該分 13,500",1],["小美","#C08B5C","小美，你已經結清了","0","你已付 13,500・你該分 13,500",2]];
function who(i){const w=W[i],m=document.getElementById('me');m.classList.toggle('neg2',w[5]===1);m.classList.toggle('set2',w[5]===2);m.querySelector('.av').textContent=w[0][0];m.querySelector('.av').style.background=w[1];m.querySelector('.who2 small').textContent=w[2];m.querySelector('.big').textContent=w[3];m.querySelector(':scope>small').textContent=w[4];document.querySelectorAll('#v-home .as span').forEach((s,j)=>s.classList.toggle('on',j===i))}
function tg(){const r=document.documentElement,d=r.classList.contains('dark')||(!r.classList.contains('light')&&matchMedia('(prefers-color-scheme:dark)').matches);r.classList.remove('dark','light');r.classList.add(d?'light':'dark')}
const q=new URLSearchParams(location.search);go(q.get('p')||'home');if(q.get('w'))who(+q.get('w'));if(q.get('t'))document.documentElement.classList.add(q.get('t'))</script></body></html>`;
writeFileSync(new URL("f-app.html",import.meta.url),html);console.log("f-app.html",html.length,"total",TOT,JSON.stringify(NET),JSON.stringify(pct));
