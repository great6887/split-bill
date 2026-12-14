// Builds demo/split-bill-demo.html: bundles the real worker code + sql.js (wasm inlined) into one offline HTML file.
//   node demo/build.mjs
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const repo = here + "../";
const ESBUILD = process.env.ESBUILD ?? "/exec-daemon/node_modules/esbuild-wasm/bin/esbuild";
const SQLJS = "/workspace/split-bill-preview/node_modules/sql.js/dist";   // npm i sql.js in /workspace/split-bill-preview

const migDir = repo + "worker/migrations/";
const migrations = readdirSync(migDir).filter((f) => f.endsWith(".sql")).sort().map((f) => readFileSync(migDir + f, "utf8"));
const wasm = readFileSync(SQLJS + "/sql-wasm-browser.wasm").toString("base64");

const bundle = execFileSync(ESBUILD, [here + "app.mjs", "--bundle", "--format=iife", "--platform=browser", "--target=es2022",
  "--minify", "--alias:sql.js=/workspace/split-bill-preview/node_modules/sql.js/dist/sql-wasm-browser.js"], { encoding: "utf8", maxBuffer: 64 << 20 });
const js = bundle.replace("__MIGRATIONS__", () => JSON.stringify(migrations)).replace("__WASM_B64__", wasm);
if (js.includes("__WASM_B64__") || js.includes("__MIGRATIONS__")) throw new Error("placeholder not replaced");

if (/<\/script/i.test(js)) throw new Error("bundle contains <\/script");
const html = readFileSync(here + "template.html", "utf8").replace("/*__BUNDLE__*/", () => js);
writeFileSync(here + "split-bill-demo.html", html);
console.log("wrote", here + "split-bill-demo.html", Buffer.byteLength(html), "bytes");
