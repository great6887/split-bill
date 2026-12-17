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
let ledgerSeq = 0, paintSeq = 0, bgPromise = null;   // race guards: stale ledger/paint responses never win

function num(minor, cur) { const d = DEC[cur] ?? 0; return (Math.abs(minor) / 10 ** d).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }); }
function money(minor, cur) { return `${minor < 0 ? "−" : ""}${SYM[cur] ?? cur + " "}${num(minor, cur)}`; }
function big(minor, cur, sign) { const s = sign ? (minor > 0 ? "+" : minor < 0 ? "−" : "") : (minor < 0 ? "−" : ""); return `<span class="big">${s}<span class="cur">${SYM[cur] ?? cur}</span>${num(minor, cur)}</span>`; }
// Overview stat column: label / amount / note share one type hierarchy on both
// sides. Long amounts get .long so they shrink instead of overflowing the half
// column. The share note's parenthetical (who bears more) goes on its own line
// instead of wrapping mid-phrase.
function stat(label, minor, cur, note) {
  const long = num(minor, cur).length >= 7 ? " long" : "";
  return `<div class="stat"><div class="stat-label">${label}</div><div class="stat-amt${long}">${big(minor, cur)}</div><div class="stat-note">${note}</div></div>`;
}
// One person per line, name + amount as a nowrap unit (never split across
// lines). Capped at 3 lines so the card does not grow with headcount:
// majority line + up to two differing people, otherwise first differing
// person + 「其餘 N 人見結算」.
function shareNoteHtml(groups, cur, note) {
  if (!Array.isArray(groups) || groups.length <= 1) return esc(note ?? "平均分攤");
  const rest = groups.slice(1).flatMap((g) => g.names.map((name) => ({ name, amount: g.amount })));
  const lines = [`多數人 ${money(groups[0].amount, cur)}`];
  if (rest.length <= 2) for (const p of rest) lines.push(`${p.name} ${money(p.amount, cur)}`);
  else lines.push(`${rest[0].name} ${money(rest[0].amount, cur)}`, `其餘 ${rest.length - 1} 人見結算`);
  return lines.map((l) => `<span class="share-line">${esc(l)}</span>`).join("");
}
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
  try { await fetchLedger(); }
  catch (e) { showLoadError(e); return; }
  render();
}

