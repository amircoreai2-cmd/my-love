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
    "page.settings.eyebrow": "YOUR CORNER", "page.settings.title": "Settings", "set.open": "Settings",
    "set.eyebrow": "YOUR CORNER", "set.title": "Settings", "set.sub": "Your photo, your name, your sign-in details and the picture on our home page.",
    "set.profile": "Profile", "set.avatarPick": "Choose photo", "set.avatarRemove": "Remove photo",
    "set.avatarHint": "Any photo works: we crop it to a circle and shrink it. Without a photo, your first letter is shown.",
    "set.name": "Your name", "set.saveName": "Save name", "set.saving": "Saving…", "set.nameSaved": "Name saved ✓", "set.nameBad": "The name must be 1 to 40 characters.",
    "set.avatarSaved": "Photo updated ✓", "set.avatarRemoved": "Photo removed",
    "set.home": "Home picture", "set.homeHint": "This is the big picture on the Home page. Best size: 1600 × 900 px (landscape, 16:9). Any photo works, we resize it. Keep the main subject in the middle, phones show the centre. The texts stay on top of it.",
    "set.homePick": "Choose picture", "set.homeReset": "Use the original picture", "set.homeSaved": "Home picture updated for both of you ✓", "set.homeResetDone": "Original picture restored",
    "set.emailTitle": "Email", "set.emailNow": "Current email:", "set.newEmail": "New email address", "set.curPass": "Current password", "set.changeEmail": "Change email",
    "set.emailBad": "Please enter a valid email address.", "set.emailSame": "That is already your email address.",
    "set.emailSent": "We sent a confirmation link to {email}. Open it (and the one sent to your old address, if you get one): the change is finished after that. Until then keep signing in with your old email.",
    "set.passTitle": "Password", "set.newPass": "New password", "set.newPass2": "Repeat the new password", "set.changePass": "Change password",
    "set.passShort": "The new password needs at least 8 characters.", "set.passMismatch": "The two new passwords are not the same.", "set.passSame": "The new password must be different from the current one.",
    "set.passDone": "Password changed ✓ Use the new one the next time you sign in.", "set.wrongPass": "The current password is not right.", "set.needPass": "Please type your current password.",
    "set.needUpdate": "This needs the latest database update (migration 004).", "set.imgError": "That picture could not be read. Try a JPG or PNG.",
    "news.title": "While you were away", "news.sub": "What is new since your last visit", "news.clear": "Mark all as seen",
    "news.msg1": "1 new message", "news.msgN": "{n} new messages", "news.mem1": "1 new memory", "news.memN": "{n} new memories",
    "news.date1": "1 new special date", "news.dateN": "{n} new special dates", "news.gift1": "1 new gift", "news.giftN": "{n} new gifts",
    "news.from": "from {name}", "toast.msg": "{name}: {text}", "toast.gift": "{name} sent you a gift: {title}", "toast.memory": "{name} added a memory", "toast.date": "{name} added a special date: {title}",
    "auth.welcomeBack": "Welcome back", "auth.welcomeSub": "Enter your password to continue.", "auth.lockedTitle": "Locked", "auth.lockedSub": "You left the app, so it locked itself. Enter your password to open it.",
    "auth.unlock": "Unlock", "auth.otherEmail": "Use a different email", "auth.lockedOut": "Not you? Sign out", "auth.wrongPass": "That password is not right.", "auth.helloName": "Hello, {name}",
    "lock.title": "App lock", "lock.toggle": "Lock the app when I leave it", "lock.hint": "After you switch away for 30 seconds, close the page or refresh it, your password is asked again before anything is shown.", "lock.now": "Lock now", "set.signOut": "Sign out",
    "item.edit": "Edit", "item.delete": "Delete", "item.save": "Save changes", "item.saved": "Saved", "item.deleted": "Deleted",
    "item.editMem": "Edit memory", "item.editGift": "Edit gift", "item.editDate": "Edit special date",
    "item.f.caption": "Caption", "item.f.title": "Title", "item.f.message": "Message", "item.f.date": "Date", "item.f.note": "Note",
    "item.delTitle": "Delete this?", "item.delText": "It disappears from the app for both of you. A private copy stays safely in the database.",
    "item.needTitle": "Please write a title.", "item.needDate": "Please choose a date.", "item.needUpdate": "Editing needs the database update (migration 005) first.",
    "status.online": "Online", "status.offline": "Offline", "status.lastSeen": "Last seen {when}",
    "time.justNow": "just now", "time.todayAt": "today at {time}", "time.yesterdayAt": "yesterday at {time}", "time.dateAt": "{date} at {time}", "time.dayAt": "{day} at {time}",
    "mem.eyebrow": "COLLECT THE MOMENTS", "mem.title": "Our memory book",
    "mem.sub": "One photo, one thought, one moment at a time.",
    "mem.placeholder": "What should we remember about today?", "mem.add": "＋ Add a photo, video or file", "mem.save": "Save memory ↗",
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
    "gifts.addFile": "＋ Add a photo, video or file", "gifts.send": "Send this little gift ♡",
    "gifts.boxEyebrow": "KEPT WITH LOVE", "gifts.boxTitle": "Our gift box",
    "gifts.empty": "The gift box is waiting for its first surprise. ♡",
    "gifts.defaultMsg": "A little love, just because.", "gifts.open": "Open your gift ↗",
    "gifts.byYou": "Sent by you", "gifts.forYou": "A gift for you",
    "gifts.needMedia": "Choose a photo or video for this gift.", "gifts.sent": "Your little gift has been sent. ♡",
    "footer.text": "made for two, kept with care",
    "up.done": "Uploaded", "up.failed": "Upload failed",
    "file.download": "Download", "file.file": "File", "file.audio": "Audio", "upload.empty": "This file is empty.", "upload.imageOnly": "Please choose a photo (JPG, PNG, WebP, GIF or AVIF).",
    "bk.title": "Backup", "bk.hint": "Keep a copy of our story on your own phone or computer. Photos and videos come as one ZIP file, exactly as they were sent. Messages come as a page or a text file you can simply read.", "bk.media": "Photos and videos (ZIP)", "bk.msgHtml": "Messages (readable page)", "bk.msgTxt": "Messages (text file)", "bk.json": "Full technical copy (JSON, for developers)",
    "bk.progress": "Downloading {n} of {total}…", "bk.zipping": "Packing the ZIP file…", "bk.none": "There are no photos or videos yet.", "bk.doneMedia": "Done: {n} file(s) saved in the ZIP.", "bk.doneErr": "{bad} file(s) could not be downloaded. They are listed in ERRORS.txt inside the ZIP. Try again later.", "bk.doneMsg": "Messages saved: {n}.", "bk.big": "The ZIP is big. Keep this page open until it finishes.",
    "bk.chatTitle": "Our chat", "bk.count": "Messages", "bk.photo": "Photo", "bk.video": "Video", "bk.deleted": "deleted message", "bk.edited": "edited", "bk.replyTo": "Reply to",
    "export.btn": "Download a backup of our story", "export.done": "Backup downloaded. Keep it somewhere safe. ♡", "export.working": "Preparing your backup…",
    "day.today": "Today", "day.yesterday": "Yesterday",
    "chat.photo": "Photo", "chat.video": "Video", "chat.attach": "Attach a photo, video or file", "chat.attachRemove": "Remove attachment",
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
    "page.settings.eyebrow": "گوشهٔ شما", "page.settings.title": "تنظیمات", "set.open": "تنظیمات",
    "set.eyebrow": "گوشهٔ شما", "set.title": "تنظیمات", "set.sub": "عکس پروفایل، نام، اطلاعات ورود و عکس صفحهٔ اصلی.",
    "set.profile": "پروفایل", "set.avatarPick": "انتخاب عکس", "set.avatarRemove": "برداشتن عکس",
    "set.avatarHint": "هر عکسی خوب است: خودمان آن را گرد می‌بریم و کوچک می‌کنیم. بدون عکس، حرف اول نامتان نمایش داده می‌شود.",
    "set.name": "نام شما", "set.saveName": "ذخیرهٔ نام", "set.saving": "در حال ذخیره…", "set.nameSaved": "نام ذخیره شد ✓", "set.nameBad": "نام باید بین ۱ تا ۴۰ نویسه باشد.",
    "set.avatarSaved": "عکس به‌روز شد ✓", "set.avatarRemoved": "عکس برداشته شد",
    "set.home": "عکس صفحهٔ اصلی", "set.homeHint": "این همان عکس بزرگ صفحهٔ «خانه» است. بهترین اندازه: ۱۶۰۰ × ۹۰۰ پیکسل (افقی، ۱۶:۹). هر عکسی را می‌پذیریم و خودمان اندازه‌اش را تنظیم می‌کنیم. بخش مهم عکس را وسط بگذارید، چون گوشی وسط عکس را نشان می‌دهد. نوشته‌ها روی عکس می‌مانند.",
    "set.homePick": "انتخاب عکس", "set.homeReset": "برگشت به عکس اصلی", "set.homeSaved": "عکس صفحهٔ اصلی برای هر دوی شما عوض شد ✓", "set.homeResetDone": "عکس اصلی برگشت",
    "set.emailTitle": "ایمیل", "set.emailNow": "ایمیل فعلی:", "set.newEmail": "نشانی ایمیل جدید", "set.curPass": "رمز عبور فعلی", "set.changeEmail": "تغییر ایمیل",
    "set.emailBad": "یک نشانی ایمیل درست وارد کنید.", "set.emailSame": "این همان ایمیل فعلی شماست.",
    "set.emailSent": "پیوند تأیید به {email} فرستاده شد. آن را باز کنید (و اگر به ایمیل قبلی‌تان هم چیزی آمد، آن را هم تأیید کنید). تغییر بعد از آن کامل می‌شود. تا آن موقع با ایمیل قبلی وارد شوید.",
    "set.passTitle": "رمز عبور", "set.newPass": "رمز عبور جدید", "set.newPass2": "تکرار رمز عبور جدید", "set.changePass": "تغییر رمز عبور",
    "set.passShort": "رمز جدید باید دست‌کم ۸ نویسه باشد.", "set.passMismatch": "دو رمز جدید یکسان نیستند.", "set.passSame": "رمز جدید باید با رمز فعلی فرق داشته باشد.",
    "set.passDone": "رمز عبور عوض شد ✓ دفعهٔ بعد با رمز جدید وارد شوید.", "set.wrongPass": "رمز عبور فعلی درست نیست.", "set.needPass": "رمز عبور فعلی را بنویسید.",
    "set.needUpdate": "این کار به آخرین به‌روزرسانی دیتابیس (migration 004) نیاز دارد.", "set.imgError": "این عکس خوانده نشد. یک JPG یا PNG امتحان کنید.",
    "news.title": "تا نبودی", "news.sub": "چه چیزی از آخرین بازدیدت تازه شده", "news.clear": "همه را دیدم",
    "news.msg1": "۱ پیام جدید", "news.msgN": "{n} پیام جدید", "news.mem1": "۱ خاطره جدید", "news.memN": "{n} خاطره جدید",
    "news.date1": "۱ روز مهم جدید", "news.dateN": "{n} روز مهم جدید", "news.gift1": "۱ هدیه جدید", "news.giftN": "{n} هدیه جدید",
    "news.from": "از {name}", "toast.msg": "{name}: {text}", "toast.gift": "{name} یک هدیه فرستاد: {title}", "toast.memory": "{name} یک خاطره اضافه کرد", "toast.date": "{name} یک روز مهم اضافه کرد: {title}",
    "auth.welcomeBack": "خوش برگشتی", "auth.welcomeSub": "برای ادامه رمز عبورت را بزن.", "auth.lockedTitle": "قفل شد", "auth.lockedSub": "از برنامه بیرون رفتی و خودش قفل شد. برای باز کردن رمز عبورت را بزن.",
    "auth.unlock": "باز کردن قفل", "auth.otherEmail": "ورود با ایمیل دیگر", "auth.lockedOut": "تو نیستی؟ خروج", "auth.wrongPass": "رمز عبور درست نیست.", "auth.helloName": "سلام {name}",
    "lock.title": "قفل برنامه", "lock.toggle": "وقتی از برنامه بیرون می‌روم قفل شود", "lock.hint": "اگر ۳۰ ثانیه از برنامه بیرون بروی، صفحه را ببندی یا تازه کنی، قبل از نمایش هر چیزی دوباره رمز عبور پرسیده می‌شود.", "lock.now": "همین الان قفل کن", "set.signOut": "خروج از حساب",
    "item.edit": "ویرایش", "item.delete": "حذف", "item.save": "ذخیره تغییرات", "item.saved": "ذخیره شد", "item.deleted": "حذف شد",
    "item.editMem": "ویرایش خاطره", "item.editGift": "ویرایش هدیه", "item.editDate": "ویرایش روز مهم",
    "item.f.caption": "متن", "item.f.title": "عنوان", "item.f.message": "پیام", "item.f.date": "تاریخ", "item.f.note": "یادداشت",
    "item.delTitle": "این حذف شود؟", "item.delText": "برای هر دوی شما از برنامه ناپدید می‌شود. یک نسخه خصوصی امن در پایگاه داده می‌ماند.",
    "item.needTitle": "لطفاً یک عنوان بنویس.", "item.needDate": "لطفاً یک تاریخ انتخاب کن.", "item.needUpdate": "برای ویرایش اول باید پایگاه داده به‌روز شود (migration شماره ۵).",
    "status.online": "آنلاین", "status.offline": "آفلاین", "status.lastSeen": "آخرین بازدید {when}",
    "time.justNow": "هم‌اکنون", "time.todayAt": "امروز ساعت {time}", "time.yesterdayAt": "دیروز ساعت {time}", "time.dateAt": "{date} ساعت {time}", "time.dayAt": "{day} ساعت {time}",
    "mem.eyebrow": "لحظه‌ها را جمع کنید", "mem.title": "دفتر خاطرات ما",
    "mem.sub": "یک عکس، یک فکر، هر بار یک لحظه.",
    "mem.placeholder": "از امروز چه چیزی را به یاد بسپاریم؟", "mem.add": "＋ افزودن عکس، ویدئو یا فایل", "mem.save": "ذخیره خاطره ↗",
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
    "gifts.addFile": "＋ افزودن عکس، ویدئو یا فایل", "gifts.send": "ارسال این هدیه کوچک ♡",
    "gifts.boxEyebrow": "نگه‌داشته‌شده با عشق", "gifts.boxTitle": "جعبه هدیه‌های ما",
    "gifts.empty": "جعبه هدیه منتظر اولین سورپرایز است. ♡",
    "gifts.defaultMsg": "کمی عشق، همین‌طوری.", "gifts.open": "باز کردن هدیه ↗",
    "gifts.byYou": "ارسال‌شده توسط شما", "gifts.forYou": "یک هدیه برای شما",
    "gifts.needMedia": "برای این هدیه عکس یا ویدئو انتخاب کنید.", "gifts.sent": "هدیه کوچکتان ارسال شد. ♡",
    "footer.text": "ساخته‌شده برای دو نفر، نگه‌داری‌شده با مراقبت",
    "up.done": "بارگذاری شد", "up.failed": "بارگذاری ناموفق بود",
    "file.download": "دانلود", "file.file": "فایل", "file.audio": "صدا", "upload.empty": "این فایل خالی است.", "upload.imageOnly": "لطفاً یک عکس انتخاب کن (JPG، PNG، WebP، GIF یا AVIF).",
    "bk.title": "پشتیبان‌گیری", "bk.hint": "یک نسخه از داستان ما را روی گوشی یا کامپیوتر خودت نگه دار. عکس‌ها و ویدیوها در یک فایل ZIP و دقیقاً همان‌طور که فرستاده شده‌اند می‌آیند. پیام‌ها هم به صورت یک صفحه یا فایل متنی قابل‌خواندن هستند.", "bk.media": "عکس‌ها و ویدیوها (ZIP)", "bk.msgHtml": "پیام‌ها (صفحهٔ قابل‌خواندن)", "bk.msgTxt": "پیام‌ها (فایل متنی)", "bk.json": "نسخهٔ کامل فنی (JSON، برای برنامه‌نویس‌ها)",
    "bk.progress": "در حال دانلود {n} از {total}…", "bk.zipping": "در حال بستن فایل ZIP…", "bk.none": "هنوز عکس یا ویدیویی نیست.", "bk.doneMedia": "تمام شد: {n} فایل در ZIP ذخیره شد.", "bk.doneErr": "{bad} فایل دانلود نشد. نامشان در فایل ERRORS.txt داخل ZIP هست. بعداً دوباره امتحان کن.", "bk.doneMsg": "پیام‌های ذخیره‌شده: {n}.", "bk.big": "حجم ZIP زیاد است. تا پایان کار این صفحه را باز نگه دار.",
    "bk.chatTitle": "گفتگوی ما", "bk.count": "تعداد پیام‌ها", "bk.photo": "عکس", "bk.video": "ویدیو", "bk.deleted": "پیام حذف‌شده", "bk.edited": "ویرایش‌شده", "bk.replyTo": "پاسخ به",
    "export.btn": "دانلود پشتیبانِ داستان ما", "export.done": "پشتیبان دانلود شد. آن را جای امنی نگه دارید. ♡", "export.working": "در حال آماده‌سازی پشتیبان…",
    "day.today": "امروز", "day.yesterday": "دیروز",
    "chat.photo": "عکس", "chat.video": "ویدئو", "chat.attach": "افزودن عکس، ویدئو یا فایل", "chat.attachRemove": "حذف پیوست",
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
export const weekdayLabel = (d) => d.toLocaleDateString(locale(), { weekday: "short", year: "numeric", month: "short", day: "numeric" });

const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

// "Sat, Dec 19, 2026 at 09:48 PM"  (Persian: Jalali date + Persian digits)
// Last seen is always shown in Iran time. Within two days: only the weekday and the hour ("Saturday at 09:48 PM").
// Two days or more: the date as well.
const IRAN = "Asia/Tehran";
export function lastSeenLabel(value) {
  const d = new Date(value);
  const time = d.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit", timeZone: IRAN });
  const day = d.toLocaleDateString(locale(), { weekday: "long", timeZone: IRAN });
  if (Date.now() - d.getTime() < 2 * 86400000) return t("time.dayAt", { day, time });
  const date = d.toLocaleDateString(locale(), { weekday: "short", year: "numeric", month: "short", day: "numeric", timeZone: IRAN });
  return t("time.dateAt", { date, time });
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
