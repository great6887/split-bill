// 分帳機器人 Flex 樣式（第一期）— 美感設計師
// 純函式，回傳 LINE Flex message 物件。金額一律傳「最小單位整數」，格式化在這裡做。
const C = { text:"#14171C", sub:"#6B7280", line:"#E5E7EB", pos:"#15803D", neg:"#C62D32", pri:"#2563EB", chipBg:"#F1F2F4" };
const SYM = { TWD:"NT$", JPY:"¥", USD:"US$", KRW:"₩", EUR:"€", HKD:"HK$", CNY:"CN¥", THB:"฿" };
const DEC = { TWD:0, JPY:0, KRW:0, USD:2, EUR:2, HKD:2, CNY:2, THB:2 };
export function money(minor, cur="TWD", sign=false){
  const d = DEC[cur] ?? 2, v = Math.abs(minor)/10**d;
  const s = v.toLocaleString("en-US",{minimumFractionDigits:d,maximumFractionDigits:d});
  const pre = sign ? (minor>0?"+":minor<0?"−":"") : (minor<0?"−":"");
  return `${pre}${SYM[cur]??cur+" "}${s}`;
}
const txt = (text, o={}) => ({ type:"text", text, size:"md", color:C.text, wrap:true, ...o });
const row = (l, r, o={}) => ({ type:"box", layout:"horizontal", spacing:"md", contents:[
  txt(l,{color:C.sub, size:"sm", flex:0}), txt(r,{size:"sm", align:"end", flex:1, ...o})] });
const sep = { type:"separator", color:C.line, margin:"lg" };
const btn = (label, data, style="secondary") => ({ type:"button", style, height:"sm",
  color: style==="primary"?C.pri:undefined, action:{ type:"postback", label, data } });
const linkBtn = (label, data, color=C.sub) => ({ type:"button", style:"link", height:"sm", color, action:{ type:"postback", label, data } });
const bubble = (body, footer) => ({ type:"bubble", size:"mega",
  body:{ type:"box", layout:"vertical", spacing:"sm", paddingAll:"16px", contents:body },
  ...(footer?{ footer:{ type:"box", layout:"vertical", spacing:"sm", paddingAll:"12px", contents:footer } }:{}) });
const flex = (altText, contents) => ({ type:"flex", altText: altText.slice(0,400), contents });

// 1) 記帳確認
// e: { no, item, amount, cur, twd, settleCur, payer, splitNames[], share, category }
export function expenseConfirm(e){
  const foreign = e.cur !== e.settleCur;
  const amountLine = foreign ? `${money(e.amount,e.cur)}（約 ${money(e.twd,e.settleCur)}）` : money(e.twd,e.settleCur);
  const who = e.splitAll ? `全員 ${e.splitNames.length} 人` : `${e.splitNames.join("、")}（${e.splitNames.length} 人）`;
  return flex(`#${e.no} ${e.item} ${amountLine}，${e.payer}付`, bubble([
    txt(`#${e.no}　${e.item}`,{weight:"bold", size:"lg"}),
    txt(foreign?money(e.amount,e.cur):money(e.twd,e.settleCur),{weight:"bold", size:"xxl", margin:"sm"}),
    ...(foreign?[txt(`約 ${money(e.twd,e.settleCur)}`,{size:"sm", color:C.sub})]:[]),
    sep,
    row("付款", e.payer, {margin:"lg"}),
    row("分攤", who),
    row("每人", money(e.share,e.settleCur)),
    row("分類", e.category),
  ], [
    btn("選人分攤", `act=pick&no=${e.no}`),
    linkBtn("記錯了，取消", `act=undo&no=${e.no}`, C.neg),
  ]));
}

// 2) 選人分攤（Flex 卡片；每列一人，整列可點）
// p: { no, item, members:[{id,name,on}], share, settleCur }
export function pickMembers(p){
  const on = p.members.filter(m=>m.on).length;
  const rows = p.members.map(m => ({ type:"box", layout:"horizontal", spacing:"md", paddingTop:"10px", paddingBottom:"10px",
    action:{ type:"postback", label:m.name.slice(0,20), data:`act=toggle&no=${p.no}&m=${m.id}` },
    contents:[ txt(m.on?"☑":"☐",{flex:0, size:"lg", color:m.on?C.pos:C.sub}), txt(m.name,{flex:1, gravity:"center", weight:m.on?"bold":"regular"}) ] }));
  return flex(`#${p.no} ${p.item}：選誰有份`, bubble([
    txt(`#${p.no}　${p.item}`,{weight:"bold", size:"lg"}),
    txt("點名字勾選有份的人",{size:"sm", color:C.sub}),
    sep, ...rows, sep,
    txt(on?`已選 ${on} 人・每人 ${money(p.share,p.settleCur)}`:"還沒選人",{size:"sm", color:C.sub, margin:"md"}),
  ], [
    btn("完成", `act=pickdone&no=${p.no}`, "primary"),
    linkBtn("改回全員均分", `act=pickall&no=${p.no}`),
  ]));
}

