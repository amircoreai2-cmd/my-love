// Tests tools/backup-media.mjs against a local fake Supabase (not the real service).
import http from "node:http"; import { spawn, spawnSync } from "node:child_process"; import { mkdtempSync, readFileSync, existsSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
const files = { "c1/chat/a.png": "PNGDATA", "c1/posts/b b.mp4": "VIDEO" };
const srv = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x"); const auth = req.headers.authorization;
  if (u.pathname === "/auth/v1/token") { res.end(JSON.stringify({ access_token: "tok" })); return; }
  if (req.method !== "GET" || !u.pathname.startsWith("/storage/")) if (auth !== "Bearer tok") { res.statusCode = 401; res.end("no"); return; }
  if (u.pathname === "/rest/v1/messages") { res.end(JSON.stringify([{ media_path: "c1/chat/a.png" }])); return; }
  if (u.pathname === "/rest/v1/posts") { res.end(JSON.stringify([{ media_path: "c1/posts/b b.mp4" }, { media_path: "c1/chat/a.png" }])); return; }
  if (u.pathname.startsWith("/rest/v1/")) { res.statusCode = 404; res.end("{}"); return; }
  if (req.method === "POST" && u.pathname.startsWith("/storage/v1/object/sign/couple-media/")) { const p = decodeURIComponent(u.pathname.split("couple-media/")[1]); res.end(JSON.stringify({ signedURL: `/object/sign/couple-media/${encodeURIComponent(p).replace(/%2F/g, "/")}?token=t` })); return; }
  if (req.method === "GET" && u.pathname.startsWith("/storage/v1/object/sign/")) { const p = decodeURIComponent(u.pathname.split("couple-media/")[1]); res.end(files[p] ?? ""); return; }
  res.statusCode = 404; res.end();
});
await new Promise(r => srv.listen(0, r));
const out = mkdtempSync(join(tmpdir(), "bk-"));
const env = { ...process.env, SUPABASE_URL: `http://127.0.0.1:${srv.address().port}`, SUPABASE_KEY: "k", EMAIL: "a@b.c", PASSWORD: "p" };
const run = () => new Promise(res => { const c = spawn("node", ["tools/backup-media.mjs", out], { env }); let stdout = "", stderr = ""; c.stdout.on("data", d => stdout += d); c.stderr.on("data", d => stderr += d); c.on("close", status => res({ status, stdout, stderr })); });
const r1 = await run(), r2 = await run();
srv.close(); srv.closeAllConnections?.();
const t = [
  ["finds 2 unique files", /2 file\(s\) found/.test(r1.stdout)],
  ["downloads both with correct content", readFileSync(join(out, "c1/chat/a.png"), "utf8") === "PNGDATA" && readFileSync(join(out, "c1/posts/b b.mp4"), "utf8") === "VIDEO"],
  ["skips tables that do not exist", /skip gifts/.test(r1.stdout) && r1.status === 0],
  ["second run downloads nothing new", /0 downloaded, 2 already there/.test(r2.stdout)],
  ["missing settings are reported", spawnSync("node", ["tools/backup-media.mjs"], { env: { PATH: process.env.PATH }, encoding: "utf8" }).status === 1],
];
let bad = 0; for (const [n, ok] of t) { console.log(ok ? "PASS " : "FAIL ", n); if (!ok) bad++; }
if (bad) console.log(r1.stdout, r1.stderr); process.exit(bad ? 1 : 0);
