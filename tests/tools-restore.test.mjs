// Tests tools/restore-media.mjs against a local fake Supabase Storage (not the real service).
import http from "node:http"; import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
const stored = new Map(), types = new Map();
const srv = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  if (u.pathname === "/auth/v1/token") { let b = ""; req.on("data", d => b += d); req.on("end", () => { if (JSON.parse(b).password === "p") res.end(JSON.stringify({ access_token: "tok" })); else { res.statusCode = 400; res.end("{}"); } }); return; }
  if (req.method === "POST" && u.pathname.startsWith("/storage/v1/object/couple-media/")) {
    if (req.headers.authorization !== "Bearer tok") { res.statusCode = 401; res.end("no"); return; }
    const p = decodeURIComponent(u.pathname.split("couple-media/")[1]); const chunks = []; req.on("data", d => chunks.push(d));
    req.on("end", () => { if (stored.has(p)) { res.statusCode = 400; res.end(JSON.stringify({ statusCode: "409", error: "Duplicate", message: "The resource already exists" })); return; } stored.set(p, Buffer.concat(chunks)); types.set(p, req.headers["content-type"]); res.end(JSON.stringify({ Key: p })); });
    return;
  }
  res.statusCode = 404; res.end();
});
await new Promise(r => srv.listen(0, r));
const env = { ...process.env, SUPABASE_URL: `http://127.0.0.1:${srv.address().port}`, SUPABASE_KEY: "k", EMAIL: "a@b.c", PASSWORD: "p" };
const run = (dir, e = env) => new Promise(res => { const c = spawn("node", ["tools/restore-media.mjs", dir], { env: e }); let stdout = ""; c.stdout.on("data", d => stdout += d); c.on("close", status => res({ status, stdout })); });

// 1) folder from the in-app ZIP: renamed files + manifest.json
const a = mkdtempSync(join(tmpdir(), "rs-")); mkdirSync(join(a, "chat"));
writeFileSync(join(a, "chat", "2026-12-19_21-48_Amir.png"), "PNGDATA"); writeFileSync(join(a, "chat", "2026-12-19_21-49_My Love.mp4"), "VIDEODATA");
writeFileSync(join(a, "manifest.json"), JSON.stringify({ files: [{ path: "c1/chat/1700.png", file: "chat/2026-12-19_21-48_Amir.png", type: "image/png" }, { path: "c1/chat/1701 x.mp4", file: "chat/2026-12-19_21-49_My Love.mp4", type: "video/mp4" }] }));
const r1 = await run(a), r2 = await run(a);
// 2) folder from tools/backup-media.mjs: the folders are the storage paths
const b = mkdtempSync(join(tmpdir(), "rs-")); mkdirSync(join(b, "c2", "gifts"), { recursive: true }); writeFileSync(join(b, "c2", "gifts", "g.jpg"), "JPG"); writeFileSync(join(b, "notes.txt"), "not media");
const r3 = await run(b);
const bad = await run(a, { ...env, PASSWORD: "wrong" });
srv.close(); srv.closeAllConnections?.();
const t = [
  ["manifest: both files uploaded to their ORIGINAL storage paths", stored.get("c1/chat/1700.png")?.toString() === "PNGDATA" && stored.get("c1/chat/1701 x.mp4")?.toString() === "VIDEODATA" && r1.status === 0],
  ["content types are kept", types.get("c1/chat/1700.png") === "image/png" && types.get("c1/chat/1701 x.mp4") === "video/mp4"],
  ["second run changes nothing and is not an error", /already there 2/.test(r2.stdout) && r2.status === 0],
  ["folder layout without manifest works, ignores non-media files", stored.get("c2/gifts/g.jpg")?.toString() === "JPG" && !stored.has("notes.txt") && r3.status === 0],
  ["wrong password is reported clearly", bad.status === 1],
  ["missing settings are reported", spawnSync("node", ["tools/restore-media.mjs"], { env: { PATH: process.env.PATH }, encoding: "utf8" }).status === 1],
];
let n = 0; for (const [name, ok] of t) { console.log(ok ? "PASS " : "FAIL ", name); if (!ok) n++; }
if (n) console.log(r1.stdout, r3.stdout); process.exit(n ? 1 : 0);
