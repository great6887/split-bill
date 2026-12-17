// Webhook simulator: builds signed LINE events, calls the worker's fetch handler in-process, captures replies.
//   node sim/simulator.mjs sim/demo.txt      (script lines:  用戶: 文字 | 用戶: @postback act=undo&no=1 | @redeliver | @badsig)
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import worker from "../src/index.mjs";
import { createD1 } from "./sqlite-d1.mjs";

export class Sim {
  constructor({ secret = "fake-secret", groupId = "Cgroup1", sourceType = "group" } = {}) {
    this.secret = secret; this.groupId = groupId; this.sourceType = sourceType;
    this.profiles = new Map();          // userId -> displayName
    this.replies = [];                  // every reply captured: {token, messages}
    this.leaves = [];
    this.usedTokens = new Set();
    this.n = 0; this.last = null; this.tick = Date.parse("2026-12-14T03:00:00Z");
    const self = this;
    this.line = {                       // the LineClient interface, captured instead of calling LINE
      async reply(token, messages) {
        if (self.usedTokens.has(token)) throw new Error("invalid reply token (reused)");
        self.usedTokens.add(token); self.replies.push({ token, messages });
      },
      async getMemberProfile(_src, uid) { return self.profiles.has(uid) ? { displayName: self.profiles.get(uid) } : null; },
      async leave(src) { self.leaves.push(src); },
    };
    this.env = { DB: createD1(), LINE_CHANNEL_SECRET: secret, LINE: this.line, clock: () => new Date((this.tick += 1000)) };
  }
  uid(name) { const id = "U" + Buffer.from(name).toString("hex").padStart(32, "0").slice(-32); this.profiles.set(id, name.replace(/#.*/, "")); return id; }   // "小明#2" = a second person whose LINE name is also 小明
  
  sign(body) { return createHmac("sha256", this.secret).update(body).digest("base64"); }
  source(user) {
    const s = this.sourceType === "group" ? { type: "group", groupId: this.groupId } : this.sourceType === "room" ? { type: "room", roomId: this.groupId } : { type: "user" };
    return user ? { ...s, userId: this.uid(user) } : s;
  }
  base(user) {
    this.n++;
    return { mode: "active", timestamp: this.tick, source: this.source(user), webhookEventId: `EVT-${this.groupId}-${String(this.n).padStart(6, "0")}`,
      deliveryContext: { isRedelivery: false }, replyToken: `tok${this.n}` };
  }
  say(user, text) { return { ...this.base(user), type: "message", message: { type: "text", id: String(this.n), text } }; }
  postback(user, data) { return { ...this.base(user), type: "postback", postback: { data } }; }
  memberLeft(user) { const ev = this.base(null); delete ev.replyToken; return { ...ev, type: "memberLeft", left: { members: [{ type: "user", userId: this.uid(user) }] } }; }
  redeliver(ev) { return { ...ev, deliveryContext: { isRedelivery: true } }; }

  async post(events, { sig, body } = {}) {
    const raw = body ?? JSON.stringify({ destination: "Ubot", events });
    const res = await worker.fetch(new Request("https://bot.example/webhook", { method: "POST", headers: { "x-line-signature": sig ?? this.sign(raw) }, body: raw }), this.env);
    return res;
  }
  // Send one event, return {status, replies:[messages...]} captured during the call.
  async send(ev, opts) {
    this.last = ev; const from = this.replies.length;
    const res = await this.post([ev], opts);
    return { status: res.status, msgs: this.replies.slice(from).flatMap((r) => r.messages) };
  }
  async chat(user, text) { return this.send(this.say(user, text)); }
  async press(user, data) { return this.send(this.postback(user, data)); }
  async resend(ev = this.last) { return this.send(this.redeliver(ev)); }
  q(sql, ...a) { return this.env.DB.raw.prepare(sql).all(...a); }
}

export const msgText = (m) => m.type === "text" ? m.text : m.type === "template" ? `[confirm] ${m.altText}` : m.type === "flex" ? `[flex] ${m.altText}` : `[${m.type}]`;

// Replay a conversation script and print what the bot said.
export async function replayScript(sim, text, log = console.log) {
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    let r;
    if (line === "@redeliver") { log("  (redelivery of last event)"); r = await sim.resend(); }
    else if (line === "@badsig") { r = await sim.send(sim.say("小明", "拉麵 1500"), { sig: "AAAA" }); log("  (bad signature) -> HTTP " + r.status); continue; }
    else {
      const m = /^([^:：]+)[:：]\s*(.*)$/.exec(line);
      if (!m) throw new Error("bad script line: " + line);
      const [, who, rest] = m;
      log(`${who}> ${rest}`);
      r = rest.startsWith("@postback ") ? await sim.press(who, rest.slice(10)) : await sim.chat(who, rest);
    }
    for (const x of r.msgs) log("  🤖 " + msgText(x).split("\n").join("\n     "));
    if (!r.msgs.length) log("  (no reply)");
  }
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], "file://").href) {
  const file = process.argv[2] ?? new URL("./demo.txt", import.meta.url).pathname;
  await replayScript(new Sim(), readFileSync(file, "utf8"));
}