// 3) 看帳
// b: { name, settleCur, total, people:[{name,paid,owe}], recent:[{no,item,amount,cur,payer}] }
export function ledgerView(b){
  const head = { type:"box", layout:"horizontal", contents:[
    txt("成員",{size:"xs", color:C.sub, flex:3}), txt("已付",{size:"xs", color:C.sub, align:"end", flex:3}), txt("應分",{size:"xs", color:C.sub, align:"end", flex:3}) ]};
  const people = b.people.map(p => ({ type:"box", layout:"horizontal", contents:[
    txt(p.name,{size:"sm", flex:3}), txt(money(p.paid,b.settleCur),{size:"sm", align:"end", flex:3}), txt(money(p.owe,b.settleCur),{size:"sm", align:"end", flex:3}) ]}));
  const recent = b.recent.slice(0,5).map(r => row(`#${r.no} ${r.item}`, `${money(r.amount,r.cur)}・${r.payer}`));
  return flex(`${b.name} 總花費 ${money(b.total,b.settleCur)}`, bubble([
    txt(`${b.name}・看帳`,{size:"sm", color:C.sub}),
    txt(money(b.total,b.settleCur),{weight:"bold", size:"xxl"}),
    txt("總花費",{size:"xs", color:C.sub}),
    sep, { ...head, margin:"lg" }, ...people,
    ...(recent.length?[sep, txt("最近 5 筆",{size:"xs", color:C.sub, margin:"lg"}), ...recent]:[]),
  ], [ btn("結算", "act=settle", "primary") ]));
}

// 4) 結算
// s: { name, settleCur, nets:[{name,net}], transfers:[{from,to,amount}] }
export function settlement(s){
  const nets = s.nets.map(n => row(n.name, n.net===0?"已結清":money(n.net,s.settleCur,true),
    { color: n.net>0?C.pos:n.net<0?C.neg:C.sub, weight:"bold" }));
  const lines = s.transfers.map(t => `${t.from} → ${t.to}  ${money(t.amount,s.settleCur)}`);
  const tRows = s.transfers.map(t => ({ type:"box", layout:"horizontal", spacing:"sm", contents:[
    txt(`${t.from} → ${t.to}`,{size:"md", flex:1}), txt(money(t.amount,s.settleCur),{size:"md", weight:"bold", align:"end", flex:0}) ]}));
  const copyText = `${s.name} 結算\n` + (lines.length?lines.join("\n"):"全部結清");
  return flex(copyText, bubble([
    txt(`${s.name}・結算`,{size:"sm", color:C.sub}),
    txt(lines.length?`要轉 ${lines.length} 筆`:"全部結清 🎉",{weight:"bold", size:"xl"}),
    ...(lines.length?[sep, ...tRows.map((r,i)=>i===0?{...r,margin:"lg"}:r)]:[]),
    sep, txt("每人淨額（正數＝應收回）",{size:"xs", color:C.sub, margin:"lg"}), ...nets,
  ], [
    ...(lines.length?[{ type:"button", style:"secondary", height:"sm", action:{ type:"clipboard", label:"複製轉帳清單", clipboardText: copyText.slice(0,1000) } }]:[]),
    lines.length ? linkBtn("記錄還款說明", "act=help&k=repay") : btn("封存帳本", "act=archive", "primary"),
  ]));
}

// ===== PM 決定（12/14）：第一期只有「選人」用 Flex，其他用純文字；記帳確認附 Quick Reply =====
const qr = (label, data) => ({ type:"action", action:{ type:"postback", label, data } });
export function expenseConfirmText(e){
  const foreign = e.cur !== e.settleCur;
  const amt = foreign ? `${money(e.amount,e.cur)}（約 ${money(e.twd,e.settleCur)}）` : money(e.twd,e.settleCur);
  const who = e.splitAll ? `全員 ${e.splitNames.length} 人` : e.splitNames.join("、");
  return { type:"text",
    text:`✅ #${e.no} ${e.item} ${amt}\n${e.payer}付・${who}分・每人 ${money(e.share,e.settleCur)}\n分類：${e.category}`,
    quickReply:{ items:[ qr("全員均分",`act=pickall&no=${e.no}`), qr("選人分攤",`act=pick&no=${e.no}`), qr("記錯了，取消",`act=undo&no=${e.no}`) ] } };
}
export function ledgerText(b){
  const L = [`📒 ${b.name}　總花費 ${money(b.total,b.settleCur)}`, "",
    ...b.people.map(p=>`${p.name}　已付 ${money(p.paid,b.settleCur)}／應分 ${money(p.owe,b.settleCur)}`)];
  if (b.recent.length) L.push("", "最近 5 筆", ...b.recent.slice(0,5).map(r=>`#${r.no} ${r.item} ${money(r.amount,r.cur)}・${r.payer}`));
  return { type:"text", text:L.join("\n") };
}
export function settlementText(s){
  if (!s.transfers.length) return { type:"text", text:`🎉 ${s.name} 全部結清` };
  const L = [`💸 ${s.name} 結算：要轉 ${s.transfers.length} 筆`, "",
    ...s.transfers.map(t=>`${t.from} → ${t.to}　${money(t.amount,s.settleCur)}`), "", "每人淨額（正數＝應收回）",
    ...s.nets.map(n=>`${n.name}　${n.net===0?"已結清":money(n.net,s.settleCur,true)}`)];
  return { type:"text", text:L.join("\n") };
}
// pickMembers 仍是 Flex。勾選的 postback 只在伺服器記住狀態、不回覆（避免洗版）；按「完成」才回一則 expenseConfirmText。
