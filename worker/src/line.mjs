// LINE plumbing. The rest of the code only sees the LineClient interface:
//   reply(replyToken, messages[]) / getMemberProfile(source, userId) -> {displayName}|null / leave(source)
// There is deliberately no push method.
const API = "https://api.line.me/v2/bot";
const enc = new TextEncoder();

const b64 = (buf) => { let s = ""; for (const b of new Uint8Array(buf)) s += String.fromCharCode(b); return btoa(s); };
function safeEqual(a, b) {
  const x = enc.encode(a), y = enc.encode(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0;
}

// X-Line-Signature = base64(HMAC-SHA256(channelSecret, rawBody))
export async function verifySignature(rawBytes, signature, secret) {
  if (!signature || !secret) return false;
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return safeEqual(b64(await crypto.subtle.sign("HMAC", key, rawBytes)), signature);
}

export class HttpLineClient {
  constructor(token, fetchImpl = (...args) => fetch(...args)) { this.token = token; this.fetch = fetchImpl; }
  async #call(method, path, body) {
    const res = await this.fetch(API + path, {
      method,
      headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw new Error(`LINE ${path} -> ${res.status}`);
    return res;
  }
  async reply(replyToken, messages) { await this.#call("POST", "/message/reply", { replyToken, messages: messages.slice(0, 5) }); }
  async getMemberProfile(src, userId) {
    const p = src.type === "room" ? `/room/${src.roomId}/member/${userId}` : `/group/${src.groupId}/member/${userId}`;
    try { return await (await this.#call("GET", p)).json(); } catch { return null; }
  }
  async leave(src) { await this.#call("POST", src.type === "room" ? `/room/${src.roomId}/leave` : `/group/${src.groupId}/leave`); }
}