// Fetch /ledger into the cache. Only the latest issued request may write L,
// so a slow background refresh cannot overwrite fresher post-save data.
async function fetchLedger() {
  const seq = ++ledgerSeq;
  const data = await api("/ledger");
  if (seq === ledgerSeq) L = data;
  return L;
}
function showLoadError(e) {
  $("top").innerHTML = ""; $("nav").innerHTML = ""; $("nav").hidden = true;
  $("app").removeAttribute("aria-busy");
  $("app").innerHTML = `<div class="center"><p>${esc(e.data?.lines?.[0] ?? e.message)}</p><p>${esc(e.data?.lines?.[1] ?? "")}</p></div>`;
}
// Stale-while-revalidate: paint from cache first, refresh L in the background.
// Failure keeps the old L. Repaint only the overview; other pages keep their
// DOM (a half-typed form must not be wiped) and just get fresh header/nav.
function bgRefresh() {
  if (!L || bgPromise) return bgPromise;
  bgPromise = (async () => {
    try { await fetchLedger(); } catch { return; }
    if (page === "overview") render(); else { header(); nav(); }
  })().finally(() => { bgPromise = null; });
  return bgPromise;
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") bgRefresh(); });

function blockedWrite() {
  if (L.member_left) return `${L.me.name}已經不在這本帳裡`;
  if (L.ledger_status === "archived") return "這本帳已結清，只能看";
  if (L.ledger_status === "deleted") return "這本帳已刪除，只能看";
  return null;
}

const SVG = (inner, size = 20) => `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
const CAT_ICON = {
  "住宿": '<path d="M3 19V6M3 15h18v4M21 15v-3a3 3 0 0 0-3-3h-7v6"/><circle cx="7" cy="12" r="1.7"/>',
  "交通": '<path d="M4 17h16v-4l-2.2-5H6.2L4 13zM6.5 17v2M17.5 17v2M4 13h16"/>',
  "餐飲": '<path d="M7 3v18M4.5 3v5a2.5 2.5 0 0 0 5 0V3M17 21V3c-2.2 1-3.5 3.5-3.5 7 0 1.5 1 2.5 3.5 2.5"/>',
  "門票活動": '<path d="M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4zM14 7v2.5M14 11v2M14 15.5V17"/>',
  "購物": '<path d="M5.5 8h13l-1 12h-11zM9 8V6.5a3 3 0 0 1 6 0V8"/>',
  "其他": '<circle cx="6" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18" cy="12" r="1.2"/>',
};
const PAY_ICON = '<rect x="3" y="6.5" width="18" height="11" rx="2.5"/><circle cx="12" cy="12" r="2.5"/>';
const catIcon = (c) => `<span class="icon">${SVG(CAT_ICON[c] ?? CAT_ICON["其他"])}</span>`;
const LOG_ICON = {
  add: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="M4 20l4-1 11-11-3-3L5 16zM14 7l3 3"/>',
  del: '<path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13"/>',
  pay: PAY_ICON,
  rate: '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
  member: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  ledger: '<path d="M6 4h12v16H8a2 2 0 0 1-2-2zM6 16a2 2 0 0 1 2-2h10"/>',
};
function logIcon(a) {
  let k = "ledger";
  if (a.startsWith("settlement")) k = /delete|cancel/.test(a) ? "del" : a.endsWith("edit") ? "edit" : "pay";
  else if (a.startsWith("expense")) k = /delete|cancel/.test(a) ? "del" : a.endsWith("edit") ? "edit" : "add";
  else if (a.startsWith("member")) k = "member";
  else if (a.startsWith("rate")) k = "rate";
  return `<span class="icon">${SVG(LOG_ICON[k], 16)}</span>`;
}
const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
function nav() {
  const closedView = L.ledger_status !== "active";
  const items = [["overview", "總覽", "M4 11l8-7 8 7v9H4z"], ["entries", "明細", "M5 6h14M5 12h14M5 18h14"], ["add", "＋", ""], ["settle", "結算", "M4 8h16M4 16h16"], ["log", "紀錄", "M12 7v5l3 2M12 3a9 9 0 100 18 9 9 0 000-18"]];
  $("nav").hidden = page === "add" || page === "edit";
  $("nav").innerHTML = items.map(([k, t, d]) => k === "add"
    ? (closedView ? "" : `<button class="plus" data-go="add" aria-label="記一筆" ${L.member_left ? "disabled" : ""}>${icon("M12 5v14M5 12h14")}</button>`)
    : `<button data-go="${k}" class="${page === k ? "on" : ""}">${icon(d)}<span>${t}</span></button>`).join("");
  $("nav").style.gridTemplateColumns = closedView ? "repeat(4,1fr)" : "";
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

async function render({ fresh = false, scrollChip = false } = {}) {
  const seq = ++paintSeq;
  if (fresh) {
    try { await fetchLedger(); }
    catch (e) {
      if (!L) { showLoadError(e); return; }
      toast = "重新載入失敗，顯示的是舊資料";   // mutation already landed; keep old L
    }
    if (seq !== paintSeq) return;
  }
  header(); nav();
  const v = { overview, entries, add: () => form(null), edit: () => form(state.entry), settle, books, log }[page] ?? overview;
  try {
    const html = await v();
    if (seq !== paintSeq) return;   // a newer paint superseded this one (search/filter races)
    $("app").removeAttribute("aria-busy");
    $("app").innerHTML = html;
    // Only when a member chip was just tapped: scrollIntoView also scrolls
    // the page vertically to the chip row, so a plain re-render (search
    // typing, 看分攤/收起, category) must not do it or the list jumps to top.
    if (scrollChip && page === "entries") document.querySelector(".member-chip.on")?.scrollIntoView({ inline: "center", block: "nearest" });
  } catch (e) {
    if (seq !== paintSeq) return;
    $("app").removeAttribute("aria-busy");
    $("app").innerHTML = `<div class="center">${esc(e.message)}</div>`;
  }
}

// ---------- overview ----------
// Detail rows: main line (icon/item/amount) + a plain-language sub sentence
// (payer name prominent) + name plates for who shares / who doesn't. The
// overview's recent list uses the compact form (no plates). In member-filter
// mode the selected person's plate is highlighted and a relation amount sits
// under the total. Plates are not tappable; only main+sub opens the editor.
function sharesOf(x) {
  if (Array.isArray(x.shares) && x.shares.length) return x.shares;
  const ids = x.participants ?? [], base = ids.length ? Math.floor(x.converted / ids.length) : 0;
  return ids.map((id, i) => ({ id, name: x.participant_names?.[i] ?? "?", amount: base }));
}
// 「每人 NT$157（小明 NT$158）」: base amount first, people bearing the
// remainder named (grouped by amount; a long group collapses to 「k 人」).
// Same phrasing as the form's splitLabel.
function perPersonText(shares, cur) {
  const groups = new Map();
  for (const s of shares) (groups.get(s.amount) ?? groups.set(s.amount, []).get(s.amount)).push(s.name);
  const sorted = [...groups.entries()].sort((a, b) => a[0] - b[0]);
  const main = sorted[0][0];
  if (sorted.length === 1) return `每人 ${money(main, cur)}`;
  const diff = sorted.slice(1).map(([amt, names]) => `${names.length <= 3 ? names.join("、") : `${names.length} 人`} ${money(amt, cur)}`);
  return `每人 ${money(main, cur)}（${diff.join("、")}）`;
}
function entrySub(x, cur) {
  const payer = `<b class="payer-name">${esc(x.payer)}</b>`;
  const shares = sharesOf(x), n = shares.length;
  const payerIn = shares.some((s) => s.id === x.payer_id);
  if (n === 1 && payerIn) return `${payer} 先付・只有自己分`;
  if (n === 1) return `${payer} 先付，幫${esc(shares[0].name)}付`;
  if (!payerIn) {
    const who = n === 2 ? `幫${esc(shares[0].name)}、${esc(shares[1].name)}付` : `幫 ${n} 人付`;
    return `${payer} 先付，${who}・${esc(perPersonText(shares, cur))}`;
  }
  return `${payer} 先付・${n} 人均分，${esc(perPersonText(shares, cur))}`;
}
// Signs follow the net convention (net = paid − owed + repaid_out −
// received_in), so a person's relation amounts sum to their card's net:
// paying for others / repaying out is +, sharing / receiving back is −.
function relationLine(x, cur, selId) {
  if (!selId) return "";
  if (x.kind === "pay") {
    if (x.from_id === selId) return `<span class="rel pos">+${money(x.amount, cur)} 已還出</span>`;
    if (x.to_id === selId) return `<span class="rel neg">−${money(x.amount, cur)} 已收到</span>`;
    return "";
  }
  const shares = sharesOf(x), mine = shares.find((s) => s.id === selId);
  if (x.payer_id === selId) {
    if (shares.length === 1 && mine) return "";   // only self: nothing to relate
    const forOthers = x.converted - (mine?.amount ?? 0);
    return forOthers > 0 ? `<span class="rel pos">+${money(forOthers, cur)} 幫別人付</span>` : "";
  }
  if (mine) return `<span class="rel neg">−${money(mine.amount, cur)} 要分攤</span>`;
  return "";
}
function platesHtml(x, cur, selId) {
  const shares = sharesOf(x), excluded = x.excluded ?? [];
  const plate = (s, cls) => `<span class="plate ${cls}${s.id === selId ? " sel" : ""}"><span class="plate-name">${esc(s.name)}</span>${s.id === x.payer_id ? `<span class="plate-pay">付</span>` : ""}${cls.startsWith("in") ? `<span class="plate-amt">${money(s.amount, cur)}</span>` : ""}</span>`;
  const total = shares.length + excluded.length;
  const expanded = state.expandedEntries?.has(x.no);
  if (total > 8 && !expanded)
    return `<div class="plates plates-collapsed"><span class="sub">${shares.length} 人分攤${excluded.length ? `・${excluded.length} 人沒分` : ""}</span><button class="ghost plates-toggle" data-expand="${x.no}" aria-expanded="false">看分攤</button></div>`;
  return `<div class="plates">${shares.map((s) => plate(s, s.id === x.payer_id ? "in payer" : "in")).join("")}${excluded.length ? `<span class="plates-label">沒分</span>${excluded.map((s) => plate(s, s.id === x.payer_id ? "out payer" : "out")).join("")}` : ""}${total > 8 ? `<button class="ghost plates-toggle" data-expand="${x.no}" aria-expanded="true">收起分攤</button>` : ""}</div>`;
}
function entryRow(x, settle, { compact = false, selId = null } = {}) {
  const rel = compact ? "" : relationLine(x, settle, selId);
  if (x.kind === "pay")
    return `<article class="entry"><button class="entry-main" data-open="${x.no}"><span class="icon">${SVG(PAY_ICON)}</span><span class="entry-text"><b class="entry-item">還款</b><span class="entry-sub sub"><b class="payer-name">${esc(x.from)}</b> 還給 <b class="payer-name">${esc(x.to)}</b>・${hm(x.spent_at)}</span></span><span class="entry-amt">${money(x.amount, settle)}${rel}</span></button></article>`;
  return `<article class="entry"><button class="entry-main" data-open="${x.no}">${catIcon(x.category)}<span class="entry-text"><b class="entry-item">${esc(x.item)}</b><span class="entry-sub sub">${entrySub(x, settle)}</span></span><span class="entry-amt">${money(x.converted, settle)}${x.currency !== settle ? `<span class="sub entry-fx">${esc(x.currency)} ${num(x.amount, x.currency)}</span>` : ""}${rel}</span></button>${compact ? "" : platesHtml(x, settle, selId)}</article>`;
}

async function overview() {
  if (L.entry_count === 0) return `<div class="center"><p>這本帳還沒有任何一筆</p>${L.can_write ? `<p>按下面的＋記第一筆</p><p><button class="outline" data-act="addMember" style="margin-top:12px">＋ 新增不在群組的成員</button></p>` : ""}</div>`;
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
  return `<section class="card hero">${card}</section>
  <section class="card two">${stat("總花費", L.total, cur, `${L.count} 筆・${L.people} 人`)}<div class="mid"></div>${stat("每人的份", L.per_person.length ? Math.round(L.total / Math.max(1, L.in_members.length || L.people)) : 0, cur, shareNoteHtml(L.share_groups, cur, L.share_note))}</section>
  <h2>花在哪裡</h2><section class="card pie"><div class="donut" style="background:conic-gradient(${stops})"><div class="hole"><span class="sub">總花費</span><span class="holeamt">${num(L.total, cur)}</span></div></div>
  <div class="legend">${cats.map((c, i) => `<div class="lg"><i class="dot" style="background:${PIE[i % PIE.length]}"></i><span class="lgn">${esc(c.category)}</span><span class="lga">${num(c.amount, cur)}</span><span class="sub lgp">${c.pct}%</span></div>`).join("")}</div></section>
  <h2 style="display:flex;justify-content:space-between">每個人的狀況 ${L.can_write ? `<button class="ghost" data-act="addMember">＋ 新增成員</button>` : ""}</h2><section class="card people">${L.members.map((m) => { const w = Math.abs(m.net) * 100 / maxAbs; return `<div class="p"><span class="avatar">${esc([...m.name][0] ?? "")}</span><span class="pname">${esc(m.name)}</span><span class="track"><span class="l">${m.net < 0 ? `<i style="width:${w}%;background:var(--neg)"></i>` : ""}</span><span class="r">${m.net > 0 ? `<i style="width:${w}%;background:var(--pos)"></i>` : ""}</span></span><span class="${m.net > 0 ? "pos" : m.net < 0 ? "neg" : ""}">${m.net ? money(m.net, cur).replace(/^/, m.net > 0 ? "+" : "") : "已結清"}</span></div>`; }).join("")}<div class="sub">＋ 要收回　− 要付出</div></section>
  <h2 style="display:flex;justify-content:space-between">最近記的 <button class="ghost" data-go="entries">全部 ${L.entry_count} 筆</button></h2><section class="card">${L.recent.map((x) => entryRow(x, cur, { compact: true })).join("")}</section>`;
}

// ---------- entries ----------
// Personal card for the selected member. Numbers come from the whole ledger
// (L.members), never from the search/category-filtered list below.
function personCard(m, cur) {
  const diff = m.paid - m.owed;
  const status = m.net > 0 ? ["應收回", "pos"] : m.net < 0 ? ["還要付", "neg"] : ["已結清", "sub"];
  const signed = (v) => v > 0 ? `+${money(v, cur)}` : v < 0 ? `−${money(-v, cur)}` : money(0, cur);
  const maxAbs = Math.max(1, ...L.members.map((x) => Math.abs(x.net)));
  const w = Math.abs(m.net) * 100 / maxAbs;
  const col = (label, v, cls = "") => `<div class="pcol"><div class="stat-label">${label}</div><div class="pcol-amt ${cls}${num(v, cur).length >= 8 ? " long" : ""}">${cls ? signed(v) : money(v, cur)}</div></div>`;
  const repaid = (m.received_in ?? 0) > 0 || (m.repaid_out ?? 0) > 0;
  const recon = repaid ? `<div class="sub person-line">${[
    m.received_in > 0 ? `已收到 ${money(m.received_in, cur)}` : "",
    m.repaid_out > 0 ? `已還出 ${money(m.repaid_out, cur)}` : "",
    m.net !== 0 ? `還差 ${money(Math.abs(m.net), cur)}` : "已結清",
  ].filter(Boolean).join("・")}</div>` : "";
  return `<section class="card person-card">
  <div class="person-head"><span class="avatar person-avatar">${esc([...m.name][0] ?? "")}</span>
    <span class="person-id"><span class="person-name">${esc(m.name)}${m.id === L.me.id ? `<span class="tag">我</span>` : ""}${m.status === "left" ? `<span class="tag">已離開</span>` : ""}</span><span class="sub">整本帳</span></span>
    <span class="person-net"><span class="sub ${status[1]}">${status[0]}</span><span class="person-net-amt ${status[1]}">${signed(m.net)}</span></span></div>
  <div class="track ptrack" aria-hidden="true"><span class="l">${m.net < 0 ? `<i style="width:${w}%;background:var(--neg)"></i>` : ""}</span><span class="r">${m.net > 0 ? `<i style="width:${w}%;background:var(--pos)"></i>` : ""}</span></div>
  <div class="pcols">${col("先付了", m.paid)}${col("應分攤", m.owed)}${col("先付−應分", diff, diff > 0 ? "pos" : diff < 0 ? "neg" : "sub")}</div>
  ${recon}
  <div class="sub person-line">付了 ${m.paid_count ?? 0} 筆・分攤 ${m.share_count ?? 0} 筆・還款 ${m.repay_count ?? 0} 筆</div>
  <button class="outline person-all" data-member="" aria-pressed="false">看全部人</button></section>`;
}

async function entries() {
  const f = state.filter ?? (state.filter = { member: "", category: "", q: "" });
  const r = await api(`/entries?member=${f.member}&category=${encodeURIComponent(f.category)}&q=${encodeURIComponent(f.q)}`);
  const cur = L.ledger.settle;
  const sel = f.member ? L.members.find((m) => String(m.id) === f.member) : null;
  const selId = sel?.id ?? null;
  const total = r.groups.reduce((s, g) => s + g.items.length, 0);
  const empty = L.entry_count === 0 && !f.q && !f.member && !f.category ? `<div class="center"><p>還沒有明細</p></div>`
    : f.q ? `<div class="center"><p>找不到符合「${esc(f.q)}」的項目</p><p class="sub">換個關鍵字或金額試試</p></div>`
    : sel && f.category ? `<div class="center"><p>${esc(sel.name)}在「${esc(f.category)}」沒有明細</p></div>`
    : sel ? `<div class="center"><p>${esc(sel.name)}還沒有相關明細</p><p class="sub">他付的或要分攤的會出現在這裡</p></div>`
    : f.category ? `<div class="center"><p>「${esc(f.category)}」還沒有明細</p></div>`
    : `<div class="center"><p>找不到符合的項目</p></div>`;
  const heading = sel ? `<h2 class="list-head"><span>${esc(sel.name)}的相關明細（${total}筆）</span><span class="sub">${f.q || f.category ? "已套用搜尋／分類篩選" : "他付的或要分攤的，含還款"}</span></h2>` : "";
  const body = !r.groups.length ? empty
    : heading + r.groups.map((g) => `<h2 style="display:flex;justify-content:space-between"><span>${dayLabel(g.day)}</span><span class="sub">${sel ? `${g.items.length} 筆` : `小計 ${money(g.subtotal, cur)}`}</span></h2><section class="card entry-card">${g.items.map((x) => entryRow(x, cur, { selId })).join("")}</section>`).join("");
  // In-ledger members first (join order), left members last and greyed.
  const chipMembers = [...L.members.filter((m) => m.status !== "left"), ...L.members.filter((m) => m.status === "left")];
  const memberChip = (m) => `<button class="chip member-chip ${String(m.id) === f.member ? "on" : ""}${m.status === "left" ? " left" : ""}" data-member="${m.id}" aria-pressed="${String(m.id) === f.member}"${m.status === "left" ? ` aria-label="${esc(m.name)}（已離開）"` : ""}><span class="avatar chip-avatar" aria-hidden="true">${esc([...m.name][0] ?? "")}</span><span class="chip-name">${esc(m.name)}${m.id === L.me.id ? "（我）" : ""}</span></button>`;
  return `<input class="search" id="q" placeholder="搜尋項目或金額" value="${esc(f.q)}">
  <div class="chips"><button class="chip ${!f.member ? "on" : ""}" data-member="" aria-pressed="${!f.member}">全部人</button>${chipMembers.map(memberChip).join("")}</div>
  ${sel ? personCard(sel, cur) : ""}
  <div class="chips"><button class="chip ${!f.category ? "on" : ""}" data-cat="" aria-pressed="${!f.category}">全部分類</button>${CATS.map((c) => `<button class="chip ${f.category === c ? "on" : ""}" data-cat="${c}" aria-pressed="${f.category === c}">${c}</button>`).join("")}</div>${body}`;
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

// candidate 7 / W-09: the split row shows 「4 人平分・每人 750」, without the currency symbol.
const splitSub = (d) => splitLabel(d).replace(/(NT\$|US\$|HK\$|CN¥|¥|₩|€|฿|[A-Z]{3} )/g, "");
// ---------- date picker (candidate 7 states.html ?p=date) ----------
const twParts = (iso) => { const d = new Date(Date.parse(iso) + 8 * 3600e3); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), hh: String(d.getUTCHours()).padStart(2, "0"), mm: String(d.getUTCMinutes()).padStart(2, "0") }; };
const twIso = (y, m, d, hh, mm) => new Date(`${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}T${hh}:${mm}:00+08:00`).toISOString();
function dateLabel(iso) {
  const p = twParts(iso), t = twParts(new Date().toISOString());
  const day = p.y === t.y && p.m === t.m && p.d === t.d ? "今天" : `${p.m}/${p.d}`;
  return `${day} ${p.hh}:${p.mm}`;
}
function dateRow(d, ro) {
  const future = Date.parse(d.spent_at) > Date.now() + 60000;
  return `<button class="row daterow" data-act="dateOpen" ${ro ? "disabled" : ""}><span class="dleft">${SVG('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>')}<span class="dtext"><b>日期</b><small class="sub">${dateLabel(d.spent_at)}</small></span></span>${SVG('<path d="M9 6l6 6-6 6"/>')}</button><div class="err" id="dateErr">${future ? "日期不能是未來" : ""}</div>`;
}
function readTime(p) { const h = $("dateHour"), m = $("dateMin"); if (h) p.hh = h.value; if (m) p.mm = m.value; }
function dateSheet() {
  const p = state.datePick;
  const today = twParts(new Date().toISOString());
  const first = new Date(Date.UTC(p.y, p.m - 1, 1)).getUTCDay();
  const days = new Date(Date.UTC(p.y, p.m, 0)).getUTCDate();
  const nextDisabled = p.y > today.y || (p.y === today.y && p.m >= today.m);
  let cells = "<span></span>".repeat(first);
  for (let d = 1; d <= days; d++) {
    const fut = p.y > today.y || (p.y === today.y && (p.m > today.m || (p.m === today.m && d > today.d)));
    const on = d === p.d, td = p.y === today.y && p.m === today.m && d === today.d;
    cells += `<button class="dy ${on ? "on" : ""} ${td ? "td" : ""}" data-day="${d}" aria-pressed="${on}" ${fut ? 'aria-disabled="true" disabled' : ""}>${d}</button>`;
  }
  const future = Date.parse(twIso(p.y, p.m, p.d, p.hh, p.mm)) > Date.now() + 60000;
  $("dlg").innerHTML = `<div class="scrim" data-act="dateCancel"></div><div class="sheet" role="dialog" aria-modal="true" aria-label="選擇日期">
    <div class="sh"><button class="txt" data-act="dateCancel">取消</button><b>日期</b><button class="txt ok" data-act="dateDone">完成</button></div>
    <div class="cm"><button class="ic" data-act="datePrev" aria-label="上個月">‹</button><b>${p.y} 年 ${p.m} 月</b><button class="ic" data-act="dateNext" aria-label="下個月" ${nextDisabled ? 'aria-disabled="true" disabled' : ""}>›</button></div>
    <div class="cal"><span class="wd">日</span><span class="wd">一</span><span class="wd">二</span><span class="wd">三</span><span class="wd">四</span><span class="wd">五</span><span class="wd">六</span>${cells}</div>
    <div class="tm"><span>時間</span><span class="tv"><select id="dateHour" aria-label="時">${Array.from({ length: 24 }, (_, h) => String(h).padStart(2, "0")).map((h) => `<option ${h === p.hh ? "selected" : ""}>${h}</option>`).join("")}</select><span>:</span><select id="dateMin" aria-label="分">${Array.from({ length: 60 }, (_, m) => String(m).padStart(2, "0")).map((m) => `<option ${m === p.mm ? "selected" : ""}>${m}</option>`).join("")}</select></span></div>
    <p class="hint ${future ? "err" : ""}" id="dateSheetErr" ${future ? 'role="alert"' : ""}>${future ? "日期不能是未來" : "可以選今天或過去的日期來補記"}</p></div>`;
}

function localInput(iso) { return new Date(Date.parse(iso) + 8 * 3600e3).toISOString().slice(0, 16); }
function form(e) {
  const d = state.form ?? (state.form = e ? { ...e, amount: num(e.amount, e.currency).replace(/,/g, "") } : { amount: "", currency: L.ledger.settle, item: "", category: null, payer_id: L.me.id, participants: L.in_members.map((m) => m.id), spent_at: new Date().toISOString() });
  const cur = L.ledger.settle;
  const edit = !!e;
  const isPay = e?.kind === "pay";
  const ro = !L.can_write;
  const share = d.participants?.length ? "" : "";
  if (isPay) return `<section class="card amtcard"><div class="sub">還款 ${esc(e.from)} → ${esc(e.to)}</div><input class="amt" id="amount" inputmode="decimal" aria-label="金額" autocomplete="off" value="${esc(d.amount)}" ${ro ? "disabled" : ""}><div class="sub" style="text-align:center">${esc(cur)}</div></section>
    <section class="card"><div class="row"><span>付款人</span><select class="field" id="payFrom" style="width:auto" ${ro ? "disabled" : ""}>${L.in_members.map((m) => `<option value="${m.id}" ${m.id === e.from_id ? "selected" : ""}>${esc(m.name)}</option>`).join("")}</select></div>
    <div class="row"><span>收款人</span><select class="field" id="payTo" style="width:auto" ${ro ? "disabled" : ""}>${L.in_members.map((m) => `<option value="${m.id}" ${m.id === e.to_id ? "selected" : ""}>${esc(m.name)}</option>`).join("")}</select></div>
    ${dateRow(d, ro)}</section>
    ${state.conflict ? `<div class="err">這筆剛被別人改過</div><button class="outline" data-act="reload">重新載入</button>` : ""}
    ${ro ? "" : `<div style="height:8px"></div><div class="savebar"><button class="primary" data-act="save">儲存修改</button></div>`}`;
  return `${state.conflict ? `<div class="err">這筆剛被別人改過</div><button class="outline" data-act="reload">重新載入</button>` : ""}
  <section class="card amtcard" style="text-align:center"><select class="chip cursel" id="currencySel" aria-label="幣別" ${ro ? "disabled" : ""}>${L.currencies.map((c) => `<option value="${c}" ${c === d.currency ? "selected" : ""}>${c}</option>`).join("")}</select><input class="amt" id="amount" inputmode="decimal" aria-label="金額" autocomplete="off" value="${esc(d.amount)}" ${ro ? "disabled" : ""}>
  ${edit && d.currency !== cur ? `<div class="sub">約 ${money(e.converted, cur)}・匯率 ${esc(e.rate)}</div>` : ""}</section>
  <label class="itemfld"><span>內容</span><input class="field" id="item" aria-label="內容" aria-describedby="${edit ? "" : "hint1"}" value="${esc(d.item)}" ${ro ? "disabled" : ""}></label>
  ${edit ? "" : `<p class="hint" id="hint1">${SVG(`<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 7.8v.1"/>`, 16)}也可以直接打：拉麵 4500 日圓 小明付</p><div class="err" id="quickErr">${esc(state.quickErr ?? "")}</div>`}
  <h2 class="cath">分類</h2><div class="cats">${CATS.map((c) => `<button data-category="${c}" class="${d.category === c ? "on" : ""}" ${ro ? "disabled" : ""}>${SVG(CAT_ICON[c], 24)}<small>${c}</small></button>`).join("")}</div>
  <section class="card paycard"><div class="payerfld" role="group" aria-label="誰付的"><span>誰付的</span><div class="pp">${L.in_members.map((m, i) => `<button type="button" data-payer="${m.id}" class="${m.id === d.payer_id ? "on" : ""}" aria-pressed="${m.id === d.payer_id}" ${ro ? "disabled" : ""}><span class="avatar pav">${esc([...m.name][0] ?? "")}</span>${esc(m.name)}</button>`).join("")}</div></div>
  <button class="row daterow splitrow" data-act="split" ${ro ? "disabled" : ""}><span class="dleft">${SVG('<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>')}<span class="dtext"><b>怎麼分</b><small class="sub" id="splitSub">${splitSub(d)}</small></span></span>${SVG('<path d="M9 6l6 6-6 6"/>')}</button>
  ${dateRow(d, ro)}</section>
  ${edit ? `<p class="sub" style="margin-top:8px">${esc(e.recorder)} ${md(e.created_at)} ${hm(e.created_at)} 記・來自 ${e.source === "web" ? "網頁" : "LINE 聊天室"}・<button class="ghost" data-go="log">看更動紀錄</button></p>` : ""}
  ${ro ? "" : `<div style="height:8px"></div><div class="savebar"><button class="primary" data-act="save" ${d.amount && !(Date.parse(d.spent_at) > Date.now() + 60000) ? "" : "disabled"}>${edit ? "儲存修改" : "儲存"}</button></div>`}`;
}

function collect() {
  const d = state.form;
  const a = $("amount"); if (a) d.amount = a.value.trim();
  const cs = $("currencySel"); if (cs) d.currency = cs.value;
  const it = $("item"); if (it) d.item = it.value;

  return d;
}

async function save(btn) {
  if (pending(btn)) return;
  const d = collect();
  const e = state.entry;
  const body = { amount: d.amount, spent_at: d.spent_at };
  if (e?.kind !== "pay") Object.assign(body, { currency: d.currency, item: d.item, category: d.category, payer_id: d.payer_id, participants: d.participants });
  if (e?.kind === "pay") { body.from_id = Number($("payFrom").value); body.to_id = Number($("payTo").value); }
  try {
    if (e) await api(`/entries/${e.no}`, { method: "PATCH", body: JSON.stringify({ ...body, base_updated_at: e.updated_at }) });
    else await api("/entries", { method: "POST", body: JSON.stringify(body) });
    state.form = null; state.entry = null; page = e ? "entries" : "overview";
    return render({ fresh: !e });   // new entry changes overview totals; edit lands on entries (its own API)
  } catch (err) {
    if (btn) btn.disabled = false;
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
  ${mine.length ? `<h2>你要做的事</h2>` + mine.map((x, i) => `<section class="card"><div class="row" style="border:0"><span class="avatar">${esc([...(x.role === "payer" ? x.to_name : x.from_name)][0] ?? "")}</span><span style="flex:1">${x.role === "payer" ? `你要轉給${esc(x.to_name)}` : `${esc(x.from_name)} 轉給你`}<br><span class="sub">${rowText(x)}</span></span><span>${money(x.owed, cur)}</span></div>
    ${closed ? "" : `<button class="${i === 0 ? "primary" : "outline"}" style="width:100%;margin-top:4px" data-repay="${esc(x.key)}" ${L.member_left ? "disabled" : ""}>${x.role === "payer" ? "我已轉帳" : "確認收到"}</button>`}</section>`).join("") : ""}
  <h2>全部轉帳</h2><section class="card">${r.rows.map((x) => `<div class="row"><span style="flex:1">${esc(x.from_name)} → ${esc(x.to_name)}${state.changedRows?.has(x.key) ? ` <span class="tag">收款人變了</span>` : ""}<br><span class="sub">${x.status === "open" ? "未完成" : rowText(x)}</span></span><button data-copy="${x.owed}" aria-label="複製金額">${money(x.owed || x.paid, cur)}<span class="sub copied"></span></button>${!closed && !x.done && x.owed > 0 ? `<button class="outline" style="width:auto;padding:0 12px;margin-top:0" data-repay="${esc(x.key)}" ${L.member_left ? "disabled" : ""}>登記還款</button>` : ""}</div>`).join("") || `<div class="sub">全部結清</div>`}</section>
  <button class="ghost" data-act="remind" style="width:100%" ${fromGroup && !closed ? "" : "disabled"}>在群組提醒大家</button>${fromGroup || closed ? "" : `<div class="sub" style="text-align:center">從群組打開網頁才能提醒大家</div>`}`;
}

function repayDialog(key) {
  const x = state.settle.rows.find((y) => y.key === key), cur = state.settle.settle;
  const title = x.role === "payer" ? `你要轉給${esc(x.to_name)}` : x.role === "receiver" ? `${esc(x.from_name)} 轉給你` : `登記還款：${esc(x.from_name)} → ${esc(x.to_name)}`;
  openDialog(`<div class="dlgtitle">${title}</div>${x.role === "other" ? `<div class="sub" style="margin-bottom:12px">代別人登記，紀錄裡會留登記人。</div>` : ""}<input class="field" id="repayAmt" inputmode="decimal" value="${num(x.owed, cur).replace(/,/g, "")}"><div class="err" id="repayErr"></div>
  <div class="acts"><button class="outline" data-act="cancel">取消</button><button class="primary" style="width:auto;padding:0 18px;margin-top:0" data-confirm="${esc(key)}" data-seen="${x.owed}">確認</button></div>`);
}

function addMemberDialog() {
  openDialog(`<div class="dlgtitle">新增成員</div><div class="sub" style="margin-bottom:12px">不在群組裡的人也可以先加進來分攤；他沒有 LINE 帳號，不能自己開網頁記帳。</div>
  <input class="field" id="memberName" placeholder="名字" maxlength="20" autocomplete="off"><div class="err" id="memberErr"></div>
  <div class="acts"><button class="outline" data-act="cancel">取消</button><button class="primary" style="width:auto;padding:0 18px;margin-top:0" data-act="doAddMember">新增</button></div>`);
  $("memberName").focus();
}

function newBookDialog() {
  openDialog(`<div class="dlgtitle">開新帳本</div>
  <input class="field" id="bookName" placeholder="帳本名稱（例如：北海道）" maxlength="30" autocomplete="off">
  <div class="row" style="border:0"><span>結算幣別</span><select class="field" id="bookCur" style="width:auto">${L.currencies.map((c) => `<option value="${c}" ${c === L.ledger.settle ? "selected" : ""}>${c}</option>`).join("")}</select></div>
  <div class="err" id="bookErr"></div>
  <div class="acts"><button class="outline" data-act="cancel">取消</button><button class="primary" style="width:auto;padding:0 18px;margin-top:0" data-act="doNewBook">開帳</button></div>`);
  $("bookName").focus();
}

// ---------- books ----------
async function books() {
  const r = await api("/books"); const cur = r.settle;
  const cur0 = r.books.filter((b) => b.status === "active"), old = r.books.filter((b) => b.status !== "active");
  const netText = (n) => n > 0 ? `你可以收回 ${num(n, cur)}` : n < 0 ? `你要付 ${num(-n, cur)}` : "你已結清";
  const canOpen = !cur0.length && !L.member_left;
  return `<h2>進行中</h2>${cur0.map((b) => `<section class="card"><div style="display:flex;justify-content:space-between;align-items:center"><b>${esc(b.name)}</b>${b.current && L.can_write ? `<button data-act="closeMenu" aria-label="更多">⋯</button>` : ""}</div>
    <div class="sub">${b.people} 人・${b.count} 筆・總花費 ${money(b.total, cur)}</div><div>${netText(b.net)}</div><button class="outline" style="margin-top:12px" data-book="${esc(b.token)}">打開</button></section>`).join("") || `<div class="sub">沒有進行中的帳本</div>`}
  <button class="primary" data-act="newBook" ${canOpen ? "" : "disabled"}>＋ 開新帳本</button>
  ${canOpen ? "" : `<p class="sub booknote">${L.member_left ? "你已經不在這本帳裡，不能開新帳本。" : "進行中的帳本結清後，才能開新帳本。"}</p>`}
  <h2>之前的帳本</h2>${old.length ? `<section class="card">${old.map((b) => `<button class="row" data-book="${esc(b.token)}"><span><b>${esc(b.name)}</b><br><span class="sub">${b.people} 人・${money(b.total, cur)}・${esc(b.date.slice(0, 7).replace("-", "/"))}</span></span><span class="tag">${b.status === "deleted" ? "已刪除" : "已結清"}</span></button>`).join("")}</section>` : ""}
  <p class="sub booknote">帳本切換屬於次要導覽，所以從每頁左上角的帳本名稱進來，不放在底部導覽。舊帳本只能看。</p>`;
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
  const body = !r.log.length || (r.empty_book && !(f.actor || f.kind)) ? `<div class="center">${f.actor || f.kind ? "找不到符合的項目" : "還沒有更動紀錄"}</div>` : groups.map((g) => `<h2>${dayLabel(g.day)}</h2><section class="card">${g.items.map((x) => `<div class="row">${logIcon(x.action)}<span style="flex:1"><b>${esc(x.label)} ${esc(x.target ?? "")}</b>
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
  const body = !r.log.length || (r.empty_book && !(f.actor || f.kind)) ? `<div class="center">${f.actor || f.kind ? "找不到符合的項目" : "還沒有更動紀錄"}</div>` : groups.map((g) => `<h2>${dayLabel(g.day)}</h2><section class="card">${g.items.map((x) => `<div class="row">${logIcon(x.action)}<span style="flex:1"><b>${esc(x.label)} ${esc(x.target ?? "")}</b>
    <br><span class="sub">${x.before && x.after && !x.after.deleted ? diff(x.before, x.after, cur) : desc(x.after ?? x.before, cur)}</span>
    ${x.after?.deleted && x.before ? `<details><summary class="sub">刪除前的內容</summary><span class="sub">${desc(x.before, cur)}</span></details>` : ""}
    <br><span class="sub">${esc(x.actor)}・${hm(x.time)}</span> <span class="tag">${x.source === "web" ? "網頁" : "LINE 聊天室"}</span></span></div>`).join("")}</section>`).join("");
  return `<div class="chips"><button class="chip ${!f.actor ? "on" : ""}" data-actor="">全部</button>${r.members.map((m) => `<button class="chip ${f.actor === (m.user_id ?? m.name) ? "on" : ""}" data-actor="${esc(m.user_id ?? m.name)}">${esc(m.name)}</button>`).join("")}</div>
  <div class="chips">${kinds.map(([k, t]) => `<button class="chip ${f.kind === k ? "on" : ""}" data-kind="${k}">${t}</button>`).join("")}</div>${body}
  <p class="sub">只能新增，不能修改或刪除；跟聊天室打「紀錄」看到的是同一份。</p>`;
}

// ---------- modal dialogs ----------
// All <dialog>s go through here: showModal() traps focus and gives Esc +
// backdrop for free. Re-opening replaces the previous dialog; Esc/backdrop
// just discard it (split/repay state is only applied on their confirm buttons).
function openDialog(html) {
  closeDialog();
  $("dlg").innerHTML = `<dialog tabindex="-1">${html}</dialog>`;
  const d = document.querySelector("#dlg dialog");
  d.addEventListener("close", () => { if (d.isConnected) $("dlg").innerHTML = ""; });
  d.showModal();
  d.focus({ preventScroll: true });
}
function closeDialog() {
  const d = document.querySelector("#dlg dialog");
  if (d?.open) d.close();
  $("dlg").innerHTML = "";
}
// Disable a submit button while its request is in flight (double-tap guard).
function pending(b) { if (!b || b.disabled) return true; b.disabled = true; return false; }

// ---------- events ----------
document.addEventListener("click", async (ev) => {
  if (ev.target.classList?.contains("scrim") && state.datePick) { state.datePick = null; closeDialog(); return; }
  if (ev.target.tagName === "DIALOG") {
    const r = ev.target.getBoundingClientRect();
    if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) closeDialog();
    return;
  }
  const b = ev.target.closest("button"); if (!b || !L) return;
  const ds = b.dataset;
  try {
    if (ds.go) {
      if (ds.go === "add") { const why = blockedWrite(); if (why) { toast = why; render(); return; } state.form = null; state.entry = null; }
      if (ds.go === "back") { state.form = null; state.entry = null; page = state.back ?? "overview"; }
      else { state.back = page; page = ds.go; }
      toast = ""; await render(); if (page === "overview") bgRefresh(); return;
    }
    if (ds.act === "theme") return toggleTheme();
    if (ds.open) { state.entry = await api(`/entries/${ds.open}`); state.form = null; state.conflict = false; state.back = page; page = "edit"; return render(); }
    if (ds.expand !== undefined) { const s = state.expandedEntries ?? (state.expandedEntries = new Set()); const no = Number(ds.expand); s.has(no) ? s.delete(no) : s.add(no); return render(); }
    if (ds.member !== undefined) { state.filter.member = ds.member; return render({ scrollChip: true }); }
    if (ds.cat !== undefined) { state.filter.category = ds.cat; return render(); }
    if (ds.actor !== undefined) { state.logf.actor = ds.actor; return render(); }
    if (ds.kind !== undefined) { state.logf.kind = ds.kind; return render(); }
    if (ds.category) { collect().category = ds.category; return render(); }
    if (ds.payer) { collect().payer_id = Number(ds.payer); return render(); }
    if (ds.act === "split") {
      collect();
      openDialog(`<div class="dlgtitle">哪些人分攤</div>${L.in_members.map((m) => `<label class="row"><span>${esc(m.name)}</span><input type="checkbox" data-part="${m.id}" ${state.form.participants.includes(m.id) ? "checked" : ""}></label>`).join("")}<div class="acts"><button class="outline" data-act="splitOk">好</button></div>`);
      return;
    }
    if (ds.act === "splitOk") { const ids = [...document.querySelectorAll("[data-part]")].filter((c) => c.checked).map((c) => Number(c.dataset.part)); if (ids.length) state.form.participants = ids; closeDialog(); return render(); }
    if (ds.act === "dateOpen") { collect(); const p = twParts(state.form.spent_at); state.datePick = { ...p }; dateSheet(); return; }
    if (ds.act === "dateCancel") { state.datePick = null; closeDialog(); return; }
    if (ds.act === "datePrev" || ds.act === "dateNext") { const p = state.datePick; readTime(p); p.m += ds.act === "dateNext" ? 1 : -1; if (p.m > 12) { p.m = 1; p.y++; } if (p.m < 1) { p.m = 12; p.y--; } const days = new Date(Date.UTC(p.y, p.m, 0)).getUTCDate(); if (p.d > days) p.d = days; dateSheet(); return; }
    if (ds.day) { const p = state.datePick; readTime(p); p.d = Number(ds.day); dateSheet(); return; }
    if (ds.act === "dateDone") {
      const p = state.datePick; readTime(p);
      const iso = twIso(p.y, p.m, p.d, p.hh, p.mm);
      if (Date.parse(iso) > Date.now() + 60000) { $("dateSheetErr").textContent = "日期不能是未來"; $("dateSheetErr").className = "hint err"; return; }
      state.form.spent_at = iso; state.datePick = null; closeDialog(); return render();
    }
    if (ds.act === "save") return save(b);
    if (ds.act === "reload") { state.entry = await api(`/entries/${state.entry.no}`); state.form = null; state.conflict = false; return render(); }
    if (ds.act === "menu") { openDialog(`<button class="row danger" data-act="askDelete">刪除</button><button class="row" data-act="cancel">取消</button>`); return; }
    if (ds.act === "askDelete") { const e = state.entry; openDialog(`<div class="dlgtitle">要刪除 #${e.no} ${esc(e.item ?? "還款")}嗎？</div><div class="sub">刪除後會留在更動紀錄裡。</div><div class="acts"><button class="outline" data-act="cancel">取消</button><button class="outline danger" data-act="doDelete">刪除</button></div>`); return; }
    if (ds.act === "doDelete") {
      if (pending(b)) return;
      try { await api(`/entries/${state.entry.no}`, { method: "DELETE" }); }
      catch (err) { b.disabled = false; alert(err.message); return; }
      closeDialog(); state.entry = null; state.form = null; L.entry_count = Math.max(0, L.entry_count - 1); page = "entries"; return render();
    }
    if (ds.act === "cancel") { closeDialog(); return; }
    if (ds.repay) { const why = blockedWrite(); if (why) { toast = why; return render(); } return repayDialog(ds.repay); }
    if (ds.confirm) {
      if (pending(b)) return;
      const row = state.settle?.rows.find((y) => y.key === ds.confirm);
      try { await api("/repay", { method: "POST", body: JSON.stringify({ key: ds.confirm, from_id: row?.from, to_id: row?.to, amount: $("repayAmt").value, seen_owed: Number(ds.seen) }) }); closeDialog(); state.updated = ""; return render(); }
      catch (err) {
        if (err.data?.stale) { closeDialog(); state.updated = hm(new Date().toISOString()); return render(); }
        b.disabled = false; $("repayErr").textContent = err.message;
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
    if (ds.act === "addMember") { const why = blockedWrite(); if (why) { toast = why; return render(); } return addMemberDialog(); }
    if (ds.act === "doAddMember") {
      if (pending(b)) return;
      let r;
      try { r = await api("/members", { method: "POST", body: JSON.stringify({ name: $("memberName").value }) }); }
      catch (err) { b.disabled = false; $("memberErr").textContent = err.message; return; }
      closeDialog(); toast = r.readded ? `已把「${r.name}」加回來` : `已新增成員「${r.name}」`;
      return render({ fresh: true });
    }
    if (ds.act === "newBook") return newBookDialog();
    if (ds.act === "doNewBook") {
      if (pending(b)) return;
      let r;
      try { r = await api("/books", { method: "POST", body: JSON.stringify({ name: $("bookName").value, currency: $("bookCur").value }) }); }
      catch (err) { b.disabled = false; $("bookErr").textContent = err.message; return; }
      closeDialog();
      const prev = token; token = r.token;
      try { await fetchLedger(); }
      catch (err) { token = prev; toast = err.message; return render(); }
      localStorage.setItem("sb_l", token); page = "overview"; state = {}; toast = `已開帳「${r.name}」`;
      return render();
    }
    if (ds.act === "closeMenu") { openDialog(`<button class="row" data-act="askClose">結清這本帳</button><button class="row" data-act="cancel">取消</button>`); return; }
    if (ds.act === "askClose") { if (pending(b)) return; let open; try { open = (await api("/settle")).rows.filter((x) => !x.done).length; } catch (err) { b.disabled = false; throw err; } openDialog(`<div class="dlgtitle">要結清這本帳嗎？</div><div class="sub">還有 ${open} 筆轉帳沒完成。結清後只能看，不能再改。</div><div class="acts"><button class="outline" data-act="cancel">取消</button><button class="outline danger" data-act="doClose">結清</button></div>`); return; }
    if (ds.act === "doClose") {
      if (pending(b)) return;
      try { await api("/close", { method: "POST", body: "{}" }); }
      catch (err) { b.disabled = false; alert(err.message); return; }
      closeDialog(); L.ledger_status = "archived"; L.can_write = false; return render();
    }
    if (ds.book) {
      if (pending(b)) return;
      const prev = token; token = ds.book;
      try { await fetchLedger(); }
      catch (err) { if (token !== ds.book) return; token = prev; b.disabled = false; toast = err.message; return render(); }
      if (token !== ds.book) return;   // another book switch superseded this one
      localStorage.setItem("sb_l", token); page = "overview"; state = {}; toast = ""; return render();
    }
  } catch (err) { toast = err.message; render(); }
});

let qTimer, parseTimer, searchSeq = 0, parseSeq = 0;
document.addEventListener("input", async (ev) => {
  if ((ev.target.id === "dateHour" || ev.target.id === "dateMin") && state.datePick) { const p = state.datePick; readTime(p); const future = Date.parse(twIso(p.y, p.m, p.d, p.hh, p.mm)) > Date.now() + 60000; const el = $("dateSheetErr"); el.textContent = future ? "日期不能是未來" : "可以選今天或過去的日期來補記"; el.className = future ? "hint err" : "hint"; return; }
  if (ev.target.id === "q") {
    state.filter.q = ev.target.value;
    const seq = ++searchSeq, pos = ev.target.selectionStart;
    clearTimeout(qTimer);
    qTimer = setTimeout(async () => {
      if (seq !== searchSeq) return;
      await render();   // paintSeq inside render drops stale responses
      if (seq !== searchSeq || page !== "entries") return;
      const q = $("q"); if (q) { q.focus(); q.setSelectionRange(pos, pos); }
    }, 250);
  }
  if (ev.target.id === "amount") { const btn = document.querySelector("[data-act=save]"); if (btn) btn.disabled = !ev.target.value.trim();
    const lab = $("splitSub"); if (lab && state.form) { state.form.amount = ev.target.value.trim(); lab.textContent = splitSub(state.form); } }
  if (ev.target.id === "item" && page === "add") {
    clearTimeout(parseTimer);
    const text = ev.target.value, seq = ++parseSeq;
    if (!/\s/.test(text.trim())) { state.quickErr = ""; const el = $("quickErr"); if (el) el.textContent = ""; return; }
    parseTimer = setTimeout(async () => {
      let r;
      try { r = await api("/parse", { method: "POST", body: JSON.stringify({ text }) }); }
      catch { return; }
      if (seq !== parseSeq) return;   // a newer keystroke superseded this parse
      const el = $("quickErr");
      if ($("item")?.value !== text) return;
      if (!r.ok) { state.quickErr = /\d/.test(text) ? r.error : ""; if (el) el.textContent = state.quickErr; return; }
      state.quickErr = "";
      const d = collect();
      Object.assign(d, { item: r.item, amount: r.amount, currency: r.currency });
      if (r.payer_id) d.payer_id = r.payer_id;
      if (r.participants) d.participants = r.participants;
      if (r.category) d.category = r.category;
      await render();
      if (seq !== parseSeq) return;
      const it = $("item"); if (it) { it.focus(); it.setSelectionRange(it.value.length, it.value.length); }
    }, 300);
  }
});

document.addEventListener("change", (ev) => {
  if (ev.target.id === "currencySel" && state.form) { collect(); return render(); }
  if ((ev.target.id === "dateHour" || ev.target.id === "dateMin") && state.datePick) { const p = state.datePick; readTime(p); const future = Date.parse(twIso(p.y, p.m, p.d, p.hh, p.mm)) > Date.now() + 60000; const el = $("dateSheetErr"); el.textContent = future ? "日期不能是未來" : "可以選今天或過去的日期來補記"; el.className = future ? "hint err" : "hint"; }
});

boot();

let loadingMore = false;
window.addEventListener("scroll", async () => {
  if (page !== "log" || !state.logNext || loadingMore) return;
  if (window.innerHeight + window.scrollY < document.body.offsetHeight - 200) return;
  loadingMore = true;
  try {
    const f = state.logf;
    const actor = f.actor, kind = f.kind;
    const r = await api(`/log?actor=${encodeURIComponent(actor)}&kind=${kind}&before=${state.logNext}`);
    if (page !== "log" || state.logf.actor !== actor || state.logf.kind !== kind) return;
    state.logRows = state.logRows.concat(r.log); state.logNext = r.next_before;
    const more = $("logMore");
    $("app").innerHTML = logHtml(state.logRows, r.settle) + `<div id="logMore" class="sub" style="text-align:center">${r.next_before ? "往下捲載入更多" : ""}</div>`;
  } finally { loadingMore = false; }
});
