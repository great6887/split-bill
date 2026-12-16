// 候選 7：還沒畫的狀態畫面與日期選擇。樣式沿用 f-app.html，只加狀態用的樣式。
import { readFileSync, writeFileSync } from "node:fs";
const base = readFileSync(new URL("f-app.html", import.meta.url), "utf8");
const V = {};
for (const k of ["home","list","add","edit","settle","books","log"]) {
  const i = base.indexOf(`<div class="v" id="v-${k}">`);
  let j = base.indexOf('<div class="v" id="v-', i + 10);
  if (j < 0) j = base.indexOf("</main>", i);
  let v = base.slice(i, j).replace(/<p class="note">[\s\S]*?<\/p>/, "").trim();
  v = v.replace(`<div class="v" id="v-${k}">`, "");
  if (v.endsWith("</div>")) v = v.slice(0, -6);
  V[k] = v;
}
const svg = (k, z = 20) => { const m = V.home.match(new RegExp(`<svg[^>]*width="${z}"[\\s\\S]*?</svg>`)); return m ? m[0] : ""; };
const head = base.slice(0, base.indexOf('<div class="bar0">'));
const script = base.slice(base.indexOf("<script>")).replace(/const p=q\.get\('p'\)\|\|'home'/, "const p=q.get('p')||'nomember'").replace(/document\.getElementById\('nav'\)\.value=[^;]*;/, "document.getElementById('nav').value=p;");

const banner = t => `<p class="bn" role="status">${t}</p>`;
const ro = h => h.replace(/<nav class="tb"/, '<nav class="tb ro"').replace(/<button class="tadd"/, '<button class="tadd dis" aria-disabled="true"');
const scrim = inner => `<div class="scrim" aria-hidden="true"></div><div class="dlg" role="dialog" aria-modal="true">${inner}</div>`;

const S = {};
// 1 不是成員
S.nomember = `<div class="empty full"><span class="eic"></span><b>這裡沒有你能看的帳</b><p>如果你是手動加入、沒有 LINE 帳號的成員，請請其他成員幫你記帳。</p></div>`;
// 2 被移除的成員
S.removed = ro(V.home.replace('<div class="demo">', banner("你已經不在這本帳裡，只能看") + '<div class="demo">').replace(/<section class="bal rcv"/, '<section class="bal rcv"').replace(/(<button class="cta" onclick="go\('settle'\)">)/g, '<button class="cta dis" aria-disabled="true">'));
// 3 已結清的帳本
S.closed = V.settle.replace('<header class="top">', '<header class="top">').replace(/(<\/header>)/, '$1' + banner("這本帳已結清，只能看"))
  .replace(/<button class="(cta|out) s">確認收到<\/button>/g, "")
  .replace(/<button class="out w">[\s\S]*?在群組提醒大家<\/button>/, "")
  .replace(/<nav class="tb"/, '<nav class="tb ro"').replace(/<button class="tadd"[\s\S]*?<\/button>/, '<span></span>');
