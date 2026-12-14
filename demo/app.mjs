// Browser entry: real worker logic (service.mjs) + sql.js standing in for D1.
import initSqlJs from "sql.js";
import { handleEvent } from "../worker/src/service.mjs";

// No network: block fetch entirely in the preview.
window.fetch = () => Promise.reject(new Error("network disabled in preview"));

const MIGRATIONS = __MIGRATIONS__;
const WASM_B64 = "__WASM_B64__";
const GROUP = "Cpreview";

function b64ToBytes(b64) { const s = atob(b64); const a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }

// D1-compatible adapter over sql.js
function createD1(SQL) {
  const db = new SQL.Database();
  for (const sql of MIGRATIONS) db.exec(sql);
  const norm = (p) => p.map((v) => (v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : v));
  const rows = (sql, params) => {
    const st = db.prepare(sql);
    try { st.bind(params); const out = []; while (st.step()) out.push(st.getAsObject()); return out; }
    finally { st.free(); }
  };
  const mk = (sql, params = []) => ({
    bind: (...p) => mk(sql, norm(p)),
    first: async (col) => { const r = rows(sql, params)[0]; return r === undefined ? null : col ? r[col] : r; },
    all: async () => ({ success: true, results: rows(sql, params) }),
    run: async () => { db.run(sql, params); return { success: true, meta: { changes: db.getRowsModified() } }; },
    _run() { db.run(sql, params); return { success: true, meta: { changes: db.getRowsModified() } }; },
  });
  return {
    prepare: (sql) => mk(sql),
    batch: async (stmts) => {
      db.exec("BEGIN");
      try { const out = stmts.map((s) => s._run()); db.exec("COMMIT"); return out; }
      catch (e) { db.exec("ROLLBACK"); throw e; }
    },
  };
}

let SQL, env, replies, n = 0, members;
const uidOf = (name) => "U" + Array.from(new TextEncoder().encode(name)).map((b) => b.toString(16).padStart(2, "0")).join("").padStart(32, "0").slice(-32);

async function reset() {
  SQL ??= await initSqlJs({ wasmBinary: b64ToBytes(WASM_B64) });
  replies = [];
  members = new Map();
  const line = {
    async reply(_token, messages) { replies.push(...messages); },
    async getMemberProfile(_src, uid) { return members.has(uid) ? { displayName: members.get(uid) } : null; },
    async leave() { /* preview: bot stays in the chat */ },
  };
  env = { DB: createD1(SQL), LINE: line };
}
function base(name) {
  n++;
  const uid = uidOf(name); members.set(uid, name.replace(/#.*/, ""));
  return { mode: "active", timestamp: Date.now(), source: { type: "group", groupId: GROUP, userId: uid },
    webhookEventId: "EVT" + String(n).padStart(6, "0"), deliveryContext: { isRedelivery: false }, replyToken: "tok" + n };
}
async function send(ev) { const from = replies.length; await handleEvent(env, ev); return replies.slice(from); }

window.Bot = {
  reset,
  async say(name, text) { return send({ ...base(name), type: "message", message: { type: "text", id: String(n), text } }); },
  async postback(name, data) { return send({ ...base(name), type: "postback", postback: { data } }); },
  dbInfo() { return env.DB; },
};
window.dispatchEvent(new Event("bot-ready"));
