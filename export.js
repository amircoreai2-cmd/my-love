// Backup helpers: a dependency-free ZIP writer (store only: photos and videos are already compressed, so files are
// copied byte for byte and can never come out damaged) and readable versions of the conversation (text and web page).
// Pure functions, no DOM access: they are tested in Node as well as in the browser.

const enc = new TextEncoder();
let CRC_TABLE = null;
export function crc32(bytes, crc = 0) {
  if (!CRC_TABLE) { CRC_TABLE = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC_TABLE[n] = c >>> 0; } }
  let c = ~crc >>> 0;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return ~c >>> 0;
}

const u16 = (n) => new Uint8Array([n & 255, (n >>> 8) & 255]);
const u32 = (n) => new Uint8Array([n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]);
const cat = (...parts) => { const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };

// Builds a ZIP (as a Blob) from [{ name, data: Uint8Array | ArrayBuffer | Blob-like, date? }].
// Entries are added one by one with addFile(); the pieces are kept as Blob parts, so a big video is not copied again.
// Limit: classic ZIP, up to 4 GB in total and 65,535 files, which is far beyond this app.
export class ZipWriter {
  constructor() { this.parts = []; this.central = []; this.offset = 0; this.count = 0; this.names = new Set(); }
  uniqueName(name) {
    const clean = String(name).replace(/\\/g, "/").split("/").filter(p => p && p !== "." && p !== "..").join("/") || "file";
    let out = clean, i = 2;
    while (this.names.has(out)) { const dot = clean.lastIndexOf("."), slash = clean.lastIndexOf("/"); out = dot > slash ? `${clean.slice(0, dot)} (${i})${clean.slice(dot)}` : `${clean} (${i})`; i++; }
    this.names.add(out); return out;
  }
  addFile(name, data, date = new Date()) {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    if (this.count >= 65535 || this.offset + bytes.length > 0xF0000000) throw new Error("The backup is too big for one ZIP file.");
    const finalName = this.uniqueName(name), nameBytes = enc.encode(finalName);
    const d = date instanceof Date && !isNaN(date) ? date : new Date();
    const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const dosDate = (Math.max(d.getFullYear() - 1980, 0) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const crc = crc32(bytes), size = bytes.length, flags = 0x0800;          // bit 11: names are UTF-8
    const local = cat(u32(0x04034b50), u16(20), u16(flags), u16(0), u16(dosTime), u16(dosDate), u32(crc), u32(size), u32(size), u16(nameBytes.length), u16(0), nameBytes);
    this.central.push(cat(u32(0x02014b50), u16(20), u16(20), u16(flags), u16(0), u16(dosTime), u16(dosDate), u32(crc), u32(size), u32(size), u16(nameBytes.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(this.offset), nameBytes));
    this.parts.push(local, bytes);
    this.offset += local.length + size; this.count++;
    return finalName;
  }
  finish() {
    const dir = cat(...this.central);
    const end = cat(u32(0x06054b50), u16(0), u16(0), u16(this.count), u16(this.count), u32(dir.length), u32(this.offset), u16(0));
    return new Blob([...this.parts, dir, end], { type: "application/zip" });
  }
}

export const extensionFor = (mime, path = "") => {
  const m = /\.([a-z0-9]{2,5})$/i.exec(path); if (m) return m[1].toLowerCase();
  const map = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif", "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm" };
  return map[mime] || "bin";
};

// 2026-12-19T18:18:00Z -> "2026-12-19_21-48" in Iran time, sortable and safe for file names
export function stamp(value, timeZone = "Asia/Tehran") {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(value)).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}_${p.hour}-${p.minute}`;
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// The conversation as people read it. `labels` carries the translated words so this file stays language free.
// opts: { messages, nameOf(userId), lang: "fa"|"en", labels: { photo, video, deleted, edited, replyTo, title, from, to, count }, mediaFile(m) -> relative path|null }
function dayKey(value, tz) { return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value)); }
export function readableChat(opts, kind = "html") {
  const { messages, nameOf, lang, labels, mediaFile } = opts, tz = "Asia/Tehran";
  const loc = lang === "fa" ? "fa-IR" : "en";
  const dayName = (v) => new Date(v).toLocaleDateString(loc, { weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: tz });
  const clock = (v) => new Date(v).toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit", timeZone: tz });
  const rows = [...messages].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  const byId = new Map(rows.map(m => [m.id, m]));
  const textOf = (m) => m.deleted_at ? `(${labels.deleted})` + (m.body ? ` ${m.body}` : "") : (m.body || "");
  const mediaLabel = (m) => m.media_path ? (m.media_type?.startsWith("video/") ? labels.video : labels.photo) : "";
  const title = `${labels.title}`;
  const range = rows.length ? `${dayName(rows[0].created_at)} - ${dayName(rows[rows.length - 1].created_at)}` : "";

  if (kind === "txt") {
    const out = [title, range, `${labels.count}: ${rows.length}`, "", ""]; let last = "";
    for (const m of rows) {
      const k = dayKey(m.created_at, tz);
      if (k !== last) { out.push("", `===== ${dayName(m.created_at)} =====`, ""); last = k; }
      const reply = m.reply_to_id && byId.get(m.reply_to_id) ? `   ↪ ${labels.replyTo} ${nameOf(byId.get(m.reply_to_id).sender_id)}: ${(byId.get(m.reply_to_id).body || mediaLabel(byId.get(m.reply_to_id)) || "").replace(/\s+/g, " ").slice(0, 80)}` : "";
      const media = m.media_path && !m.deleted_at ? `[${mediaLabel(m)}${mediaFile?.(m) ? `: ${mediaFile(m)}` : ""}]` : "";
      const body = [media, textOf(m)].filter(Boolean).join(" ");
      out.push(`[${clock(m.created_at)}] ${nameOf(m.sender_id)}: ${body}${m.edited_at && !m.deleted_at ? ` (${labels.edited})` : ""}`);
      if (reply) out.push(reply);
    }
    return "\uFEFF" + out.join("\r\n") + "\r\n";           // BOM + CRLF so Windows Notepad shows Persian correctly
  }

  const people = [...new Set(rows.map(m => m.sender_id))];
  const side = new Map(people.map((p, i) => [p, i % 2]));
  let html = "", last = "";
  for (const m of rows) {
    const k = dayKey(m.created_at, tz);
    if (k !== last) { html += `<div class="day"><span>${esc(dayName(m.created_at))}</span></div>`; last = k; }
    const q = m.reply_to_id && byId.get(m.reply_to_id);
    const quote = q ? `<div class="quote"><b>${esc(nameOf(q.sender_id))}</b> ${esc((q.deleted_at ? `(${labels.deleted})` : (q.body || mediaLabel(q))).replace(/\s+/g, " ").slice(0, 120))}</div>` : "";
    let media = "";
    if (m.media_path && !m.deleted_at) {
      const f = mediaFile?.(m);
      media = f ? (m.media_type?.startsWith("video/") ? `<video controls preload="none" src="${esc(f)}"></video>` : `<a href="${esc(f)}"><img loading="lazy" alt="${esc(mediaLabel(m))}" src="${esc(f)}"></a>`) : `<div class="nomedia">${esc(mediaLabel(m))}</div>`;
    }
    const body = textOf(m);
    html += `<div class="row s${side.get(m.sender_id)}"><div class="bubble${m.deleted_at ? " gone" : ""}"><div class="who">${esc(nameOf(m.sender_id))}</div>${quote}${media}${body ? `<div class="txt" dir="auto">${esc(body)}</div>` : ""}<div class="time">${esc(clock(m.created_at))}${m.edited_at && !m.deleted_at ? ` · ${esc(labels.edited)}` : ""}</div></div></div>`;
  }
  return `<!doctype html><html lang="${lang}" dir="${lang === "fa" ? "rtl" : "ltr"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>
body{margin:0;background:#f6efe9;color:#2b1d24;font:16px/1.7 system-ui,"Segoe UI",Tahoma,sans-serif}
header{padding:28px 18px 8px;text-align:center}h1{margin:0;font-size:24px;color:#7a2a45}header p{margin:4px 0;color:#7b6770;font-size:14px}
main{max-width:720px;margin:0 auto;padding:8px 12px 48px}
.day{text-align:center;margin:22px 0 10px}.day span{background:#e8d9d3;color:#6b5560;border-radius:999px;padding:3px 14px;font-size:13px}
.row{display:flex;margin:6px 0}.row.s0{justify-content:flex-start}.row.s1{justify-content:flex-end}
.bubble{max-width:82%;border-radius:16px;padding:8px 12px;background:#fff;box-shadow:0 1px 2px rgba(80,40,50,.12)}.s1 .bubble{background:#f9dfe6}
.who{font-size:12.5px;font-weight:700;color:#9a3558}.txt{white-space:pre-wrap;overflow-wrap:anywhere}.time{font-size:11.5px;color:#8a757d;margin-top:2px}
.quote{border-inline-start:3px solid #c98aa0;background:rgba(0,0,0,.04);padding:2px 8px;margin:4px 0;font-size:13.5px;border-radius:6px}
img,video{max-width:100%;max-height:360px;border-radius:10px;display:block;margin:6px 0}.nomedia{font-style:italic;color:#8a757d}.gone .txt{opacity:.6;font-style:italic}
</style></head><body><header><h1>${esc(title)}</h1><p>${esc(range)}</p><p>${esc(labels.count)}: ${rows.length}</p></header><main>${html}</main></body></html>`;
}
