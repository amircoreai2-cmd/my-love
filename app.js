import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.95.0/+esm";
import { ZipWriter, extensionFor, stamp, readableChat, mediaKind, cleanType, prettySize, fileIcon } from "./export.js";
import { t, getLang, setLang, applyStatic, nf, dateLabel, timeLabel, weekdayLabel, lastSeenLabel } from "./i18n.js";

/*
  Add your Supabase Project URL and Publishable key below.
  Never put a service_role / secret key in this file.
*/
const SUPABASE_URL = "https://iqfscixtipjtqzayfyhw.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_Usqxiy0rngKiHMF6G-kqvw_BHlyCw-6";
const BUCKET = "couple-media";
console.log("MY LOVE APP VERSION: 124");
console.log("SUPABASE CONFIGURED:", configured());

const LAST_SEEN_EVERY_MS = 60_000;   // at most one last-seen write per minute
const STATUS_REFRESH_MS = 30_000;    // keeps "5 minutes ago" fresh without any network call

const $ = (id) => document.getElementById(id);
const appState = {
  supabase: null, user: null, profile: null, coupleId: null, partner: null,
  channel: null, chatChannel: null, presenceChannel: null,
  authMode: "signin", signedUrls: new Map(),
  loaded: false, loadingFor: null, accessToken: null, page: "home",
  upgrade: false,                       // true when migration 001 exists on the database
  chat2: false,                         // true when migration 002 exists (photos in chat + reactions)
  messages: [], myReads: new Set(), partnerReads: new Set(), pendingReads: new Set(),
  reactions: new Map(), hasMore: false, attach: null, attachUrl: null,
  partnerTyping: false, typingSentAt: 0, unseenBelow: 0, unreadCount: 0,
  composer: null,                       // { mode: "reply" | "edit", id }
  partnerOnline: false, partnerLastSeen: null,
  lastSeenSentAt: 0, activityDirty: true, timers: []
};

const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const toast = (message) => { const el = $("toast"); el.textContent = message; el.classList.add("show"); setTimeout(() => el.classList.remove("show"), 2800); };
const show = (id) => $(id).classList.remove("hidden");
const hide = (id) => $(id).classList.add("hidden");
function configured() { return !SUPABASE_URL.startsWith("PASTE_") && !SUPABASE_PUBLISHABLE_KEY.startsWith("PASTE_"); }
function setAuthMessage(message, isError = false) { const el = $("auth-message"); el.textContent = message; el.classList.remove("hidden"); el.style.background = isError ? "#fae9e8" : "#edf4ea"; el.style.color = isError ? "#9a4f4f" : "#55734e"; }
const chatActive = () => $("page-chat").classList.contains("active");
const me = () => appState.user?.id;

/* ------------------------------------------------------------------ pages */
function setPage(page) {
  appState.page = page;
  document.querySelectorAll(".page").forEach(x => x.classList.toggle("active", x.id === `page-${page}`));
  document.querySelectorAll("[data-page]").forEach(x => x.classList.toggle("active", x.dataset.page === page));
  $("top-eyebrow").textContent = t(`page.${page}.eyebrow`);
  $("page-title").textContent = t(`page.${page}.title`);
  closeMenu();
  if (page === "settings") fillSettings();
  if (NEWS_SRC[page]) markSeen(page);
  if (page === "chat") loadMessages();
  if (page === "memories") loadPosts();
  if (page === "dates") loadEvents();
  if (page === "gifts") loadGifts();
}
function friendlyError(error) {
  console.error(error);
  const msg = error?.message || "";
  if (/failed to fetch|networkerror|load failed|^network$/i.test(msg)) return t("err.network");
  if (error?.status === 413 || /maximum allowed size|payload too large/i.test(msg)) return t("upload.tooBig");
  return msg || t("err.generic");
}

/* ------------------------------------------------------------------- boot */
async function boot() {
  if (!configured()) { show("auth-view"); $("auth-message").textContent = t("auth.needSetup"); show("auth-message"); return; }
  appState.supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
  const { data: { session } } = await appState.supabase.auth.getSession();
  appState.accessToken = session?.access_token || null;
  // The app was closed / left earlier and locks itself: nothing is loaded until the password is typed again.
  if (session?.user && lockEnabled() && lsGet("mylove.locked") === "1") appState.locked = true;
  appState.supabase.auth.onAuthStateChange((_event, session) => {
    appState.accessToken = session?.access_token || null;
    if (session?.user) {
      appState.user = session.user;
      if (appState.locked) return;
      if (_event === "USER_UPDATED") { if ($("set-email")) $("set-email").textContent = session.user.email || ""; rememberUser(); }
      // Supabase also fires this event on tab refocus / token refresh: do not reload an already loaded space.
      setTimeout(() => loadAccount(), 0);
    } else {
      teardown();
      appState.user = null; appState.locked = false; lsSet("mylove.locked", null);
      const last = rememberedUser();
      if (last?.email) showWelcome({ email: last.email, name: last.name || "", locked: false });
      else { appState.authMode = "signin"; appState.welcome = null; renderAuthMode(); show("auth-view"); }
      hide("main-view"); hide("setup-view");
    }
  });
  if (session?.user) {
    appState.user = session.user;
    if (appState.locked) { const last = rememberedUser(); showWelcome({ email: session.user.email, name: last?.email === session.user.email ? last.name || "" : "", locked: true }); }
    else await loadAccount();
  }
  $("today-label").textContent = weekdayLabel(new Date());
}

async function loadAccount(force = false) {
  if (!appState.user) return;
  if (!force && appState.loaded && appState.loadingFor === appState.user.id) return;   // already showing this user's space
  if (!force && appState.loading) return appState.loading;                              // a load is already running
  appState.loading = doLoadAccount().finally(() => { appState.loading = null; });
  return appState.loading;
}

async function doLoadAccount() {
  hide("auth-view"); hide("main-view"); hide("setup-view");
  const { data: rows, error } = await fetchMembers();
  if (error) { setAuthMessage(friendlyError(error), true); show("auth-view"); return; }
  const mine = (rows || []).find(m => m.user_id === appState.user.id);
  if (!mine) { show("setup-view"); return; }
  appState.coupleId = mine.couple_id; appState.profile = mine;
  appState.partner = (rows || []).find(m => m.user_id !== appState.user.id) || null;
  appState.profile.display_name = mine.display_name || appState.user.email?.split("@")[0] || t("me.default");
  // the three feature checks are independent: ask them together (one round trip instead of three)
  const [upgrade, chat2, items, files] = await Promise.all([detectUpgrade(), detectChat2(), detectItems(), detectFiles()]);
  appState.upgrade = upgrade; appState.chat2 = upgrade && chat2; appState.items = items; appState.files = files;
  $("attach-btn").classList.toggle("hidden", !appState.chat2);
  paintProfile(); loadHero();
  hide("auth-view"); hide("setup-view"); show("main-view"); setPage("home"); subscribeRealtime();
  appState.loaded = true; appState.loadingFor = appState.user.id;
  appState.timers.push(setInterval(() => { $("today-label").textContent = weekdayLabel(new Date()); }, 60000));
  $("today-label").textContent = weekdayLabel(new Date());
  startChatServices();
  loadNews();
  await loadHome();
}

// Is migration 001 present? (If not, the app behaves exactly like before and hides the new chat tools.)
async function detectUpgrade() {
  const { error } = await appState.supabase.from("message_reads").select("message_id").limit(1);
  if (error) console.info("Chat upgrade (migration 001) not detected on this database:", error.message);
  return !error;
}

async function detectChat2() {
  const { error } = await appState.supabase.from("message_reactions").select("message_id").limit(1);
  if (error) console.info("Chat media + reactions (migration 002) not detected on this database:", error.message);
  return !error;
}

// migration 006: any file type (name and size travel with the file)
async function detectFiles() { const { error } = await appState.supabase.from("messages").select("media_name").limit(1); return !error; }
async function detectItems() {
  const { error } = await appState.supabase.from("posts").select("deleted_at").limit(1);
  if (error) console.info("Edit/delete of memories, gifts and dates (migration 005) not detected:", error.message);
  return !error;
}

function teardown() {
  appState.timers.forEach(clearInterval); appState.timers = [];
  for (const key of ["channel", "chatChannel", "presenceChannel"]) {
    if (appState[key]) { try { appState.supabase?.removeChannel(appState[key]); } catch { /* already closed */ } appState[key] = null; }
  }
  Object.assign(appState, { loaded: false, loadingFor: null, loading: null, partner: null, messages: [], myReads: new Set(), partnerReads: new Set(), pendingReads: new Set(), composer: null, partnerOnline: false, partnerLastSeen: null, upgrade: false, chat2: false, reactions: new Map(), hasMore: false, attach: null, partnerTyping: false, typingSentAt: 0, unseenBelow: 0, unreadCount: 0, heroPath: null, profile: null, news: null });
}


/* ------------------------------------------- profile: names, photos, home picture, account */
const initialOf = (name) => ([...String(name || "?").trim()][0] || "?").toUpperCase();
const memberOf = (uid) => uid === me() ? appState.profile : (appState.partner?.user_id === uid ? appState.partner : null);

async function fetchMembers() {
  const sb = appState.supabase;
  if (appState.profileExt !== false) {
    const r = await sb.from("couple_members").select("user_id,couple_id,display_name,avatar_path");
    if (!r.error) { appState.profileExt = true; return r; }
    if (!/avatar_path/i.test(r.error.message || "")) return r;
    appState.profileExt = false;                         // migration 004 not applied yet: old behaviour
  }
  return sb.from("couple_members").select("user_id,couple_id,display_name");
}

function paintAvatar(el, member, fallback = "?") {
  if (!el) return;
  const path = member?.avatar_path || "";
  el.dataset.avatarPath = path;
  const letter = () => { el.style.backgroundImage = ""; el.classList.remove("has-photo"); el.textContent = initialOf(member?.display_name || fallback); };
  if (!path) { letter(); return; }
  const apply = (url) => { if (!url || el.dataset.avatarPath !== path) return; el.style.backgroundImage = `url("${url.replace(/"/g, "%22")}")`; el.classList.add("has-photo"); el.textContent = ""; };
  const hit = cachedUrl(path);
  if (hit) apply(hit); else { letter(); signedUrl(path).then(apply); }
}
function paintMessageAvatars() {
  document.querySelectorAll("#messages-list [data-avatar-user]").forEach(el => paintAvatar(el, memberOf(el.dataset.avatarUser)));
}
function paintProfile() {
  const name = appState.profile?.display_name || t("me.default");
  rememberUser();
  $("side-name").textContent = name; $("top-name").textContent = name;
  paintAvatar($("side-avatar"), appState.profile, name); paintAvatar($("top-avatar"), appState.profile, name); paintAvatar($("set-avatar"), appState.profile, name);
  if (appState.partner) paintAvatar($("chat-avatar"), appState.partner); else { const c = $("chat-avatar"); c.classList.remove("has-photo"); c.style.backgroundImage = ""; c.textContent = "♥"; }
  paintMessageAvatars();
}
function fillSettings() {
  $("set-name").value = appState.profile?.display_name || "";
  $("set-email").textContent = appState.user?.email || "";
  $("lock-toggle").checked = lockEnabled();
  paintProfile(); paintHero();
  const ext = appState.profileExt !== false;
  ["avatar-pick", "avatar-remove", "hero-pick", "hero-reset"].forEach(id => $(id).disabled = !ext);
}

async function loadHero() {
  const { data, error } = await appState.supabase.from("couples").select("hero_path").eq("id", appState.coupleId).maybeSingle();
  appState.heroPath = error ? null : (data?.hero_path || null);
  paintHero();
}
function paintHero() {
  const targets = [document.querySelector(".hero-card"), $("hero-preview")].filter(Boolean);
  const path = appState.heroPath;
  const set = (url) => targets.forEach(el => url ? el.style.setProperty("--hero-img", `url("${url.replace(/"/g, "%22")}")`) : el.style.removeProperty("--hero-img"));
  if (!path) { set(null); return; }
  const hit = cachedUrl(path);
  if (hit) set(hit); else signedUrl(path).then(url => { if (appState.heroPath === path) set(url); });
}

/* the other person may have changed their name/photo or the home picture: pick it up quietly */
async function refreshProfiles() {
  if (!appState.loaded || !appState.supabase) return;
  const { data } = await fetchMembers(); if (!data) return;
  const mine = data.find(m => m.user_id === me()), partner = data.find(m => m.user_id !== me());
  const sig = (a, b) => JSON.stringify([a?.display_name, a?.avatar_path, b?.display_name, b?.avatar_path]);
  const changed = sig(mine, partner) !== sig(appState.profile, appState.partner);
  if (mine) appState.profile = mine; if (partner) appState.partner = partner;
  if (changed) { paintProfile(); renderPartnerStatus(); if (chatActive()) renderMessages(); }
  const before = appState.heroPath; await loadHero();
  if (before !== appState.heroPath && appState.page === "settings") fillSettings();
}

