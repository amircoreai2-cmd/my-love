// My Love — English / Persian (فارسی) texts, direction (LTR/RTL) and locale-aware formatting.
// Add a language: add a key to STRINGS, then to LANGS.

export const LANGS = { en: { dir: "ltr" }, fa: { dir: "rtl" } };
const STORE_KEY = "mylove.lang";

const STRINGS = {
  en: {
    "meta.title": "My Love — A little world for two",
    "lang.label": "فا", "lang.switch": "Switch to Persian",
    "auth.artEyebrow": "A PRIVATE LITTLE WORLD",
    "auth.artTitle": "Somewhere<br><em>just for us.</em>",
    "auth.artText": "Two hearts. One little universe. A thousand moments worth keeping.",
    "auth.artCaption": "made for your story",
    "auth.eyebrow": "WELCOME TO YOUR SPACE",
    "auth.titleIn": "Come on in.", "auth.subtitleIn": "A softer place to keep your favorite person close.",
    "auth.titleUp": "A new little beginning.", "auth.subtitleUp": "Create your account to enter your private space.",
    "auth.email": "Email address", "auth.password": "Password", "auth.passwordPh": "At least 8 characters",
    "auth.name": "Your name", "auth.namePh": "How should we call you?",
    "auth.signIn": "Sign in", "auth.signUp": "Create account",
    "auth.newTo": "New to My Love?", "auth.haveAccount": "Already have an account?",
    "auth.createLink": "Create an account", "auth.signInLink": "Sign in",
    "auth.fine": "A private space for two invited people. Please use an email you can access.",
    "auth.created": "Account created. Check your email to confirm it, then sign in.",
    "auth.welcome": "Account created. Welcome to My Love.",
    "auth.needSetup": "Setup needed: add your Supabase URL and Publishable key in app.js, then refresh.",
    "auth.addSettings": "Add your Supabase settings in app.js first.",
    "setup.eyebrow": "YOUR LITTLE UNIVERSE", "setup.title": "Let's make it yours.",
    "setup.text": "Your account is ready. To keep this space private, the two accounts need to be connected to the same couple space by the owner in the database setup step.",
    "setup.noteTitle": "One-time setup",
    "setup.note": "Follow the README to create your private couple and connect both accounts. Then refresh this page.",
    "setup.refresh": "I've connected our accounts · Refresh", "setup.signOut": "Sign out",
    "side.label": "YOUR LITTLE WORLD", "side.tagline": "together, always", "side.signOut": "Sign out ↗",
    "side.space": "Your space", "me.default": "You",
    "nav.home": "Home", "nav.chat": "Our chat", "nav.memories": "Memories", "nav.dates": "Special dates", "nav.gifts": "Little gifts",
    "mnav.chat": "Chat", "mnav.dates": "Dates", "mnav.gifts": "Gifts",
    "page.home.eyebrow": "A LITTLE HELLO", "page.home.title": "Our little world",
    "page.chat.eyebrow": "JUST BETWEEN US", "page.chat.title": "Our conversation",
    "page.memories.eyebrow": "THE MOMENTS WE KEEP", "page.memories.title": "Our memory book",
    "page.dates.eyebrow": "THE DAYS WE KEEP", "page.dates.title": "Special dates",
    "page.gifts.eyebrow": "A LITTLE SOMETHING", "page.gifts.title": "Little gifts",
    "profile.signedInAs": "Signed in as {email}",
    "hero.eyebrow": "A SPACE THAT BELONGS TO BOTH OF YOU",
    "hero.title": "Life is sweeter<br><em>with you in it.</em>",
    "hero.text": "Keep the little things. Celebrate the big ones. Make this space your own.",
    "hero.btn": "Save a moment", "hero.you": "YOU", "hero.me": "ME", "hero.story": "our favorite story",
    "home.upEyebrow": "COUNTING THE LITTLE MOMENTS", "home.upTitle": "Coming up for us", "home.allDates": "All dates ↗",
    "home.memEyebrow": "A FEW RECENT CHAPTERS", "home.memTitle": "Little memories", "home.seeAll": "See all ↗",
    "home.datesEmpty": "Your special dates will bloom here.", "home.memEmpty": "Your first memories are waiting.",
    "chat.eyebrow": "JUST BETWEEN US", "chat.heading": "Say it here.",
    "chat.intro": "Little updates, long thoughts, or just a hello.",
    "chat.title": "Our private conversation", "chat.subtitle": "Only the two of you belong here", "chat.private": "PRIVATE",
    "chat.placeholder": "Write something lovely...", "chat.send": "Send message",
    "chat.foot": "A little kindness looks good on you.", "chat.empty": "Your conversation starts with a hello. ♡",
    "chat.reply": "Reply", "chat.edit": "Edit", "chat.copy": "Copy", "chat.delete": "Delete",
    "chat.copied": "Copied", "chat.edited": "edited", "chat.editedAt": "Edited at {time}",
    "chat.deletedMsg": "This message was deleted", "chat.originalMsg": "Original message",
    "chat.replyingTo": "Replying to {name}", "chat.editingMsg": "Editing message",
    "chat.cancel": "Cancel", "chat.you": "You", "chat.partner": "Your love", "chat.actions": "Message actions",
    "chat.confirmTitle": "Delete this message?",
    "chat.confirmText": "It will be hidden from the chat for both of you. (A safe copy stays in your archive.)",
    "chat.sent": "Sent", "chat.read": "Read",
    "chat.notLoaded": "The original message isn't loaded here.",
    "chat.updated": "Message updated", "chat.removed": "Message deleted",
    "status.online": "Online", "status.offline": "Offline", "status.lastSeen": "Last seen {when}",
    "time.justNow": "just now", "time.todayAt": "today at {time}", "time.yesterdayAt": "yesterday at {time}", "time.dateAt": "{date} at {time}",
    "mem.eyebrow": "COLLECT THE MOMENTS", "mem.title": "Our memory book",
    "mem.sub": "One photo, one thought, one moment at a time.",
    "mem.placeholder": "What should we remember about today?", "mem.add": "＋ Add a photo or video", "mem.save": "Save memory ↗",
    "mem.caption": "Caption", "mem.empty": "Your memory book is waiting for its first page. ♡",
    "mem.defaultCaption": "A moment worth keeping.", "mem.alt": "A shared memory",
    "mem.needContent": "Add a note or choose a photo first.", "mem.saved": "A new memory has been saved. ♡",
    "dates.eyebrow": "THE DAYS WE KEEP", "dates.title": "Our special dates",
    "dates.sub": "Little reminders of the moments that mean everything.",
    "dates.what": "What are we celebrating?", "dates.whatPh": "Our anniversary", "dates.when": "When is it?",
    "dates.note": "A little note", "dates.notePh": "The day our story became ours...",
    "dates.cover": "＋ Choose a cover photo", "dates.add": "Add special date ↗",
    "dates.empty": "Add a date that means something to both of you. ♡",
    "dates.today": "Today!", "dates.toGo": " days to go", "dates.added": "Your special date has been added. ♡",
    "gifts.eyebrow": "A LITTLE SOMETHING FOR YOU", "gifts.title": "Send a little love",
    "gifts.sub": "Some gifts don't need wrapping.",
    "gifts.nick": "Sweet name", "gifts.nickSub": "A special nickname",
    "gifts.letter": "Love note", "gifts.letterSub": "A few heartfelt words",
    "gifts.media": "Photo / video", "gifts.mediaSub": "A memory to keep",
    "gifts.giftTitle": "Give your gift a title", "gifts.giftTitlePh": "For my favorite person",
    "gifts.message": "Your message", "gifts.messagePh": "A little something from my heart...",
    "gifts.addFile": "＋ Add a photo or video", "gifts.send": "Send this little gift ♡",
    "gifts.boxEyebrow": "KEPT WITH LOVE", "gifts.boxTitle": "Our gift box",
    "gifts.empty": "The gift box is waiting for its first surprise. ♡",
    "gifts.defaultMsg": "A little love, just because.", "gifts.open": "Open your gift ↗",
    "gifts.byYou": "Sent by you", "gifts.forYou": "A gift for you",
    "gifts.needMedia": "Choose a photo or video for this gift.", "gifts.sent": "Your little gift has been sent. ♡",
    "footer.text": "made for two, kept with care",
    "export.btn": "Download a backup of our story", "export.done": "Backup downloaded. Keep it somewhere safe. ♡", "export.working": "Preparing your backup…",
    "day.today": "Today", "day.yesterday": "Yesterday",
    "chat.photo": "Photo", "chat.video": "Video", "chat.attach": "Attach a photo or video", "chat.attachRemove": "Remove attachment",
    "chat.loadEarlier": "Load earlier messages", "chat.jumpBottom": "Jump to the latest message", "chat.react": "React", "chat.close": "Close",
    "status.typing": "typing…",
    "upload.format": "That format isn't supported. Please use JPG, PNG, WebP, GIF, MP4 or WebM.",
    "upload.tooBig": "Please choose a file smaller than 50 MB.", "upload.type": "Only images and videos are supported.",
    "err.generic": "Something went wrong. Please try again.",
    "err.network": "Can't reach the server. Check your connection."
  },
  fa: {
    "meta.title": "مای لاو — دنیای کوچکی برای دو نفر",
    "lang.label": "EN", "lang.switch": "تغییر به انگلیسی",
    "auth.artEyebrow": "دنیای کوچکِ خصوصی",
    "auth.artTitle": "جایی<br><em>فقط برای ما.</em>",
    "auth.artText": "دو دل. یک دنیای کوچک. هزار لحظه که ارزش نگه‌داشتن دارند.",
    "auth.artCaption": "ساخته‌شده برای داستان شما",
    "auth.eyebrow": "به فضای خودتان خوش آمدید",
    "auth.titleIn": "بفرمایید داخل.", "auth.subtitleIn": "جایی نرم‌تر برای نزدیک نگه داشتن عزیزترین آدمتان.",
    "auth.titleUp": "یک شروع کوچک و تازه.", "auth.subtitleUp": "برای ورود به فضای خصوصی‌تان حساب بسازید.",
    "auth.email": "نشانی ایمیل", "auth.password": "رمز عبور", "auth.passwordPh": "حداقل ۸ نویسه",
    "auth.name": "نام شما", "auth.namePh": "چطور صدایتان کنیم؟",
    "auth.signIn": "ورود", "auth.signUp": "ساخت حساب",
    "auth.newTo": "در «مای لاو» تازه‌وارد هستید؟", "auth.haveAccount": "از قبل حساب دارید؟",
    "auth.createLink": "ساخت حساب", "auth.signInLink": "ورود",
    "auth.fine": "فضایی خصوصی برای دو نفرِ دعوت‌شده. لطفاً از ایمیلی استفاده کنید که به آن دسترسی دارید.",
    "auth.created": "حساب ساخته شد. ایمیلتان را برای تأیید بررسی کنید، سپس وارد شوید.",
    "auth.welcome": "حساب ساخته شد. به «مای لاو» خوش آمدید.",
    "auth.needSetup": "راه‌اندازی لازم است: نشانی Supabase و کلید Publishable را در app.js بگذارید و صفحه را رفرش کنید.",
    "auth.addSettings": "اول تنظیمات Supabase را در app.js وارد کنید.",
    "setup.eyebrow": "دنیای کوچک شما", "setup.title": "بیایید آن را مال شما کنیم.",
    "setup.text": "حساب شما آماده است. برای خصوصی ماندن این فضا، مالک باید در مرحله راه‌اندازی دیتابیس، هر دو حساب را به یک فضای دونفره وصل کند.",
    "setup.noteTitle": "راه‌اندازی یک‌باره",
    "setup.note": "راهنمای README را دنبال کنید تا فضای دونفره بسازید و هر دو حساب را وصل کنید. سپس این صفحه را رفرش کنید.",
    "setup.refresh": "حساب‌هایمان را وصل کردم · تازه‌سازی", "setup.signOut": "خروج",
    "side.label": "دنیای کوچک شما", "side.tagline": "همیشه، با هم", "side.signOut": "خروج ↗",
    "side.space": "فضای شما", "me.default": "شما",
    "nav.home": "خانه", "nav.chat": "گفتگوی ما", "nav.memories": "خاطرات", "nav.dates": "روزهای مهم", "nav.gifts": "هدیه‌های کوچک",
    "mnav.chat": "گفتگو", "mnav.dates": "روزها", "mnav.gifts": "هدیه‌ها",
    "page.home.eyebrow": "یک سلامِ کوچک", "page.home.title": "دنیای کوچکِ ما",
    "page.chat.eyebrow": "فقط بین ما دو نفر", "page.chat.title": "گفتگوی ما",
    "page.memories.eyebrow": "لحظه‌هایی که نگه می‌داریم", "page.memories.title": "دفتر خاطرات ما",
    "page.dates.eyebrow": "روزهایی که نگه می‌داریم", "page.dates.title": "روزهای مهم",
    "page.gifts.eyebrow": "یک چیز کوچک", "page.gifts.title": "هدیه‌های کوچک",
    "profile.signedInAs": "واردشده با {email}",
    "hero.eyebrow": "فضایی که مال هر دوی شماست",
    "hero.title": "زندگی شیرین‌تر است<br><em>وقتی تو در آن هستی.</em>",
    "hero.text": "چیزهای کوچک را نگه دارید. بزرگ‌ها را جشن بگیرید. این فضا را مال خودتان کنید.",
    "hero.btn": "ذخیره یک لحظه", "hero.you": "تو", "hero.me": "من", "hero.story": "داستان محبوب ما",
    "home.upEyebrow": "شمارش لحظه‌های کوچک", "home.upTitle": "پیش رویِ ما", "home.allDates": "همه روزها ↗",
    "home.memEyebrow": "چند فصل اخیر", "home.memTitle": "خاطره‌های کوچک", "home.seeAll": "دیدن همه ↗",
    "home.datesEmpty": "روزهای مهمتان اینجا شکوفه می‌دهند.", "home.memEmpty": "اولین خاطره‌هایتان منتظرند.",
    "chat.eyebrow": "فقط بین ما دو نفر", "chat.heading": "اینجا بگو.",
    "chat.intro": "خبرهای کوچک، فکرهای بلند، یا فقط یک سلام.",
    "chat.title": "گفتگوی خصوصی ما", "chat.subtitle": "اینجا فقط جای شما دو نفر است", "chat.private": "خصوصی",
    "chat.placeholder": "چیز قشنگی بنویس...", "chat.send": "ارسال پیام",
    "chat.foot": "کمی مهربانی به شما می‌آید.", "chat.empty": "گفتگوی شما با یک سلام شروع می‌شود. ♡",
    "chat.reply": "پاسخ", "chat.edit": "ویرایش", "chat.copy": "کپی", "chat.delete": "حذف",
    "chat.copied": "کپی شد", "chat.edited": "ویرایش‌شده", "chat.editedAt": "ویرایش در {time}",
    "chat.deletedMsg": "این پیام حذف شد", "chat.originalMsg": "پیام اصلی",
    "chat.replyingTo": "پاسخ به {name}", "chat.editingMsg": "ویرایش پیام",
    "chat.cancel": "انصراف", "chat.you": "شما", "chat.partner": "عزیزتان", "chat.actions": "عملیات پیام",
    "chat.confirmTitle": "این پیام حذف شود؟",
    "chat.confirmText": "پیام از گفتگو برای هر دوی شما پنهان می‌شود. (یک نسخه امن در آرشیو شما می‌ماند.)",
    "chat.sent": "ارسال‌شده", "chat.read": "خوانده‌شده",
    "chat.notLoaded": "پیام اصلی در این فهرست بارگذاری نشده است.",
    "chat.updated": "پیام ویرایش شد", "chat.removed": "پیام حذف شد",
    "status.online": "آنلاین", "status.offline": "آفلاین", "status.lastSeen": "آخرین بازدید {when}",
    "time.justNow": "هم‌اکنون", "time.todayAt": "امروز ساعت {time}", "time.yesterdayAt": "دیروز ساعت {time}", "time.dateAt": "{date} ساعت {time}",
    "mem.eyebrow": "لحظه‌ها را جمع کنید", "mem.title": "دفتر خاطرات ما",
    "mem.sub": "یک عکس، یک فکر، هر بار یک لحظه.",
    "mem.placeholder": "از امروز چه چیزی را به یاد بسپاریم؟", "mem.add": "＋ افزودن عکس یا ویدئو", "mem.save": "ذخیره خاطره ↗",
    "mem.caption": "توضیح", "mem.empty": "دفتر خاطراتتان منتظر اولین صفحه است. ♡",
    "mem.defaultCaption": "لحظه‌ای که ارزش نگه‌داشتن دارد.", "mem.alt": "یک خاطره مشترک",
    "mem.needContent": "اول یک یادداشت بنویسید یا عکسی انتخاب کنید.", "mem.saved": "خاطره تازه‌ای ذخیره شد. ♡",
    "dates.eyebrow": "روزهایی که نگه می‌داریم", "dates.title": "روزهای مهم ما",
    "dates.sub": "یادآوری‌های کوچکِ لحظه‌هایی که همه‌چیزند.",
    "dates.what": "چه چیزی را جشن می‌گیریم؟", "dates.whatPh": "سالگرد ما", "dates.when": "چه روزی است؟",
    "dates.note": "یک یادداشت کوچک", "dates.notePh": "روزی که داستانمان، مال خودمان شد...",
    "dates.cover": "＋ انتخاب عکس جلد", "dates.add": "افزودن روز مهم ↗",
    "dates.empty": "روزی را اضافه کنید که برای هر دوی شما معنا دارد. ♡",
    "dates.today": "امروز!", "dates.toGo": " روز مانده", "dates.added": "روز مهمتان اضافه شد. ♡",
    "gifts.eyebrow": "یک چیز کوچک برای تو", "gifts.title": "کمی عشق بفرست",
    "gifts.sub": "بعضی هدیه‌ها بسته‌بندی نمی‌خواهند.",
    "gifts.nick": "نام عاشقانه", "gifts.nickSub": "یک لقب خاص",
    "gifts.letter": "نامه عاشقانه", "gifts.letterSub": "چند کلمه از ته دل",
    "gifts.media": "عکس / ویدئو", "gifts.mediaSub": "خاطره‌ای برای نگه‌داشتن",
    "gifts.giftTitle": "برای هدیه‌تان عنوانی بگذارید", "gifts.giftTitlePh": "برای محبوب‌ترین آدمم",
    "gifts.message": "پیام شما", "gifts.messagePh": "چیز کوچکی از ته دلم...",
    "gifts.addFile": "＋ افزودن عکس یا ویدئو", "gifts.send": "ارسال این هدیه کوچک ♡",
    "gifts.boxEyebrow": "نگه‌داشته‌شده با عشق", "gifts.boxTitle": "جعبه هدیه‌های ما",
    "gifts.empty": "جعبه هدیه منتظر اولین سورپرایز است. ♡",
    "gifts.defaultMsg": "کمی عشق، همین‌طوری.", "gifts.open": "باز کردن هدیه ↗",
    "gifts.byYou": "ارسال‌شده توسط شما", "gifts.forYou": "یک هدیه برای شما",
    "gifts.needMedia": "برای این هدیه عکس یا ویدئو انتخاب کنید.", "gifts.sent": "هدیه کوچکتان ارسال شد. ♡",
    "footer.text": "ساخته‌شده برای دو نفر، نگه‌داری‌شده با مراقبت",
    "export.btn": "دانلود پشتیبانِ داستان ما", "export.done": "پشتیبان دانلود شد. آن را جای امنی نگه دارید. ♡", "export.working": "در حال آماده‌سازی پشتیبان…",
    "day.today": "امروز", "day.yesterday": "دیروز",
    "chat.photo": "عکس", "chat.video": "ویدئو", "chat.attach": "افزودن عکس یا ویدئو", "chat.attachRemove": "حذف پیوست",
    "chat.loadEarlier": "بارگذاری پیام‌های قدیمی‌تر", "chat.jumpBottom": "رفتن به آخرین پیام", "chat.react": "واکنش", "chat.close": "بستن",
    "status.typing": "در حال نوشتن…",
    "upload.format": "این قالب پشتیبانی نمی‌شود. لطفاً JPG، PNG، WebP، GIF، MP4 یا WebM بفرستید.",
    "upload.tooBig": "لطفاً فایلی کوچک‌تر از ۵۰ مگابایت انتخاب کنید.", "upload.type": "فقط عکس و ویدئو پشتیبانی می‌شود.",
    "err.generic": "مشکلی پیش آمد. لطفاً دوباره تلاش کنید.",
    "err.network": "ارتباط با سرور برقرار نشد. اتصال اینترنت را بررسی کنید."
  }
};

