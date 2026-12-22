#!/usr/bin/env node
// Puts photos and videos back into the Storage bucket of a (new) My Love project, at the exact paths the app expects.
// Zero dependencies (Node 18+). Uses only a normal login: no secret keys.
// Works with the folder you get by unzipping the in-app "Photos and videos (ZIP)" (it contains manifest.json),
// and also with the folder made by tools/backup-media.mjs (the folders ARE the storage paths).
//
//   SUPABASE_URL=https://xxxx.supabase.co SUPABASE_KEY=sb_publishable_... \
//   EMAIL=you@example.com PASSWORD=... node tools/restore-media.mjs <unzipped folder>
import { readFile, readdir, stat } from "node:fs/promises";
import { join, relative, sep, extname } from "node:path";

const { SUPABASE_URL, SUPABASE_KEY, EMAIL, PASSWORD } = process.env;
const BUCKET = process.env.BUCKET || "couple-media";
const dir = process.argv[2];
if (!dir || !SUPABASE_URL || !SUPABASE_KEY || !EMAIL || !PASSWORD) { console.error("Usage: set SUPABASE_URL, SUPABASE_KEY (publishable key), EMAIL, PASSWORD, then: node tools/restore-media.mjs <folder>"); process.exit(1); }
const base = SUPABASE_URL.replace(/\/$/, "");
const TYPES = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif", ".avif": "image/avif", ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm" };

async function walk(d) { const out = []; for (const e of await readdir(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) out.push(...await walk(p)); else out.push(p); } return out; }

let jobs = [];
try {
  const m = JSON.parse(await readFile(join(dir, "manifest.json"), "utf8"));
  jobs = m.files.map(f => ({ path: f.path, file: join(dir, ...f.file.split("/")), type: f.type }));
  console.log(`manifest.json found: ${jobs.length} file(s)`);
} catch {
  jobs = (await walk(dir)).map(f => ({ path: relative(dir, f).split(sep).join("/"), file: f })).filter(j => TYPES[extname(j.file).toLowerCase()]);
  console.log(`no manifest.json: using the folder layout, ${jobs.length} file(s)`);
}

const lr = await fetch(`${base}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email: EMAIL, password: PASSWORD }) });
if (!lr.ok) { console.error(`Sign-in failed (${lr.status}). Check EMAIL and PASSWORD.`); process.exit(1); }
const { access_token } = await lr.json();

let ok = 0, existed = 0, failed = 0;
for (const j of jobs) {
  try {
    const body = await readFile(j.file); await stat(j.file);
    const res = await fetch(`${base}/storage/v1/object/${BUCKET}/${j.path.split("/").map(encodeURIComponent).join("/")}`, {
      method: "POST", headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${access_token}`, "Content-Type": j.type || TYPES[extname(j.file).toLowerCase()] || "application/octet-stream", "x-upsert": "false" }, body });
    if (res.ok) { ok++; console.log(`restored  ${j.path}`); }
    else { const txt = await res.text(); if (res.status === 409 || /already exists|Duplicate/i.test(txt)) { existed++; console.log(`exists    ${j.path}`); } else { failed++; console.log(`FAILED    ${j.path}  (${res.status} ${txt.slice(0, 120)})`); } }
  } catch (e) { failed++; console.log(`FAILED    ${j.path}  (${e.message})`); }
}
console.log(`\nrestored ${ok}, already there ${existed}, failed ${failed}`);
process.exit(failed ? 1 : 0);
