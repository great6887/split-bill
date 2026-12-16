// LIFF web app. No external resources: LIFF SDK is served from /app/liff.js.
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const DEC = { TWD: 0, JPY: 0, KRW: 0, USD: 2, EUR: 2, HKD: 2, CNY: 2, THB: 2 };
const SYM = { TWD: "NT$", JPY: "¥", USD: "US$", KRW: "₩", EUR: "€", HKD: "HK$", CNY: "CN¥", THB: "฿" };
const CATS = ["住宿", "交通", "餐飲", "門票活動", "購物", "其他"];
const PIE = ["#C9B8A3", "#A8B8A5", "#B7A9BE", "#D8C48A", "#9FB3C4", "#C7A9A3"];
const params = new URLSearchParams(location.search);
let token = params.get("l") || localStorage.getItem("sb_l") || "";
if (params.get("l")) localStorage.setItem("sb_l", params.get("l"));
let idToken = null, L = null, page = "overview", state = {}, toast = "";

function num(minor, cur) { const d = DEC[cur] ?? 0; return (Math.abs(minor) / 10 ** d).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }); }
function money(minor, cur) { return `${minor < 0 ? "−" : ""}${SYM[cur] ?? cur + " "}${num(minor, cur)}`; }
function big(minor, cur, sign) { const s = sign ? (minor > 0 ? "+" : minor < 0 ? "−" : "") : (minor < 0 ? "−" : ""); return `<span class="big">${s}<span class="cur">${SYM[cur] ?? cur}</span>${num(minor, cur)}</span>`; }
const hm = (iso) => new Date(Date.parse(iso) + 8 * 3600e3).toISOString().slice(11, 16);
const md = (iso) => { const d = new Date(Date.parse(iso) + 8 * 3600e3); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`; };
const dayLabel = (day) => { const [y, m, d] = day.split("-"); return `${Number(m)}/${Number(d)}`; };

// theme: system by default; manual choice stored
function applyTheme() { const t = localStorage.getItem("theme"); if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; }
applyTheme();
function toggleTheme() {
  const dark = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  localStorage.setItem("theme", dark ? "light" : "dark"); applyTheme(); render();
}

async function api(path, opt = {}) {
  const sep = path.includes("?") ? "&" : "?";
  const r = await fetch(`/api${path}${sep}l=${encodeURIComponent(token)}`, { ...opt, headers: { authorization: `Bearer ${idToken ?? ""}`, "content-type": "application/json" } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || "錯誤"); e.status = r.status; e.data = j; throw e; }
  return j;
}

async function boot() {
  try {
    if (window.liff && window.LIFF_ID) {
      await liff.init({ liffId: window.LIFF_ID });
      if (!liff.isLoggedIn()) { liff.login(); return; }
      idToken = liff.getIDToken();
    } else if (window.liff) {
      try { await liff.init({ liffId: liff.id || "" }); idToken = liff.getIDToken(); } catch {}
    }
  } catch {}
  if (!idToken && params.get("test_token")) idToken = decodeURIComponent(params.get("test_token"));   // local tests only: server still verifies
  try { L = await api("/ledger"); }
  catch (e) {
    $("top").innerHTML = ""; $("nav").innerHTML = "";
    $("app").innerHTML = `<div class="center"><p>${esc(e.data?.lines?.[0] ?? e.message)}</p><p>${esc(e.data?.lines?.[1] ?? "")}</p></div>`;
    return;
  }
  render();
}

function blockedWrite() {
  if (L.member_left) return `${L.me.name}已經不在這本帳裡`;
  if (L.ledger_status === "archived") return "這本帳已結清，只能看";
  if (L.ledger_status === "deleted") return "這本帳已刪除，只能看";
  return null;
}

const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
function nav() {
  const closedView = L.ledger_status !== "active";
  const items = [["overview", "總覽", "M4 11l8-7 8 7v9H4z"], ["entries", "明細", "M5 6h14M5 12h14M5 18h14"], ["add", "＋", ""], ["settle", "結算", "M4 8h16M4 16h16"], ["log", "紀錄", "M12 7v5l3 2M12 3a9 9 0 100 18 9 9 0 000-18"]];
  $("nav").hidden = page === "add" || page === "edit";
  $("nav").innerHTML = items.map(([k, t, d]) => k === "add"
    ? (closedView ? "" : `<button class="plus" data-go="add" aria-label="記一筆" ${L.member_left ? "disabled" : ""}>＋</button>${""}`)
    : `<button data-go="${k}" class="${page === k ? "on" : ""}">${icon(d)}<span>${t}</span></button>`).join("");
  if (closedView) $("nav").style.gridTemplateColumns = "repeat(4,1fr)";
}

function header() {
  const sub = page === "add" || page === "edit";
  const left = page === "books" ? `<button data-go="back">‹ 返回</button>`
    : sub ? `<button data-go="back">取消</button>`
    : `<button class="name" data-go="books">${esc(L.ledger.name)} ⌄</button>`;
  const title = page === "add" ? "記一筆" : page === "edit" ? `編輯 #${state.entry?.no ?? ""}` : page === "books" ? "帳本" : "";
  const right = page === "edit" && L.can_write ? `<button data-act="menu" aria-label="更多">⋯</button>` : `<button data-act="theme" aria-label="切換深淺色">深淺</button>`;
  $("top").innerHTML = `${left}<span>${title}</span>${right}`;
  let b = "";
  if (L.member_left) b = "你已經不在這本帳裡，只能看";
  else if (L.ledger_status === "archived") b = "這本帳已結清，只能看";
  else if (L.ledger_status === "deleted") b = "這本帳已刪除，只能看";
  $("banner").innerHTML = (b ? `<div class="banner">${b}</div>` : "") + (toast ? `<div class="banner">${esc(toast)}</div>` : "");
}

