// Tests for export.js: the ZIP must be a valid archive with byte-identical files, and the readable chat must read well.
import { ZipWriter, crc32, readableChat, extensionFor, stamp, mediaKind, cleanType, prettySize, fileIcon } from "../export.js";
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

// any file type helpers
ok(mediaKind("image/jpeg") === "image" && mediaKind("image/heic") === "file" && mediaKind("image/svg+xml") === "file", "only displayable pictures are shown inline (HEIC and SVG are downloaded)");
ok(mediaKind("video/mp4") === "video" && mediaKind("video/x-msvideo") === "file" && mediaKind("audio/mpeg") === "audio" && mediaKind("application/pdf") === "file" && mediaKind("") === "file" && mediaKind(undefined) === "file", "kinds: video, audio, everything else is a file");
ok(cleanType({ type: "Application/PDF; charset=x", name: "a" }) === "application/pdf", "type is cleaned (lowercase, no parameters)");
ok(cleanType({ type: "", name: "Report.PDF" }) === "application/pdf" && cleanType({ type: "", name: "song.mp3" }) === "audio/mpeg" && cleanType({ type: "", name: "mystery" }) === "application/octet-stream", "empty type: guessed from the extension, else octet-stream");
ok(cleanType({ type: "not a mime", name: "x.zip" }) === "application/zip", "a broken type never reaches the database");
ok(prettySize(0) === "0 B" && prettySize(1536) === "2 KB" && prettySize(5 * 1048576) === "5.0 MB" && prettySize(3e9).endsWith("GB"), "sizes read well");
ok(fileIcon("application/pdf", "a.pdf") === "📕" && fileIcon("", "x.zip") === "🗜" && fileIcon("audio/mpeg", "s.mp3") === "🎵" && fileIcon("application/x", "z") === "📄", "icons by kind");
const fm = [{ id: "9", sender_id: "a", body: "", media_path: "p/x.pdf", media_type: "application/pdf", media_name: "Report 2026.pdf", media_size: 2400000, created_at: "2026-12-20T10:00:00Z" }];
const fo = { messages: fm, nameOf: () => "Amir", lang: "en", labels: { ...labels, file: "File", audio: "Audio" }, mediaFile: () => "chat/r.pdf" };
ok(readableChat(fo, "txt").includes("[File Report 2026.pdf: chat/r.pdf]"), "txt names a document");
ok(/<a class="filelink" href="chat\/r\.pdf" download="Report 2026\.pdf">📎 Report 2026\.pdf \(2\.3 MB\)/.test(readableChat(fo, "html")), "html links a document with its name and size");
console.log(`\n${pass}/${pass} passed`);