/* any picture -> a small JPEG (square crop for faces, wide for the home picture) */
async function toJpeg(file, { square, maxW, maxH }) {
  let bmp;
  try { bmp = await createImageBitmap(file); }
  catch {
    bmp = await new Promise((ok, no) => { const url = URL.createObjectURL(file), img = new Image(); img.onload = () => { URL.revokeObjectURL(url); ok(img); }; img.onerror = () => { URL.revokeObjectURL(url); no(new Error("decode")); }; img.src = url; });
  }
  const w = bmp.width || bmp.naturalWidth, h = bmp.height || bmp.naturalHeight;
  if (!w || !h) throw new Error("decode");
  let sx = 0, sy = 0, sw = w, sh = h, dw, dh;
  if (square) { const side = Math.min(w, h); sx = (w - side) / 2; sy = (h - side) / 2; sw = sh = side; dw = dh = Math.min(side, maxW); }
  else { const k = Math.min(1, maxW / w, maxH / h); dw = Math.round(w * k); dh = Math.round(h * k); }
  const canvas = document.createElement("canvas"); canvas.width = dw; canvas.height = dh;
  const ctx = canvas.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, dw, dh);
  ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, dw, dh);
  if (bmp.close) bmp.close();
  return new Promise((ok, no) => canvas.toBlob(b => b ? ok(b) : no(new Error("encode")), "image/jpeg", 0.88));
}
async function uploadBlob(blob, folder, name) {
  const path = `${appState.coupleId}/${folder}/${name}.jpg`;
  await putObject(path, blob, "image/jpeg", name + ".jpg");
  return path;
}
function say(id, text, ok = true) { const el = $(id); el.textContent = text; el.className = `set-msg ${text ? (ok ? "ok" : "bad") : ""}`; }
const needUpdate = (error) => /permission denied|row-level|avatar_path|hero_path|0 rows|PGRST116/i.test(error?.message || "") || error?.code === "42501";

async function saveProfileColumns(patch) {
  const { data, error } = await appState.supabase.from("couple_members").update(patch).eq("user_id", me()).select("user_id,couple_id,display_name,avatar_path");
  if (error) throw error;
  if (!data?.length) throw new Error("permission denied");
  appState.profile = data[0];
  paintProfile();
}

async function onAvatarFile(file) {
  if (!file) return;
  say("profile-msg", t("set.saving"));
  try {
    const blob = await toJpeg(file, { square: true, maxW: 512 }).catch(() => { throw Object.assign(new Error("img"), { img: true }); });
    const path = await uploadBlob(blob, "avatars", `${me()}-${Date.now()}`);
    await saveProfileColumns({ avatar_path: path });
    say("profile-msg", t("set.avatarSaved"));
  } catch (e) { say("profile-msg", e.img ? t("set.imgError") : needUpdate(e) ? t("set.needUpdate") : friendlyError(e), false); }
  $("avatar-file").value = "";
}
async function onAvatarRemove() {
  try { await saveProfileColumns({ avatar_path: null }); say("profile-msg", t("set.avatarRemoved")); }
  catch (e) { say("profile-msg", needUpdate(e) ? t("set.needUpdate") : friendlyError(e), false); }
}
async function onNameSave(event) {
  event.preventDefault();
  const name = $("set-name").value.trim();
  if (!name || [...name].length > 40) { say("profile-msg", t("set.nameBad"), false); return; }
  say("profile-msg", t("set.saving"));
  try { await saveProfileColumns({ display_name: name }); renderPartnerStatus(); if (chatActive()) renderMessages(); say("profile-msg", t("set.nameSaved")); }
  catch (e) { say("profile-msg", needUpdate(e) ? t("set.needUpdate") : friendlyError(e), false); }
}

async function setHero(path) {
  const { data, error } = await appState.supabase.from("couples").update({ hero_path: path }).eq("id", appState.coupleId).select("hero_path");
  if (error) throw error;
  if (!data?.length) throw new Error("permission denied");
  appState.heroPath = data[0].hero_path || null; paintHero();
}
async function onHeroFile(file) {
  if (!file) return;
  say("hero-msg", t("set.saving"));
  try {
    const blob = await toJpeg(file, { square: false, maxW: 1600, maxH: 1200 }).catch(() => { throw Object.assign(new Error("img"), { img: true }); });
    const path = await uploadBlob(blob, "hero", String(Date.now()));
    await setHero(path); say("hero-msg", t("set.homeSaved"));
  } catch (e) { say("hero-msg", e.img ? t("set.imgError") : needUpdate(e) ? t("set.needUpdate") : friendlyError(e), false); }
  $("hero-file").value = "";
}
async function onHeroReset() {
  try { await setHero(null); say("hero-msg", t("set.homeResetDone")); }
  catch (e) { say("hero-msg", needUpdate(e) ? t("set.needUpdate") : friendlyError(e), false); }
}

/* the account itself: the password is checked again, then Supabase Auth really changes it */
async function confirmPassword(password) {
  const { error } = await appState.supabase.auth.signInWithPassword({ email: appState.user.email, password });
  return !error;
}
async function onEmailChange(event) {
  event.preventDefault();
  const email = $("new-email").value.trim(), pass = $("email-pass").value;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { say("email-msg", t("set.emailBad"), false); return; }
  if (email.toLowerCase() === (appState.user.email || "").toLowerCase()) { say("email-msg", t("set.emailSame"), false); return; }
  if (!pass) { say("email-msg", t("set.needPass"), false); return; }
  say("email-msg", t("set.saving"));
  if (!(await confirmPassword(pass))) { say("email-msg", t("set.wrongPass"), false); return; }
  const { error } = await appState.supabase.auth.updateUser({ email }, { emailRedirectTo: location.href.split("#")[0] });
  if (error) { say("email-msg", friendlyError(error), false); return; }
  $("new-email").value = ""; $("email-pass").value = "";
  say("email-msg", t("set.emailSent", { email }));
}
async function onPasswordChange(event) {
  event.preventDefault();
  const cur = $("pass-cur").value, n1 = $("pass-new").value, n2 = $("pass-new2").value;
  if (!cur) { say("pass-msg", t("set.needPass"), false); return; }
  if (n1.length < 8) { say("pass-msg", t("set.passShort"), false); return; }
  if (n1 !== n2) { say("pass-msg", t("set.passMismatch"), false); return; }
  if (n1 === cur) { say("pass-msg", t("set.passSame"), false); return; }
  say("pass-msg", t("set.saving"));
  if (!(await confirmPassword(cur))) { say("pass-msg", t("set.wrongPass"), false); return; }
  const { error } = await appState.supabase.auth.updateUser({ password: n1 });
  if (error) { say("pass-msg", friendlyError(error), false); return; }
  ["pass-cur", "pass-new", "pass-new2"].forEach(id => $(id).value = "");
  say("pass-msg", t("set.passDone"));
}

/* ------------------------------------------- news: badges on the menu, toasts, summary on Home */
const NEWS_SRC = {
  memories: { table: "posts", who: "author_id", cols: "id,caption,created_at" },
  dates: { table: "special_dates", who: "created_by", cols: "id,title,created_at" },
  gifts: { table: "gifts", who: "sender_id", cols: "id,title,created_at" }
};
const NEWS_SECTIONS = ["chat", "memories", "dates", "gifts"];
const NEWS_LABEL = { chat: "news.msg", memories: "news.mem", dates: "news.date", gifts: "news.gift" };
const NEWS_ICON = { chat: "♡", memories: "▧", dates: "◷", gifts: "✧" };
const seenKey = () => `mylove.seen.${me()}`;
function readSeen() { try { return JSON.parse(localStorage.getItem(seenKey()) || "{}"); } catch { return {}; } }
function writeSeen(o) { try { localStorage.setItem(seenKey(), JSON.stringify(o)); } catch { /* private mode */ } }
function seenAt(section) { const o = readSeen(); if (!o[section]) { o[section] = new Date().toISOString(); writeSeen(o); } return o[section]; }
function markSeen(section) {
  if (!me()) return;
  const o = readSeen(); o[section] = new Date().toISOString(); writeSeen(o);
  if (appState.news?.[section]?.n) { appState.news[section] = section === "chat" ? { n: 0, last: null } : { n: 0, items: [] }; renderNews(); }
}
function ensureBadges() {
  for (const s of NEWS_SECTIONS) document.querySelectorAll(`[data-page="${s}"]`).forEach(b => {
    if (b.querySelector(".nav-badge")) return;
    const i = document.createElement("i"); i.className = "nav-badge hidden"; i.dataset.badge = s; i.setAttribute("aria-hidden", "true"); b.appendChild(i);
  });
}
async function loadNews() {
  const pid = appState.partner?.user_id;
  if (!pid || !appState.loaded) return;
  const sb = appState.supabase, news = { chat: { n: 0, last: null } };
  await Promise.all([
    ...Object.entries(NEWS_SRC).map(async ([section, c]) => {
      const { data, error } = await sb.from(c.table).select("*").eq(c.who, pid).gt("created_at", seenAt(section)).order("created_at", { ascending: false }).limit(10);
      const items = error ? [] : (data || []).filter(r => !r.deleted_at); news[section] = { n: items.length, items };
    }),
    (async () => {
      const { data, error } = await sb.from("messages").select("*").eq("sender_id", pid).gt("created_at", seenAt("chat")).order("created_at", { ascending: false }).limit(100);
      let rows = error ? [] : (data || []).filter(m => !m.deleted_at);
      if (rows.length && appState.upgrade) {
        const { data: rd } = await sb.from("message_reads").select("message_id").eq("reader_id", me()).in("message_id", rows.map(m => m.id));
        const read = new Set((rd || []).map(r => r.message_id)); rows = rows.filter(m => !read.has(m.id));
      }
      news.chat = { n: rows.length, last: rows[0] || null };
    })()
  ]);
  if (!appState.loaded) return;
  appState.news = news; renderNews();
}
function bumpChatNews(row) {
  const c = appState.news?.chat || { n: 0, last: null };
  appState.news = { ...(appState.news || {}), chat: { n: c.n + 1, last: row } };
  renderNews();
  toast(t("toast.msg", { name: appState.partner?.display_name || "", text: snippet(row, 60) }));
}
function onNewsEvent(section, payload) {
  const row = payload.new, c = NEWS_SRC[section];
  if (payload.eventType !== "INSERT" || !row || row[c.who] === me()) return;
  if (appState.page === section && document.visibilityState === "visible") { markSeen(section); return; }
  const name = appState.partner?.display_name || "";
  toast(section === "gifts" ? t("toast.gift", { name, title: row.title }) : section === "memories" ? t("toast.memory", { name }) : t("toast.date", { name, title: row.title }));
  loadNews();
}
function newsPlural(section, n) { return n === 1 ? t(`${NEWS_LABEL[section]}1`) : t(`${NEWS_LABEL[section]}N`, { n: nf(n) }); }
function renderNews() {
  ensureBadges();
  document.querySelectorAll(".nav-badge").forEach(el => {
    const n = appState.news?.[el.dataset.badge]?.n || 0;
    el.textContent = n > 99 ? "99+" : nf(n); el.classList.toggle("hidden", !n);
  });
  const rows = [], name = appState.partner?.display_name || "";
  for (const s of NEWS_SECTIONS) {
    const d = appState.news?.[s]; if (!d?.n) continue;
    const first = s === "chat" ? d.last : d.items?.[0];
    const sub = !first ? "" : s === "chat" ? snippet(first, 70) : s === "memories" ? (first.caption || "").replace(/\s+/g, " ").trim().slice(0, 70) : (first.title || "");
    rows.push(`<button type="button" class="news-row" data-go="${s}"><span class="news-ico" aria-hidden="true">${NEWS_ICON[s]}</span><span class="news-text"><b>${escapeHtml(newsPlural(s, d.n))}</b><small>${escapeHtml(t("news.from", { name }))}${sub ? ` · <bdi>${escapeHtml(sub)}</bdi>` : ""}</small></span><i class="news-n">${nf(d.n)}</i></button>`);
  }
  $("news-list").innerHTML = rows.join("");
  $("news-card").classList.toggle("hidden", !rows.length);
}

