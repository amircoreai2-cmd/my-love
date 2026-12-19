#!/usr/bin/env node
// Downloads every photo/video of "My Love" from the private Storage bucket to a local folder.
// Zero dependencies (Node 18+). Uses only your normal login — no secret keys.
//
//   SUPABASE_URL=https://xxxx.supabase.co SUPABASE_KEY=sb_publishable_... \
//   EMAIL=you@example.com PASSWORD=... node tools/backup-media.mjs [outputFolder]
import { mkdir, writeFile, stat } from "node:fs/promises";
import { dirname, join } from "node:path";

const { SUPABASE_URL, SUPABASE_KEY, EMAIL, PASSWORD } = process.env;
const BUCKET = process.env.BUCKET || "couple-media";
const out = process.argv[2] || "my-love-media-backup";
if (!SUPABASE_URL || !SUPABASE_KEY || !EMAIL || !PASSWORD) {
  console.error("Set SUPABASE_URL, SUPABASE_KEY (publishable key), EMAIL and PASSWORD first."); process.exit(1);
}
const base = SUPABASE_URL.replace(/\/$/, "");
const json = async (res) => { if (!res.ok) throw new Error(`${res.status} ${res.url}: ${(await res.text()).slice(0, 200)}`); return res.json(); };

const login = await json(await fetch(`${base}/auth/v1/token?grant_type=password`, {
  method: "POST", headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
  body: JSON.stringify({ email: EMAIL, password: PASSWORD }) }));
const auth = { apikey: SUPABASE_KEY, Authorization: `Bearer ${login.access_token}` };

// every table that can point at a file; a missing column/table is skipped, never fatal
const SOURCES = [["messages", "media_path"], ["posts", "media_path"], ["special_dates", "media_path"], ["gifts", "media_path"]];
const paths = new Set();
for (const [table, col] of SOURCES) {
  for (let from = 0; ; from += 1000) {
    const res = await fetch(`${base}/rest/v1/${table}?select=${col}&${col}=not.is.null`, { headers: { ...auth, Range: `${from}-${from + 999}`, "Range-Unit": "items" } });
    if (!res.ok) { console.log(`skip ${table}.${col} (${res.status})`); break; }
    const rows = await res.json();
    rows.forEach(r => r[col] && paths.add(r[col]));
    if (rows.length < 1000) break;
  }
}
console.log(`${paths.size} file(s) found`);

let ok = 0, skipped = 0, failed = 0;
for (const path of paths) {
  const target = join(out, ...path.split("/").filter(p => p && p !== ".."));
  try { await stat(target); skipped++; continue; } catch {}          // already downloaded
  try {
    const enc = path.split("/").map(encodeURIComponent).join("/");
    const { signedURL } = await json(await fetch(`${base}/storage/v1/object/sign/${BUCKET}/${enc}`, { method: "POST", headers: { ...auth, "Content-Type": "application/json" }, body: JSON.stringify({ expiresIn: 600 }) }));
    const file = await fetch(`${base}/storage/v1${signedURL}`);
    if (!file.ok) throw new Error(`download ${file.status}`);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, Buffer.from(await file.arrayBuffer()));
    ok++;
  } catch (e) { failed++; console.log(`FAILED ${path}: ${e.message}`); }
}
console.log(`done: ${ok} downloaded, ${skipped} already there, ${failed} failed -> ${out}`);
process.exit(failed ? 2 : 0);