// 4 空帳本
const tabsHome = V.home.slice(V.home.indexOf('<nav class="tb"'));
S.empty = `${V.home.slice(0, V.home.indexOf('<div class="demo">'))}<div class="empty"><b>這本帳還沒有任何一筆</b><p>按下面的＋記第一筆</p></div>${tabsHome}`;
// 5 看不懂的句子
S.unparsed = V.add.replace('value="晚餐 燒肉"', 'value="拉麵 好吃 小明"').replace(/<p class="hint" id="hint1">[\s\S]*?<\/p>/, '<p class="hint err" id="hint1" role="alert">看不懂這筆，請用下面的欄位填</p>');
// 6 刪除確認（⋯ 選單已打開）
S.del = V.edit.replace('</header>', '</header><div class="menu" role="menu"><button role="menuitem">刪除</button></div>') + scrim(`<b class="dt">要刪除 #3 拉麵嗎？</b><p>刪除後會留在更動紀錄裡。</p><div class="db"><button class="out">取消</button><button class="cta">刪除</button></div>`);
// 7 同時修改衝突
S.conflict = V.edit.replace('</header>', '</header><div class="bn col" role="alert"><span>這筆剛被別人改過</span><button class="out s">重新載入</button></div>');
// 8 清單已更新
S.updated = V.settle.replace('</header>', '</header>' + banner("清單已更新・21:40"));
// 9 還款確認框
S.pay = V.settle + scrim(`<b class="dt">阿華 轉給你</b><label class="fld"><span>金額（這一列還欠 3,600）</span><div class="amtf"><small>NT$</small><input class="num" inputmode="decimal" value="3,600" aria-label="還款金額"></div></label><div class="db"><button class="out">取消</button><button class="cta">確認</button></div>`);
// 10 部分還款
S.partial = V.settle
  .replace('<span class="t"><b>阿華 轉給你</b><small>還沒標記</small></span><b class="num big2">3,600</b>', '<span class="t"><b>阿華 轉給你</b><small>已還 1,600・#13・還欠 2,000</small></span><b class="num big2">2,000</b>')
  .replace('<div class="big num">1<small>/ 3 完成</small></div>', '<div class="big num">1<small>/ 3 完成</small></div>')
  .replace('<div class="tl "><span>阿華 → 小明</span><span class="num">3,600</span><span class="pill ">未完成</span></div>', '<div class="tl part"><span>阿華 → 小明</span><span class="num">3,600</span><span class="pill ">已還 1,600・#13・還欠 2,000</span></div>');
// 11 / 12 日期選擇
const cal = (sel, future) => {
  const wd = ["日","一","二","三","四","五","六"];
  let cells = wd.map(w => `<span class="wd">${w}</span>`).join("") + "<span></span>".repeat(2); // 2026/12/1 是星期二
  for (let d = 1; d <= 31; d++) {
    const fut = d > 16, on = d === sel;
    cells += `<button class="dy${on ? " on" : ""}${d === 16 ? " td" : ""}" ${fut ? 'aria-disabled="true"' : ""} aria-pressed="${on}">${d}</button>`;
  }
  return `<div class="sheet" role="dialog" aria-modal="true" aria-label="選擇日期"><div class="sh"><button class="txt">取消</button><b>日期</b><button class="txt ok">完成</button></div>
<div class="cm"><button class="ic" aria-label="上個月">‹</button><b>2026 年 12 月</b><button class="ic" aria-label="下個月" aria-disabled="true">›</button></div>
<div class="cal">${cells}</div>
<div class="tm"><span>時間</span><button class="tv num">21:05</button></div>
${future ? '<p class="hint err" role="alert">日期不能是未來</p>' : '<p class="hint">可以選今天或過去的日期來補記</p>'}
</div>`;
};
const addDated = (d) => V.add.replace('<button class="more"><svg class="ico" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg><span><b>日期</b><small>今天 21:05</small></span>', m => m.replace("今天 21:05", d));
S.date = `<div class="scrim"></div>` + addDated("今天 21:05") + cal(16, false);
S.future = `<div class="scrim"></div>` + addDated("12/18 21:05") + cal(18, true);
// 13 有餘數
S.remainder = V.home.replaceAll('54,000', '54,001').replace('<h2 class="h2">花在哪裡</h2>', '<p class="bn rm">每人 NT$13,500（小明 NT$13,501）</p><h2 class="h2">花在哪裡</h2>').replace('<b class="num">13,500</b><small>平均分攤</small>', '<b class="num">13,500</b><small>有餘數</small>');

const NAV = [["不是成員","nomember"],["被移除的成員・只能看","removed"],["已結清的帳本・只能看","closed"],["空帳本","empty"],["看不懂的句子","unparsed"],["刪除確認","del"],["同時修改衝突","conflict"],["清單已更新","updated"],["還款確認框","pay"],["部分還款","partial"],["日期選擇","date"],["未來日期","future"],["有餘數","remainder"]];