async function render() {
  try { L = await api("/ledger"); } catch (e) { if (e.status === 403 || e.status === 401) { $("app").innerHTML = `<div class="center">${esc(e.message)}</div>`; return; } }
  header(); nav();
  const v = { overview, entries, add: () => form(null), edit: () => form(state.entry), settle, books, log }[page] ?? overview;
  try { $("app").innerHTML = await v(); } catch (e) { $("app").innerHTML = `<div class="center">${esc(e.message)}</div>`; }
}

// ---------- overview ----------
function entryRow(x, settle) {
  if (x.kind === "pay") return `<button class="row" data-open="${x.no}"><span class="icon">還</span><span style="flex:1"><b>還款 ${esc(x.from)} → ${esc(x.to)}</b><br><span class="sub">${hm(x.spent_at)}</span></span><span>${money(x.amount, settle)}</span></button>`;
  return `<button class="row" data-open="${x.no}"><span class="icon">${esc(x.category.slice(0, 1))}</span><span style="flex:1"><b>${esc(x.item)}</b><br><span class="sub">${esc(x.payer)} 付・${hm(x.spent_at)}</span></span><span style="text-align:right">${money(x.converted, settle)}${x.currency !== settle ? `<br><span class="sub">${esc(x.currency)} ${num(x.amount, x.currency)}</span>` : ""}</span></button>`;
}

async function overview() {
  if (L.entry_count === 0) return `<div class="center"><p>這本帳還沒有任何一筆</p>${L.can_write ? "<p>按下面的＋記第一筆</p>" : ""}</div>`;
  const s = L.summary, cur = L.ledger.settle, me = esc(L.me.name);
  let card = "";
  if (s.state === "receive") {
    const total = s.recovered + s.remaining, pct = total ? Math.round(s.recovered * 100 / total) : 0;
    card = `<div>${me}，大家要還你</div><div class="pos">${big(s.net, cur)}</div><div class="sub">你付了 ${num(s.paid, cur)}・你的份 ${num(s.share, cur)}</div><div class="bar"><i style="width:${pct}%"></i></div><div class="sub">已收回 ${num(s.recovered, cur)}・還差 ${num(s.remaining, cur)}</div><button class="outline" data-go="settle" style="margin-top:12px">看誰還沒還</button>`;
  } else if (s.state === "pay") {
    const n = s.owe_count;
    const label = n >= 2 ? `${me}，你要還 ${n} 人` : `${me}，你要還${esc(s.creditors[0] ?? "")}`;
    const btn = n >= 2 ? "看你要轉的帳" : `去轉帳給${esc(s.creditors[0] ?? "")}`;
    card = `<div>${label}</div><div class="neg">${big(-Math.abs(s.net), cur)}</div><button class="outline" data-go="settle" style="margin-top:12px">${btn}</button>`;
  } else card = `<div>${me}，你已經結清了</div>${big(0, cur)}<div class="sub">沒有要做的事了</div>`;
  const cats = L.categories;
  let acc = 0; const stops = cats.map((c, i) => { const a = acc; acc += c.pct; return `${PIE[i % PIE.length]} ${a}% ${acc}%`; }).join(",");
  const maxAbs = Math.max(1, ...L.members.map((m) => Math.abs(m.net)));
  return `<section class="card">${card}</section>
  <section class="card two"><div><div class="sub">總花費</div>${big(L.total, cur)}<div class="sub">${L.count} 筆・${L.people} 人</div></div><div class="mid"></div><div><div class="sub">每人的份</div>${big(L.per_person.length ? Math.round(L.total / Math.max(1, L.in_members.length || L.people)) : 0, cur)}<div class="sub">${esc(L.share_note)}</div></div></section>
  <h2>花在哪裡</h2><section class="card pie"><div style="width:140px;height:140px;border-radius:50%;background:conic-gradient(${stops});display:flex;align-items:center;justify-content:center"><div style="width:92px;height:92px;border-radius:50%;background:var(--card);display:flex;flex-direction:column;align-items:center;justify-content:center"><span class="sub">總花費</span><span>${num(L.total, cur)}</span></div></div>
  <div class="legend">${cats.map((c, i) => `<div class="row" style="padding:6px 0"><span><i class="dot" style="background:${PIE[i % PIE.length]}"></i>${esc(c.category)}</span><span>${num(c.amount, cur)} <span class="sub">${c.pct}%</span></span></div>`).join("")}</div></section>
  <h2>每個人的狀況</h2><section class="card people">${L.members.map((m) => { const w = Math.abs(m.net) * 100 / maxAbs; return `<div class="p"><span class="avatar">${esc(m.name.slice(0, 1))}</span><span>${esc(m.name)}</span><span class="track"><span class="l">${m.net < 0 ? `<i style="width:${w}%;background:var(--neg)"></i>` : ""}</span><span class="r">${m.net > 0 ? `<i style="width:${w}%;background:var(--pos)"></i>` : ""}</span></span><span class="${m.net > 0 ? "pos" : m.net < 0 ? "neg" : ""}">${m.net ? money(m.net, cur).replace(/^/, m.net > 0 ? "+" : "") : "已結清"}</span></div>`; }).join("")}<div class="sub">＋ 要收回　− 要付出</div></section>
  <h2 style="display:flex;justify-content:space-between">最近記的 <button class="ghost" data-go="entries">全部 ${L.entry_count} 筆</button></h2><section class="card">${L.recent.map((x) => entryRow(x, cur)).join("")}</section>`;
}

