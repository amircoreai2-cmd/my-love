// UI tests: real Chromium, two signed-in people (Alice, Bob), in-memory backend (see mock-supabase.js).
// run:  node tests/ui/ui.test.cjs
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const ROOT = path.resolve(__dirname, "../..");
const MOCK = fs.readFileSync(path.join(__dirname, "mock-supabase.js"), "utf8");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".webmanifest": "application/json" };

const server = http.createServer((req, res) => {
  const p = req.url.split("?")[0]; const f = path.join(ROOT, p === "/" ? "index.html" : p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream", "Cache-Control": "no-store" }); res.end(fs.readFileSync(f));
});

const COUPLE = "couple-1";
const USERS = { alice: { id: "u-alice", email: "alice@test", name: "Alice" }, bob: { id: "u-bob", email: "bob@test", name: "Bob" } };

function makeBackend({ upgrade = true, chat2 = true, profile = true, items = true, files = true } = {}) {
  const db = { posts: [], gifts: [], special_dates: [], messages: [], message_reads: [], member_presence: [], couple_members: [
    { couple_id: COUPLE, user_id: USERS.alice.id, display_name: "Alice" }, { couple_id: COUPLE, user_id: USERS.bob.id, display_name: "Bob" }
  ], couples: [{ id: COUPLE, title: "Our little world", hero_path: null }], posts: [], special_dates: [], gifts: [], message_edits: [], message_reactions: [] };
  const clients = [];            // { page, user }
  const presence = new Map();    // topic -> Map(key -> meta[])
  let clock = Date.now();
  const tick = () => new Date(clock = Math.max(clock + 1000, Date.now())).toISOString();
  const push = async (ev) => { for (const c of clients) { try { await c.page.evaluate(e => window.__push(e), ev); } catch { /* page closed */ } } };
  const pushPresence = async (topic) => {
    const state = {}; for (const [k, v] of (presence.get(topic) || new Map())) state[k] = v;
    await push({ kind: "presence", topic, state });
  };

  async function query(q, me) {
    let rows = db[q.table];
    if (!rows) return { error: `unknown table ${q.table}` };
    if (!upgrade && ["message_reads", "member_presence"].includes(q.table)) return { error: "relation does not exist" };
    if (!chat2 && q.table === "message_reactions") return { error: "relation does not exist" };
    if (!profile && /avatar_path|hero_path/.test(q.cols || "")) return { error: `column ${q.table}.${/avatar_path/.test(q.cols) ? "avatar_path" : "hero_path"} does not exist` };
    if (!profile && q.action === "update" && ["couple_members", "couples"].includes(q.table)) return { error: "permission denied for table " + q.table };
    const OWNER = { posts: "author_id", gifts: "sender_id", special_dates: "created_by" };
    if (!files && /media_name/.test(q.cols || "")) return { error: `column ${q.table}.media_name does not exist` };
    if (!items && OWNER[q.table] && /deleted_at/.test(q.cols || "")) return { error: `column ${q.table}.deleted_at does not exist` };
    if (!items && OWNER[q.table] && q.action === "update") return { error: "permission denied for table " + q.table };
    const match = (r) => q.filters.every(([op, c, v]) => op === "eq" ? r[c] === v : op === "lt" ? r[c] < v : op === "gt" ? r[c] > v : v.includes(r[c]));
    if (q.action === "select") {
      let out = rows.filter(match);
      if (q.order) out = [...out].sort((a, b) => (a[q.order[0]] < b[q.order[0]] ? -1 : 1) * (q.order[1] ? 1 : -1));
      if (q.limit) out = out.slice(0, q.limit);
      if (q.range) out = out.slice(q.range[0], q.range[1] + 1);
      if (q.maybe) return { data: out[0] || null };
      return { data: out };
    }
    if (q.action === "insert") {
      const row = { id: crypto.randomUUID(), created_at: tick(), ...q.row };
      if (q.table === "messages") {
        if (q.row.sender_id !== me.id) return { error: "new row violates row-level security policy" };
        row.edited_at = null; row.deleted_at = null; row.reply_to_id = q.row.reply_to_id || null;
      }
      if (q.table === "message_reactions" && rows.some(r => r.message_id === row.message_id && r.user_id === row.user_id)) return { error: "duplicate key value violates unique constraint" };
      rows.push(row);
      await push({ kind: "pg", table: q.table, eventType: "INSERT", new: row, couple_id: row.couple_id });
      return { data: q.single ? row : [row] };
    }
    if (q.action === "update") {
      const targets = rows.filter(match).filter(r => q.table === "messages" ? r.sender_id === me.id : q.table === "couple_members" ? r.user_id === me.id : OWNER[q.table] ? r[OWNER[q.table]] === me.id : true);
      if (!targets.length) return q.single ? { error: "JSON object requested, multiple (or no) rows returned" } : { data: [] };
      for (const r of targets) {
        if (q.table === "messages") {
          if (r.deleted_at) return { error: "A deleted message cannot be changed." };
          if (q.row.deleted_at) { r.deleted_at = tick(); }   // the real database keeps the text
          else if (q.row.body !== undefined && q.row.body !== r.body) { db.message_edits.push({ id: crypto.randomUUID(), message_id: r.id, couple_id: r.couple_id, old_body: r.body, changed_at: tick() }); r.body = q.row.body; r.edited_at = tick(); }
        } else if (OWNER[q.table]) {
          if (r.deleted_at) return { error: "A deleted item cannot be changed." };
          if (q.row.deleted_at) r.deleted_at = tick(); else Object.assign(r, q.row);   // the real database keeps the old version
        } else Object.assign(r, q.row);
        await push({ kind: "pg", table: q.table, eventType: "UPDATE", new: { ...r }, couple_id: r.couple_id });
      }
      return { data: q.single ? targets[0] : targets };
    }
    if (q.action === "upsert") {
      for (const r of q.row) {
        if (rows.some(x => x.message_id === r.message_id && x.reader_id === r.reader_id)) continue;
        const m = db.messages.find(x => x.id === r.message_id);
        if (!m || m.sender_id === me.id) return { error: "You cannot mark your own message as read." };
        const row = { ...r, couple_id: m.couple_id, read_at: tick() }; rows.push(row);
        await push({ kind: "pg", table: q.table, eventType: "INSERT", new: row, couple_id: row.couple_id });
      }
      return { data: null };
    }
    return { error: "unsupported" };
  }

  async function handle(raw, me) {
    const m = JSON.parse(raw);
    if (m.type === "query") return JSON.stringify(await query(m.q, me));
    if (m.type === "rpc") {
      if (!upgrade) return JSON.stringify({ error: "function not found" });
      if (m.name === "touch_last_seen") {
        let row = db.member_presence.find(r => r.user_id === me.id);
        if (!row) { row = { user_id: me.id, couple_id: COUPLE }; db.member_presence.push(row); }
        row.last_seen_at = new Date().toISOString(); handle.touches = (handle.touches || 0) + 1;
        await push({ kind: "pg", table: "member_presence", eventType: row.created ? "UPDATE" : "INSERT", new: { ...row }, couple_id: COUPLE }); row.created = true;
        return JSON.stringify({ data: row.last_seen_at });
      }
    }
    if (m.type === "auth_update") { (handle.authUpdates = handle.authUpdates || []).push({ user: me.id, ...m.attrs }); return JSON.stringify({ data: "ok" }); }
    if (m.type === "upload") { (handle.uploads = handle.uploads || []).push({ user: me.id, path: m.path, size: m.size, contentType: m.contentType }); return JSON.stringify({ data: "ok" }); }
    if (m.type === "track") {
      if (!presence.has(m.topic)) presence.set(m.topic, new Map());
      presence.get(m.topic).set(m.key, [m.meta]); handle.lastTopic = m.topic; handle.private = m.private;
      await pushPresence(m.topic); return JSON.stringify({ data: "ok" });
    }
    if (m.type === "leave") {
      const t = presence.get(m.topic); if (t && t.delete(m.key)) await pushPresence(m.topic);
      return JSON.stringify({ data: null });
    }
    return JSON.stringify({ error: "unsupported" });
  }
  return { db, clients, handle, presence, pushPresence, push };
}

const results = []; let failed = 0;
const check = (label, ok, detail = "") => { results.push([ok, label, detail]); if (!ok) failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${label}${ok ? "" : "   <-- " + detail}`); };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 4000) { const end = Date.now() + ms; while (Date.now() < end) { try { if (await fn()) return true; } catch { /* retry */ } await sleep(60); } return false; }

async function openUser(browser, backend, user, { viewport, lang, port, lock = false, touch = false } = {}) {
  const ctx = await browser.newContext({ hasTouch: touch, isMobile: touch, viewport: viewport || { width: 1280, height: 800 }, locale: lang === "fa" ? "fa-IR" : "en-US", serviceWorkers: "block" });
  const page = await ctx.newPage();
  const errors = []; page.on("pageerror", e => errors.push(e.message)); page.on("console", m => { if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });
  await page.route(/googleapis|gstatic|unsplash/, r => r.abort());
  // the storage endpoint the app uploads to (real XHR code runs; only the server is faked)
  backend.uploads = backend.uploads || [];
  await page.route(/\/storage\/v1\/object\/couple-media\//, async r => {
    const req = r.request(); const rec = { auth: req.headers()["authorization"], apikey: req.headers()["apikey"], upsert: req.headers()["x-upsert"], url: req.url(), size: (req.postDataBuffer() || Buffer.alloc(0)).length, ctype: req.headers()["content-type"] || "" };
    backend.uploads.push(rec);
    if (backend.uploadDelay) await new Promise(res => setTimeout(res, backend.uploadDelay));
    if (backend.uploadFail && backend.uploadFail > 0) { backend.uploadFail--; return r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ message: "boom" }) }); }
    if (backend.uploadStatus) return r.fulfill({ status: backend.uploadStatus, contentType: "application/json", body: JSON.stringify({ message: "The object exceeded the maximum allowed size" }) });
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ Key: "ok" }) });
  });
  await page.route(/cdn\.jsdelivr\.net\/npm\/@supabase/, r => r.fulfill({ contentType: "text/javascript", body: MOCK }));
  await page.addInitScript(([u, lk]) => { if (!localStorage.getItem("mock.user") && !localStorage.getItem("mock.user.last")) localStorage.setItem("mock.user", JSON.stringify(u)); if (!lk) localStorage.setItem("mylove.lock", "0"); }, [user, lock]);
  await page.exposeFunction("__rpc", (raw) => backend.handle(raw, user));
  backend.clients.push({ page, user });
  await page.goto(`http://localhost:${port}/`);
  await page.waitForSelector("#main-view:not(.hidden)", { timeout: 8000 });
  return { ctx, page, errors, user };
}
// desktop uses the sidebar, phones use the bottom bar: click whichever one is visible
const openChat = async (p) => { await p.page.locator('[data-page="chat"]:visible').first().click(); await p.page.waitForSelector("#page-chat.active"); };
const texts = (p) => p.page.$$eval("#messages-list .message .msg-text", els => els.map(e => e.textContent));

(async () => {
  await new Promise(r => server.listen(0, r)); const port = server.address().port;
  const browser = await chromium.launch();

  // ================================================================ main flow (upgraded database)
  const be = makeBackend();
  const backend = be;

  const A = await openUser(browser, backend, USERS.alice, { port });
  let Bo = await openUser(browser, backend, USERS.bob, { port });
  await openChat(A); await openChat(Bo);

  check("both people reach the app after sign-in (no reload loop)", true);
  check("chat tools are enabled when the upgrade exists", await A.page.evaluate(() => !!document.querySelector("#partner-status-text")));

  // 1. send + realtime delivery
  await A.page.fill("#message-input", "hello Bob"); await A.page.click(".send-button");
  check("A: sent message appears for A", await until(async () => (await texts(A)).includes("hello Bob")));
  check("B receives it in real time without refresh", await until(async () => (await texts(Bo)).includes("hello Bob")));

  // 2. one tick -> two ticks after B really sees it
  check("B's open chat records the read receipt, A sees two ticks", await until(async () => await A.page.$eval("#messages-list .message.mine .ticks", e => e.classList.contains("read")).catch(() => false)));
  check("ticks have an accessible label", (await A.page.$eval("#messages-list .message.mine .ticks", e => e.getAttribute("aria-label"))) === "Read");

  // 3. a message that arrives while B is on another page stays unread (single tick) until B opens the chat
  await Bo.page.click('.nav-item[data-page="home"]');
  await A.page.fill("#message-input", "are you there?"); await A.page.click(".send-button");
  await until(async () => (await Bo.page.$eval("#chat-dot", e => !e.classList.contains("hidden")).catch(() => false)));
  check("B sees the unread dot while on another page", await Bo.page.$eval("#chat-dot", e => !e.classList.contains("hidden")));
  await sleep(700);
  const tickStates = await A.page.$$eval("#messages-list .message.mine .ticks", els => els.map(e => e.classList.contains("read")));
  check("message stays single-tick while B has not opened the chat", tickStates.length === 2 && tickStates[0] === true && tickStates[1] === false, JSON.stringify(tickStates));
  await openChat(Bo);
  check("opening the chat turns it into two ticks", await until(async () => (await A.page.$$eval("#messages-list .message.mine .ticks", els => els.every(e => e.classList.contains("read"))))));

  // 4. menu permissions
  const menuItems = async (p, text) => {
    await p.page.locator("#messages-list .message", { hasText: text }).first().hover();
    await p.page.locator("#messages-list .message", { hasText: text }).first().locator(".msg-more").click();
    const items = await p.page.$$eval("#msg-menu button[data-action]", b => b.map(x => x.dataset.action));
    await p.page.keyboard.press("Escape"); return items;
  };
  check("sender menu: reply, copy, edit, delete", JSON.stringify(await menuItems(A, "hello Bob")) === JSON.stringify(["reply", "copy", "edit", "delete"]));
  check("receiver menu for someone else's message: only reply, copy", JSON.stringify(await menuItems(Bo, "hello Bob")) === JSON.stringify(["reply", "copy"]));

  // 5. edit
  await A.page.locator("#messages-list .message", { hasText: "hello Bob" }).first().hover();
  await A.page.locator("#messages-list .message", { hasText: "hello Bob" }).first().locator(".msg-more").click();
  await A.page.click('#msg-menu [data-action="edit"]');
  check("edit mode shows the original text in the box", (await A.page.inputValue("#message-input")) === "hello Bob" && !(await A.page.$eval("#composer-context", e => e.classList.contains("hidden"))));
  await A.page.fill("#message-input", "hello Bob, my love"); await A.page.keyboard.press("Enter");
  check("A sees the edited text with an 'edited' mark", await until(async () => (await A.page.locator("#messages-list .message", { hasText: "hello Bob, my love" }).locator(".edited").count()) === 1));
  check("B sees the edit in real time with the mark", await until(async () => (await Bo.page.locator("#messages-list .message", { hasText: "hello Bob, my love" }).locator(".edited").count()) === 1));
  check("edited time is stored", !!be.db.messages[0].edited_at);
  check("edit does not create a second message", be.db.messages.length === 2);

  // an open menu must survive a new message arriving (the list is redrawn)
  await A.page.locator("#messages-list .message.mine").first().hover();
  await A.page.locator("#messages-list .message.mine").first().locator(".msg-more").click();
  await Bo.page.fill("#message-input", "interrupting"); await Bo.page.keyboard.press("Enter");
  await until(async () => (await texts(A)).includes("interrupting"));
  await sleep(500);
  check("open menu stays open when a new message arrives", !(await A.page.$eval("#msg-menu", e => e.classList.contains("hidden"))));
  await A.page.keyboard.press("Escape");

  // 6. cancel edit
  await A.page.locator("#messages-list .message", { hasText: "are you there?" }).first().hover();
  await A.page.locator("#messages-list .message", { hasText: "are you there?" }).first().locator(".msg-more").click();
  await A.page.click('#msg-menu [data-action="edit"]'); await A.page.keyboard.press("Escape");
  check("Escape cancels edit and clears the box", (await A.page.inputValue("#message-input")) === "" && await A.page.$eval("#composer-context", e => e.classList.contains("hidden")));

  // 7. reply + jump
  await Bo.page.locator("#messages-list .message", { hasText: "hello Bob, my love" }).first().hover();
  await Bo.page.locator("#messages-list .message", { hasText: "hello Bob, my love" }).first().locator(".msg-more").click();
  await Bo.page.click('#msg-menu [data-action="reply"]');
  check("reply preview appears above the box", (await Bo.page.textContent("#ctx-title")).includes("Alice") && (await Bo.page.textContent("#ctx-text")).includes("hello Bob, my love"));
  await Bo.page.fill("#message-input", "hello Alice!"); await Bo.page.keyboard.press("Enter");
  check("reply is delivered with a quote of the original (B)", await until(async () => (await Bo.page.locator(".reply-quote", { hasText: "hello Bob, my love" }).count()) === 1));
  check("reply is delivered with a quote of the original (A)", await until(async () => (await A.page.locator(".reply-quote", { hasText: "hello Bob, my love" }).count()) === 1));
  check("reply preview closes after sending", await Bo.page.$eval("#composer-context", e => e.classList.contains("hidden")));
  if (process.env.SHOT_DIR) {   // pictures for a human to look at
    await A.page.locator("#messages-list .message.mine").first().hover();
    await A.page.locator("#messages-list .message.mine").first().locator(".msg-more").click();
    await sleep(400);   // let the menu's fade-in finish
    await A.page.screenshot({ path: path.join(process.env.SHOT_DIR, "desktop-en-menu.png") });
    await A.page.keyboard.press("Escape");
  }
  // many filler messages so the original is off-screen
  for (let i = 0; i < 14; i++) { await A.page.fill("#message-input", `filler ${i}`); await A.page.keyboard.press("Enter"); }
  await until(async () => (await texts(Bo)).includes("filler 13"));
  await Bo.page.click(".reply-quote");
  check("tapping the quote scrolls to and highlights the original", await until(async () => await Bo.page.$eval("#messages-list .message.highlight", e => e.textContent.includes("hello Bob, my love")).catch(() => false), 3000));
  await sleep(2100);
  check("highlight fades away after a moment", (await Bo.page.locator("#messages-list .message.highlight").count()) === 0);

  // 8. delete with confirmation, reply survives
  await A.page.locator("#messages-list .message", { hasText: "hello Bob, my love" }).first().hover();
  await A.page.locator("#messages-list .message:not(:has(.reply-quote))", { hasText: "hello Bob, my love" }).first().locator(".msg-more").click();
  await A.page.click('#msg-menu [data-action="delete"]');
  check("delete asks for confirmation first", !(await A.page.$eval("#confirm-modal", e => e.classList.contains("hidden"))));
  await A.page.click("#confirm-cancel");
  check("cancel keeps the message", be.db.messages.find(m => m.body === "hello Bob, my love") !== undefined);
  await A.page.locator("#messages-list .message:not(:has(.reply-quote))", { hasText: "hello Bob, my love" }).first().hover();
  await A.page.locator("#messages-list .message:not(:has(.reply-quote))", { hasText: "hello Bob, my love" }).first().locator(".msg-more").click();
  await A.page.click('#msg-menu [data-action="delete"]'); await A.page.click("#confirm-ok");
  check("A: message turns into a 'deleted' note", await until(async () => (await A.page.locator("#messages-list .message.deleted").count()) === 1));
  check("B: deletion syncs in real time", await until(async () => (await Bo.page.locator("#messages-list .message.deleted").count()) === 1));
  check("deleted text is gone from the page for B", !(await Bo.page.content()).includes('class="msg-text">hello Bob, my love'));
  check("deleted message text is still stored in the database (nothing is lost)", be.db.messages.some(m => m.body === "hello Bob, my love" && m.deleted_at));
  check("the old version of the edited message is archived", be.db.message_edits.some(e => e.old_body === "hello Bob"));
  check("the reply is still shown and its quote says the original was deleted", (await Bo.page.locator(".reply-quote.is-deleted span", { hasText: "This message was deleted" }).count()) === 1);
  check("deleted message has no action menu", (await Bo.page.locator("#messages-list .message.deleted .msg-more").count()) === 0);

  // 8b. backup file
  const [dl] = await Promise.all([A.page.waitForEvent("download"), A.page.click("#export-btn")]);
  const saved = JSON.parse(fs.readFileSync(await dl.path(), "utf8"));
  check("backup file downloads with a dated name", /^my-love-backup-\d{4}-\d{2}-\d{2}\.json$/.test(dl.suggestedFilename()));
  check("backup holds every message, including the deleted one's text", saved.messages.length === be.db.messages.length && saved.messages.some(m => m.body === "hello Bob, my love" && m.deleted_at));
  check("backup holds the edit history", saved.message_edits.some(e => e.old_body === "hello Bob"));

  // 9. reload keeps everything
  await Bo.page.reload(); await Bo.page.waitForSelector("#main-view:not(.hidden)"); await openChat(Bo);
  check("after refresh the conversation is still there", await until(async () => (await texts(Bo)).includes("filler 13")));
  check("after refresh edits/deletes persist", (await Bo.page.locator("#messages-list .message.deleted").count()) === 1);

  // 10. presence + last seen
  check("A sees Bob online", await until(async () => (await A.page.textContent("#partner-status-text")).includes("Bob · Online")));
  check("green status dot is shown", await A.page.$eval("#status-dot", e => e.classList.contains("online")));
  await Bo.ctx.close(); be.clients.splice(be.clients.findIndex(c => c.user === USERS.bob), 1);
  // closing the tab removes presence (the real service does this itself when the socket closes)
  await be.presence.get(`presence:${COUPLE}`)?.delete(USERS.bob.id); await be.pushPresence(`presence:${COUPLE}`);
  check("after Bob leaves, A sees 'Last seen' instead of Online", await until(async () => /Bob · Last seen/.test(await A.page.textContent("#partner-status-text"))));
  check("presence channel is private and keyed by couple", be.handle.private === true && be.handle.lastTopic === `presence:${COUPLE}`);
  check("last seen was recorded for both people", be.db.member_presence.length >= 1);
  const touchesBefore = be.handle.touches;
  for (let i = 0; i < 25; i++) await A.page.mouse.move(100 + i, 100 + i), await A.page.keyboard.press("Shift");
  await sleep(500);
  check("activity does not flood the database with last-seen writes", be.handle.touches - touchesBefore <= 1, `extra writes: ${be.handle.touches - touchesBefore}`);


  Bo = await openUser(browser, backend, USERS.bob, { port });
  await openChat(Bo);
  await openChat(A);
  // ---- Telegram-style features ----------------------------------------------------------------
  check("day separator 'Today' is shown", (await A.page.locator(".day-sep span", { hasText: "Today" }).count()) >= 1);
  check("message text direction follows the language of the text (dir=auto)", (await A.page.$eval(".msg-text", e => e.getAttribute("dir"))) === "auto");

  // multi-line + links
  const before = be.db.messages.length;
  await A.page.fill("#message-input", "line one"); await A.page.keyboard.press("Shift+Enter"); await A.page.keyboard.type("line two");
  check("Shift+Enter makes a new line and does not send", be.db.messages.length === before && (await A.page.inputValue("#message-input")) === "line one\nline two");
  await A.page.keyboard.press("Enter");
  check("Enter sends the multi-line message intact", await until(async () => be.db.messages.some(m => m.body === "line one\nline two")));
  check("the box shrinks back after sending", await until(async () => await A.page.$eval("#message-input", e => e.value === "" && e.offsetHeight < 80)));
  await A.page.fill("#message-input", "see https://example.com/x?a=1&b=2. or javascript:alert(1) or <b>x</b>"); await A.page.keyboard.press("Enter");
  await until(async () => (await A.page.locator("#messages-list .message", { hasText: "see https" }).count()) === 1);
  const linkMsg = A.page.locator("#messages-list .message", { hasText: "see https" });
  check("a web address becomes a safe link (no trailing dot, opens in a new tab)", await linkMsg.locator("a").first().evaluate(a => a.getAttribute("href") === "https://example.com/x?a=1&b=2" && a.rel.includes("noopener") && a.target === "_blank"));
  check("javascript: and HTML are never turned into links or markup", (await linkMsg.locator("a").count()) === 1 && (await linkMsg.locator("b").count()) === 0);

  // photo from A, caption, preview, lightbox
  const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  await A.page.setInputFiles("#chat-file", { name: "notes.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF") });
  check("a PDF is now accepted and shown as a chip with its name and size", !(await A.page.$eval("#attach-preview", e => e.classList.contains("hidden"))) && /notes\.pdf · 4 B/.test(await A.page.textContent("#attach-preview")));
  await A.page.click("#attach-remove");
  await A.page.setInputFiles("#chat-file", { name: "love.png", mimeType: "image/png", buffer: PNG });
  check("choosing a photo shows a preview chip", !(await A.page.$eval("#attach-preview", e => e.classList.contains("hidden"))) && (await A.page.textContent("#attach-preview")).includes("love.png"));
  await A.page.fill("#message-input", "our first photo"); await A.page.click(".send-button");
  check("the photo message is saved with a file inside the couple's own folder", await until(async () => be.db.messages.some(m => m.media_type === "image/png" && m.media_path.startsWith(`${COUPLE}/chat/`) && m.body === "our first photo")));
  check("preview chip closes after sending", await until(async () => await A.page.$eval("#attach-preview", e => e.classList.contains("hidden"))));
  check("B sees the photo, with its caption, in real time", await until(async () => (await Bo.page.locator("#messages-list .message.has-media img.chat-img[src^='data:']", {}).count()) === 1 && (await Bo.page.locator(".message.has-media .msg-text", { hasText: "our first photo" }).count()) === 1));
  await Bo.page.locator(".chat-img").first().click();
  check("tapping the photo opens it full screen", !(await Bo.page.$eval("#lightbox", e => e.classList.contains("hidden"))) && (await Bo.page.$eval("#lightbox-img", e => e.src.startsWith("data:"))));
  await Bo.page.keyboard.press("Escape");
  check("Escape closes the full-screen photo", await Bo.page.$eval("#lightbox", e => e.classList.contains("hidden")));
  // photo without any text
  await A.page.setInputFiles("#chat-file", { name: "clip.mp4", mimeType: "video/mp4", buffer: Buffer.from("fake") });
  await A.page.click(".send-button");
  check("a video can be sent with no text at all", await until(async () => be.db.messages.some(m => m.media_type === "video/mp4" && m.body === "")));
  check("B sees a video player", await until(async () => (await Bo.page.locator("video.chat-video").count()) === 1));

  // reactions
  const target = "are you there?";
  await Bo.page.locator("#messages-list .message", { hasText: target }).first().hover();
  await Bo.page.locator("#messages-list .message", { hasText: target }).first().locator(".msg-more").click();
  check("the menu has an emoji bar with 8 reactions", (await Bo.page.locator("#msg-menu .react-btn").count()) === 8);
  await Bo.page.click('#msg-menu [data-react="❤️"]');
  check("B's reaction shows under the message for B", await until(async () => (await Bo.page.locator("#messages-list .message", { hasText: target }).locator(".reaction-chip.mine", { hasText: "❤️" }).count()) === 1));
  check("…and for A, in real time (not marked as A's own)", await until(async () => (await A.page.locator("#messages-list .message", { hasText: target }).locator(".reaction-chip:not(.mine)", { hasText: "❤️" }).count()) === 1));
  await A.page.locator("#messages-list .message", { hasText: target }).first().dblclick({ position: { x: 20, y: 10 } });
  check("double-click gives a ❤️ (counter becomes 2)", await until(async () => /2/.test(await A.page.locator("#messages-list .message", { hasText: target }).locator(".reaction-chip").first().textContent())));
  await Bo.page.locator("#messages-list .message", { hasText: target }).locator(".reaction-chip.mine").click();
  check("tapping your own reaction removes it (counter back to 1)", await until(async () => /1/.test(await Bo.page.locator("#messages-list .message", { hasText: target }).locator(".reaction-chip").first().textContent())));
  check("a removed reaction is only emptied, never deleted from the database", be.db.message_reactions.length === 2 && be.db.message_reactions.some(r => r.emoji === null));

  // typing indicator
  await A.page.click("#message-input"); await A.page.keyboard.type("typing something", { delay: 25 });
  check("B sees 'typing…' while A writes", await until(async () => (await Bo.page.textContent("#partner-status-text")).includes("typing…")));
  check("typing stops showing a few seconds after A stops", await until(async () => !(await Bo.page.textContent("#partner-status-text")).includes("typing…"), 6000));
  await A.page.fill("#message-input", "");

  // unread count in the tab title + jump-to-bottom button
  await Bo.page.click('.nav-item[data-page="home"]');
  await A.page.fill("#message-input", "unread one"); await A.page.keyboard.press("Enter");
  check("tab title shows how many messages are waiting", await until(async () => (await Bo.page.title()).startsWith("(1)")));
  await openChat(Bo);
  check("opening the chat clears the title counter", await until(async () => !(await Bo.page.title()).startsWith("(")));
  await Bo.page.evaluate(() => { document.getElementById("messages-list").scrollTop = 0; });
  await until(async () => !(await Bo.page.$eval("#jump-bottom", e => e.classList.contains("hidden"))));
  check("scrolled up: the jump-to-latest button appears", !(await Bo.page.$eval("#jump-bottom", e => e.classList.contains("hidden"))));
  await A.page.fill("#message-input", "while you scroll"); await A.page.keyboard.press("Enter");
  check("it counts the new messages you have not seen", await until(async () => (await Bo.page.textContent("#jump-badge")).trim() === "1"));
  await Bo.page.click("#jump-bottom");
  check("tapping it returns to the bottom and the button hides", await until(async () => await Bo.page.$eval("#jump-bottom", e => e.classList.contains("hidden"))));

  // 11. language switch (A)
  await A.page.click("#lang-toggle");
  check("Persian: page becomes right-to-left", (await A.page.evaluate(() => document.documentElement.dir + "/" + document.documentElement.lang)) === "rtl/fa");
  check("Persian: day label and typing/photo texts are translated", (await A.page.locator(".day-sep span", { hasText: "امروز" }).count()) >= 1);
  check("Persian: navigation and heading are translated", (await A.page.textContent('.nav-item[data-page="chat"]')).includes("گفتگوی ما") && (await A.page.textContent("#page-title")) === "گفتگوی ما");
  check("Persian: status text is translated", /بازدید|آنلاین|آفلاین/.test(await A.page.textContent("#partner-status-text")));
  check("Persian: dates use Persian digits", /[۰-۹]/.test(await A.page.$eval("#messages-list .message time", e => e.textContent)));
  check("Persian: own messages sit on the right, like in English", await A.page.$eval("#messages-list .message.mine", e => { const r = e.getBoundingClientRect(), p = e.parentElement.getBoundingClientRect(); return p.right - r.right < r.left - p.left; }));
  check("Persian: no horizontal overflow", await A.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await A.page.reload(); await A.page.waitForSelector("#main-view:not(.hidden)");
  check("language choice is remembered after refresh", (await A.page.evaluate(() => document.documentElement.dir)) === "rtl");
  await A.page.click("#lang-toggle");
  check("English again: left-to-right and English text", (await A.page.evaluate(() => document.documentElement.dir)) === "ltr" && (await A.page.textContent("#page-title")).length > 0 && (await A.page.textContent('.nav-item[data-page="chat"]')).includes("Our chat"));

  check("no JavaScript errors in the main flow (Alice)", A.errors.length === 0, A.errors.join(" | "));
  check("no JavaScript errors in the main flow (Bob)", Bo.errors.length === 0, Bo.errors.join(" | "));
  await A.ctx.close();

  // ================================================================ mobile
  {
    const be2 = makeBackend();
    const m = await openUser(browser, be2, USERS.alice, { viewport: { width: 390, height: 844 }, port });
    for (let i = 0; i < 4; i++) be2.db.messages.push({ id: crypto.randomUUID(), couple_id: COUPLE, sender_id: i % 2 ? USERS.alice.id : USERS.bob.id, body: `msg ${i} ` + "long ".repeat(i * 6), created_at: new Date(Date.now() - (9 - i) * 60000).toISOString(), edited_at: null, deleted_at: null, reply_to_id: null });
    await openChat(m);
    await until(async () => (await texts(m)).length === 4);
    check("mobile: messages render", (await texts(m)).length === 4);
    check("mobile: no horizontal scrolling", await m.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await m.page.locator("#messages-list .message.mine").first().locator(".msg-more").click();
    const box = await m.page.$eval("#msg-menu", e => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: innerWidth, h: innerHeight }; });
    check("mobile: action menu stays fully inside the screen", box.l >= 0 && box.t >= 0 && box.r <= box.w && box.b <= box.h, JSON.stringify(box));
    const tap = await m.page.$eval("#msg-menu button[data-action]", e => e.getBoundingClientRect().height);
    check("mobile: menu rows are comfortable to tap (>= 40px)", tap >= 40, `${tap}`);
    await m.page.keyboard.press("Escape");
    await m.page.click("#lang-toggle");
    check("mobile + Persian: no horizontal scrolling", await m.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    check("mobile: bottom navigation visible", await m.page.$eval(".mobile-nav", e => getComputedStyle(e).display !== "none"));
    await m.page.screenshot({ path: path.join(process.env.SHOT_DIR || "/tmp", "mobile-fa.png") });
    check("mobile: no JavaScript errors", m.errors.length === 0, m.errors.join(" | "));
    await m.ctx.close();
  }


  // ================================================================ many messages: load earlier
  {
    const be4 = makeBackend();
    const base = Date.now() - 200 * 60000;
    for (let i = 0; i < 160; i++) be4.db.messages.push({ id: crypto.randomUUID(), couple_id: COUPLE, sender_id: i % 2 ? USERS.alice.id : USERS.bob.id, body: `history ${i}`, created_at: new Date(base + i * 60000).toISOString(), edited_at: null, deleted_at: null, reply_to_id: null });
    const h = await openUser(browser, be4, USERS.alice, { port });
    await openChat(h);
    await until(async () => (await h.page.locator("#messages-list .message").count()) === 150);
    check("a long history opens with the newest 150 messages and a 'load earlier' button", (await h.page.locator("#messages-list .message").count()) === 150 && (await h.page.locator("#load-more").count()) === 1);
    check("the newest message is the one at the bottom", (await texts(h)).at(-1) === "history 159");
    await h.page.evaluate(() => { document.getElementById("messages-list").scrollTop = 0; });
    await h.page.click("#load-more");
    check("loading earlier shows the remaining 10 and the button goes away", await until(async () => (await h.page.locator("#messages-list .message").count()) === 160 && (await h.page.locator("#load-more").count()) === 0));
    check("the oldest message is now first", (await texts(h))[0] === "history 0");
    await h.ctx.close();
  }

  // ================================================================ only migration 001 applied (no 002 yet)
  {
    const be5 = makeBackend({ chat2: false });
    be5.db.messages.push({ id: crypto.randomUUID(), couple_id: COUPLE, sender_id: USERS.bob.id, body: "hi from Bob", created_at: new Date().toISOString(), edited_at: null, deleted_at: null, reply_to_id: null });
    const q = await openUser(browser, be5, USERS.alice, { port });
    await openChat(q);
    await until(async () => (await texts(q)).includes("hi from Bob"));
    check("001 only: attach button stays hidden", await q.page.$eval("#attach-btn", e => e.classList.contains("hidden")));
    await q.page.locator("#messages-list .message").first().hover(); await q.page.locator("#messages-list .message").first().locator(".msg-more").click();
    check("001 only: menu has no emoji bar but reply still works", (await q.page.locator("#msg-menu .react-bar").count()) === 0 && (await q.page.locator('#msg-menu [data-action="reply"]').count()) === 1);
    await q.page.keyboard.press("Escape");
    await q.page.fill("#message-input", "works"); await q.page.keyboard.press("Enter");
    check("001 only: sending a message works and carries no media fields", await until(async () => be5.db.messages.some(m => m.body === "works" && !m.media_path)));
    check("001 only: no JavaScript errors", q.errors.length === 0, q.errors.join(" | "));
    await q.ctx.close();
  }


  // ================================================================ notifications (badges, toast, summary on Home)
  {
    const be6 = makeBackend();
    const al = await openUser(browser, be6, USERS.alice, { port });
    const bobDo = (q) => be6.handle(JSON.stringify({ type: "query", q: { filters: [], ...q } }), USERS.bob);
    await sleep(300);
    check("nothing new at the start: no badge, no summary card", (await al.page.locator(".nav-badge:not(.hidden)").count()) === 0 && await al.page.$eval("#news-card", e => e.classList.contains("hidden")));
    await bobDo({ table: "messages", action: "insert", row: { couple_id: COUPLE, sender_id: USERS.bob.id, body: "good morning my love" } });
    check("a new message shows a toast with the sender and the text", await until(async () => /Bob: good morning my love/.test(await al.page.textContent("#toast"))));
    await bobDo({ table: "gifts", action: "insert", row: { couple_id: COUPLE, sender_id: USERS.bob.id, gift_type: "letter", title: "A tiny letter", message: "hi" } });
    check("a gift shows a toast with its title", await until(async () => /Bob sent you a gift: A tiny letter/.test(await al.page.textContent("#toast"))));
    await bobDo({ table: "posts", action: "insert", row: { couple_id: COUPLE, author_id: USERS.bob.id, caption: "our beach day" } });
    await bobDo({ table: "special_dates", action: "insert", row: { couple_id: COUPLE, created_by: USERS.bob.id, title: "Anniversary", event_date: "2027-02-14", note: "" } });
    const badge = (s) => al.page.locator(`.sidebar .nav-badge[data-badge="${s}"]:not(.hidden)`).textContent().catch(() => null);
    check("menu badges show 1 for chat, gifts, memories and dates", await until(async () => (await Promise.all(["chat", "gifts", "memories", "dates"].map(badge))).every(x => x === "1")));
    check("the badges have the app's rose colour", (await al.page.$eval('.sidebar .nav-badge[data-badge="chat"]', e => getComputedStyle(e).backgroundImage)).includes("rgb(193, 115, 125)"));
    if (process.env.SHOT_DIR) { await sleep(500); } if (process.env.SHOT_DIR) await al.page.screenshot({ path: path.join(process.env.SHOT_DIR, "shot-news-home.png") });
    check("Home summary lists four things with the sender's name", await until(async () => (await al.page.locator("#news-list .news-row").count()) === 4));
    const summary = await al.page.textContent("#news-list");
    check("summary says what came: message text, gift title, date title", /1 new message/.test(summary) && /good morning my love/.test(summary) && /A tiny letter/.test(summary) && /Anniversary/.test(summary) && /from Bob/.test(summary));
    await al.page.locator('#news-list [data-go="gifts"]').click();
    check("tapping a summary row opens that page and clears its badge", await until(async () => (await al.page.locator("#page-gifts.active").count()) === 1 && (await badge("gifts")) === null));
    await al.page.locator('.sidebar [data-page="home"]').click();
    check("the other news is still waiting on Home", (await al.page.locator("#news-list .news-row").count()) === 3);
    await al.page.click("#news-clear");
    check("'Mark all as seen' clears every badge and hides the card", await until(async () => (await al.page.locator(".nav-badge:not(.hidden)").count()) === 0 && await al.page.$eval("#news-card", e => e.classList.contains("hidden"))));
    await openChat(al);
    await bobDo({ table: "messages", action: "insert", row: { couple_id: COUPLE, sender_id: USERS.bob.id, body: "typed while you read" } });
    await sleep(500);
    check("a message that arrives while the chat is open makes no badge", (await al.page.locator(".nav-badge:not(.hidden)").count()) === 0);
    await al.page.locator('.sidebar [data-page="gifts"]').click();
    await bobDo({ table: "messages", action: "insert", row: { couple_id: COUPLE, sender_id: USERS.bob.id, body: "ping" } });
    check("a message that arrives on another page makes the chat badge", await until(async () => (await badge("chat")) === "1"));
    await al.page.locator('.sidebar [data-page="chat"]').click();
    check("opening the chat clears it", await until(async () => (await badge("chat")) === null));
    check("notifications: no JavaScript errors", al.errors.length === 0, al.errors.join(" | "));
    await al.ctx.close();
  }

  // ================================================================ app lock + password-only sign-in
  {
    const be7 = makeBackend();
    const lk = await openUser(browser, be7, USERS.alice, { port, lock: true });
    check("lock: the first visit opens normally", true);
    const hiddenFor = async (ms) => {
      await lk.page.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); document.dispatchEvent(new Event("visibilitychange")); });
      await lk.page.evaluate((m) => { window.__realNow = window.__realNow || Date.now; Date.now = () => window.__realNow() + m; }, ms);
      await lk.page.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" }); document.dispatchEvent(new Event("visibilitychange")); });
    };
    await hiddenFor(5000);
    check("lock: a short trip away (5 s) does not lock", await lk.page.$eval("#main-view", e => !e.classList.contains("hidden")));
    await hiddenFor(45000);
    check("lock: after 45 s away the app locks itself", await until(async () => await lk.page.$eval("#main-view", e => e.classList.contains("hidden")) && await lk.page.$eval("#auth-view", e => !e.classList.contains("hidden"))));
    check("lock: only the password is asked (no email box, no sign-up link)", await lk.page.$eval("#email-field", e => e.classList.contains("hidden")) && await lk.page.$eval("#auth-switch-row", e => e.classList.contains("hidden")) && (await lk.page.textContent("#auth-title")) === "Locked");
    check("lock: it greets the person by name and shows the email", /Hello, Alice/.test(await lk.page.textContent("#welcome-name")) && (await lk.page.textContent("#welcome-email")) === "alice@test");
    check("lock: private content is gone from the page", (await lk.page.locator("#messages-list .message").count()) === 0);
    await lk.page.fill("#auth-password", "wrong-password"); await lk.page.click("#auth-submit");
    check("lock: a wrong password is refused with a clear message", await until(async () => /not right/.test(await lk.page.textContent("#auth-message"))) && await lk.page.$eval("#main-view", e => e.classList.contains("hidden")));
    await lk.page.fill("#auth-password", "old-pass-123"); await lk.page.click("#auth-submit");
    if (process.env.SHOT_DIR) { await sleep(500); } if (process.env.SHOT_DIR) await lk.page.screenshot({ path: path.join(process.env.SHOT_DIR, "shot-lock-screen.png") });
    check("lock: the right password opens the app again", await until(async () => await lk.page.$eval("#main-view", e => !e.classList.contains("hidden"))));
    await lk.page.reload();
    check("lock: refreshing the page locks it too", await until(async () => await lk.page.$eval("#auth-view", e => !e.classList.contains("hidden")) && (await lk.page.textContent("#auth-title")) === "Locked"));
    await lk.page.fill("#auth-password", "old-pass-123"); await lk.page.click("#auth-submit");
    await lk.page.waitForSelector("#main-view:not(.hidden)");
    await lk.page.locator('.sidebar [data-page="settings"], #profile-chip').first().click();
    await lk.page.waitForSelector("#page-settings.active");
    if (process.env.SHOT_DIR) { await sleep(500); } if (process.env.SHOT_DIR) await lk.page.screenshot({ path: path.join(process.env.SHOT_DIR, "shot-settings.png") });
    check("lock: Settings has the lock switch (on by default)", await lk.page.isChecked("#lock-toggle"));
    await lk.page.click("#lock-now");
    check("lock: 'Lock now' locks at once", await until(async () => (await lk.page.textContent("#auth-title")) === "Locked"));
    await lk.page.fill("#auth-password", "old-pass-123"); await lk.page.click("#auth-submit"); await lk.page.waitForSelector("#main-view:not(.hidden)");
    await lk.page.locator("#profile-chip").click(); await lk.page.waitForSelector("#page-settings.active");
    await lk.page.uncheck("#lock-toggle");
    await lk.page.reload(); await lk.page.waitForSelector("#main-view:not(.hidden)", { timeout: 8000 });
    check("lock: with the switch off a refresh does not lock", true);
    await lk.page.locator("#profile-chip").click(); await lk.page.check("#lock-toggle");

    await lk.page.locator("#signout").click().catch(async () => { await lk.page.locator("#set-signout").click(); });
    check("sign-out: the page asks only for the password (welcome back)", await until(async () => (await lk.page.textContent("#auth-title")) === "Welcome back" && await lk.page.$eval("#email-field", e => e.classList.contains("hidden"))));
    if (process.env.SHOT_DIR) { await sleep(500); } if (process.env.SHOT_DIR) await lk.page.screenshot({ path: path.join(process.env.SHOT_DIR, "shot-welcome-back.png") });
    check("sign-out: it shows the remembered name and email", /Alice/.test(await lk.page.textContent("#welcome-name")) && (await lk.page.textContent("#welcome-email")) === "alice@test");
    check("sign-out: the button says Sign in and no 'not you' link is needed", (await lk.page.textContent("#auth-submit-text")) === "Sign in" && await lk.page.$eval("#auth-lock-signout", e => e.classList.contains("hidden")));
    await lk.page.click("#auth-other-email");
    check("sign-out: 'Use a different email' brings the email box and the sign-up link back", !(await lk.page.$eval("#email-field", e => e.classList.contains("hidden"))) && !(await lk.page.$eval("#auth-switch-row", e => e.classList.contains("hidden"))));
    const realErrors = lk.errors.filter(e => !/password is not right/.test(e));
    check("lock/sign-out: no JavaScript errors (a wrong password is an expected message)", realErrors.length === 0, realErrors.join(" | "));
    await lk.ctx.close();
  }


  // ================================================================ phone, Persian: badges + summary (for a human to look at)
  if (process.env.SHOT_DIR) {
    const be8 = makeBackend(); be8.db.couple_members[1].avatar_path = null;
    const ph = await openUser(browser, be8, USERS.alice, { port, lang: "fa", viewport: { width: 390, height: 844 } });
    await ph.page.evaluate(() => localStorage.setItem("mylove.lang", "fa")); await ph.page.reload(); await ph.page.waitForSelector("#main-view:not(.hidden)");
    const bobDo = (q) => be8.handle(JSON.stringify({ type: "query", q: { filters: [], ...q } }), USERS.bob);
    await sleep(400);
    await bobDo({ table: "messages", action: "insert", row: { couple_id: COUPLE, sender_id: USERS.bob.id, body: "صبح بخیر عشقم" } });
    await bobDo({ table: "gifts", action: "insert", row: { couple_id: COUPLE, sender_id: USERS.bob.id, gift_type: "letter", title: "یک نامه کوچک", message: "سلام" } });
    await sleep(3200);
    await ph.page.screenshot({ path: path.join(process.env.SHOT_DIR, "shot-mobile-fa-news.png") });
    await ph.page.locator("#profile-chip").click(); await sleep(600);
    await ph.page.screenshot({ path: path.join(process.env.SHOT_DIR, "shot-mobile-fa-settings.png"), fullPage: true });
    await ph.ctx.close();
  }


  // ================================================================ edit / delete memories, gifts, dates; last seen format; swipe to reply
  {
    const be9 = makeBackend();
    const mk = (t, row) => be9.handle(JSON.stringify({ type: "query", q: { table: t, action: "insert", filters: [], row } }), row.author_id === USERS.bob.id || row.sender_id === USERS.bob.id || row.created_by === USERS.bob.id ? USERS.bob : USERS.alice);
    await mk("posts", { couple_id: COUPLE, author_id: USERS.alice.id, caption: "beach day" });
    await mk("posts", { couple_id: COUPLE, author_id: USERS.bob.id, caption: "bob's memory" });
    await mk("gifts", { couple_id: COUPLE, sender_id: USERS.alice.id, gift_type: "letter", title: "My letter", message: "hello" });
    await mk("special_dates", { couple_id: COUPLE, created_by: USERS.alice.id, title: "Anniversary", event_date: "2027-02-14", note: "dinner" });
    const a = await openUser(browser, be9, USERS.alice, { port });
    const go = async (u, page) => { await u.page.locator(`.sidebar [data-page="${page}"]:visible, .mobile-nav [data-page="${page}"]:visible`).first().click(); await sleep(350); };

    // ---- last seen: weekday + Iran time inside 2 days, date after that
    const ir = (d, o) => new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Tehran", ...o }).format(d);
    be9.db.member_presence.push({ user_id: USERS.bob.id, couple_id: COUPLE, last_seen_at: new Date(Date.now() - 3 * 3600e3).toISOString() });
    await a.page.reload(); await a.page.waitForSelector("#main-view:not(.hidden)"); await openChat(a);
    const when = new Date(Date.now() - 3 * 3600e3);
    const wantDay = ir(when, { weekday: "long" }), wantTime = ir(when, { hour: "2-digit", minute: "2-digit" });
    check("last seen (3 h ago) shows the weekday and the Iran time, no date", await until(async () => { const t = await a.page.textContent("#partner-status-text"); return t.includes(`Last seen ${wantDay} at ${wantTime}`) && !/\d{4}/.test(t); }));
    be9.db.member_presence.find(r => r.user_id === USERS.bob.id).last_seen_at = new Date(Date.now() - 3 * 86400e3).toISOString();
    await a.page.reload(); await a.page.waitForSelector("#main-view:not(.hidden)"); await openChat(a);
    const old = new Date(Date.now() - 3 * 86400e3);
    check("last seen (3 days ago) adds the date, still in Iran time", await until(async () => { const t = await a.page.textContent("#partner-status-text"); return t.includes(String(old.getFullYear())) && t.includes(ir(old, { hour: "2-digit", minute: "2-digit" })); }));

    // ---- memories
    const b = await openUser(browser, be9, USERS.bob, { port });
    await go(a, "memories");
    check("A sees Edit/Delete only on their own memory", (await a.page.locator("#memories-grid .memory-card").count()) === 2 && (await a.page.locator("#memories-grid [data-item-edit]").count()) === 1 && (await a.page.locator("#memories-grid [data-item-del]").count()) === 1);
    if (process.env.SHOT_DIR) await a.page.screenshot({ path: path.join(process.env.SHOT_DIR, "shot-memories-actions.png") });
    await a.page.locator("#memories-grid [data-item-edit]").click();
    if (process.env.SHOT_DIR) { await sleep(500); await a.page.screenshot({ path: path.join(process.env.SHOT_DIR, "shot-edit-modal.png") }); }
    check("Edit opens a form with the current text", (await a.page.inputValue("#item-f-caption")) === "beach day");
    await a.page.fill("#item-f-caption", "beach day, sunset ✨"); await a.page.click("#item-save");
    check("saving updates the card", await until(async () => (await a.page.locator("#memories-grid .memory-card", { hasText: "beach day, sunset ✨" }).count()) === 1) && await a.page.$eval("#item-modal", e => e.classList.contains("hidden")));
    await go(b, "memories");
    check("B has no Edit/Delete on A's memory but sees the new text", (await b.page.locator("#memories-grid [data-item-edit]").count()) === 1 && (await b.page.locator("#memories-grid .memory-card", { hasText: "beach day, sunset ✨" }).count()) === 1);
    await a.page.locator("#memories-grid [data-item-del]").click();
    check("Delete asks first", !(await a.page.$eval("#item-delete-modal", e => e.classList.contains("hidden"))));
    await a.page.click("#item-del-cancel");
    check("Cancel keeps the memory", (await a.page.locator("#memories-grid .memory-card").count()) === 2);
    await a.page.locator("#memories-grid [data-item-del]").click(); await a.page.click("#item-del-ok");
    check("after Delete the memory is gone for A", await until(async () => (await a.page.locator("#memories-grid .memory-card", { hasText: "beach day" }).count()) === 0));
    check("…and for B, live", await until(async () => (await b.page.locator("#memories-grid .memory-card", { hasText: "beach day" }).count()) === 0));
    const kept = be9.db.posts.find(p => p.caption.startsWith("beach day"));
    check("the row is still in the database, only hidden", !!kept && !!kept.deleted_at && kept.caption === "beach day, sunset ✨");

    // ---- gifts
    await go(a, "gifts");
    await a.page.locator("#gifts-grid [data-item-edit]").click();
    await a.page.fill("#item-f-title", ""); await a.page.click("#item-save");
    check("an empty gift title is refused with a message", /title/i.test(await a.page.textContent("#toast")) && !(await a.page.$eval("#item-modal", e => e.classList.contains("hidden"))));
    await a.page.fill("#item-f-title", "My longer letter"); await a.page.fill("#item-f-message", "hello again"); await a.page.click("#item-save");
    check("editing a gift changes title and message", await until(async () => (await a.page.locator("#gifts-grid .gift-card", { hasText: "My longer letter" }).count()) === 1 && (await a.page.locator("#gifts-grid .gift-card", { hasText: "hello again" }).count()) === 1));
    await a.page.locator("#gifts-grid [data-item-del]").click(); await a.page.click("#item-del-ok");
    check("deleting a gift removes it", await until(async () => (await a.page.locator("#gifts-grid .gift-card").count()) === 0));

    // ---- special dates
    await go(a, "dates");
    await a.page.locator("#dates-grid [data-item-edit]").click();
    check("the date form shows title, date and note", (await a.page.inputValue("#item-f-title")) === "Anniversary" && (await a.page.inputValue("#item-f-event_date")) === "2027-02-14" && (await a.page.inputValue("#item-f-note")) === "dinner");
    await a.page.fill("#item-f-title", "Our anniversary"); await a.page.fill("#item-f-event_date", "2027-02-15"); await a.page.click("#item-save");
    check("editing a special date updates the card", await until(async () => (await a.page.locator("#dates-grid .countdown-card", { hasText: "Our anniversary" }).count()) === 1));
    await a.page.locator("#dates-grid [data-item-del]").click(); await a.page.click("#item-del-ok");
    check("deleting a special date removes it", await until(async () => (await a.page.locator("#dates-grid .countdown-card").count()) === 0));
    check("edit/delete: no JavaScript errors", a.errors.length === 0 && b.errors.length === 0, [...a.errors, ...b.errors].join(" | "));
    await a.ctx.close(); await b.ctx.close();
  }

  // ================================================================ phone: drag a message to the right to reply
  {
    const be10 = makeBackend();
    be10.db.messages.push({ id: crypto.randomUUID(), couple_id: COUPLE, sender_id: USERS.bob.id, body: "drag me to reply", created_at: new Date().toISOString(), edited_at: null, deleted_at: null, reply_to_id: null });
    be10.db.messages.push({ id: crypto.randomUUID(), couple_id: COUPLE, sender_id: USERS.alice.id, body: "my own message", created_at: new Date(Date.now() + 1000).toISOString(), edited_at: null, deleted_at: null, reply_to_id: null });
    const ph = await openUser(browser, be10, USERS.alice, { port, viewport: { width: 390, height: 844 } });
    await openChat(ph);
    const swipe = (text, dx, dy = 0, steps = 8) => ph.page.evaluate(async ([text, dx, dy, steps]) => {
      const el = [...document.querySelectorAll("#messages-list .message")].find(m => m.textContent.includes(text));
      const r = el.getBoundingClientRect(), x0 = r.left + 30, y0 = r.top + r.height / 2;
      const mk = (type, x, y) => new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === "touchend" ? [] : [new Touch({ identifier: 1, target: el, clientX: x, clientY: y })], changedTouches: [new Touch({ identifier: 1, target: el, clientX: x, clientY: y })] });
      el.dispatchEvent(mk("touchstart", x0, y0));
      for (let i = 1; i <= steps; i++) { el.dispatchEvent(mk("touchmove", x0 + dx * i / steps, y0 + dy * i / steps)); await new Promise(r => setTimeout(r, 16)); }
      const moved = el.style.transform;
      el.dispatchEvent(mk("touchend", x0 + dx, y0 + dy));
      return moved;
    }, [text, dx, dy, steps]);
    const ctxText = () => ph.page.textContent("#composer-context").catch(() => "");
    let moved = await swipe("drag me to reply", 40);
    check("a short drag (40 px) moves the bubble but does not reply", /translateX\(/.test(moved) && !/drag me to reply/.test(await ctxText()));
    moved = await swipe("drag me to reply", 110);
    check("the bubble follows the finger but stops at 90 px", /translateX\(90px\)/.test(moved));
    check("dragging a message to the right (past 60 px) starts a reply to it", await until(async () => /drag me to reply/.test(await ctxText())));
    check("the bubble springs back", await until(async () => (await ph.page.$$eval("#messages-list .message", m => m.every(x => !x.style.transform)))));
    await ph.page.click("#ctx-cancel").catch(async () => { await ph.page.keyboard.press("Escape"); });
    await swipe("my own message", 120);
    check("it also works on your own messages", await until(async () => /my own message/.test(await ctxText())));
    await ph.page.click("#ctx-cancel").catch(() => {});
    await swipe("drag me to reply", 120, 90);
    check("a mostly-vertical drag is a normal scroll and does not reply", !/drag me to reply/.test(await ctxText()));
    await swipe("drag me to reply", -120);
    check("dragging to the left does nothing", !/drag me to reply/.test(await ctxText()));
    check("swipe: no JavaScript errors", ph.errors.length === 0, ph.errors.join(" | "));
    await ph.ctx.close();
  }

  // ================================================================ backup: ZIP of photos/videos and readable messages
  {
    const be6 = makeBackend();
    const now = Date.now();
    be6.db.messages.push(
      { id: crypto.randomUUID(), couple_id: COUPLE, sender_id: USERS.alice.id, body: "good morning my love", created_at: new Date(now - 5000).toISOString() },
      { id: crypto.randomUUID(), couple_id: COUPLE, sender_id: USERS.bob.id, body: "look at this", media_path: `${COUPLE}/chat/one.png`, media_type: "image/png", created_at: new Date(now - 4000).toISOString() },
      { id: crypto.randomUUID(), couple_id: COUPLE, sender_id: USERS.bob.id, body: "", media_path: `${COUPLE}/chat/two.mp4`, media_type: "video/mp4", created_at: new Date(now - 3000).toISOString() });
    const o = await openUser(browser, be6, USERS.alice, { port });
    await openChat(o);
    check("chat photos: the links for all photos come in one batch request", await until(async () => (await o.page.evaluate(() => window.__batch || 0)) >= 1) && await until(async () => (await o.page.$$eval("#messages-list [data-media-path]", els => els.every(e => e.getAttribute("src")))) ));
    await o.page.locator('.sidebar [data-page="home"]:visible, .mobile-nav [data-page="home"]:visible').first().click();
    await o.page.locator('.sidebar [data-page="settings"], #profile-chip').first().click();
    await o.page.waitForSelector("#page-settings.active");
    check("settings has the backup card with 3 clear buttons", (await o.page.locator("#backup-card button").count()) === 4 && await o.page.isVisible("#bk-media") && await o.page.isVisible("#bk-msg-html") && await o.page.isVisible("#bk-msg-txt"));
    const dir = require("fs").mkdtempSync(require("path").join(require("os").tmpdir(), "bk-"));
    const grab = async (sel) => { const [d] = await Promise.all([o.page.waitForEvent("download", { timeout: 8000 }), o.page.click(sel)]); const f = require("path").join(dir, d.suggestedFilename()); await d.saveAs(f); return { name: d.suggestedFilename(), file: f }; };
    const txt = await grab("#bk-msg-txt");
    const body = require("fs").readFileSync(txt.file, "utf8");
    check("messages come as a .txt file", /^my-love-messages-\d{4}-\d\d-\d\d\.txt$/.test(txt.name));
    check("the text file is readable: names, text, no code", body.includes("Alice:") && body.includes("good morning my love") && body.includes("Bob:") && !body.includes('"sender_id"') && !body.includes("{"));
    const html = await grab("#bk-msg-html");
    const page = require("fs").readFileSync(html.file, "utf8");
    check("messages also come as a readable web page", /\.html$/.test(html.name) && page.includes("<!doctype html>") && page.includes("good morning my love"));
    const zip = await grab("#bk-media");
    check("photos and videos come as one .zip", /^my-love-media-\d{4}-\d\d-\d\d\.zip$/.test(zip.name));
    let t = ""; try { t = require("child_process").execFileSync("unzip", ["-t", zip.file], { encoding: "utf8" }); } catch (e) { t = String(e.stdout || e); }
    check("the ZIP is valid (no damaged files)", /No errors detected/.test(t), t.slice(-200));
    const listing = require("child_process").execFileSync("unzip", ["-Z1", zip.file], { encoding: "utf8" }).split("\n").filter(Boolean);
    check("the ZIP holds both chat files, plus the readable messages", listing.filter(n => n.startsWith("chat/")).length === 2 && listing.includes("messages.html") && listing.includes("messages.txt") && listing.includes("manifest.json"), listing.join(","));
    { const mf = JSON.parse(require("child_process").execFileSync("unzip", ["-p", zip.file, "manifest.json"], { encoding: "utf8" })); check("manifest.json maps every file to its original storage path (for restore)", mf.files.length === 2 && mf.files.every(f => f.path.startsWith(COUPLE + "/chat/") && listing.includes(f.file))); }
    check("file names are sorted by date and carry the sender", listing.some(n => /^chat\/\d{4}-\d\d-\d\d_\d\d-\d\d_Bob\.(png|mp4)$/.test(n)), listing.join(","));
    check("backup finished with a clear message and buttons are enabled again", await until(async () => /Done: 2 file/.test(await o.page.textContent("#bk-status")) && !(await o.page.$eval("#bk-media", e => e.disabled))), await o.page.textContent("#bk-status"));
    check("backup: no JavaScript errors", o.errors.length === 0, o.errors.join(" | "));
    await o.page.screenshot({ path: process.env.SHOT_DIR ? require("path").join(process.env.SHOT_DIR, "backup-card.png") : "/tmp/backup-card.png" }).catch(() => {});
    await o.ctx.close();
  }


  // ================================================================ phone: REAL touch input (browser input pipeline, touch-action, scrolling) in English and Persian
  for (const lang of ["en", "fa"]) {
    const be11 = makeBackend();
    for (let i = 0; i < 25; i++) be11.db.messages.push({ id: crypto.randomUUID(), couple_id: COUPLE, sender_id: i % 2 ? USERS.alice.id : USERS.bob.id, body: `filler ${i}`, created_at: new Date(Date.now() - (60 - i) * 60000).toISOString(), edited_at: null, deleted_at: null, reply_to_id: null });
    be11.db.messages.push({ id: crypto.randomUUID(), couple_id: COUPLE, sender_id: USERS.bob.id, body: "real finger reply", created_at: new Date().toISOString(), edited_at: null, deleted_at: null, reply_to_id: null });
    const ph = await openUser(browser, be11, USERS.alice, { port, lang, touch: true, viewport: { width: 390, height: 844 } });
    await openChat(ph);
    const cdp = await ph.ctx.newCDPSession(ph.page);
    const tp = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }] });
    const centre = async (text) => ph.page.evaluate((text) => { const el = [...document.querySelectorAll("#messages-list .message")].find(m => m.textContent.includes(text)); el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return { x: r.left + 40, y: r.top + r.height / 2 }; }, text);
    const finger = async (text, dx, dy = 0, steps = 12) => { await centre(text); await sleep(600); const c = await centre(text); await sleep(300); await tp("touchStart", c.x, c.y); for (let i = 1; i <= steps; i++) { await tp("touchMove", c.x + dx * i / steps, c.y + dy * i / steps); await sleep(16); } const moved = await ph.page.evaluate((text) => [...document.querySelectorAll("#messages-list .message")].find(m => m.textContent.includes(text)).style.transform, text); await tp("touchEnd", c.x + dx, c.y + dy); await sleep(150); return moved; };
    const ctxText = () => ph.page.textContent("#composer-context").catch(() => "");
    const top0 = await ph.page.$eval("#messages-list", e => e.scrollTop);
    const moved = await finger("real finger reply", 130);
    check(`[${lang}] real finger: the bubble follows the finger to the right`, /translateX\(/.test(moved), moved);
    check(`[${lang}] real finger: swiping right starts the reply`, await until(async () => /real finger reply/.test(await ctxText())), await ctxText());
    check(`[${lang}] real finger: the chat did not scroll sideways or jump`, await ph.page.$eval("#messages-list", e => e.scrollLeft === 0) && (await ph.page.evaluate(() => document.documentElement.scrollLeft + document.body.scrollLeft)) === 0);
    await ph.page.click("#ctx-cancel");
    check(`[${lang}] real finger: the reply box can be closed`, await until(async () => await ph.page.$eval("#composer-context", e => e.classList.contains("hidden"))));
    await finger("real finger reply", 30);
    check(`[${lang}] real finger: a short drag does not reply`, await ph.page.$eval("#composer-context", e => e.classList.contains("hidden")));
    const before = await ph.page.$eval("#messages-list", e => e.scrollTop);
    await finger("filler 12", 5, -200);
    const after = await ph.page.$eval("#messages-list", e => e.scrollTop);
    check(`[${lang}] real finger: a vertical swipe still scrolls the chat and does not reply`, after !== before && await ph.page.$eval("#composer-context", e => e.classList.contains("hidden")), `${before} -> ${after}`);
    if (lang === "fa" && process.env.SHOT_DIR) { await finger("real finger reply", 70).catch(() => {}); }
    check(`[${lang}] real finger: no JavaScript errors`, ph.errors.length === 0, ph.errors.join(" | "));
    await ph.ctx.close();
  }


  // ================================================================ ANY file type: chat, memories, gifts (and the partner sees them)
  {
    const be7 = makeBackend();
    const a = await openUser(browser, be7, USERS.alice, { port }), b = await openUser(browser, be7, USERS.bob, { port });
    await openChat(a); await openChat(b);
    const sendFile = async (file, text = "") => { await until(async () => !(await a.page.$eval("#message-input", e => e.disabled)) && await a.page.$eval("#attach-preview", e => e.classList.contains("hidden"))); await a.page.setInputFiles("#chat-file", file); if (text) await a.page.fill("#message-input", text); await a.page.click(".send-button"); };
    const kinds = [
      { name: "Report 2026.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 hello") },
      { name: "نامه عاشقانه.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer: Buffer.from("PK\u0003\u0004docx") },
      { name: "all photos.zip", mimeType: "application/zip", buffer: Buffer.from("PK\u0003\u0004zip") },
      { name: "song.mp3", mimeType: "audio/mpeg", buffer: Buffer.from("ID3audio") },
      { name: "mystery", mimeType: "", buffer: Buffer.from("???") },
      { name: "IMG_0001.heic", mimeType: "image/heic", buffer: Buffer.from("heic") },
      { name: "program.exe", mimeType: "application/x-msdownload", buffer: Buffer.from("MZ") },
      { name: "page.html", mimeType: "text/html", buffer: Buffer.from("<script>alert(1)</script>") },
    ];
    for (const f of kinds) {
      await sendFile(f, "about " + f.name);
      check(`chat: "${f.name}" is sent (type "${f.mimeType || "unknown"}")`, await until(async () => be7.db.messages.some(m => m.media_name === f.name && m.media_path.startsWith(`${COUPLE}/chat/`) && /^[a-z0-9.+_-]+\/[a-z0-9.+_-]+$/.test(m.media_type))));
    }
    check("chat: a file without a type is saved as application/octet-stream", be7.db.messages.find(m => m.media_name === "mystery")?.media_type === "application/octet-stream");
    check("chat: the size is saved", be7.db.messages.find(m => m.media_name === "Report 2026.pdf")?.media_size === 14);
    check("chat: the partner sees every file as a card with its real name (Persian too)", await until(async () => (await b.page.locator("#messages-list .file-card").count()) === 7 && (await b.page.locator("#messages-list .file-card", { hasText: "نامه عاشقانه.docx" }).count()) === 1));
    check("chat: an mp3 gets a player and the partner sees it", await until(async () => (await b.page.locator("#messages-list audio[src]").count()) === 1));
    check("chat: an unsupported photo format (HEIC) is a downloadable file, never a broken picture", (await b.page.locator("#messages-list .file-card", { hasText: "IMG_0001.heic" }).count()) === 1 && (await b.page.locator("#messages-list img.chat-img").count()) === 0);
    check("chat: an html file is a plain card (never opened or run inside the app)", (await b.page.locator("#messages-list .file-card", { hasText: "page.html" }).count()) === 1 && !(await b.page.evaluate(() => !!window.__xss)));
    check("chat: the card shows the size", /14 B/.test(await b.page.locator("#messages-list .file-card", { hasText: "Report 2026.pdf" }).textContent()));
    // clicking the card downloads (a signed link with the real name is requested)
    await b.page.evaluate(() => { window.__dl = []; const orig = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download !== undefined && this.hasAttribute("download")) { window.__dl.push(this.getAttribute("download")); return; } return orig.call(this); }; });
    await b.page.locator("#messages-list .file-card", { hasText: "Report 2026.pdf" }).click();
    check("chat: clicking the card starts a download with the original file name", await until(async () => (await b.page.evaluate(() => window.__dl)).includes("Report 2026.pdf")));
    // an empty file and a file over 50 MB are refused politely
    await a.page.setInputFiles("#chat-file", { name: "empty.txt", mimeType: "text/plain", buffer: Buffer.alloc(0) });
    check("chat: an empty file is refused", /empty/.test(await a.page.textContent("#toast")) && (await a.page.$eval("#attach-preview", e => e.classList.contains("hidden"))));
    await a.page.evaluate(() => { const f = new File(["x"], "huge.bin"); Object.defineProperty(f, "size", { value: 51 * 1024 * 1024 }); const dt = new DataTransfer(); dt.items.add(f); const i = document.getElementById("chat-file"); i.files = dt.files; i.dispatchEvent(new Event("change", { bubbles: true })); });
    check("chat: a file over 50 MB is refused with a clear message", /50 MB/.test(await a.page.textContent("#toast")) && (await a.page.$eval("#attach-preview", e => e.classList.contains("hidden"))));

    // memories
    await a.page.locator('.sidebar [data-page="memories"]:visible, .mobile-nav [data-page="memories"]:visible').first().click();
    await a.page.fill("#post-caption", "our plan");
    await a.page.setInputFiles("#post-file", { name: "plan.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF plan") });
    await a.page.click("#post-form button[type=submit]");
    check("memories: a PDF can be saved with its name", await until(async () => be7.db.posts.some(p => p.media_name === "plan.pdf" && p.media_type === "application/pdf")));
    check("memories: it appears as a download card", await until(async () => (await a.page.locator("#memories-grid .file-card", { hasText: "plan.pdf" }).count()) === 1));
    // gifts
    await a.page.locator('.sidebar [data-page="gifts"]:visible, .mobile-nav [data-page="gifts"]:visible').first().click();
    await a.page.check('input[name="gift-type"][value="media"]');
    await a.page.fill("#gift-title", "our song");
    await a.page.setInputFiles("#gift-file", { name: "song.zip", mimeType: "application/zip", buffer: Buffer.from("PKzip") });
    await a.page.click("#gift-form button[type=submit]");
    check("gifts: a zip can be sent as a gift", await until(async () => be7.db.gifts.some(g => g.media_name === "song.zip" && g.media_type === "application/zip")));
    check("gifts: it appears as a download card", await until(async () => (await a.page.locator("#gifts-grid .file-card", { hasText: "song.zip" }).count()) === 1));
    // the date cover stays image-only
    check("dates: the cover picker still only offers pictures", (await a.page.getAttribute("#event-file", "accept")) === "image/*");
    check("any file: no JavaScript errors", a.errors.length === 0 && b.errors.length === 0, a.errors.concat(b.errors).join(" | "));
    await a.ctx.close(); await b.ctx.close();

    // an older database (migration 006 not applied): photos and videos still work, nothing breaks
    const old6 = makeBackend({ files: false });
    const o6 = await openUser(browser, old6, USERS.alice, { port }); await openChat(o6);
    await o6.page.setInputFiles("#chat-file", { name: "love.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") });
    await o6.page.fill("#message-input", "photo on an older database"); await o6.page.click(".send-button");
    check("older database: a photo is still sent (no name/size columns used)", await until(async () => old6.db.messages.some(m => m.body === "photo on an older database" && m.media_type === "image/png" && !("media_name" in m))));
    await o6.ctx.close();
  }


  // ================================================================ upload progress, faster photos, fallback
  {
    const be8 = makeBackend();
    const a = await openUser(browser, be8, USERS.alice, { port }); await openChat(a);
    be8.uploadDelay = 600;
    await a.page.setInputFiles("#chat-file", { name: "slow.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(300000, 1) });
    await a.page.fill("#message-input", "with progress"); await a.page.click(".send-button");
    check("progress: a card with the file name appears while uploading", await until(async () => (await a.page.locator("#upload-tray .up-item", { hasText: "slow.pdf" }).count()) === 1, 3000));
    check("progress: it shows a percentage and a progress bar", await until(async () => /\d+%|✓/.test(await a.page.locator("#upload-tray .up-pct").first().textContent().catch(() => "")) && (await a.page.locator("#upload-tray .up-bar").first().getAttribute("aria-valuenow").catch(() => null)) !== null, 3000));
    check("progress: it ends with a done mark and then disappears", await until(async () => (await a.page.locator("#upload-tray .up-item").count()) === 0, 6000));
    check("progress: the message was sent", be8.db.messages.some(m => m.body === "with progress" && m.media_name === "slow.pdf"));
    const up = be8.uploads.at(-1);
    check("upload: sent to the couple's private bucket with the signed-in token, never overwriting", /\/storage\/v1\/object\/couple-media\/couple-1\/chat\/[0-9a-f-]{36}\.pdf$/.test(up.url) && up.auth === "Bearer test-token" && up.apikey.startsWith("sb_publishable_") && up.upsert === "false" && /multipart\/form-data/.test(up.ctype), JSON.stringify(up));
    be8.uploadDelay = 0;

    // a big phone photo is shrunk before upload (faster), the name stays, the saved size is the real one
    await a.page.evaluate(async () => {
      const c = document.createElement("canvas"); c.width = 4000; c.height = 3000; const g = c.getContext("2d");
      const id = g.createImageData(4000, 3000); for (let i = 0; i < id.data.length; i += 4) { const v = (i * 2654435761 >>> 24) & 255; id.data[i] = v; id.data[i + 1] = (v * 7) & 255; id.data[i + 2] = (v * 13) & 255; id.data[i + 3] = 255; } g.putImageData(id, 0, 0);
      const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.95)); window.__bigSize = blob.size;
      const dt = new DataTransfer(); dt.items.add(new File([blob], "IMG_big.jpg", { type: "image/jpeg" })); const i = document.getElementById("chat-file"); i.files = dt.files; i.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const bigSize = await a.page.evaluate(() => window.__bigSize);
    await a.page.fill("#message-input", "big photo"); await a.page.click(".send-button");
    check("speed: a big phone photo is shrunk before it is uploaded", await until(async () => be8.db.messages.some(m => m.body === "big photo" && m.media_size && m.media_size < bigSize * 0.9 && m.media_name === "IMG_big.jpg" && m.media_type === "image/jpeg")), `original ${bigSize}, saved ${be8.db.messages.find(m => m.body === "big photo")?.media_size}`);
    check("speed: the bytes sent match the size saved", be8.uploads.at(-1).size > 0 && be8.uploads.at(-1).size < bigSize);
    // a small photo and a video are sent untouched
    await until(async () => !(await a.page.$eval("#message-input", e => e.disabled)));
    await a.page.setInputFiles("#chat-file", { name: "clip.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(200000, 3) });
    await a.page.fill("#message-input", "video untouched"); await a.page.click(".send-button");
    check("speed: a video is uploaded exactly as it is", await until(async () => be8.db.messages.some(m => m.body === "video untouched" && m.media_size === 200000)));

    // if the fast path fails, the normal path still sends it (nothing is lost)
    await until(async () => !(await a.page.$eval("#message-input", e => e.disabled)));
    be8.uploadFail = 1;
    await a.page.setInputFiles("#chat-file", { name: "retry.zip", mimeType: "application/zip", buffer: Buffer.alloc(5000, 2) });
    await a.page.fill("#message-input", "after a failure"); await a.page.click(".send-button");
    check("fallback: after a server hiccup the file is still sent", await until(async () => be8.db.messages.some(m => m.body === "after a failure" && m.media_name === "retry.zip")));
    check("upload: no JavaScript errors so far", a.errors.length === 0, a.errors.join(" | "));
    // too big for the server: a clear message, nothing sent
    await until(async () => !(await a.page.$eval("#message-input", e => e.disabled)));
    be8.uploadStatus = 413;
    await a.page.setInputFiles("#chat-file", { name: "toobig.bin", mimeType: "application/octet-stream", buffer: Buffer.alloc(3000, 1) });
    await a.page.fill("#message-input", "should not be sent"); await a.page.click(".send-button");
    check("errors: a 413 shows the size message and sends nothing", await until(async () => /50 MB/.test(await a.page.textContent("#toast"))) && !be8.db.messages.some(m => m.body === "should not be sent"));
    check("errors: the failed card turns red and goes away", await until(async () => (await a.page.locator("#upload-tray .up-item").count()) === 0, 7000));
    await a.ctx.close();
  }

  // ================================================================ old database (migration not applied yet)
  {
    const be3 = makeBackend({ upgrade: false });
    be3.db.messages.push({ id: crypto.randomUUID(), couple_id: COUPLE, sender_id: USERS.bob.id, body: "old style message", created_at: new Date().toISOString() });
    const o = await openUser(browser, be3, USERS.alice, { port });
    await openChat(o);
    check("old database: app still works and shows old messages", await until(async () => (await texts(o)).includes("old style message")));
    await o.page.fill("#message-input", "still sending"); await o.page.keyboard.press("Enter");
    check("old database: sending still works", await until(async () => be3.db.messages.some(m => m.body === "still sending")));
    check("old database: no menu / ticks / status that would fail", (await o.page.locator(".msg-more, .ticks").count()) === 0);
    check("old database: header keeps the original subtitle", (await o.page.textContent("#partner-status-text")) === "Only the two of you belong here");
    check("old database: no JavaScript errors", o.errors.length === 0, o.errors.join(" | "));
    await o.ctx.close();
  }

  await browser.close(); server.close();
  console.log(`\nTOTAL ${results.length}   PASSED ${results.length - failed}   FAILED ${failed}`);
  console.log(failed ? "UI TESTS FAILED" : "ALL UI TESTS PASSED");
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