function readStored() { try { return localStorage.getItem(STORE_KEY); } catch { return null; } }
function writeStored(v) { try { localStorage.setItem(STORE_KEY, v); } catch { /* private mode: ignore */ } }

function detectLang() {
  const saved = readStored();
  if (saved && LANGS[saved]) return saved;
  return (navigator.language || "en").toLowerCase().startsWith("fa") ? "fa" : "en";
}

let current = detectLang();
export const getLang = () => current;
export const getDir = () => LANGS[current].dir;

export function t(key, vars) {
  let s = STRINGS[current]?.[key] ?? STRINGS.en[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ""));
  return s;
}

// English keeps the browser's own formatting (exactly what the app did before);
// Persian uses the Persian locale: Persian digits and the Persian (Jalali) calendar.
const locale = () => (current === "fa" ? "fa-IR" : (navigator.language || "en").toLowerCase().startsWith("en") ? undefined : "en");

export const nf = (n) => new Intl.NumberFormat(locale()).format(n);
export const dateLabel = (v) => new Date(v).toLocaleDateString(locale(), { year: "numeric", month: "short", day: "numeric" });
export const timeLabel = (v) => new Date(v).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
export const weekdayLabel = (d) => d.toLocaleDateString(locale(), { weekday: "short", month: "short", day: "numeric" });