// ---------- entries ----------
async function entries() {
  const f = state.filter ?? (state.filter = { member: "", category: "", q: "" });
  const r = await api(`/entries?member=${f.member}&category=${encodeURIComponent(f.category)}&q=${encodeURIComponent(f.q)}`);
  const cur = L.ledger.settle;
  const body = L.entry_count === 0 && !f.q && !f.member && !f.category ? `<div class="center">還沒有明細</div>`
    : !r.groups.length ? `<div class="center">找不到符合的項目</div>`
    : r.groups.map((g) => `<h2 style="display:flex;justify-content:space-between"><span>${dayLabel(g.day)}</span><span class="sub">小計 ${money(g.subtotal, cur)}</span></h2><section class="card">${g.items.map((x) => entryRow(x, cur)).join("")}</section>`).join("");
  return `<input class="search" id="q" placeholder="搜尋項目或金額" value="${esc(f.q)}">
  <div class="chips"><button class="chip ${!f.member ? "on" : ""}" data-member="">全部</button>${L.members.map((m) => `<button class="chip ${String(m.id) === f.member ? "on" : ""}" data-member="${m.id}">${esc(m.name)}</button>`).join("")}</div>
  <div class="chips"><button class="chip ${!f.category ? "on" : ""}" data-cat="">全部分類</button>${CATS.map((c) => `<button class="chip ${f.category === c ? "on" : ""}" data-cat="${c}">${c}</button>`).join("")}</div>${body}`;
}