/* ---------------------------------------- app lock, and the password-only "welcome back" page */
const LOCK_AFTER_MS = 30000;
const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ } };
const lockEnabled = () => lsGet("mylove.lock") !== "0";
function rememberedUser() { try { return JSON.parse(lsGet("mylove.last") || "null"); } catch { return null; } }
function rememberUser() { if (appState.user?.email) lsSet("mylove.last", JSON.stringify({ email: appState.user.email, name: appState.profile?.display_name || rememberedUser()?.name || "" })); }
function showWelcome({ email, name, locked }) {
  appState.welcome = { email, name, locked }; appState.authMode = "welcome";
  $("auth-email").value = email; $("auth-password").value = ""; $("auth-message").classList.add("hidden");
  show("auth-view"); hide("main-view"); hide("setup-view");
  renderAuthMode();
  setTimeout(() => $("auth-password").focus(), 60);
}
function lockApp() {
  if (!appState.loaded || appState.locked || !appState.user) return;
  const name = appState.profile?.display_name || "", email = appState.user.email;
  appState.locked = true; lsSet("mylove.locked", "1");
  teardown();
  $("messages-list").innerHTML = ""; closeMenu(); closeLightbox();
  showWelcome({ email, name, locked: true });
}
const doSignOut = () => { lsSet("mylove.locked", null); return appState.supabase.auth.signOut(); };
async function unlockOrSignIn(email, password) {
  const { error } = await appState.supabase.auth.signInWithPassword({ email, password });
  if (error) throw (/invalid login/i.test(error.message || "") ? new Error(t("auth.wrongPass")) : error);
  if (appState.locked) { appState.locked = false; lsSet("mylove.locked", null); appState.authMode = "signin"; appState.welcome = null; await loadAccount(true); }
}
function bindLock() {
  const left = () => { appState.leftAt = Date.now(); };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") { left(); return; }
    const away = appState.leftAt ? Date.now() - appState.leftAt : 0; appState.leftAt = null;
    if (lockEnabled() && appState.loaded && away >= LOCK_AFTER_MS && Date.now() > (appState.noLockUntil || 0)) lockApp();
    else if (appState.loaded) { if (chatActive()) markSeen("chat"); }
  });
  window.addEventListener("pagehide", () => { if (lockEnabled() && appState.loaded && Date.now() > (appState.noLockUntil || 0)) lsSet("mylove.locked", "1"); });
  window.addEventListener("pageshow", (e) => { if (e.persisted && lockEnabled() && lsGet("mylove.locked") === "1" && appState.loaded) lockApp(); });
  // choosing a photo can send the page to the background: that must not lock the app
  document.addEventListener("click", (e) => { if (e.target.closest('input[type="file"], #attach-btn, #avatar-pick, #set-avatar, #hero-pick, label')) appState.noLockUntil = Date.now() + 180000; }, true);
  $("lock-toggle").addEventListener("change", e => lsSet("mylove.lock", e.target.checked ? "1" : "0"));
  $("lock-now").addEventListener("click", lockApp);
  $("set-signout").addEventListener("click", doSignOut);
  $("auth-other-email").addEventListener("click", () => { appState.authMode = "signin"; appState.welcome = null; $("auth-email").value = ""; $("auth-password").value = ""; renderAuthMode(); $("auth-email").focus(); });
  $("auth-lock-signout").addEventListener("click", doSignOut);
  $("news-list").addEventListener("click", e => { const b = e.target.closest("[data-go]"); if (b) setPage(b.dataset.go); });
  $("news-clear").addEventListener("click", () => NEWS_SECTIONS.forEach(markSeen));
}

/* ---------------------------- edit / delete memories, gifts and special dates (only your own) */
const ITEM = {
  memories: { table: "posts", owner: "author_id", title: "item.editMem", fields: [{ k: "caption", label: "item.f.caption", type: "textarea", max: 3000 }] },
  gifts: { table: "gifts", owner: "sender_id", title: "item.editGift", fields: [{ k: "title", label: "item.f.title", type: "text", max: 90, req: "item.needTitle" }, { k: "message", label: "item.f.message", type: "textarea", max: 3000 }] },
  dates: { table: "special_dates", owner: "created_by", title: "item.editDate", fields: [{ k: "title", label: "item.f.title", type: "text", max: 90, req: "item.needTitle" }, { k: "event_date", label: "item.f.date", type: "date", req: "item.needDate" }, { k: "note", label: "item.f.note", type: "text", max: 1000 }] }
};
const itemRows = { memories: {}, gifts: {}, dates: {} };
const rememberItem = (kind, row) => { itemRows[kind][row.id] = row; };
function itemActions(kind, row) {
  if (!appState.items || row[ITEM[kind].owner] !== me()) return "";
  return `<div class="item-actions"><button type="button" class="item-btn" data-item-edit="${kind}:${row.id}">${t("item.edit")}</button><button type="button" class="item-btn danger" data-item-del="${kind}:${row.id}">${t("item.delete")}</button></div>`;
}
let itemTarget = null;
function openItemEdit(kind, id) {
  const row = itemRows[kind]?.[id]; if (!row) return;
  itemTarget = { kind, id };
  $("item-modal-title").textContent = t(ITEM[kind].title);
  $("item-fields").innerHTML = ITEM[kind].fields.map(f => {
    const val = escapeHtml(row[f.k] ?? "");
    const ctl = f.type === "textarea" ? `<textarea id="item-f-${f.k}" rows="4" maxlength="${f.max}" dir="auto">${val}</textarea>` : `<input id="item-f-${f.k}" type="${f.type}" ${f.max ? `maxlength="${f.max}"` : ""} value="${val}" dir="auto">`;
    return `<label><bdi>${t(f.label)}</bdi>${ctl}</label>`;
  }).join("");
  show("item-modal"); setTimeout(() => $("item-fields").querySelector("input,textarea")?.focus(), 30);
}
const closeItemModal = () => { itemTarget = null; hide("item-modal"); hide("item-delete-modal"); };
async function refreshItems(kind) {
  if (kind === "memories") { await loadPosts(); await loadPosts("home-memories", 3); }
  else if (kind === "dates") { await loadEvents(); await loadEvents("home-countdowns"); }
  else await loadGifts();
}
async function saveItem(e) {
  e.preventDefault();
  if (!itemTarget) return;
  const { kind, id } = itemTarget, cfg = ITEM[kind], patch = {};
  for (const f of cfg.fields) {
    const v = $(`item-f-${f.k}`).value.trim();
    if (f.req && !v) { toast(t(f.req)); return; }
    patch[f.k] = v;
  }
  const btn = $("item-save"); btn.disabled = true;
  try {
    const { error } = await appState.supabase.from(cfg.table).update(patch).eq("id", id).select().single();
    if (error) throw error;
    closeItemModal(); toast(t("item.saved")); await refreshItems(kind);
  } catch (err) { toast(friendlyError(err)); } finally { btn.disabled = false; }
}
function askItemDelete(kind, id) { itemTarget = { kind, id }; show("item-delete-modal"); $("item-del-cancel").focus(); }
async function doItemDelete() {
  const tg = itemTarget; if (!tg) return;
  const btn = $("item-del-ok"); btn.disabled = true;
  try {
    const { error } = await appState.supabase.from(ITEM[tg.kind].table).update({ deleted_at: new Date().toISOString() }).eq("id", tg.id).select().single();
    if (error) throw error;
    closeItemModal(); toast(t("item.deleted")); await refreshItems(tg.kind);
  } catch (err) { toast(friendlyError(err)); } finally { btn.disabled = false; }
}
function bindItems() {
  document.addEventListener("click", (e) => {
    const ed = e.target.closest("[data-item-edit]"), del = e.target.closest("[data-item-del]");
    if (ed) { const [k, id] = ed.dataset.itemEdit.split(":"); openItemEdit(k, id); }
    else if (del) { const [k, id] = del.dataset.itemDel.split(":"); askItemDelete(k, id); }
  });
  $("item-form").addEventListener("submit", saveItem);
  $("item-cancel").addEventListener("click", closeItemModal);
  $("item-del-cancel").addEventListener("click", closeItemModal);
  $("item-del-ok").addEventListener("click", doItemDelete);
  for (const id of ["item-modal", "item-delete-modal"]) $(id).addEventListener("click", e => { if (e.target.id === id) closeItemModal(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && (!$("item-modal").classList.contains("hidden") || !$("item-delete-modal").classList.contains("hidden"))) closeItemModal(); });
}

/* --------------------------------- phone: drag a message to the right to reply to it */
function bindSwipeReply() {
  const list = $("messages-list"); let g = null;
  const reset = () => { if (g?.el) { g.el.style.transform = ""; g.el.style.removeProperty("--swipe"); g.el.classList.remove("swiping"); } };
  list.addEventListener("touchstart", e => {
    const el = e.target.closest(".message[data-id]");
    if (!el || e.touches.length !== 1 || !appState.upgrade || byId(el.dataset.id)?.deleted_at) { g = null; return; }
    g = { el, id: el.dataset.id, x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0, active: false, hit: false };
  }, { passive: true });
  list.addEventListener("touchmove", e => {
    if (!g) return;
    const dx = e.touches[0].clientX - g.x, dy = e.touches[0].clientY - g.y;
    if (!g.active) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { g = null; return; }   // it is a normal scroll
      if (!(dx > 12 && dx > Math.abs(dy) * 1.5)) return;
      g.active = true; g.el.classList.add("swiping");
    }
    g.dx = Math.max(0, Math.min(dx, 90));
    g.el.style.transform = `translateX(${g.dx}px)`; g.el.style.setProperty("--swipe", String(Math.min(1, g.dx / 60)));
    if (g.dx >= 60 && !g.hit) { g.hit = true; try { navigator.vibrate?.(12); } catch { /* not supported */ } }
  }, { passive: true });
  const finish = (cancelled) => {
    if (!g) return;
    const done = g.active && g.hit && !cancelled, id = g.id;
    reset(); g = null;
    if (done) { const m = byId(id); if (m) startReply(m); }
  };
  list.addEventListener("touchend", () => finish(false));
  list.addEventListener("touchcancel", () => finish(true));
}