const css = `
.v{display:none}.v.on{display:block}
.bn{background:var(--cd,#fff);border:1px solid var(--ln);border-radius:12px;padding:10px 14px;font-size:0.875rem;color:var(--mt);margin:4px 0 12px}
.bn.col{display:flex;align-items:center;justify-content:space-between;gap:12px;color:var(--tx)}
.bn.col .out{margin:0;flex:none}
.dis,[aria-disabled="true"]{opacity:.38;cursor:default}
.tb.ro .tadd.dis{border-color:var(--mt)}
.empty{display:flex;flex-direction:column;align-items:center;text-align:center;gap:8px;padding:72px 20px;border:1px solid var(--ln);border-radius:16px;background:var(--cd,#fff);margin-top:12px}
.empty.full{margin-top:96px;border:0;background:none}
.empty b{font-size:1.125rem;font-weight:600}.empty p{color:var(--mt);font-size:0.9375rem}
.hint.err{color:var(--neg)}
.menu{position:absolute;right:20px;top:52px;z-index:6;background:var(--cd,#fff);border:1px solid var(--ln);border-radius:12px;min-width:140px;overflow:hidden}
.menu button{display:block;width:100%;text-align:left;padding:0 16px;min-height:44px;color:var(--neg)}
.v{position:relative}
.scrim{position:fixed;inset:0;background:#00000059;z-index:8}
.dlg{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:9;width:calc(100% - 48px);max-width:340px;background:var(--bg);border:1px solid var(--ln);border-radius:16px;padding:20px}
.dt{display:block;font-size:1.0625rem;font-weight:600}.dlg p{color:var(--mt);margin-top:6px;font-size:0.9375rem}
.db{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:20px}.db .cta,.db .out{margin:0;width:100%}
.dlg .fld{margin-top:16px}
.amtf{display:flex;align-items:baseline;gap:8px;border:1px solid var(--ln);border-radius:12px;padding:8px 14px;background:var(--cd,#fff)}
.amtf small{font-size:0.875rem}.amtf input{border:0;background:none;font:inherit;font-size:1.75rem;font-weight:300;color:var(--tx);width:100%;min-width:0;outline:0}
.sheet{position:fixed;left:50%;bottom:0;transform:translateX(-50%);z-index:9;width:100%;max-width:430px;background:var(--bg);border:1px solid var(--ln);border-radius:20px 20px 0 0;padding:8px 20px calc(20px + env(safe-area-inset-bottom))}
.sh{display:flex;align-items:center;justify-content:space-between;min-height:48px}.sh b{font-weight:600}.sh .ok{color:var(--tx);font-weight:600}
.cm{display:flex;align-items:center;justify-content:space-between;margin:4px 0 8px}.cm b{font-weight:500}
.cal{display:grid;grid-template-columns:repeat(7,1fr);gap:2px;text-align:center}
.wd{font-size:0.75rem;color:var(--mt);padding:6px 0}
.dy{min-height:44px;border-radius:12px;font-variant-numeric:tabular-nums}
.dy.td{box-shadow:inset 0 0 0 1px var(--ln)}
.dy.on{background:var(--pri);color:var(--onp);font-weight:600}
.tm{display:flex;align-items:center;justify-content:space-between;margin-top:12px;padding-top:12px;border-top:1px solid var(--ln)}
.tv{min-height:44px;padding:0 14px;border:1px solid var(--ln);border-radius:12px;background:var(--cd,#fff)}
.tl.part{grid-template-columns:1fr auto}.tl.part .pill{grid-column:1/-1;justify-self:start;white-space:normal}
`;
const html = head + `<style>${css}</style>
<div class="bar0"><label>示範畫面</label><select id="nav" onchange="nv(this.value)">${NAV.map(([t, k]) => `<option value="${k}">${t}</option>`).join("")}</select><button class="mode" onclick="tg()">深淺</button></div>
<main class="wrap">${Object.entries(S).map(([k, v]) => `<div class="v" id="v-${k}">${v}</div>`).join("")}</main>
` + script;
writeFileSync(new URL("states.html", import.meta.url), html);
console.log("ok", Object.keys(S).length);