// ---------- form ----------
function splitLabel(d) {
  const n = d.participants.length;
  const amt = Number(String(d.amount ?? "").replace(/,/g, ""));
  if (!n || !(amt > 0)) return `${n} 人平分`;
  const sd = DEC[L.ledger.settle] ?? 0;
  let minor;
  if (d.currency === L.ledger.settle) minor = Math.round(amt * 10 ** sd);
  else {
    const r = Number(L.rates[d.currency]); if (!r) return `${n} 人平分`;
    minor = Math.round(amt * r * 10 ** sd);   // display only; the server converts exactly
  }
  const base = Math.floor(minor / n), rem = minor - base * n;
  const cur = L.ledger.settle;
  if (!rem) return `${n} 人平分・每人 ${num(base, cur)}`;
  const payerIn = d.participants.includes(d.payer_id);
  if (payerIn) return `${n} 人平分・每人 ${money(base, cur)}（${esc(L.members.find((m) => m.id === d.payer_id)?.name ?? "")} ${money(base + rem, cur)}）`;
  const order = L.in_members.filter((m) => d.participants.includes(m.id));
  const extra = order.slice(0, rem).map((m) => m.name);
  return `${n} 人平分・每人 ${money(base, cur)}（${esc(extra.join("、"))} ${money(base + 1, cur)}）`;
}
function localInput(iso) { return new Date(Date.parse(iso) + 8 * 3600e3).toISOString().slice(0, 16); }
function form(e) {
  const d = state.form ?? (state.form = e ? { ...e, amount: num(e.amount, e.currency).replace(/,/g, "") } : { amount: "", currency: L.ledger.settle, item: "", category: null, payer_id: L.me.id, participants: L.in_members.map((m) => m.id), spent_at: new Date().toISOString() });
  const cur = L.ledger.settle;
  const edit = !!e;
  const isPay = e?.kind === "pay";
  const ro = !L.can_write;
  const share = d.participants?.length ? "" : "";
  if (isPay) return `<section class="card"><div class="sub">還款 ${esc(e.from)} → ${esc(e.to)}</div><input class="amt" id="amount" inputmode="decimal" value="${esc(d.amount)}" ${ro ? "disabled" : ""}><div class="sub" style="text-align:center">${esc(cur)}</div></section>
    <section class="card"><div class="row"><span>付款人</span><select class="field" id="payFrom" style="width:auto" ${ro ? "disabled" : ""}>${L.in_members.map((m) => `<option value="${m.id}" ${m.id === e.from_id ? "selected" : ""}>${esc(m.name)}</option>`).join("")}</select></div>
    <div class="row"><span>收款人</span><select class="field" id="payTo" style="width:auto" ${ro ? "disabled" : ""}>${L.in_members.map((m) => `<option value="${m.id}" ${m.id === e.to_id ? "selected" : ""}>${esc(m.name)}</option>`).join("")}</select></div>
    <label class="row">日期<input type="datetime-local" id="when" value="${localInput(d.spent_at)}" ${ro ? "disabled" : ""}></label><div class="err" id="dateErr"></div></section>
    ${state.conflict ? `<div class="err">這筆剛被別人改過</div><button class="outline" data-act="reload">重新載入</button>` : ""}
    ${ro ? "" : `<div style="height:80px"></div><div class="savebar"><button class="primary" data-act="save">儲存修改</button></div>`}`;
  return `${state.conflict ? `<div class="err">這筆剛被別人改過</div><button class="outline" data-act="reload">重新載入</button>` : ""}
  <section class="card" style="text-align:center"><button class="chip" data-act="currency">${esc(d.currency)} ⌄</button><input class="amt" id="amount" inputmode="decimal" placeholder="0" value="${esc(d.amount)}" ${ro ? "disabled" : ""}>
  ${edit && d.currency !== cur ? `<div class="sub">約 ${money(e.converted, cur)}・匯率 ${esc(e.rate)}</div>` : ""}</section>
  ${edit ? "" : `<input class="field" id="quick" placeholder="也可以直接打：拉麵 4500 日圓 小明付" ${ro ? "disabled" : ""}><div class="err" id="quickErr"></div>`}
  <input class="field" id="item" placeholder="內容" value="${esc(d.item)}" style="margin-top:8px" ${ro ? "disabled" : ""}>
  <h2>分類</h2><div class="cats">${CATS.map((c) => `<button data-category="${c}" class="${d.category === c ? "on" : ""}" ${ro ? "disabled" : ""}>${c}</button>`).join("")}</div>
  <section class="card"><div class="row"><span>誰付的</span><select class="field" id="payer" style="width:auto" ${ro ? "disabled" : ""}>${L.in_members.map((m) => `<option value="${m.id}" ${m.id === d.payer_id ? "selected" : ""}>${esc(m.name)}</option>`).join("")}</select></div>
  <button class="row" data-act="split" ${ro ? "disabled" : ""}><span>怎麼分</span><span>${splitLabel(d)}</span></button>
  <label class="row"><span>日期</span><input type="datetime-local" id="when" value="${localInput(d.spent_at)}" ${ro ? "disabled" : ""}></label><div class="err" id="dateErr"></div></section>
  ${edit ? `<p class="sub">${esc(e.recorder)} ${md(e.created_at)} ${hm(e.created_at)} 記・來自 ${e.source === "web" ? "網頁" : "LINE 聊天室"}・<button class="ghost" data-go="log">看更動紀錄</button></p>` : ""}
  ${ro ? "" : `<div style="height:80px"></div><div class="savebar"><button class="primary" data-act="save" ${d.amount ? "" : "disabled"}>${edit ? "儲存修改" : "儲存"}</button></div>`}`;
}

function collect() {
  const d = state.form;
  const a = $("amount"); if (a) d.amount = a.value.trim();
  const it = $("item"); if (it) d.item = it.value;
  const p = $("payer"); if (p) d.payer_id = Number(p.value);
  const w = $("when");
  if (w && w.value) d.spent_at = new Date(w.value + ":00+08:00").toISOString();
  return d;
}

async function save() {
  const d = collect();
  const e = state.entry;
  const body = { amount: d.amount, spent_at: d.spent_at };
  if (e?.kind !== "pay") Object.assign(body, { currency: d.currency, item: d.item, category: d.category, payer_id: d.payer_id, participants: d.participants });
  if (e?.kind === "pay") { body.from_id = Number($("payFrom").value); body.to_id = Number($("payTo").value); }
  try {
    if (e) await api(`/entries/${e.no}`, { method: "PATCH", body: JSON.stringify({ ...body, base_updated_at: e.updated_at }) });
    else await api("/entries", { method: "POST", body: JSON.stringify(body) });
    state.form = null; state.entry = null; page = e ? "entries" : "overview"; render();
  } catch (err) {
    if (err.status === 409) { state.conflict = true; render(); }
    else if (err.message === "日期不能是未來") $("dateErr").textContent = err.message;
    else alert(err.message);
  }
}