const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

// "just now" · "5 minutes ago" · "today at 14:05" · "yesterday at 21:40" · "Dec 3, 2026 at 09:10"
export function lastSeenLabel(value, now = new Date()) {
  const d = new Date(value);
  const mins = Math.floor((now - d) / 60000);
  if (mins < 1) return t("time.justNow");
  if (mins < 60) return new Intl.RelativeTimeFormat(locale(), { numeric: "auto" }).format(-mins, "minute");
  const time = timeLabel(d);
  if (sameDay(d, now)) return t("time.todayAt", { time });
  const y = new Date(now); y.setDate(y.getDate() - 1);
  if (sameDay(d, y)) return t("time.yesterdayAt", { time });
  return t("time.dateAt", { date: dateLabel(d), time });
}

// Fills every element that declares its text with data-i18n* attributes.
export function applyStatic(root = document) {
  root.querySelectorAll("[data-i18n]").forEach(el => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll("[data-i18n-html]").forEach(el => { el.innerHTML = t(el.dataset.i18nHtml); });
  root.querySelectorAll("[data-i18n-placeholder]").forEach(el => { el.setAttribute("placeholder", t(el.dataset.i18nPlaceholder)); });
  root.querySelectorAll("[data-i18n-aria]").forEach(el => { el.setAttribute("aria-label", t(el.dataset.i18nAria)); });
  root.querySelectorAll("[data-i18n-title]").forEach(el => { el.setAttribute("title", t(el.dataset.i18nTitle)); });
  document.title = t("meta.title");
}

function applyDirection() {
  document.documentElement.lang = current;
  document.documentElement.dir = LANGS[current].dir;
}

export function setLang(lang) {
  if (!LANGS[lang] || lang === current) return;
  current = lang;
  writeStored(lang);
  applyDirection();
  applyStatic();
  document.dispatchEvent(new CustomEvent("langchange", { detail: { lang } }));
}

applyDirection();
