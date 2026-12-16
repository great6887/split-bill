// T-11 (R-UI-01, R-UI-02): display width in full-width units, counted per grapheme.
const seg = new Intl.Segmenter("zh-Hant", { granularity: "grapheme" });
export const graphemes = (s) => [...seg.segment(String(s))].map((g) => g.segment);
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\uFE0F|\u20E3/u;
export function gwidth(g) {
  if (EMOJI.test(g)) return 1;
  return /^[\x20-\x7E\uFF61-\uFF9F]$/.test(g) ? 0.5 : 1;
}
export const width = (s) => graphemes(s).reduce((w, g) => w + gwidth(g), 0);

// Keep the longest prefix whose width is <= max, then add 「…」.
export function truncate(s, limit, keep) {
  s = String(s);
  if (width(s) <= limit) return s;
  let out = "", w = 0;
  for (const g of graphemes(s)) { const gw = gwidth(g); if (w + gw > keep) break; out += g; w += gw; }
  return out + "…";
}
export const shortItem = (s) => truncate(s, 6, 5);
export const shortName = (s) => truncate(s, 4, 3);

// Wrap a 「、」-separated list so each line stays within max width. Continuation lines are indented by indent.
export function wrapList(prefix, names, max = 16, indent = "　") {
  const lines = [];
  let line = prefix;
  names.forEach((n, i) => {
    const piece = n + (i < names.length - 1 ? "、" : "");
    if (width(line + piece) > max && line !== prefix && line !== indent) { lines.push(line.replace(/、$/, "")); line = indent; }
    line += piece;
  });
  lines.push(line);
  return lines.join("\n");
}