// ---------- settle ----------
async function settle() {
  const r = await api("/settle"); state.settle = r;
  const sk = "settle_seen_" + token;
  let prev = null; try { prev = JSON.parse(localStorage.getItem(sk) || "null"); } catch {}
  const sig = r.rows.map((x) => `${x.key}:${x.owed}`).join("|");
  state.changedRows = new Set();
  if (prev && prev.sig !== sig) {
    const oldTo = new Map(prev.rows.map((x) => [x.from, x.to]));
    for (const x of r.rows) if (oldTo.has(x.from) && oldTo.get(x.from) !== x.to) state.changedRows.add(x.key);
    for (const x of prev.rows) if (!r.rows.some((y) => y.key === x.key) ) { /* removed row */ }
    if (!state.updated) state.updated = hm(new Date().toISOString());
  }
  if (!prev || prev.sig !== sig) localStorage.setItem(sk, JSON.stringify({ sig, rows: r.rows.map((x) => ({ key: x.key, from: x.from, to: x.to })) }));
  const cur = r.settle;
  if (r.empty) return `<div class="center">還沒有要結算的</div>`;
  const pct = r.total_rows ? Math.round(r.done_rows * 100 / r.total_rows) : 100;
  const rowText = (x) => x.status === "done" ? `已還・${x.pays.map((p) => `<button class="ghost" data-open="${p.no}">#${p.no}</button>`).join("、")}`
    : x.status === "partial" ? `已還 ${money(x.paid, cur)}・${x.pays.map((p) => `<button class="ghost" data-open="${p.no}">#${p.no}</button>`).join("、")}・還欠 ${money(x.owed, cur)}` : "還沒標記";
  const mine = r.rows.filter((x) => x.mine && !x.done);
  const closed = L.ledger_status !== "active";
  let fromGroup = false; try { fromGroup = window.liff?.getContext?.()?.type === "group"; } catch {}
  return `${state.updated ? `<div class="banner">清單已更新・${esc(state.updated)}</div>` : ""}
  <section class="card"><div>只要 ${r.total_rows} 筆轉帳就能全部結清</div><div class="sub">${r.done_rows} / ${r.total_rows} 完成</div><div class="bar"><i style="width:${pct}%"></i></div></section>
  ${mine.length ? `<h2>你要做的事</h2>` + mine.map((x, i) => `<section class="card"><div class="row" style="border:0"><span class="avatar">${esc((x.role === "payer" ? x.to_name : x.from_name).slice(0, 1))}</span><span style="flex:1">${x.role === "payer" ? `你要轉給${esc(x.to_name)}` : `${esc(x.from_name)} 轉給你`}<br><span class="sub">${rowText(x)}</span></span><span>${money(x.owed, cur)}</span></div>
    ${closed ? "" : `<button class="${i === 0 ? "primary" : "outline"}" style="width:100%" data-repay="${esc(x.key)}" ${L.member_left ? "disabled" : ""}>${x.role === "payer" ? "我已轉帳" : "確認收到"}</button>`}</section>`).join("") : ""}
  <h2>全部轉帳</h2><section class="card">${r.rows.map((x) => `<div class="row"><span>${esc(x.from_name)} → ${esc(x.to_name)}${state.changedRows?.has(x.key) ? ` <span class="tag">收款人變了</span>` : ""}<br><span class="sub">${x.status === "open" ? "未完成" : rowText(x)}</span></span><button data-copy="${x.owed}" aria-label="複製金額">${money(x.owed || x.paid, cur)}<span class="sub copied"></span></button></div>`).join("") || `<div class="sub">全部結清</div>`}</section>
  <button class="ghost" data-act="remind" style="width:100%" ${fromGroup ? "" : "disabled"}>在群組提醒大家</button>${fromGroup ? "" : `<div class="sub" style="text-align:center">從群組打開網頁才能提醒大家</div>`}`;
}

function repayDialog(key) {
  const x = state.settle.rows.find((y) => y.key === key), cur = state.settle.settle;
  const title = x.role === "payer" ? `你要轉給${esc(x.to_name)}` : `${esc(x.from_name)} 轉給你`;
  $("dlg").innerHTML = `<dialog open><div>${title}</div><input class="field" id="repayAmt" inputmode="decimal" value="${num(x.owed, cur).replace(/,/g, "")}"><div class="err" id="repayErr"></div>
  <div class="acts"><button class="outline" data-act="cancel">取消</button><button class="primary" style="width:auto;padding:0 18px" data-confirm="${esc(key)}" data-seen="${x.owed}">確認</button></div></dialog>`;
}