/* --------------------------------------------------------------- realtime */
function subscribeRealtime() {
  if (appState.channel) appState.supabase.removeChannel(appState.channel);
  appState.channel = appState.supabase.channel(`couple-${appState.coupleId}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "messages", filter: `couple_id=eq.${appState.coupleId}` }, onMessageEvent)
    .on("postgres_changes", { event: "*", schema: "public", table: "posts", filter: `couple_id=eq.${appState.coupleId}` }, (p) => { onNewsEvent("memories", p); loadHome(); if ($("page-memories").classList.contains("active")) loadPosts(); })
    .on("postgres_changes", { event: "*", schema: "public", table: "special_dates", filter: `couple_id=eq.${appState.coupleId}` }, (p) => { onNewsEvent("dates", p); loadHome(); if ($("page-dates").classList.contains("active")) loadEvents(); })
    .on("postgres_changes", { event: "*", schema: "public", table: "gifts", filter: `couple_id=eq.${appState.coupleId}` }, (p) => { onNewsEvent("gifts", p); if ($("page-gifts").classList.contains("active")) loadGifts(); })
    .subscribe(makeResyncHandler());
}

// After a dropped connection comes back, events may have been missed: reload what is on screen.
function makeResyncHandler() {
  let wasSubscribed = false;
  return (status) => {
    if (status === "SUBSCRIBED") {
      if (wasSubscribed && chatActive()) loadMessages();
      wasSubscribed = true;
    }
  };
}

/* Chat-only services (read receipts, last seen, online presence). These use their own channels,
   so a problem there can never disturb the original realtime channel above. */
function startChatServices() {
  if (!appState.upgrade) { renderPartnerStatus(); return; }
  if (appState.chatChannel) appState.supabase.removeChannel(appState.chatChannel);
  let chat = appState.supabase.channel(`chat-${appState.coupleId}`)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "message_reads", filter: `couple_id=eq.${appState.coupleId}` }, onReadEvent)
    .on("postgres_changes", { event: "*", schema: "public", table: "member_presence", filter: `couple_id=eq.${appState.coupleId}` }, onPresenceRowEvent);
  if (appState.chat2) chat = chat.on("postgres_changes", { event: "*", schema: "public", table: "message_reactions", filter: `couple_id=eq.${appState.coupleId}` }, onReactionEvent);
  appState.chatChannel = chat.subscribe(makeResyncHandler());
  startPresence();
  loadPartnerLastSeen();
  touchLastSeen(true);
  appState.timers.push(setInterval(() => { touchLastSeen(); renderPartnerStatus(); }, STATUS_REFRESH_MS));
  appState.timers.push(setInterval(refreshProfiles, 90000));
}

function startPresence() {
  if (appState.presenceChannel) appState.supabase.removeChannel(appState.presenceChannel);
  const ch = appState.supabase.channel(`presence:${appState.coupleId}`, { config: { private: true, presence: { key: me() } } });
  appState.presenceChannel = ch;
  ch.on("presence", { event: "sync" }, () => {
    const state = ch.presenceState();
    const pid = appState.partner?.user_id;
    const wasOnline = appState.partnerOnline;
    appState.partnerOnline = !!pid && (state[pid]?.length || 0) > 0;
    if (wasOnline && !appState.partnerOnline) appState.partnerLastSeen = new Date().toISOString();   // the moment they left
    appState.partnerTyping = appState.partnerOnline && state[pid].some(meta => meta.typing);
    renderPartnerStatus();
  }).subscribe(async (status) => {
    if (status === "SUBSCRIBED") await ch.track({ online_at: new Date().toISOString(), typing: false });   // also runs again after every reconnect
    else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") { appState.partnerOnline = false; appState.partnerTyping = false; renderPartnerStatus(); }
  });
}

async function loadPartnerLastSeen() {
  const pid = appState.partner?.user_id;
  if (!pid) return;
  const { data } = await appState.supabase.from("member_presence").select("last_seen_at").eq("user_id", pid).maybeSingle();
  appState.partnerLastSeen = data?.last_seen_at || null;
  renderPartnerStatus();
}
function onPresenceRowEvent(payload) {
  const row = payload.new;
  if (row && row.user_id === appState.partner?.user_id) { appState.partnerLastSeen = row.last_seen_at; renderPartnerStatus(); }
}

function renderPartnerStatus() {
  const text = $("partner-status-text"), dot = $("status-dot");
  if (!text) return;
  if (!appState.upgrade || !appState.partner) { dot.className = "status-dot hidden"; text.textContent = t("chat.subtitle"); return; }
  let state, label;
  if (appState.partnerOnline && appState.partnerTyping) { state = "online"; label = t("status.typing"); }
  else if (appState.partnerOnline) { state = "online"; label = t("status.online"); }
  else if (appState.partnerLastSeen) { state = "away"; label = t("status.lastSeen", { when: lastSeenLabel(appState.partnerLastSeen) }); }
  else { state = "offline"; label = t("status.offline"); }
  dot.className = `status-dot ${state}`;
  text.textContent = `${appState.partner.display_name} · ${label}`;
}

/* Last seen: written at most once a minute, only while the person is really active,
   and once more (keepalive) when the page is hidden or closed. */
async function touchLastSeen(force = false) {
  if (!appState.upgrade || !appState.loaded) return;
  const now = Date.now();
  if (!force && (!appState.activityDirty || now - appState.lastSeenSentAt < LAST_SEEN_EVERY_MS || document.visibilityState !== "visible")) return;
  appState.lastSeenSentAt = now; appState.activityDirty = false;
  const { error } = await appState.supabase.rpc("touch_last_seen");
  if (error) console.warn("last seen:", error.message);
}
function flushLastSeenOnExit() {
  if (!appState.upgrade || !appState.loaded || !appState.accessToken) return;
  appState.lastSeenSentAt = Date.now();
  try {
    fetch(`${SUPABASE_URL}/rest/v1/rpc/touch_last_seen`, {
      method: "POST", keepalive: true,
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${appState.accessToken}`, "Content-Type": "application/json" },
      body: "{}"
    }).catch(() => {});
  } catch { /* leaving the page anyway */ }
}

