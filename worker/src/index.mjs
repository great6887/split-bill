// Cloudflare Worker entry. Order matters: signature is verified against the raw body before anything else.
import { verifySignature } from "./line.mjs";
import { handleEvent } from "./service.mjs";
import { handleApi } from "./web.mjs";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) return handleApi(request, env, url);
    if (request.method === "GET" && (url.pathname === "/app" || url.pathname.startsWith("/app/"))) return serveApp(request, env, url);
    if (request.method !== "POST") return new Response("split-bill bot", { status: request.method === "GET" ? 200 : 405 });
    const raw = new Uint8Array(await request.arrayBuffer());
    if (!(await verifySignature(raw, request.headers.get("x-line-signature"), env.LINE_CHANNEL_SECRET))) return new Response("bad signature", { status: 401 });
    let body;
    try { body = JSON.parse(new TextDecoder().decode(raw)); } catch { return new Response("bad json", { status: 400 }); }
    try {
      for (const ev of body.events ?? []) await handleEvent(env, ev);   // sequential: later events see earlier writes
    } catch (e) {
      console.log("handler error", String(e?.message ?? e));
      return new Response("error", { status: 500 });                    // LINE will redeliver (isRedelivery=true); unfinished events were not marked processed
    }
    return new Response("ok");
  },
};

// Static web files. Source of truth is worker/public/: in production Cloudflare serves it through the
// static assets binding (wrangler.toml [assets]); tests running in Node read the same files from disk.
// There is no generated copy, so the served files cannot drift from public/.
const TYPES = { html: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8", json: "application/json; charset=utf-8" };
async function serveApp(request, env, url) {
  let f = url.pathname === "/app" || url.pathname === "/app/" ? "index.html" : url.pathname.slice(5);
  if (!/^[\w.-]+$/.test(f) || !TYPES[f.split(".").pop()]) return new Response("not found", { status: 404 });
  let body = null;
  if (env.ASSETS) {
    const r = await env.ASSETS.fetch(new Request(new URL("/" + f, url.origin)));
    if (r.ok) body = await r.text();
  } else if (typeof process !== "undefined" && process.versions?.node) {
    try { const { readFileSync } = await import("node:fs"); body = readFileSync(new URL("../public/" + f, import.meta.url), "utf8"); } catch { body = null; }
  }
  if (body == null) return new Response("not found", { status: 404 });
  if (f === "index.html") body = body.replace("<!--LIFF_ID-->", `<script>window.LIFF_ID=${JSON.stringify(env.LIFF_ID ?? "")};</script>`);
  // no-cache + ETag: browsers revalidate every load, unchanged files cost a
  // 304 with no body instead of re-downloading app.js/liff.js. Hash the final
  // body (index.html includes the injected LIFF_ID).
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body));
  const etag = `"${[...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32)}"`;
  const headers = { "content-type": TYPES[f.split(".").pop()], "cache-control": "no-cache", etag };
  const inm = request.headers.get("if-none-match");
  if (inm && inm.split(",").some((t) => { const v = t.trim().replace(/^W\//, ""); return v === "*" || v === etag; }))
    return new Response(null, { status: 304, headers });
  return new Response(body, { headers });
}