// ---------- books ----------
async function books() {
  const r = await api("/books"); const cur = r.settle;
  const cur0 = r.books.filter((b) => b.status === "active"), old = r.books.filter((b) => b.status !== "active");
  const netText = (n) => n > 0 ? `你可以收回 ${num(n, cur)}` : n < 0 ? `你要付 ${num(-n, cur)}` : "你已結清";
  return `<h2>進行中</h2>${cur0.map((b) => `<section class="card"><div style="display:flex;justify-content:space-between"><b>${esc(b.name)}</b>${b.current && L.can_write ? `<button data-act="closeMenu" aria-label="更多">⋯</button>` : ""}</div>
    <div class="sub">${b.people} 人・${b.count} 筆・總花費 ${money(b.total, cur)}</div><div>${netText(b.net)}</div><button class="outline" data-book="${esc(b.token)}">打開</button></section>`).join("") || `<div class="sub">沒有進行中的帳本</div>`}
  <h2>之前的帳本</h2>${old.map((b) => `<button class="row" data-book="${esc(b.token)}"><span><b>${esc(b.name)}</b><br><span class="sub">${b.people} 人・${money(b.total, cur)}・${esc(b.date.slice(0, 7).replace("-", "/"))}</span></span><span class="tag">${b.status === "deleted" ? "已刪除" : "已結清"}</span></button>`).join("")}
  <p class="sub">帳本切換屬於次要導覽，所以從每頁左上角的帳本名稱進來，不放在底部導覽。舊帳本只能看。開新帳本在 LINE 群組裡打「開帳」。</p>`;
}

// ---------- log ----------
function desc(v, cur) {
  if (!v) return "";
  if (v.deleted) return "已刪除";
  if (v.kind === "還款") return `${esc(v.from)} → ${esc(v.to)} ${money(v.amount, cur)}`;
  if (v.item) return `${esc(v.item)} ${v.cur !== cur ? `${esc(v.cur)} ${num(v.amount, v.cur)}（約 ${money(v.converted ?? v.amount, cur)}・匯率 ${esc(v.rate)}）` : money(v.amount, v.cur)}・${esc(v.payer)} 付`;
  if (v.rate) return `匯率 ${esc(v.rate)}`;
  if (v.name && v.settle_currency) return `「${esc(v.name)}」結算幣別 ${esc(v.settle_currency)}`;
  if (v.name) return esc(v.name) + (v.manual ? "（手動加入）" : "");
  if (v.status) return ({ active: "進行中", archived: "已結清", deleted: "已刪除", in: "在帳內", left: "已離開" })[v.status] ?? esc(v.status);
  return "";
}
function diff(b, a, cur) {
  if (!b || !a || a.deleted || !b.item && !b.kind) return (b && a && !a.deleted ? desc(b, cur) + " → " : "") + desc(a, cur);
  const f = [["item", "項目"], ["amount", "金額"], ["cur", "幣別"], ["rate", "匯率"], ["payer", "付款人"], ["category", "分類"], ["participants", "分攤"]];
  const out = [];
  for (const [k, label] of f) {
    if (JSON.stringify(b[k]) === JSON.stringify(a[k])) continue;
    const show = (o) => k === "amount" ? (o.cur && o.cur !== cur ? `${esc(o.cur)} ${num(o.amount, o.cur)}` : money(o.amount, cur)) : Array.isArray(o[k]) ? esc(o[k].join("、")) : esc(o[k]);
    out.push(`${label} ${show(b)} → ${show(a)}`);
  }
  if (b.spent_at && a.spent_at && b.spent_at !== a.spent_at) out.push(`日期 ${md(b.spent_at)} ${hm(b.spent_at)} → ${md(a.spent_at)} ${hm(a.spent_at)}`);
  return out.join("；") || "沒有變動";
}
async function log() {
  const f = state.logf ?? (state.logf = { actor: "", kind: "" });
  const r = await api(`/log?actor=${encodeURIComponent(f.actor)}&kind=${f.kind}`); const cur = r.settle;
  state.logNext = r.next_before; state.logRows = r.log; state.logEmptyBook = r.empty_book; state.logMembers = r.members;
  const kinds = [["", "全部"], ["expense", "支出"], ["settlement", "還款"], ["member", "成員"], ["rate", "匯率"], ["ledger", "帳本"]];
  const groups = [];
  for (const x of r.log) { const day = new Date(Date.parse(x.time) + 8 * 3600e3).toISOString().slice(0, 10); let g = groups.find((y) => y.day === day); if (!g) groups.push((g = { day, items: [] })); g.items.push(x); }
  const body = !r.log.length || (r.empty_book && !(f.actor || f.kind)) ? `<div class="center">${f.actor || f.kind ? "找不到符合的項目" : "還沒有更動紀錄"}</div>` : groups.map((g) => `<h2>${dayLabel(g.day)}</h2><section class="card">${g.items.map((x) => `<div class="row"><span class="icon">·</span><span style="flex:1"><b>${esc(x.label)} ${esc(x.target ?? "")}</b>
    <br><span class="sub">${x.before && x.after && !x.after.deleted ? diff(x.before, x.after, cur) : desc(x.after ?? x.before, cur)}</span>
    ${x.after?.deleted && x.before ? `<details><summary class="sub">刪除前的內容</summary><span class="sub">${desc(x.before, cur)}</span></details>` : ""}
    <br><span class="sub">${esc(x.actor)}・${hm(x.time)}</span> <span class="tag">${x.source === "web" ? "網頁" : "LINE 聊天室"}</span></span></div>`).join("")}</section>`).join("");
  return logHtml(r.log, cur, r) + `<div id="logMore" class="sub" style="text-align:center">${r.next_before ? "往下捲載入更多" : ""}</div>`;
}
function logHtml(rows, cur) {
  const f = state.logf;
  const r = { log: rows, members: state.logMembers, empty_book: state.logEmptyBook };
  const kinds = [["", "全部"], ["expense", "支出"], ["settlement", "還款"], ["member", "成員"], ["rate", "匯率"], ["ledger", "帳本"]];
  const groups = [];
  for (const x of r.log) { const day = new Date(Date.parse(x.time) + 8 * 3600e3).toISOString().slice(0, 10); let g = groups.find((y) => y.day === day); if (!g) groups.push((g = { day, items: [] })); g.items.push(x); }
  const body = !r.log.length || (r.empty_book && !(f.actor || f.kind)) ? `<div class="center">${f.actor || f.kind ? "找不到符合的項目" : "還沒有更動紀錄"}</div>` : groups.map((g) => `<h2>${dayLabel(g.day)}</h2><section class="card">${g.items.map((x) => `<div class="row"><span class="icon">·</span><span style="flex:1"><b>${esc(x.label)} ${esc(x.target ?? "")}</b>
    <br><span class="sub">${x.before && x.after && !x.after.deleted ? diff(x.before, x.after, cur) : desc(x.after ?? x.before, cur)}</span>
    ${x.after?.deleted && x.before ? `<details><summary class="sub">刪除前的內容</summary><span class="sub">${desc(x.before, cur)}</span></details>` : ""}
    <br><span class="sub">${esc(x.actor)}・${hm(x.time)}</span> <span class="tag">${x.source === "web" ? "網頁" : "LINE 聊天室"}</span></span></div>`).join("")}</section>`).join("");
  return `<div class="chips"><button class="chip ${!f.actor ? "on" : ""}" data-actor="">全部</button>${r.members.map((m) => `<button class="chip ${f.actor === (m.user_id ?? m.name) ? "on" : ""}" data-actor="${esc(m.user_id ?? m.name)}">${esc(m.name)}</button>`).join("")}</div>
  <div class="chips">${kinds.map(([k, t]) => `<button class="chip ${f.kind === k ? "on" : ""}" data-kind="${k}">${t}</button>`).join("")}</div>${body}
  <p class="sub">只能新增，不能修改或刪除；跟聊天室打「紀錄」看到的是同一份。</p>`;
}