/* ---------------------------------------------------------------- storage */
async function signedUrl(path) {
  if (!path) return null;
  const hit = cachedUrl(path);
  if (hit) return hit;
  const { data, error } = await appState.supabase.storage.from(BUCKET).createSignedUrl(path, 3600);
  if (error) { console.warn(error); return null; }
  appState.signedUrls.set(path, { url: data.signedUrl, exp: Date.now() + 50 * 60 * 1000 });   // links last 1 h; renew after 50 min
  return data.signedUrl;
}
// Many links in ONE request (a chat with 30 photos used to make 30 requests).
async function signedUrlsFor(paths) {
  const need = [...new Set(paths.filter(p => p && !cachedUrl(p)))];
  if (need.length > 1) {
    try {
      const { data, error } = await appState.supabase.storage.from(BUCKET).createSignedUrls(need, 3600);
      if (!error && Array.isArray(data)) for (const r of data) if (r.signedUrl && r.path) appState.signedUrls.set(r.path, { url: r.signedUrl, exp: Date.now() + 50 * 60 * 1000 });
    } catch (e) { console.warn(e); }                      // anything missing is fetched one by one below
  }
  return Promise.all(paths.map(p => signedUrl(p)));
}
/* ---- uploads: a progress card for every upload, faster photos, a safe fallback ---- */
const uploadsActive = new Set();
window.addEventListener("beforeunload", (e) => { if (uploadsActive.size) { e.preventDefault(); e.returnValue = ""; } });
function trayItem(name, size) {
  const tray = $("upload-tray"); const el = document.createElement("div"); el.className = "up-item";
  el.innerHTML = `<span class="up-ico" aria-hidden="true">${fileIcon("", name)}</span><div class="up-body"><div class="up-top"><b dir="auto"></b><span class="up-pct">0%</span></div><div class="up-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div><small class="up-sub"></small></div>`;
  el.querySelector("b").textContent = name; tray.appendChild(el);
  const bar = el.querySelector(".up-bar"), fill = el.querySelector(".up-bar i"), pct = el.querySelector(".up-pct"), sub = el.querySelector(".up-sub");
  const token = {};
  uploadsActive.add(token);
  const api = {
    prep(text) { sub.textContent = text; fill.style.width = "0%"; el.classList.add("indeterminate"); },
    set(loaded, total) { el.classList.remove("indeterminate"); const p = total ? Math.min(100, Math.round(loaded / total * 100)) : 0; fill.style.width = p + "%"; pct.textContent = p + "%"; bar.setAttribute("aria-valuenow", p); sub.textContent = `${prettySize(loaded)} / ${prettySize(total || size)}`; },
    done() { uploadsActive.delete(token); el.classList.remove("indeterminate"); el.classList.add("ok"); fill.style.width = "100%"; pct.textContent = "✓"; sub.textContent = t("up.done"); setTimeout(() => el.remove(), 900); },
    fail() { uploadsActive.delete(token); el.classList.remove("indeterminate"); el.classList.add("bad"); pct.textContent = "✕"; sub.textContent = t("up.failed"); setTimeout(() => el.remove(), 4000); }
  };
  return api;
}
// XMLHttpRequest is the only browser API that reports how much of an upload has left the phone. Same request the Supabase library makes.
function xhrUpload(path, body, contentType, onProgress) {
  return new Promise(async (resolve, reject) => {
    const { data: { session } } = await appState.supabase.auth.getSession();
    const token = session?.access_token; if (!token) { reject(new Error("no session")); return; }
    const fd = new FormData(); fd.append("cacheControl", "3600"); fd.append("", new Blob([body], { type: contentType }));
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${SUPABASE_URL}/storage/v1/object/${BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`);
    xhr.setRequestHeader("Authorization", `Bearer ${token}`); xhr.setRequestHeader("apikey", SUPABASE_PUBLISHABLE_KEY); xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded, e.total); };
    xhr.onload = () => { if (xhr.status >= 200 && xhr.status < 300) resolve(); else { let m = ""; try { m = JSON.parse(xhr.responseText).message || ""; } catch { /* not json */ } const err = new Error(m || `HTTP ${xhr.status}`); err.status = xhr.status; reject(err); } };
    xhr.onerror = () => reject(new Error("network")); xhr.ontimeout = () => reject(new Error("network")); xhr.timeout = 30 * 60 * 1000;
    xhr.send(fd);
  });
}
async function putObject(path, body, contentType, label) {
  const size = body.size || 0, ui = trayItem(label, size);
  try {
    try { await xhrUpload(path, body, contentType, (l, tot) => ui.set(l, tot)); }
    catch (e) {
      if (e.status === 413) throw e;                                   // too big: a second try cannot help
      ui.set(0, size);                                                 // anything else: one more try with the library itself (no live percentage)
      const { error } = await appState.supabase.storage.from(BUCKET).upload(path, body, { cacheControl: "3600", upsert: false, contentType });
      if (error && !/already exists|duplicate/i.test(error.message || "")) throw error;
    }
    ui.done();
  } catch (e) { ui.fail(); throw e; }
}
// Big phone photos (12 MP and more) are re-saved at 2560 px: still sharp on any screen, and a quarter of the size, so they send much faster.
const sentMeta = new WeakMap();
async function shrinkPhoto(file) {
  try {
    if (file.type !== "image/jpeg" || file.size < 1.5 * 1024 * 1024 || !window.createImageBitmap) return file;
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const k = Math.min(1, 2560 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas"); canvas.width = Math.round(bmp.width * k); canvas.height = Math.round(bmp.height * k);
    canvas.getContext("2d").drawImage(bmp, 0, 0, canvas.width, canvas.height); if (bmp.close) bmp.close();
    const blob = await new Promise(ok => canvas.toBlob(ok, "image/jpeg", 0.86));
    return blob && blob.size < file.size * 0.9 ? new File([blob], file.name, { type: "image/jpeg", lastModified: file.lastModified }) : file;
  } catch { return file; }
}
// Uploads ANY file. Returns the storage path (the original name, type and size are kept next to it, see fileMeta()).
async function uploadFile(file, folder, { imagesOnly = false } = {}) {
  if (!file) return null;
  validateMedia(file, imagesOnly);
  const raw = file.name.includes(".") ? file.name.split(".").pop() : "";
  const ext = (raw.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10)) || "bin";
  const path = `${appState.coupleId}/${folder}/${crypto.randomUUID()}.${ext}`;
  const body = imagesOnly ? file : await shrinkPhoto(file);
  sentMeta.set(file, { size: body.size, type: cleanType(body) });
  await putObject(path, body, cleanType(body), file.name);
  return path;
}
// What is saved next to the file path in the table (the name and size are only saved once migration 006 is in place).
function fileMeta(file) {
  const sent = sentMeta.get(file) || { size: file.size, type: cleanType(file) };
  const m = { media_type: sent.type };
  if (appState.files) { m.media_name = file.name.slice(0, 200) || null; m.media_size = sent.size; }
  return m;
}
// Files are downloaded, never opened inside the app.
async function downloadFile(path, name) {
  try {
    const { data, error } = await appState.supabase.storage.from(BUCKET).createSignedUrl(path, 300, { download: name || true });
    if (error || !data?.signedUrl) throw error || new Error("link");
    const a = document.createElement("a"); a.href = data.signedUrl; a.download = name || ""; a.rel = "noopener";
    document.body.appendChild(a); a.click(); a.remove();
  } catch (e) { toast(friendlyError(e)); }
}
const fileCardHtml = (path, type, name, size) => `<button type="button" class="file-card" data-file-path="${escapeHtml(path)}" data-file-name="${escapeHtml(name || "")}" title="${escapeHtml(t("file.download"))}"><span class="file-ico" aria-hidden="true">${fileIcon(type, name || path)}</span><span class="file-meta"><b dir="auto">${escapeHtml(name || t("file.file"))}</b><small>${size ? escapeHtml(prettySize(size)) : escapeHtml((type || "").split("/").pop() || "")}</small></span><span class="file-dl" aria-hidden="true">⬇</span></button>`;

async function loadHome() { await Promise.all([loadEvents("home-countdowns"), loadPosts("home-memories", 3)]); }

/* ------------------------------------------------------------------- chat */
const PAGE = 150, OLDER = 100;
const REACTIONS = ["❤️", "👍", "😂", "😮", "😢", "🙏", "🔥", "🥰"];   // same list as the database rule
const byId = (id) => appState.messages.find(m => m.id === id);
const nameOf = (senderId) => senderId === me() ? t("chat.you") : (appState.partner?.display_name || t("chat.partner"));
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const isNearBottom = (list) => list.scrollHeight - list.scrollTop - list.clientHeight < 80;
function dayLabel(d) {
  const now = new Date();
  if (sameDay(d, now)) return t("day.today");
  const y = new Date(now); y.setDate(y.getDate() - 1);
  return sameDay(d, y) ? t("day.yesterday") : dateLabel(d);
}
const mediaLabel = (m) => { const k = mediaKind(m.media_type); return k === "video" ? `🎬 ${t("chat.video")}` : k === "image" ? `📷 ${t("chat.photo")}` : k === "audio" ? `🎵 ${m.media_name || t("file.audio")}` : `📎 ${m.media_name || t("file.file")}`; };
function snippet(m, max = 90) {
  if (m.deleted_at) return t("chat.deletedMsg");
  const s = (m.body || "").replace(/\s+/g, " ").trim();
  const text = m.media_path ? (s ? `${mediaLabel(m)} ${s}` : mediaLabel(m)) : s;
  return text.length > max ? text.slice(0, max - 1) + "…" : text;
}
// Turns http(s) links in already-escaped text into safe, clickable links (nothing else is ever linked).
function linkify(escaped) {
  return escaped.replace(/\bhttps?:\/\/(?:(?!&quot;|&#39;|&lt;|&gt;)[^\s<])+/gi, (url) => {
    const m = /[.,!?;:)\]]+$/.exec(url); const tail = m ? m[0] : ""; const clean = tail ? url.slice(0, -tail.length) : url;
    return `<a href="${clean}" target="_blank" rel="noopener noreferrer nofollow">${clean}</a>${tail}`;
  });
}
function mergeMessage(row) {
  const i = appState.messages.findIndex(m => m.id === row.id);
  if (i >= 0) appState.messages[i] = { ...appState.messages[i], ...row }; else appState.messages.push(row);
  appState.messages.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
}
function updateTitle() { document.title = appState.unreadCount > 0 ? `(${nf(appState.unreadCount)}) ${t("meta.title")}` : t("meta.title"); }

async function loadMessages() {
  $("chat-dot").classList.add("hidden");
  if (document.visibilityState === "visible") { appState.unreadCount = 0; updateTitle(); }
  // newest messages (the very first version fetched the OLDEST 150, so new messages vanished after the 150th)
  const { data, error } = await appState.supabase.from("messages").select("*").eq("couple_id", appState.coupleId).order("created_at", { ascending: false }).limit(PAGE);
  if (error) { $("messages-list").innerHTML = `<div class="empty-state">${escapeHtml(friendlyError(error))}</div>`; return; }
  appState.messages = (data || []).reverse();
  if (document.visibilityState === "visible") markSeen("chat");
  appState.hasMore = (data || []).length === PAGE;
  await Promise.all([loadReadState(), loadReactions()]);
  renderMessages({ stickBottom: true });
  renderComposerContext();
}

async function loadOlder() {
  const first = appState.messages[0]; if (!first) return;
  const btn = $("load-more"); if (btn) btn.disabled = true;
  const { data, error } = await appState.supabase.from("messages").select("*").eq("couple_id", appState.coupleId).lt("created_at", first.created_at).order("created_at", { ascending: false }).limit(OLDER);
  if (error) { toast(friendlyError(error)); if (btn) btn.disabled = false; return; }
  for (const row of data || []) mergeMessage(row);
  appState.hasMore = (data || []).length === OLDER;
  await Promise.all([loadReadState(), loadReactions()]);
  const list = $("messages-list"), before = list.scrollHeight;
  renderMessages();
  list.scrollTop += list.scrollHeight - before;        // keep the same message under the finger
}

async function loadReadState() {
  if (!appState.upgrade || !appState.messages.length) return;
  const { data, error } = await appState.supabase.from("message_reads").select("message_id,reader_id").in("message_id", appState.messages.map(m => m.id));
  if (error) { console.warn(error); return; }
  appState.myReads = new Set(); appState.partnerReads = new Set();
  for (const r of data || []) (r.reader_id === me() ? appState.myReads : appState.partnerReads).add(r.message_id);
}
async function loadReactions() {
  if (!appState.chat2 || !appState.messages.length) return;
  const { data, error } = await appState.supabase.from("message_reactions").select("message_id,user_id,emoji").in("message_id", appState.messages.map(m => m.id));
  if (error) { console.warn(error); return; }
  appState.reactions = new Map();
  for (const r of data || []) reactionMap(r.message_id).set(r.user_id, r.emoji || null);
}

/* ---- reactions: one emoji per person per message; removing one empties it (rows are never deleted) */
function reactionMap(id) { let m = appState.reactions.get(id); if (!m) { m = new Map(); appState.reactions.set(id, m); } return m; }
function reactionsHtml(id) {
  const m = appState.reactions.get(id); if (!m) return "";
  const counts = new Map(); for (const [, e] of m) if (e) counts.set(e, (counts.get(e) || 0) + 1);
  if (!counts.size) return "";
  const mine = m.get(me());
  return `<div class="reactions">${[...counts].map(([e, n]) => `<button type="button" class="reaction-chip${mine === e ? " mine" : ""}" data-react="${e}" data-msg="${id}" aria-pressed="${mine === e}">${e}<b>${nf(n)}</b></button>`).join("")}</div>`;
}
async function toggleReaction(id, emoji) {
  if (!appState.chat2 || !REACTIONS.includes(emoji)) return;
  const m = reactionMap(id), had = m.has(me()), current = m.get(me());
  const next = current === emoji ? null : emoji;
  m.set(me(), next); renderMessages();                      // instant feedback
  const table = appState.supabase.from("message_reactions");
  let res = had ? await appState.supabase.from("message_reactions").update({ emoji: next }).eq("message_id", id).eq("user_id", me())
                : await table.insert({ message_id: id, user_id: me(), couple_id: appState.coupleId, emoji: next });
  if (res.error && /duplicate key|23505/.test(res.error.message + (res.error.code || ""))) res = await appState.supabase.from("message_reactions").update({ emoji: next }).eq("message_id", id).eq("user_id", me());
  if (res.error) { toast(friendlyError(res.error)); await loadReactions(); renderMessages(); }
}
function onReactionEvent(payload) {
  const r = payload.new; if (!r) return;
  reactionMap(r.message_id).set(r.user_id, r.emoji || null);
  if (chatActive()) renderMessages();
}

const TICK_ONE = '<svg viewBox="0 0 16 11" aria-hidden="true"><path d="M1.5 5.8l3.2 3.2L11 2"/></svg>';
const TICK_TWO = '<svg viewBox="0 0 16 11" aria-hidden="true"><path d="M1.5 5.8l3.2 3.2L11 2"/><path d="M6 8.6l.5.5L14.5 2"/></svg>';

function messageHtml(m, { cont = false } = {}) {
  const mine = m.sender_id === me();
  const deleted = !!m.deleted_at;
  const unread = !mine && !deleted && appState.upgrade && !appState.myReads.has(m.id);
  let quote = "";
  if (m.reply_to_id) {
    const orig = byId(m.reply_to_id);
    quote = `<button type="button" class="reply-quote${orig?.deleted_at ? " is-deleted" : ""}" data-reply-to="${m.reply_to_id}"><b>${escapeHtml(orig ? nameOf(orig.sender_id) : t("chat.originalMsg"))}</b><span>${escapeHtml(orig ? snippet(orig) : "…")}</span></button>`;
  }
  const hasMedia = !!m.media_path && !deleted;
  let media = "";
  if (hasMedia) {
    const cached = cachedUrl(m.media_path), src = cached ? ` src="${escapeHtml(cached)}"` : "";
    const kind = mediaKind(m.media_type);
    media = kind === "video"
      ? `<div class="msg-media"><video class="chat-video" controls preload="metadata" playsinline data-media-path="${escapeHtml(m.media_path)}"${src}></video></div>`
      : kind === "image"
      ? `<div class="msg-media"><img class="chat-img" role="button" tabindex="0" alt="${escapeHtml(t("chat.photo"))}" data-media-path="${escapeHtml(m.media_path)}"${src}></div>`
      : kind === "audio"
      ? `<div class="msg-file"><div class="file-name" dir="auto">🎵 ${escapeHtml(m.media_name || t("file.audio"))}</div><audio controls preload="metadata" data-media-path="${escapeHtml(m.media_path)}"${src}></audio></div>`
      : `<div class="msg-file">${fileCardHtml(m.media_path, m.media_type, m.media_name, m.media_size)}</div>`;
  }
  const edited = m.edited_at && !deleted ? `<span class="edited" title="${escapeHtml(t("chat.editedAt", { time: timeLabel(m.edited_at) }))}">${t("chat.edited")}</span>` : "";
  let ticks = "";
  if (mine && !deleted && appState.upgrade) {
    const read = appState.partnerReads.has(m.id);
    ticks = `<span class="ticks${read ? " read" : ""}" role="img" aria-label="${read ? t("chat.read") : t("chat.sent")}" title="${read ? t("chat.read") : t("chat.sent")}">${read ? TICK_TWO : TICK_ONE}</span>`;
  }
  const more = !deleted && appState.upgrade ? `<button type="button" class="msg-more" data-menu="${m.id}" aria-haspopup="menu" aria-label="${t("chat.actions")}" title="${t("chat.actions")}">⋯</button>` : "";
  const text = deleted ? `<div class="msg-text" dir="auto">${escapeHtml(t("chat.deletedMsg"))}</div>`
    : (m.body ? `<div class="msg-text" dir="auto">${linkify(escapeHtml(m.body))}</div>` : "");
  const reactions = deleted ? "" : reactionsHtml(m.id);
  const avatar = !mine && !cont ? `<span class="msg-avatar avatar" data-avatar-user="${m.sender_id}" aria-hidden="true"></span>` : "";
  const cls = `message${mine ? " mine" : ""}${deleted ? " deleted" : ""}${cont ? " cont" : ""}${hasMedia && ["image", "video"].includes(mediaKind(m.media_type)) ? " has-media" : ""}`;
  return `<div class="${cls}" id="msg-${m.id}" data-id="${m.id}"${unread ? ' data-unread="1"' : ""}${deleted || !appState.upgrade ? "" : ' tabindex="0"'}>${avatar}${quote}${media}${text}${reactions}<div class="msg-meta">${edited}<time datetime="${m.created_at}">${timeLabel(m.created_at)}</time>${ticks}${more}</div></div>`;
}

let lastRenderAt = 0;
function renderMessages({ stickBottom = false } = {}) {
  const list = $("messages-list");
  const nearBottom = isNearBottom(list);
  const prevTop = list.scrollTop;
  const reopen = menuFor;                       // a menu that is open must survive a refresh of the list
  const keepFocus = reopen && $("msg-menu").contains(document.activeElement);
  lastRenderAt = Date.now();
  let html = appState.hasMore ? `<button type="button" class="load-more" id="load-more">${t("chat.loadEarlier")}</button>` : "";
  let prev = null;
  for (const m of appState.messages) {
    const d = new Date(m.created_at);
    const newDay = !prev || !sameDay(prev.d, d);
    if (newDay) html += `<div class="day-sep"><span>${escapeHtml(dayLabel(d))}</span></div>`;
    html += messageHtml(m, { cont: !newDay && prev.m.sender_id === m.sender_id && d - prev.d < 5 * 60000 });
    prev = { m, d };
  }
  list.innerHTML = appState.messages.length ? html : `<div class="empty-state">${t("chat.empty")}</div>`;
  const stick = stickBottom || nearBottom;
  list.dataset.stick = stick ? "1" : "0";
  list.scrollTop = stick ? list.scrollHeight : prevTop;
  hydrateMedia(); paintMessageAvatars(); observeUnread(); updateJump();
  if (reopen) {
    const btn = list.querySelector(`[data-menu="${reopen}"]`);
    if (btn) openMenu(reopen, btn, null, { focus: keepFocus }); else closeMenu();
  }
}

/* photos / videos live in a private bucket: ask for a temporary link, then show them */
function cachedUrl(path) { const e = appState.signedUrls.get(path); return e && e.exp > Date.now() ? e.url : null; }
async function hydrateMedia() {
  const nodes = [...$("messages-list").querySelectorAll("[data-media-path]:not([src])")];
  const urls = await signedUrlsFor(nodes.map(el => el.dataset.mediaPath));
  nodes.forEach((el, i) => { if (urls[i] && el.isConnected && !el.src) el.src = urls[i]; });
}

function updateJump() {
  const list = $("messages-list"), near = isNearBottom(list);
  if (near) appState.unseenBelow = 0;
  $("jump-bottom").classList.toggle("hidden", near);
  const badge = $("jump-badge"); badge.textContent = nf(appState.unseenBelow); badge.classList.toggle("hidden", !appState.unseenBelow);
}

/* A message counts as read only once it has really been on screen in the open chat. */
let readObserver = null, readTimer = null;
function observeUnread() {
  if (readObserver) readObserver.disconnect();
  if (!appState.upgrade || !("IntersectionObserver" in window)) return;
  const root = $("messages-list");
  readObserver = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const rootH = e.rootBounds?.height || 0;
      const seen = e.intersectionRect.height >= Math.min(e.boundingClientRect.height * 0.6, rootH * 0.5);
      if (e.isIntersecting && seen) { appState.pendingReads.add(e.target.dataset.id); readObserver.unobserve(e.target); }
    }
    scheduleReadFlush();
  }, { root, threshold: [0, 0.25, 0.5, 0.75, 1] });
  root.querySelectorAll('.message[data-unread="1"]').forEach(el => readObserver.observe(el));
}
function scheduleReadFlush() { clearTimeout(readTimer); readTimer = setTimeout(flushReads, 350); }
async function flushReads() {
  if (!appState.upgrade || !chatActive() || document.visibilityState !== "visible") return;   // stays pending until the chat is really in view
  const ids = [...appState.pendingReads].filter(id => !appState.myReads.has(id));
  appState.pendingReads.clear();
  if (!ids.length) return;
  const rows = ids.map(id => ({ message_id: id, reader_id: me(), couple_id: appState.coupleId }));
  const { error } = await appState.supabase.from("message_reads").upsert(rows, { onConflict: "message_id,reader_id", ignoreDuplicates: true });
  if (error) { console.warn("read receipt:", error.message); ids.forEach(id => appState.pendingReads.add(id)); return; }
  ids.forEach(id => appState.myReads.add(id));
}

function onMessageEvent(payload) {
  if (payload.eventType === "DELETE") {      // never happens with the upgrade (the database refuses deletes); kept for the original version
    const id = payload.old?.id;
    if (id) { appState.messages = appState.messages.filter(m => m.id !== id); if (chatActive()) renderMessages(); }
    return;
  }
  const row = payload.new;
  if (!row) return;
  const wasNear = isNearBottom($("messages-list"));
  const isNew = !byId(row.id);
  mergeMessage(row);
  if (isNew && row.sender_id !== me()) {
    if (chatActive() && document.visibilityState === "visible") { if (!wasNear) appState.unseenBelow++; }
    else { appState.unreadCount++; updateTitle(); }
    if (!chatActive()) $("chat-dot").classList.remove("hidden");
    if (chatActive() && document.visibilityState === "visible") markSeen("chat");
    else bumpChatNews(row);
  }
  if (chatActive()) renderMessages();
}
function onReadEvent(payload) {
  const r = payload.new;
  if (!r) return;
  (r.reader_id === me() ? appState.myReads : appState.partnerReads).add(r.message_id);
  if (chatActive()) renderMessages();
}

/* ---- composer: normal / reply / edit, with an optional photo or video */
function setComposer(mode, msg) {
  appState.composer = mode ? { mode, id: msg.id } : null;
  renderComposerContext();
}
function renderComposerContext() {
  const c = appState.composer, box = $("composer-context");
  const m = c && byId(c.id);
  const editing = !!(c && m && c.mode === "edit");
  $("attach-btn").disabled = editing;
  if (editing) clearAttach();
  if (!c || !m) { appState.composer = null; box.classList.add("hidden"); return; }
  box.classList.toggle("is-edit", c.mode === "edit");
  $("ctx-title").textContent = c.mode === "edit" ? t("chat.editingMsg") : t("chat.replyingTo", { name: nameOf(m.sender_id) });
  $("ctx-text").textContent = snippet(m, 120);
  box.classList.remove("hidden");
}
function cancelComposer() {
  const wasEdit = appState.composer?.mode === "edit";
  setComposer(null);
  if (wasEdit) { $("message-input").value = ""; resizeComposer(); }
}
function startReply(m) { setComposer("reply", m); $("message-input").focus(); }
function startEdit(m) {
  setComposer("edit", m);
  const input = $("message-input");
  input.value = m.body; resizeComposer(); input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
}
function resizeComposer() { const el = $("message-input"); el.style.height = "auto"; el.style.height = `${Math.min(el.scrollHeight, 140)}px`; }

function validateMedia(file, imagesOnly = false) {
  if (file.size > 50 * 1024 * 1024) throw new Error(t("upload.tooBig"));
  if (!file.size) throw new Error(t("upload.empty"));
  if (imagesOnly && mediaKind(cleanType(file)) !== "image") throw new Error(t("upload.imageOnly"));
}
function setAttach(file) {
  if (!file || !appState.chat2 || appState.composer?.mode === "edit") return;
  try { validateMedia(file); } catch (e) { toast(e.message); return; }
  appState.attach = file; renderAttach(); $("message-input").focus();
}
function clearAttach() { appState.attach = null; $("chat-file").value = ""; renderAttach(); }
function renderAttach() {
  const box = $("attach-preview"), f = appState.attach;
  if (appState.attachUrl) { URL.revokeObjectURL(appState.attachUrl); appState.attachUrl = null; }
  if (!f) { box.classList.add("hidden"); box.innerHTML = ""; return; }
  const type = cleanType(f), isImg = mediaKind(type) === "image";
  if (isImg) appState.attachUrl = URL.createObjectURL(f);
  box.innerHTML = `${isImg ? `<img alt="" src="${appState.attachUrl}">` : `<span class="attach-icon" aria-hidden="true">${fileIcon(type, f.name)}</span>`}<span class="attach-name">${escapeHtml(f.name)} · ${escapeHtml(prettySize(f.size))}</span><button type="button" id="attach-remove" class="ctx-cancel" aria-label="${t("chat.attachRemove")}" title="${t("chat.attachRemove")}">✕</button>`;
  box.classList.remove("hidden");
}

async function submitMessage(event) {
  event.preventDefault();
  const input = $("message-input");
  const body = input.value.trim();
  const c = appState.composer;
  const file = c?.mode === "edit" ? null : appState.attach;
  const editingMedia = c?.mode === "edit" && byId(c.id)?.media_path;
  if (!body && !file && !editingMedia) return;
  input.disabled = true; $("attach-btn").disabled = true; $("message-form").classList.toggle("sending", !!file);
  try {
    if (c?.mode === "edit") {
      const original = byId(c.id);
      if (original && original.body !== body) {
        const { data, error } = await appState.supabase.from("messages").update({ body }).eq("id", c.id).select().single();
        if (error) throw error;
        mergeMessage(data); toast(t("chat.updated"));
      }
    } else {
      const row = { couple_id: appState.coupleId, sender_id: me(), body };
      if (c?.mode === "reply") row.reply_to_id = c.id;
      if (file) { row.media_path = await uploadFile(file, "chat"); Object.assign(row, fileMeta(file)); }
      const { data, error } = await appState.supabase.from("messages").insert(row).select().single();
      if (error) throw error;
      mergeMessage(data);
    }
    input.value = ""; resizeComposer(); clearAttach(); setComposer(null); stopTyping();
    renderMessages({ stickBottom: true });
  } catch (e) { toast(friendlyError(e)); }
  finally { input.disabled = false; $("message-form").classList.remove("sending"); renderComposerContext(); input.focus(); }
}

/* ---- "typing…" (carried by the same private presence channel; nothing is stored) */
let typingIdle = null;
function trackPresence(typing) {
  const ch = appState.presenceChannel; if (!ch || !appState.upgrade) return;
  try { Promise.resolve(ch.track({ online_at: new Date().toISOString(), typing })).catch(() => {}); } catch { /* channel closing */ }
}
function stopTyping() { clearTimeout(typingIdle); if (appState.typingSentAt) { appState.typingSentAt = 0; trackPresence(false); } }
function onComposerInput() {
  resizeComposer();
  if (!appState.upgrade) return;
  if ($("message-input").value.trim()) {
    const now = Date.now();
    if (now - appState.typingSentAt > 2500) { appState.typingSentAt = now; trackPresence(true); }
    clearTimeout(typingIdle); typingIdle = setTimeout(stopTyping, 3000);
  } else stopTyping();
}

/* ---- delete with confirmation */
let confirmTarget = null, lastFocus = null;
function askDelete(m) {
  confirmTarget = m.id; lastFocus = document.activeElement;
  show("confirm-modal"); $("confirm-cancel").focus();
}
function closeConfirm() { confirmTarget = null; hide("confirm-modal"); lastFocus?.focus?.(); }
async function doDelete() {
  const id = confirmTarget;
  closeConfirm();
  if (!id) return;
  const { data, error } = await appState.supabase.from("messages").update({ deleted_at: new Date().toISOString() }).eq("id", id).select().single();
  if (error) { toast(friendlyError(error)); return; }
  mergeMessage(data);
  if (appState.composer?.id === id) cancelComposer();
  renderMessages(); renderComposerContext(); toast(t("chat.removed"));
}

/* ---- full-screen photo */
let lightboxReturn = null;
function openLightbox(img) {
  if (!img?.src) return;
  lightboxReturn = document.activeElement;
  $("lightbox-img").src = img.src; $("lightbox-img").alt = img.alt || "";
  show("lightbox"); $("lightbox-close").focus();
}
function closeLightbox() { if ($("lightbox").classList.contains("hidden")) return false; hide("lightbox"); $("lightbox-img").removeAttribute("src"); lightboxReturn?.focus?.(); return true; }

/* ---- jump to the original of a reply */
function scrollToMessage(id) {
  const el = document.getElementById(`msg-${id}`);
  if (!el) { toast(t("chat.notLoaded")); return; }
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.classList.remove("highlight"); void el.offsetWidth; el.classList.add("highlight");
  setTimeout(() => el.classList.remove("highlight"), 1900);
}

/* ---- message action menu (emoji bar + actions) */
let menuFor = null, menuReturnFocus = null;
function openMenu(id, anchor, point, { focus = true } = {}) {
  const m = byId(id);
  if (!m || m.deleted_at || !appState.upgrade) return;
  const mine = m.sender_id === me();
  const items = [["reply", t("chat.reply"), "↩"]];
  if (m.body) items.push(["copy", t("chat.copy"), "⧉"]);
  if (mine) items.push(["edit", t("chat.edit"), "✎"], ["delete", t("chat.delete"), "🗑"]);
  const current = appState.reactions.get(id)?.get(me());
  const bar = appState.chat2 ? `<div class="react-bar" role="group" aria-label="${t("chat.react")}">${REACTIONS.map(e => `<button type="button" role="menuitem" class="react-btn${current === e ? " active" : ""}" data-react="${e}" aria-label="${e}">${e}</button>`).join("")}</div>` : "";
  const menu = $("msg-menu");
  menu.innerHTML = bar + items.map(([a, label, icon]) => `<button type="button" role="menuitem" data-action="${a}" class="${a === "delete" ? "danger" : ""}"><span aria-hidden="true">${icon}</span><bdi>${escapeHtml(label)}</bdi></button>`).join("");
  menuFor = id; menuReturnFocus = anchor;
  menu.classList.remove("hidden");
  const mr = menu.getBoundingClientRect(), ar = anchor.getBoundingClientRect(), rtl = document.documentElement.dir === "rtl";
  let left = point ? point.x : (rtl ? ar.left : ar.right - mr.width);
  let top = point ? point.y : ar.bottom + 6;
  if (top + mr.height > innerHeight - 8) top = Math.max(8, (point ? point.y : ar.top) - mr.height - 6);
  left = Math.min(Math.max(8, left), innerWidth - mr.width - 8);
  menu.style.left = `${left}px`; menu.style.top = `${top}px`;
  if (focus) menu.querySelector("button")?.focus();
}
function closeMenu(restoreFocus = false) {
  const menu = $("msg-menu");
  if (menu.classList.contains("hidden")) return;
  menu.classList.add("hidden"); menuFor = null;
  if (restoreFocus) menuReturnFocus?.focus?.();
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); }
  catch { const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); } catch { /* ignore */ } ta.remove(); }
  toast(t("chat.copied"));
}
function runMenuAction(action) {
  const m = byId(menuFor);
  closeMenu(action === "copy");
  if (!m) return;
  if (action === "reply") startReply(m);
  else if (action === "edit") startEdit(m);
  else if (action === "delete") askDelete(m);
  else if (action === "copy") copyText(m.body);
}

/* ------------------------------------------------------- other pages (as before) */
async function loadPosts(target = "memories-grid", limit = 30) {
  const el = $(target); if (!el) return;
  const { data, error } = await appState.supabase.from("posts").select("*").eq("couple_id", appState.coupleId).order("created_at", { ascending: false }).limit(limit + 30);
  if (error) { el.innerHTML = `<div class="empty-card">${escapeHtml(friendlyError(error))}</div>`; return; }
  const list = (data || []).filter(r => !r.deleted_at).slice(0, limit);
  if (!list.length) { el.innerHTML = `<div class="empty-card">${t(target === "home-memories" ? "home.memEmpty" : "mem.empty")}</div>`; return; }
  const acts = target === "memories-grid";
  await signedUrlsFor(list.map(p => p.media_path));   // one request for all links
  const cards = await Promise.all(list.map(async p => {
    rememberItem("memories", p);
    const url = await signedUrl(p.media_path);
    const kind = mediaKind(p.media_type);
    const media = !p.media_path ? "♡" : kind === "file" ? fileCardHtml(p.media_path, p.media_type, p.media_name, p.media_size)
      : !url ? "♡" : kind === "video" ? `<video controls playsinline src="${url}"></video>`
      : kind === "audio" ? `<audio controls src="${url}"></audio>`
      : `<img alt="${escapeHtml(t("mem.alt"))}" src="${url}" style="width:100%;height:100%;object-fit:cover">`;
    return `<article class="memory-card"><div class="memory-media">${media}</div><div class="memory-copy"><p>${escapeHtml(p.caption || t("mem.defaultCaption"))}</p><small>${dateLabel(p.created_at)}</small>${acts ? itemActions("memories", p) : ""}</div></article>`;
  }));
  el.innerHTML = cards.join("");
}
async function loadEvents(target = "dates-grid") {
  const el = $(target); if (!el) return;
  const { data, error } = await appState.supabase.from("special_dates").select("*").eq("couple_id", appState.coupleId).order("event_date", { ascending: true });
  if (error) { el.innerHTML = `<div class="empty-card">${escapeHtml(friendlyError(error))}</div>`; return; }
  const list = (data || []).filter(r => !r.deleted_at), acts = target === "dates-grid";
  if (!list.length) { el.innerHTML = `<div class="empty-card">${t(target === "home-countdowns" ? "home.datesEmpty" : "dates.empty")}</div>`; return; }
  const now = new Date(); now.setHours(0, 0, 0, 0);
  const cards = await Promise.all(list.map(async e => {
    rememberItem("dates", e);
    const cover = await signedUrl(e.cover_path);
    const targetDate = new Date(`${e.event_date}T00:00:00`);
    let next = new Date(targetDate);
    if (next < now) { next.setFullYear(now.getFullYear()); if (next < now) next.setFullYear(now.getFullYear() + 1); }
    const days = Math.ceil((next - now) / 86400000);
    return `<article class="countdown-card"><div class="countdown-cover" ${cover ? `style="background-image:url('${cover}')"` : ""}></div><div class="countdown-body"><h4>${escapeHtml(e.title)}</h4><div class="countdown-number">${days === 0 ? t("dates.today") : nf(days)}<small>${days === 0 ? "" : t("dates.toGo")}</small></div><div class="countdown-note">${escapeHtml(e.note || dateLabel(e.event_date))}</div>${acts ? itemActions("dates", e) : ""}</div></article>`;
  }));
  el.innerHTML = cards.join("");
}
async function loadGifts() {
  const el = $("gifts-grid");
  const { data, error } = await appState.supabase.from("gifts").select("*").eq("couple_id", appState.coupleId).order("created_at", { ascending: false });
  if (error) { el.innerHTML = `<div class="empty-card">${escapeHtml(friendlyError(error))}</div>`; return; }
  const list = (data || []).filter(r => !r.deleted_at);
  if (!list.length) { el.innerHTML = `<div class="empty-card">${t("gifts.empty")}</div>`; return; }
  const icons = { nickname: "♡", letter: "✉", media: "✧" };
  await signedUrlsFor(list.map(g => g.media_path));
  const cards = await Promise.all(list.map(async g => {
    rememberItem("gifts", g);
    const url = await signedUrl(g.media_path);
    const gk = mediaKind(g.media_type);
    const media = !g.media_path ? "" : g.media_type && gk === "file" ? `<p>${fileCardHtml(g.media_path, g.media_type, g.media_name, g.media_size)}</p>`
      : g.media_type && gk === "audio" && url ? `<p><audio controls src="${url}"></audio></p>`
      : url ? `<p><a href="${url}" target="_blank" rel="noopener">${t("gifts.open")}</a></p>` : "";
    return `<article class="gift-card"><div class="gift-icon">${icons[g.gift_type] || "♡"}</div><h4>${escapeHtml(g.title)}</h4><p>${escapeHtml(g.message || t("gifts.defaultMsg"))}</p>${media}<small>${g.sender_id === me() ? t("gifts.byYou") : t("gifts.forYou")} · ${dateLabel(g.created_at)}</small>${itemActions("gifts", g)}</article>`;
  }));
  el.innerHTML = cards.join("");
}

async function submitPost(event) {
  event.preventDefault();
  const caption = $("post-caption").value.trim(); const file = $("post-file").files[0];
  if (!caption && !file) { toast(t("mem.needContent")); return; }
  const button = event.submitter; button.disabled = true;
  try {
    const path = await uploadFile(file, "memories");
    const { error } = await appState.supabase.from("posts").insert({ couple_id: appState.coupleId, author_id: me(), caption, media_path: path, ...(file ? fileMeta(file) : { media_type: null }) });
    if (error) throw error;
    $("post-caption").value = ""; $("post-file").value = ""; $("post-file-name").textContent = "";
    toast(t("mem.saved")); await loadPosts(); await loadPosts("home-memories", 3);
  } catch (e) { toast(friendlyError(e)); } finally { button.disabled = false; }
}
async function submitEvent(event) {
  event.preventDefault();
  const button = event.submitter; button.disabled = true;
  try {
    const file = $("event-file").files[0]; const cover = await uploadFile(file, "dates", { imagesOnly: true });
    const { error } = await appState.supabase.from("special_dates").insert({ couple_id: appState.coupleId, created_by: me(), title: $("event-title").value.trim(), event_date: $("event-date").value, note: $("event-note").value.trim(), cover_path: cover });
    if (error) throw error;
    event.target.reset(); toast(t("dates.added")); await loadEvents(); await loadEvents("home-countdowns");
  } catch (e) { toast(friendlyError(e)); } finally { button.disabled = false; }
}
async function submitGift(event) {
  event.preventDefault();
  const button = event.submitter; button.disabled = true;
  try {
    const type = document.querySelector('input[name="gift-type"]:checked').value; const file = $("gift-file").files[0];
    if (type === "media" && !file) throw new Error(t("gifts.needMedia"));
    const path = await uploadFile(file, "gifts");
    const { error } = await appState.supabase.from("gifts").insert({ couple_id: appState.coupleId, sender_id: me(), receiver_id: appState.partner?.user_id || null, gift_type: type, title: $("gift-title").value.trim(), message: $("gift-message").value.trim(), media_path: path, ...(file && appState.files ? fileMeta(file) : {}) });
    if (error) throw error;
    event.target.reset(); hide("gift-file-label"); toast(t("gifts.sent")); await loadGifts();
  } catch (e) { toast(friendlyError(e)); } finally { button.disabled = false; }
}

/* ------------------------------------------------------------------ backup */
// A copy of everything the two of you wrote, as one file you can keep anywhere.
async function fetchAll(table, orderCol) {
  const out = []; const step = 1000;
  for (let from = 0; ; from += step) {
    let q = appState.supabase.from(table).select("*").eq("couple_id", appState.coupleId);
    if (orderCol) q = q.order(orderCol, { ascending: true });
    const { data, error } = await q.range(from, from + step - 1);
    if (error) throw error;
    out.push(...data);
    if (data.length < step) break;
  }
  return out;
}
function saveBlob(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const today = () => new Date().toISOString().slice(0, 10);
const bkNameOf = (uid) => (memberOf(uid)?.display_name) || "?";
const bkLabels = () => ({ title: t("bk.chatTitle"), count: t("bk.count"), photo: t("bk.photo"), video: t("bk.video"), deleted: t("bk.deleted"), edited: t("bk.edited"), replyTo: t("bk.replyTo"), file: t("file.file"), audio: t("file.audio") });
function bkBusy(on, text = "", cls = "") {
  for (const id of ["bk-media", "bk-msg-html", "bk-msg-txt", "bk-json"]) $(id).disabled = on;
  const el = $("bk-status"); el.textContent = text; el.className = "set-msg" + (cls ? " " + cls : "");
}

// Messages as something a person can read: a web page (opens in any browser) or a plain text file.
async function exportMessages(kind) {
  bkBusy(true, t("export.working"));
  try {
    const rows = await fetchAll("messages", "created_at");
    const text = readableChat({ messages: rows, nameOf: bkNameOf, lang: getLang(), labels: bkLabels() }, kind);
    saveBlob(new Blob([text], { type: kind === "txt" ? "text/plain;charset=utf-8" : "text/html;charset=utf-8" }), `my-love-messages-${today()}.${kind === "txt" ? "txt" : "html"}`);
    bkBusy(false, t("bk.doneMsg", { n: nf(rows.length) }), "ok");
  } catch (e) { bkBusy(false, friendlyError(e), "bad"); }
}

// Every photo and video, byte for byte, in one ZIP (store only: nothing is re-encoded, so nothing can be damaged).
// The ZIP also holds messages.html / messages.txt whose photos and videos open straight from the folders.
async function exportMedia() {
  bkBusy(true, t("export.working"));
  try {
    const [messages, posts, gifts, dates] = await Promise.all(["messages", "posts", "gifts", "special_dates"].map(n => fetchAll(n, "created_at")));
    const jobs = [], seen = new Set();
    const add = (folder, row, who, path, type) => {
      if (!path || seen.has(path)) return; seen.add(path);
      jobs.push({ path, row, type, name: `${folder}/${stamp(row.created_at)}${who ? "_" + who.replace(/[\\/:*?"<>|\s]+/g, "-") : ""}.${extensionFor(type, path)}`, date: new Date(row.created_at) });
    };
    messages.forEach(m => add("chat", m, bkNameOf(m.sender_id), m.media_path, m.media_type));
    posts.forEach(p => add("memories", p, bkNameOf(p.author_id), p.media_path, p.media_type));
    gifts.forEach(g => add("gifts", g, bkNameOf(g.sender_id), g.media_path, g.media_path));
    dates.forEach(d => add("special-dates", d, "", d.cover_path, d.cover_path));
    if (!jobs.length) { bkBusy(false, t("bk.none"), "ok"); return; }
    const zip = new ZipWriter(), problems = [], fileOf = new Map(), manifest = [];
    let n = 0;
    for (const job of jobs) {
      bkBusy(true, t("bk.progress", { n: nf(++n), total: nf(jobs.length) }) + (n === 1 ? " " + t("bk.big") : ""));
      try {
        const url = await signedUrl(job.path); if (!url) throw new Error("no link");
        const res = await fetch(url); if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = new Uint8Array(await res.arrayBuffer());
        const expected = Number(res.headers.get("content-length"));
        if (expected && buf.length !== expected) throw new Error("incomplete download");
        fileOf.set(job.path, zip.addFile(job.name, buf, job.date)); manifest.push({ path: job.path, file: fileOf.get(job.path), type: job.type || null });
      } catch (e) { problems.push(`${job.path}\t${e.message}`); }
    }
    const chatOpts = { messages, nameOf: bkNameOf, lang: getLang(), labels: bkLabels(), mediaFile: m => fileOf.get(m.media_path) || null };
    const enc = new TextEncoder();
    zip.addFile("messages.html", enc.encode(readableChat(chatOpts, "html")));
    zip.addFile("messages.txt", enc.encode(readableChat(chatOpts, "txt")));
    zip.addFile("manifest.json", enc.encode(JSON.stringify({ app: "My Love", bucket: BUCKET, files: manifest }, null, 1)));   // lets tools/restore-media.mjs put every file back where the app expects it
    if (problems.length) zip.addFile("ERRORS.txt", enc.encode(problems.join("\r\n") + "\r\n"));
    bkBusy(true, t("bk.zipping"));
    saveBlob(zip.finish(), `my-love-media-${today()}.zip`);
    bkBusy(false, problems.length ? t("bk.doneErr", { bad: nf(problems.length) }) : t("bk.doneMedia", { n: nf(jobs.length) }), problems.length ? "bad" : "ok");
  } catch (e) { bkBusy(false, friendlyError(e), "bad"); }
}
async function exportStory() {
  const btn = $("export-btn"); btn.disabled = true; toast(t("export.working"));
  try {
    const tables = ["messages", "posts", "special_dates", "gifts"];
    if (appState.upgrade) tables.push("message_edits");
    const result = { app: "My Love", exported_at: new Date().toISOString(), couple_id: appState.coupleId,
      members: [{ user_id: me(), name: appState.profile?.display_name }, appState.partner && { user_id: appState.partner.user_id, name: appState.partner.display_name }].filter(Boolean) };
    for (const name of tables) result[name] = await fetchAll(name, name === "message_edits" ? "changed_at" : "created_at");
    saveBlob(new Blob([JSON.stringify(result, null, 2)], { type: "application/json" }), `my-love-backup-${new Date().toISOString().slice(0, 10)}.json`);
    toast(t("export.done"));
  } catch (e) { toast(friendlyError(e)); } finally { btn.disabled = false; }
}

/* ---------------------------------------------------------------- language */
function renderAuthMode() {
  const signup = appState.authMode === "signup", welcome = appState.authMode === "welcome", locked = welcome && !!appState.welcome?.locked;
  $("auth-title").dataset.i18n = signup ? "auth.titleUp" : welcome ? (locked ? "auth.lockedTitle" : "auth.welcomeBack") : "auth.titleIn";
  $("auth-subtitle").dataset.i18n = signup ? "auth.subtitleUp" : welcome ? (locked ? "auth.lockedSub" : "auth.welcomeSub") : "auth.subtitleIn";
  $("auth-submit-text").dataset.i18n = signup ? "auth.signUp" : locked ? "auth.unlock" : "auth.signIn";
  $("welcome-chip").classList.toggle("hidden", !welcome); $("email-field").classList.toggle("hidden", welcome);
  $("auth-other").classList.toggle("hidden", !welcome); $("auth-switch-row").classList.toggle("hidden", welcome);
  $("auth-lock-signout").classList.toggle("hidden", !locked); $("auth-other-email").classList.toggle("hidden", locked);
  if (welcome) { $("welcome-name").textContent = appState.welcome?.name ? t("auth.helloName", { name: appState.welcome.name }) : t("auth.welcomeBack"); $("welcome-email").textContent = appState.welcome?.email || ""; }
  $("auth-switch-label").dataset.i18n = signup ? "auth.haveAccount" : "auth.newTo";
  $("auth-switch").dataset.i18n = signup ? "auth.signInLink" : "auth.createLink";
  $("name-field").classList.toggle("hidden", !signup);
  $("auth-password").autocomplete = signup ? "new-password" : "current-password";
  applyStatic();
}
function onLangChange() {
  renderAuthMode();
  $("today-label").textContent = weekdayLabel(new Date());
  if (!appState.loaded) return;
  $("top-eyebrow").textContent = t(`page.${appState.page}.eyebrow`);
  $("page-title").textContent = t(`page.${appState.page}.title`);
  renderPartnerStatus(); renderComposerContext(); closeMenu(); updateTitle(); renderAttach(); renderNews();
  if (chatActive()) renderMessages();
  loadHome();
  if (appState.page === "memories") loadPosts();
  if (appState.page === "dates") loadEvents();
  if (appState.page === "gifts") loadGifts();
}

/* ---------------------------------------------------------------------- UI */
function bindUI() {
  $("auth-switch").addEventListener("click", () => { appState.authMode = appState.authMode === "signin" ? "signup" : "signin"; renderAuthMode(); });
  $("auth-form").addEventListener("submit", async e => {
    e.preventDefault();
    if (!appState.supabase) { toast(t("auth.addSettings")); return; }
    const email = $("auth-email").value.trim(), password = $("auth-password").value; const btn = $("auth-submit"); btn.disabled = true;
    try {
      if (appState.authMode === "signup") {
        const { data, error } = await appState.supabase.auth.signUp({ email, password, options: { data: { display_name: $("auth-name").value.trim() } } });
        if (error) throw error;
        if (!data.session) setAuthMessage(t("auth.created")); else toast(t("auth.welcome"));
      } else if (appState.authMode === "welcome") {
        await unlockOrSignIn(email, password);
      } else {
        const { error } = await appState.supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (err) { setAuthMessage(friendlyError(err), true); } finally { btn.disabled = false; }
  });
  $("setup-refresh").addEventListener("click", () => loadAccount(true));
  $("setup-signout").addEventListener("click", doSignOut);
  $("signout").addEventListener("click", doSignOut);
  bindLock(); bindItems(); bindSwipeReply();
  document.addEventListener("click", (e) => { const c = e.target.closest(".file-card"); if (c) { e.preventDefault(); downloadFile(c.dataset.filePath, c.dataset.fileName); } });
  document.querySelectorAll("[data-page]").forEach(b => b.addEventListener("click", () => setPage(b.dataset.page)));
  document.querySelectorAll("[data-go]").forEach(b => b.addEventListener("click", () => setPage(b.dataset.go)));
  $("message-form").addEventListener("submit", submitMessage); $("post-form").addEventListener("submit", submitPost); $("event-form").addEventListener("submit", submitEvent); $("gift-form").addEventListener("submit", submitGift);
  $("post-file").addEventListener("change", e => $("post-file-name").textContent = e.target.files[0]?.name || "");
  document.querySelectorAll('input[name="gift-type"]').forEach(r => r.addEventListener("change", () => { const needs = r.value === "media" && r.checked; $("gift-file-label").classList.toggle("hidden", !needs); }));
  $("profile-chip").addEventListener("click", () => setPage("settings"));
  $("mini-profile").addEventListener("click", () => setPage("settings"));
  $("mini-profile").addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setPage("settings"); } });
  $("avatar-pick").addEventListener("click", () => $("avatar-file").click());
  $("set-avatar").addEventListener("click", () => { if (!$("avatar-pick").disabled) $("avatar-file").click(); });
  $("avatar-file").addEventListener("change", e => onAvatarFile(e.target.files[0]));
  $("avatar-remove").addEventListener("click", onAvatarRemove);
  $("profile-form").addEventListener("submit", onNameSave);
  $("hero-pick").addEventListener("click", () => $("hero-file").click());
  $("hero-file").addEventListener("change", e => onHeroFile(e.target.files[0]));
  $("hero-reset").addEventListener("click", onHeroReset);
  $("email-form").addEventListener("submit", onEmailChange);
  $("password-form").addEventListener("submit", onPasswordChange);

  $("export-btn").addEventListener("click", exportStory);
  $("bk-json").addEventListener("click", async () => { bkBusy(true, t("export.working")); await exportStory(); bkBusy(false, t("export.done"), "ok"); });
  $("bk-media").addEventListener("click", exportMedia);
  $("bk-msg-html").addEventListener("click", () => exportMessages("html"));
  $("bk-msg-txt").addEventListener("click", () => exportMessages("txt"));

  // language
  const toggleLang = () => setLang(getLang() === "en" ? "fa" : "en");
  $("lang-toggle").addEventListener("click", toggleLang); $("auth-lang-toggle").addEventListener("click", toggleLang);
  document.addEventListener("langchange", onLangChange);

  // chat: message list (menu button, right-click, keyboard, jump to original)
  const list = $("messages-list");
  list.addEventListener("click", e => {
    const more = e.target.closest("[data-menu]");
    if (more) { e.stopPropagation(); openMenu(more.dataset.menu, more); return; }
    const quote = e.target.closest("[data-reply-to]");
    if (quote) { scrollToMessage(quote.dataset.replyTo); return; }
    const chip = e.target.closest(".reaction-chip");
    if (chip) { toggleReaction(chip.dataset.msg, chip.dataset.react); return; }
    const img = e.target.closest(".chat-img");
    if (img) { openLightbox(img); return; }
    if (e.target.closest("#load-more")) loadOlder();
  });
  // double-click / double-tap a message = ❤️ (like Telegram)
  list.addEventListener("dblclick", e => {
    if (!appState.chat2 || e.target.closest("a, button, video, .chat-img")) return;
    const msg = e.target.closest(".message[data-id]");
    if (msg && !msg.classList.contains("deleted")) toggleReaction(msg.dataset.id, "❤️");
  });
  // photos arriving late must not push the chat away from the bottom
  list.addEventListener("load", () => { if (list.dataset.stick === "1") list.scrollTop = list.scrollHeight; }, true);
  list.addEventListener("loadedmetadata", () => { if (list.dataset.stick === "1") list.scrollTop = list.scrollHeight; }, true);
  $("jump-bottom").addEventListener("click", () => { appState.unseenBelow = 0; $("jump-bottom").classList.add("hidden"); $("jump-badge").classList.add("hidden"); list.scrollTo({ top: list.scrollHeight, behavior: "smooth" }); });
  list.addEventListener("contextmenu", e => {
    const msg = e.target.closest(".message[data-id]");
    if (msg && appState.upgrade && !msg.classList.contains("deleted")) { e.preventDefault(); openMenu(msg.dataset.id, msg, { x: e.clientX, y: e.clientY }); }
  });
  list.addEventListener("keydown", e => {
    const msg = e.target.closest(".message[data-id]");
    if (msg && e.target === msg && (e.key === "Enter" || e.key === "ContextMenu" || (e.shiftKey && e.key === "F10"))) { e.preventDefault(); openMenu(msg.dataset.id, msg); }
    if (e.target.classList?.contains("chat-img") && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openLightbox(e.target); }
  });
  // the user scrolling closes the menu; the list re-drawing itself (new message arrived) must not
  list.addEventListener("scroll", () => { list.dataset.stick = isNearBottom(list) ? "1" : "0"; updateJump(); if (Date.now() - lastRenderAt > 250) closeMenu(); }, { passive: true });
  $("msg-menu").addEventListener("click", e => {
    const r = e.target.closest("[data-react]");
    if (r) { const id = menuFor; closeMenu(); toggleReaction(id, r.dataset.react); return; }
    const b = e.target.closest("[data-action]"); if (b) runMenuAction(b.dataset.action);
  });
  $("msg-menu").addEventListener("keydown", e => {
    const buttons = [...$("msg-menu").querySelectorAll("button")]; const i = buttons.indexOf(document.activeElement);
    if (e.key === "ArrowDown") { e.preventDefault(); buttons[(i + 1) % buttons.length].focus(); }
    if (e.key === "ArrowUp") { e.preventDefault(); buttons[(i - 1 + buttons.length) % buttons.length].focus(); }
  });
  document.addEventListener("click", e => { if (!e.target.closest("#msg-menu")) closeMenu(); });
  window.addEventListener("resize", () => closeMenu());
  $("ctx-cancel").addEventListener("click", cancelComposer);
  $("ctx-body").addEventListener("click", () => { if (appState.composer) scrollToMessage(appState.composer.id); });
  const input = $("message-input");
  input.addEventListener("keydown", e => {
    if (e.key === "Escape" && appState.composer) { cancelComposer(); return; }
    // Enter sends, Shift+Enter = new line. On phones (touch keyboards) Enter is a new line and the arrow button sends.
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing && !matchMedia("(pointer: coarse)").matches) { e.preventDefault(); $("message-form").requestSubmit(); }
  });
  input.addEventListener("input", onComposerInput);
  input.addEventListener("blur", stopTyping);
  input.addEventListener("paste", e => { const f = [...(e.clipboardData?.files || [])][0]; if (f) { e.preventDefault(); setAttach(f); } });
  $("attach-btn").addEventListener("click", () => $("chat-file").click());
  $("chat-file").addEventListener("change", e => setAttach(e.target.files[0]));
  $("attach-preview").addEventListener("click", e => { if (e.target.closest("#attach-remove")) clearAttach(); });
  const card = document.querySelector(".chat-card");
  card.addEventListener("dragover", e => { if (appState.chat2 && [...(e.dataTransfer?.types || [])].includes("Files")) { e.preventDefault(); card.classList.add("dragging"); } });
  card.addEventListener("dragleave", e => { if (!card.contains(e.relatedTarget)) card.classList.remove("dragging"); });
  card.addEventListener("drop", e => { card.classList.remove("dragging"); const f = e.dataTransfer?.files?.[0]; if (f && appState.chat2) { e.preventDefault(); setAttach(f); } });
  $("lightbox").addEventListener("click", e => { if (e.target.id === "lightbox" || e.target.closest("#lightbox-close")) closeLightbox(); });
  $("confirm-cancel").addEventListener("click", closeConfirm); $("confirm-ok").addEventListener("click", doDelete);
  $("confirm-modal").addEventListener("click", e => { if (e.target.id === "confirm-modal") closeConfirm(); });
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    if (closeLightbox()) return;
    if (!$("confirm-modal").classList.contains("hidden")) closeConfirm(); else closeMenu(true);
  });

  // activity + visibility: last seen and read receipts
  const activity = () => { appState.activityDirty = true; touchLastSeen(); };
  ["pointerdown", "keydown", "touchstart"].forEach(ev => window.addEventListener(ev, activity, { passive: true }));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") { stopTyping(); flushLastSeenOnExit(); try { Promise.resolve(appState.presenceChannel?.untrack()).catch(() => {}); } catch { /* closing */ } }
    else {
      trackPresence(false); refreshProfiles();
      appState.activityDirty = true; touchLastSeen(); scheduleReadFlush();
      if (chatActive() && appState.unreadCount) { appState.unreadCount = 0; updateTitle(); }
    }
  });
  window.addEventListener("pagehide", flushLastSeenOnExit);
}

applyStatic();
renderAuthMode();
bindUI(); boot();

if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) { window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(console.warn)); }
