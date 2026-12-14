// Cloudflare Worker entry. Order matters: signature is verified against the raw body before anything else.
import { verifySignature } from "./line.mjs";
import { handleEvent } from "./service.mjs";

export default {
  async fetch(request, env) {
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