// ---------- events ----------
document.addEventListener("click", async (ev) => {
  const b = ev.target.closest("button"); if (!b || !L) return;
  const ds = b.dataset;
  try {
    if (ds.go) {
      if (ds.go === "add") { const why = blockedWrite(); if (why) { toast = why; render(); return; } state.form = null; state.entry = null; }
      if (ds.go === "back") { state.form = null; state.entry = null; page = state.back ?? "overview"; }
      else { state.back = page; page = ds.go; }
      toast = ""; return render();
    }
    if (ds.act === "theme") return toggleTheme();
    if (ds.open) { state.entry = await api(`/entries/${ds.open}`); state.form = null; state.conflict = false; state.back = page; page = "edit"; return render(); }
    if (ds.member !== undefined) { state.filter.member = ds.member; return render(); }
    if (ds.cat !== undefined) { state.filter.category = ds.cat; return render(); }
    if (ds.actor !== undefined) { state.logf.actor = ds.actor; return render(); }
    if (ds.kind !== undefined) { state.logf.kind = ds.kind; return render(); }
    if (ds.category) { collect().category = ds.category; return render(); }
    if (ds.act === "currency") { const d = collect(); const list = L.currencies; d.currency = list[(list.indexOf(d.currency) + 1) % list.length]; return render(); }
    if (ds.act === "split") {
      collect();
      $("dlg").innerHTML = `<dialog open><div>哪些人分攤</div>${L.in_members.map((m) => `<label class="row"><span>${esc(m.name)}</span><input type="checkbox" data-part="${m.id}" ${state.form.participants.includes(m.id) ? "checked" : ""}></label>`).join("")}<div class="acts"><button class="outline" data-act="splitOk">好</button></div></dialog>`;
      return;
    }
    if (ds.act === "splitOk") { const ids = [...document.querySelectorAll("[data-part]")].filter((c) => c.checked).map((c) => Number(c.dataset.part)); if (ids.length) state.form.participants = ids; $("dlg").innerHTML = ""; return render(); }
    if (ds.act === "save") return save();
    if (ds.act === "reload") { state.entry = await api(`/entries/${state.entry.no}`); state.form = null; state.conflict = false; return render(); }
    if (ds.act === "menu") { $("dlg").innerHTML = `<dialog open><button class="row" data-act="askDelete">刪除</button></dialog>`; return; }
    if (ds.act === "askDelete") { const e = state.entry; $("dlg").innerHTML = `<dialog open><div>要刪除 #${e.no} ${esc(e.item ?? "還款")}嗎？</div><div class="sub">刪除後會留在更動紀錄裡。</div><div class="acts"><button class="outline" data-act="cancel">取消</button><button class="outline" data-act="doDelete">刪除</button></div></dialog>`; return; }
    if (ds.act === "doDelete") { await api(`/entries/${state.entry.no}`, { method: "DELETE" }); $("dlg").innerHTML = ""; state.entry = null; state.form = null; page = "entries"; return render(); }
    if (ds.act === "cancel") { $("dlg").innerHTML = ""; return; }
    if (ds.repay) { const why = blockedWrite(); if (why) { toast = why; return render(); } return repayDialog(ds.repay); }
    if (ds.confirm) {
      try { await api("/repay", { method: "POST", body: JSON.stringify({ key: ds.confirm, amount: $("repayAmt").value, seen_owed: Number(ds.seen) }) }); $("dlg").innerHTML = ""; state.updated = ""; return render(); }
      catch (err) {
        if (err.data?.stale) { $("dlg").innerHTML = ""; state.updated = hm(new Date().toISOString()); return render(); }
        $("repayErr").textContent = err.message;
      }
      return;
    }
    if (ds.copy !== undefined) {
      const c = b.querySelector(".copied");
      try { if (!navigator.clipboard) throw new Error("no clipboard"); await navigator.clipboard.writeText(b.firstChild.textContent.trim()); c.textContent = " 已複製"; setTimeout(() => { c.textContent = ""; }, 1500); }
      catch { const range = document.createRange(); range.selectNodeContents(b.firstChild); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range); }
      return;
    }
    if (ds.act === "remind") { await liff.sendMessages([{ type: "text", text: state.settle.reminder }]); return; }
    if (ds.act === "closeMenu") { $("dlg").innerHTML = `<dialog open><button class="row" data-act="askClose">結清這本帳</button></dialog>`; return; }
    if (ds.act === "askClose") { const open = (await api("/settle")).rows.filter((x) => !x.done).length; $("dlg").innerHTML = `<dialog open><div>要結清這本帳嗎？</div><div class="sub">還有 ${open} 筆轉帳沒完成。結清後只能看，不能再改。</div><div class="acts"><button class="outline" data-act="cancel">取消</button><button class="outline" data-act="doClose">結清</button></div></dialog>`; return; }
    if (ds.act === "doClose") { await api("/close", { method: "POST", body: "{}" }); $("dlg").innerHTML = ""; return render(); }
    if (ds.book) { token = ds.book; localStorage.setItem("sb_l", token); page = "overview"; state = {}; return render(); }
  } catch (err) { toast = err.message; render(); }
});

