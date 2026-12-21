// Tests for export.js: the ZIP must be a valid archive with byte-identical files, and the readable chat must read well.
import { ZipWriter, crc32, readableChat, extensionFor, stamp } from "../export.js";
import { writeFileSync, mkdtempSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; console.log("PASS", m); };

ok(crc32(new TextEncoder().encode("123456789")) === 0xCBF43926, "crc32 standard check value");
const big = new Uint8Array(3_000_000); for (let i = 0; i < big.length; i++) big[i] = (i * 31 + (i >> 8)) & 255;
const z = new ZipWriter();
z.addFile("chat/a.jpg", big, new Date(2026, 11, 19, 21, 48));
z.addFile("chat/a.jpg", new Uint8Array([1, 2, 3]));            // same name -> renamed, never overwritten
z.addFile("../evil/../x.txt", new TextEncoder().encode("سلام ♡"));
z.addFile("empty.bin", new Uint8Array(0));
z.addFile("پیام‌ها/عکس.png", new Uint8Array([9, 9]));
const dir = mkdtempSync(join(tmpdir(), "zip-")), file = join(dir, "t.zip");
writeFileSync(file, Buffer.from(await z.finish().arrayBuffer()));
let t = ""; try { t = execFileSync("unzip", ["-t", file], { encoding: "utf8" }); } catch (e) { t = String(e.stdout || e); }
ok(/No errors detected/.test(t), "unzip -t: archive is valid");
execFileSync("unzip", ["-o", "-q", file, "-d", join(dir, "out")]);
ok(Buffer.compare(readFileSync(join(dir, "out/chat/a.jpg")), Buffer.from(big)) === 0, "3 MB file identical byte for byte");
ok(readFileSync(join(dir, "out/chat/a (2).jpg")).length === 3, "duplicate name renamed");
ok(readFileSync(join(dir, "out/evil/x.txt"), "utf8") === "سلام ♡", "path traversal removed, Persian text intact");
ok(readFileSync(join(dir, "out/پیام‌ها/عکس.png")).length === 2, "Persian file and folder names work");
ok(extensionFor("video/mp4", "chat/x/abc.mp4") === "mp4" && extensionFor("image/png", "noext") === "png", "extensions");
ok(stamp("2026-12-19T18:18:00Z") === "2026-12-19_21-48", "stamp is Iran time");

const labels = { title: "گفتگوی ما", count: "تعداد", photo: "عکس", video: "ویدیو", deleted: "حذف‌شده", edited: "ویرایش‌شده", replyTo: "پاسخ به" };
const msgs = [
  { id: "2", sender_id: "b", body: "جواب <b>تست</b>", created_at: "2026-12-19T18:20:00Z", reply_to_id: "1" },
  { id: "1", sender_id: "a", body: "سلام عشقم", created_at: "2026-12-19T18:18:00Z", edited_at: "2026-12-19T18:19:00Z" },
  { id: "3", sender_id: "a", body: null, media_path: "p/1.jpg", media_type: "image/jpeg", created_at: "2026-12-20T18:18:00Z" },
  { id: "4", sender_id: "b", body: "secret", deleted_at: "2026-12-20T19:00:00Z", created_at: "2026-12-20T18:30:00Z" },
];
const o = { messages: msgs, nameOf: u => u === "a" ? "Amir" : "My Love", lang: "fa", labels, mediaFile: m => m.media_path ? "chat/x.jpg" : null };
const txt = readableChat(o, "txt"), html = readableChat(o, "html");
ok(txt.startsWith("\uFEFF") && txt.includes("\r\n"), "txt has BOM and Windows line breaks");
ok(txt.indexOf("سلام عشقم") < txt.indexOf("جواب"), "sorted by time even if input is shuffled");
ok(/\[\d\d?:\d\d|[۰-۹]/.test(txt) && txt.includes("Amir:"), "txt shows time and names");
ok(txt.includes("↪ پاسخ به Amir") && txt.includes("(ویرایش‌شده)"), "txt shows reply and edited");
ok(txt.includes("[عکس: chat/x.jpg]"), "txt names the photo file");
ok(!txt.includes("{") && !txt.includes('"sender_id"'), "no code in the text file");
ok(html.includes('dir="rtl"') && html.includes('src="chat/x.jpg"') && html.includes("&lt;b&gt;تست"), "html: rtl, photo linked, text escaped");
ok((html.match(/class="day"/g) || []).length === 2, "html: one separator per day");
const noMedia = readableChat({ ...o, mediaFile: undefined }, "html");
ok(!noMedia.includes("<img") && noMedia.includes("nomedia"), "without files the page names the photo instead of a broken image");
console.log(`\n${pass}/${pass} passed`);
