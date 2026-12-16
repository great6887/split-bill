// Integer-only money. Rates are decimal strings scaled by 1e8 into BigInt — never floats.
export const CURRENCIES = { TWD: 0, JPY: 0, KRW: 0, USD: 2, EUR: 2, HKD: 2, CNY: 2, THB: 2 }; // decimals (same as design/flex-templates.mjs)
const SCALE = 10n ** 8n;

export function parseRate(s) {
  const m = /^(\d+)(?:\.(\d{1,8}))?$/.exec(String(s).trim());
  if (!m) return null;
  const frac = m[2] ?? "";
  const scaled = BigInt(m[1]) * SCALE + BigInt(frac.padEnd(8, "0"));
  if (scaled <= 0n) return null;
  const f = frac.replace(/0+$/, "");
  return { scaled, text: f ? `${BigInt(m[1])}.${f}` : `${BigInt(m[1])}` };
}

// "1,500" / "1500元" / "12.5" -> minor units. Returns {minor} or {error}.
export function parseAmount(token, cur) {
  const dec = CURRENCIES[cur];
  const t = String(token).replace(/,/g, "").replace(/(元|塊)$/, "");
  if (/^-\d/.test(t)) return { error: "金額要大於 0" };
  const m = /^(\d+)(?:\.(\d+))?$/.exec(t);
  if (!m) return { error: "金額要是數字，例如 1500" };
  const frac = m[2] ?? "";
  if (frac.length > dec) return { error: dec === 0 ? `${cur} 沒有小數，金額請寫整數` : `${cur} 最多 ${dec} 位小數` };
  // overflow guard only: the real cap (1億 in settle currency, after conversion) is checked by the service
  const minorBig = BigInt(m[1]) * 10n ** BigInt(dec) + (dec ? BigInt(frac.padEnd(dec, "0")) : 0n);
  if (minorBig > BigInt(Number.MAX_SAFE_INTEGER)) return { error: "金額太大" };
  const minor = Number(minorBig);
  if (minor <= 0) return { error: "金額要大於 0" };
  return { minor };
}

// converted (settle minor units) = round-half-up(orig_minor * rate * 10^sdec / 10^dec)
export function convert(minor, cur, rateText, settle) {
  if (cur === settle) return minor;
  const r = parseRate(rateText).scaled;
  const num = BigInt(minor) * r * 10n ** BigInt(CURRENCIES[settle]);
  const den = 10n ** BigInt(CURRENCIES[cur]) * SCALE;
  return Number((2n * num + den) / (2n * den));
}

// Equal split of an already-converted integer. Everyone gets floor.
// Remainder: payer is a participant -> payer absorbs all of it (own share = base + remainder).
// Payer is NOT a participant -> 1 unit each to the participants in join order (ids must be in join order),
// starting from the earliest-joined; the payer owes nothing for an expense he doesn't share.
export function splitEqual(converted, ids, payerId) {
  const k = ids.length, base = Math.floor(converted / k), rem = converted - base * k;
  const m = new Map(ids.map((id) => [id, base]));
  if (ids.includes(payerId)) { if (rem) m.set(payerId, base + rem); }
  else for (let i = 0; i < rem; i++) m.set(ids[i], base + 1);
  return m;
}

// Cap: an amount converted to the settlement currency may be at most 100,000,000 major units (exactly 1億 is allowed).
export const CAP_MAJOR = 100_000_000;
export const overCap = (convertedMinor, settle) => convertedMinor > CAP_MAJOR * 10 ** CURRENCIES[settle];

// T-08 (R-SET-09): category percentages that add up to exactly 100. Integer arithmetic.
// Leftover points go to the largest remainder; ties -> larger amount, then built-in category order.
const CAT_ORDER = ["餐飲", "住宿", "交通", "門票活動", "購物", "其他"];
const catRank = (c) => { const i = CAT_ORDER.indexOf(c); return i < 0 ? CAT_ORDER.length : i; };
export function largestRemainder(byCat, total) {
  const ents = Object.entries(byCat).filter(([, v]) => v > 0);
  if (!total) return [];
  const rows = ents.map(([c, v]) => ({ category: c, amount: v, pct: Math.floor((v * 100) / total), rem: (v * 100) % total }));
  let left = 100 - rows.reduce((s, r) => s + r.pct, 0);
  const order = (a, b) => b.rem - a.rem || b.amount - a.amount || catRank(a.category) - catRank(b.category) || (a.category < b.category ? -1 : 1);
  for (const r of [...rows].sort(order)) { if (left <= 0) break; r.pct++; left--; }
  return rows.sort((a, b) => b.amount - a.amount).map(({ category, amount, pct }) => ({ category, amount, pct }));
}