let qt;
document.addEventListener("input", async (ev) => {
  if (ev.target.id === "q") { state.filter.q = ev.target.value; clearTimeout(qt); qt = setTimeout(async () => { const pos = ev.target.selectionStart; await render(); const q = $("q"); q.focus(); q.setSelectionRange(pos, pos); }, 250); }
  if (ev.target.id === "amount") { const btn = document.querySelector("[data-act=save]"); if (btn) btn.disabled = !ev.target.value.trim();
    const lab = document.querySelector("[data-act=split] span:last-child"); if (lab && state.form) { state.form.amount = ev.target.value.trim(); lab.textContent = splitLabel(state.form); } }
  if (ev.target.id === "when") { const future = new Date(ev.target.value + ":00+08:00").getTime() > Date.now() + 60000; $("dateErr").textContent = future ? "日期不能是未來" : ""; const btn = document.querySelector("[data-act=save]"); if (btn) btn.disabled = future; }
  if (ev.target.id === "quick") {
    clearTimeout(qt);
    qt = setTimeout(async () => {
      const r = await api("/parse", { method: "POST", body: JSON.stringify({ text: ev.target.value }) });
      if (!ev.target.value.trim()) { $("quickErr").textContent = ""; return; }
      if (!r.ok) { $("quickErr").textContent = r.error; return; }
      $("quickErr").textContent = "";
      const d = collect();
      Object.assign(d, { item: r.item, amount: r.amount, currency: r.currency });
      if (r.payer_id) d.payer_id = r.payer_id;
      if (r.participants) d.participants = r.participants;
      if (r.category) d.category = r.category;
      const keep = ev.target.value; await render(); $("quick").value = keep;
    }, 300);
  }
});

boot();

let loadingMore = false;
window.addEventListener("scroll", async () => {
  if (page !== "log" || !state.logNext || loadingMore) return;
  if (window.innerHeight + window.scrollY < document.body.offsetHeight - 200) return;
  loadingMore = true;
  try {
    const f = state.logf;
    const r = await api(`/log?actor=${encodeURIComponent(f.actor)}&kind=${f.kind}&before=${state.logNext}`);
    state.logRows = state.logRows.concat(r.log); state.logNext = r.next_before;
    const more = $("logMore");
    $("app").innerHTML = logHtml(state.logRows, r.settle) + `<div id="logMore" class="sub" style="text-align:center">${r.next_before ? "往下捲載入更多" : ""}</div>`;
  } finally { loadingMore = false; }
});
