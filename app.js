import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.95.0/+esm";

/*
  Add your Supabase Project URL and Publishable key below.
  Never put a service_role / secret key in this file.
*/
const SUPABASE_URL = "https://iqfscixtipjtqzayfyhw.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_Usqxiy0rngKiHMF6G-kqvw_BHlyCw-6";
const BUCKET = "couple-media";
console.log("MY LOVE APP VERSION: 123");
console.log("SUPABASE CONFIGURED:", configured());
const $ = (id) => document.getElementById(id);
const appState = { supabase:null, user:null, profile:null, coupleId:null, partner:null, channel:null, authMode:"signin", signedUrls:new Map() };
const escapeHtml = (value="") => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dateLabel = (value) => new Date(value).toLocaleDateString(undefined,{year:"numeric",month:"short",day:"numeric"});
const timeLabel = (value) => new Date(value).toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit"});
const toast = (message) => { const el=$("toast"); el.textContent=message; el.classList.add("show"); setTimeout(()=>el.classList.remove("show"),2800); };
const show = (id) => $(id).classList.remove("hidden");
const hide = (id) => $(id).classList.add("hidden");
function configured(){return !SUPABASE_URL.startsWith("PASTE_") && !SUPABASE_PUBLISHABLE_KEY.startsWith("PASTE_");}
function setAuthMessage(message,isError=false){const el=$("auth-message");el.textContent=message;el.classList.remove("hidden");el.style.background=isError?"#fae9e8":"#edf4ea";el.style.color=isError?"#9a4f4f":"#55734e";}
function setPage(page){
  document.querySelectorAll(".page").forEach(x=>x.classList.toggle("active",x.id===`page-${page}`));
  document.querySelectorAll("[data-page]").forEach(x=>x.classList.toggle("active",x.dataset.page===page));
  const titles={home:["A LITTLE HELLO","Our little world"],chat:["JUST BETWEEN US","Our conversation"],memories:["THE MOMENTS WE KEEP","Our memory book"],dates:["THE DAYS WE KEEP","Special dates"],gifts:["A LITTLE SOMETHING","Little gifts"]};
  $("top-eyebrow").textContent=titles[page][0];$("page-title").textContent=titles[page][1];
  if(page==="chat") loadMessages(); if(page==="memories") loadPosts(); if(page==="dates") loadEvents(); if(page==="gifts") loadGifts();
}
function friendlyError(error){console.error(error);return error?.message||"Something went wrong. Please try again.";}
async function boot(){
  if(!configured()){show("auth-view");$("auth-message").textContent="Setup needed: add your Supabase URL and Publishable key in app.js, then refresh.";show("auth-message");return;}
  appState.supabase=createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY);
  const {data:{session}}=await appState.supabase.auth.getSession();
  appState.supabase.auth.onAuthStateChange((_event,session)=>{if(session?.user){appState.user=session.user;setTimeout(loadAccount,0);}else{appState.user=null;show("auth-view");hide("main-view");hide("setup-view");}});
  if(session?.user){appState.user=session.user;await loadAccount();}
  $("today-label").textContent=new Date().toLocaleDateString(undefined,{weekday:"short",month:"short",day:"numeric"});
}
async function loadAccount(){
  hide("auth-view");hide("main-view");hide("setup-view");
  const {data:members,error}=await appState.supabase.from("couple_members").select("couple_id,display_name").eq("user_id",appState.user.id).limit(1);
  if(error){setAuthMessage(friendlyError(error),true);show("auth-view");return;}
  if(!members?.length){show("setup-view");return;}
  appState.coupleId=members[0].couple_id;appState.profile=members[0];
  const {data:allMembers}=await appState.supabase.from("couple_members").select("user_id,display_name").eq("couple_id",appState.coupleId);
  appState.partner=(allMembers||[]).find(m=>m.user_id!==appState.user.id)||null;
  const display=members[0].display_name||appState.user.email?.split("@")[0]||"You";
  $("side-name").textContent=display;$("top-name").textContent=display;$("side-avatar").textContent=display[0].toUpperCase();$("top-avatar").textContent=display[0].toUpperCase();
  hide("auth-view");hide("setup-view");show("main-view");setPage("home");subscribeRealtime();await loadHome();
}
function subscribeRealtime(){
  if(appState.channel)appState.supabase.removeChannel(appState.channel);
  appState.channel=appState.supabase.channel(`couple-${appState.coupleId}`)
    .on("postgres_changes",{event:"*",schema:"public",table:"messages",filter:`couple_id=eq.${appState.coupleId}`},()=>{if($("page-chat").classList.contains("active"))loadMessages();else $("chat-dot").classList.remove("hidden");})
    .on("postgres_changes",{event:"*",schema:"public",table:"posts",filter:`couple_id=eq.${appState.coupleId}`},()=>{loadHome();if($("page-memories").classList.contains("active"))loadPosts();})
    .on("postgres_changes",{event:"*",schema:"public",table:"special_dates",filter:`couple_id=eq.${appState.coupleId}`},()=>{loadHome();if($("page-dates").classList.contains("active"))loadEvents();})
    .on("postgres_changes",{event:"*",schema:"public",table:"gifts",filter:`couple_id=eq.${appState.coupleId}`},()=>{if($("page-gifts").classList.contains("active"))loadGifts();})
    .subscribe();
}
async function signedUrl(path){
  if(!path)return null;
  if(appState.signedUrls.has(path))return appState.signedUrls.get(path);
  const {data,error}=await appState.supabase.storage.from(BUCKET).createSignedUrl(path,3600);
  if(error){console.warn(error);return null;}
  appState.signedUrls.set(path,data.signedUrl);return data.signedUrl;
}
async function uploadFile(file,folder){
  if(!file)return null;
  const max=50*1024*1024;
  if(file.size>max)throw new Error("Please choose a file smaller than 50 MB.");
  if(!file.type.startsWith("image/")&&!file.type.startsWith("video/"))throw new Error("Only images and videos are supported.");
  const ext=(file.name.split(".").pop()||"bin").toLowerCase().replace(/[^a-z0-9]/g,"");
  const path=`${appState.coupleId}/${folder}/${crypto.randomUUID()}.${ext}`;
  const {error}=await appState.supabase.storage.from(BUCKET).upload(path,file,{cacheControl:"3600",upsert:false,contentType:file.type});
  if(error)throw error;
  return path;
}
async function loadHome(){await Promise.all([loadEvents("home-countdowns"),loadPosts("home-memories",3)]);}
async function loadMessages(){
  $("chat-dot").classList.add("hidden");
  const {data,error}=await appState.supabase.from("messages").select("*").eq("couple_id",appState.coupleId).order("created_at",{ascending:true}).limit(150);
  if(error){$("messages-list").innerHTML=`<div class="empty-state">${escapeHtml(friendlyError(error))}</div>`;return;}
  $("messages-list").innerHTML=(data||[]).map(m=>`<div class="message ${m.sender_id===appState.user.id?"mine":""}">${escapeHtml(m.body)}<time>${timeLabel(m.created_at)}</time></div>`).join("")||`<div class="empty-state">Your conversation starts with a hello. ♡</div>`;
  $("messages-list").scrollTop=$("messages-list").scrollHeight;
}
async function loadPosts(target="memories-grid",limit=30){
  const el=$(target);if(!el)return;
  const {data,error}=await appState.supabase.from("posts").select("*").eq("couple_id",appState.coupleId).order("created_at",{ascending:false}).limit(limit);
  if(error){el.innerHTML=`<div class="empty-card">${escapeHtml(friendlyError(error))}</div>`;return;}
  if(!data?.length){el.innerHTML=`<div class="empty-card">Your memory book is waiting for its first page. ♡</div>`;return;}
  const cards=await Promise.all(data.map(async p=>{const url=await signedUrl(p.media_path);let media=url?(p.media_type?.startsWith("video/")?`<video controls playsinline src="${url}"></video>`:`<img alt="A shared memory" src="${url}" style="width:100%;height:100%;object-fit:cover">`):"♡";return `<article class="memory-card"><div class="memory-media">${media}</div><div class="memory-copy"><p>${escapeHtml(p.caption||"A moment worth keeping.")}</p><small>${dateLabel(p.created_at)}</small></div></article>`;}));
  el.innerHTML=cards.join("");
}
async function loadEvents(target="dates-grid"){
  const el=$(target);if(!el)return;
  const {data,error}=await appState.supabase.from("special_dates").select("*").eq("couple_id",appState.coupleId).order("event_date",{ascending:true});
  if(error){el.innerHTML=`<div class="empty-card">${escapeHtml(friendlyError(error))}</div>`;return;}
  if(!data?.length){el.innerHTML=`<div class="empty-card">Add a date that means something to both of you. ♡</div>`;return;}
  const now=new Date();now.setHours(0,0,0,0);
  const cards=await Promise.all(data.map(async e=>{const cover=await signedUrl(e.cover_path);const targetDate=new Date(`${e.event_date}T00:00:00`);let next=new Date(targetDate);if(next<now){next.setFullYear(now.getFullYear());if(next<now)next.setFullYear(now.getFullYear()+1);}const days=Math.ceil((next-now)/86400000);return `<article class="countdown-card"><div class="countdown-cover" ${cover?`style="background-image:url('${cover}')"`:""}></div><div class="countdown-body"><h4>${escapeHtml(e.title)}</h4><div class="countdown-number">${days===0?"Today!":days}<small>${days===0?"":" days to go"}</small></div><div class="countdown-note">${escapeHtml(e.note||dateLabel(e.event_date))}</div></div></article>`;}));
  el.innerHTML=cards.join("");
}
async function loadGifts(){
  const el=$("gifts-grid");const {data,error}=await appState.supabase.from("gifts").select("*").eq("couple_id",appState.coupleId).order("created_at",{ascending:false});
  if(error){el.innerHTML=`<div class="empty-card">${escapeHtml(friendlyError(error))}</div>`;return;}
  if(!data?.length){el.innerHTML=`<div class="empty-card">The gift box is waiting for its first surprise. ♡</div>`;return;}
  const icons={nickname:"♡",letter:"✉",media:"✧"};
  const cards=await Promise.all(data.map(async g=>{const url=await signedUrl(g.media_path);let media=url?`<p><a href="${url}" target="_blank" rel="noopener">Open your gift ↗</a></p>`:"";return `<article class="gift-card"><div class="gift-icon">${icons[g.gift_type]||"♡"}</div><h4>${escapeHtml(g.title)}</h4><p>${escapeHtml(g.message||"A little love, just because.")}</p>${media}<small>${g.sender_id===appState.user.id?"Sent by you":"A gift for you"} · ${dateLabel(g.created_at)}</small></article>`;}));
  el.innerHTML=cards.join("");
}
async function submitMessage(event){event.preventDefault();const input=$("message-input");const body=input.value.trim();if(!body)return;input.disabled=true;const {error}=await appState.supabase.from("messages").insert({couple_id:appState.coupleId,sender_id:appState.user.id,body});input.disabled=false;if(error){toast(friendlyError(error));return;}input.value="";await loadMessages();}
async function submitPost(event){event.preventDefault();const caption=$("post-caption").value.trim();const file=$("post-file").files[0];if(!caption&&!file){toast("Add a note or choose a photo first.");return;}const button=event.submitter;button.disabled=true;try{const path=await uploadFile(file,"memories");const {error}=await appState.supabase.from("posts").insert({couple_id:appState.coupleId,author_id:appState.user.id,caption,media_path:path,media_type:file?.type||null});if(error)throw error;$("post-caption").value="";$("post-file").value="";$("post-file-name").textContent="";toast("A new memory has been saved. ♡");await loadPosts();await loadPosts("home-memories",3);}catch(e){toast(friendlyError(e));}finally{button.disabled=false;}}
async function submitEvent(event){event.preventDefault();const button=event.submitter;button.disabled=true;try{const file=$("event-file").files[0];const cover=await uploadFile(file,"dates");const {error}=await appState.supabase.from("special_dates").insert({couple_id:appState.coupleId,created_by:appState.user.id,title:$("event-title").value.trim(),event_date:$("event-date").value,note:$("event-note").value.trim(),cover_path:cover});if(error)throw error;event.target.reset();toast("Your special date has been added. ♡");await loadEvents();await loadEvents("home-countdowns");}catch(e){toast(friendlyError(e));}finally{button.disabled=false;}}
async function submitGift(event){event.preventDefault();const button=event.submitter;button.disabled=true;try{const type=document.querySelector('input[name="gift-type"]:checked').value;const file=$("gift-file").files[0];if(type==="media"&&!file)throw new Error("Choose a photo or video for this gift.");const path=await uploadFile(file,"gifts");const {error}=await appState.supabase.from("gifts").insert({couple_id:appState.coupleId,sender_id:appState.user.id,receiver_id:appState.partner?.user_id||null,gift_type:type,title:$("gift-title").value.trim(),message:$("gift-message").value.trim(),media_path:path});if(error)throw error;event.target.reset();hide("gift-file-label");toast("Your little gift has been sent. ♡");await loadGifts();}catch(e){toast(friendlyError(e));}finally{button.disabled=false;}}
function bindUI(){
  $("auth-switch").addEventListener("click",()=>{appState.authMode=appState.authMode==="signin"?"signup":"signin";const signup=appState.authMode==="signup";$("auth-title").textContent=signup?"A new little beginning.":"Come on in.";$("auth-subtitle").textContent=signup?"Create your account to enter your private space.":"A softer place to keep your favorite person close.";$("auth-submit").innerHTML=signup?'Create account <span>↗</span>':'Sign in <span>↗</span>';$("auth-switch-label").textContent=signup?"Already have an account?":"New to My Love?";$("auth-switch").textContent=signup?"Sign in":"Create an account";$("name-field").classList.toggle("hidden",!signup);$("auth-password").autocomplete=signup?"new-password":"current-password";});
  $("auth-form").addEventListener("submit",async e=>{e.preventDefault();if(!appState.supabase){toast("Add your Supabase settings in app.js first.");return;}const email=$("auth-email").value.trim(),password=$("auth-password").value;const btn=$("auth-submit");btn.disabled=true;try{if(appState.authMode==="signup"){const {data,error}=await appState.supabase.auth.signUp({email,password,options:{data:{display_name:$("auth-name").value.trim()}}});if(error)throw error;if(!data.session){setAuthMessage("Account created. Check your email to confirm it, then sign in.");}else{toast("Account created. Welcome to My Love.");}}else{const {error}=await appState.supabase.auth.signInWithPassword({email,password});if(error)throw error;}}catch(err){setAuthMessage(friendlyError(err),true);}finally{btn.disabled=false;}});
  $("setup-refresh").addEventListener("click",loadAccount);$("setup-signout").addEventListener("click",()=>appState.supabase.auth.signOut());$("signout").addEventListener("click",()=>appState.supabase.auth.signOut());
  document.querySelectorAll("[data-page]").forEach(b=>b.addEventListener("click",()=>setPage(b.dataset.page)));
  document.querySelectorAll("[data-go]").forEach(b=>b.addEventListener("click",()=>setPage(b.dataset.go)));
  $("message-form").addEventListener("submit",submitMessage);$("post-form").addEventListener("submit",submitPost);$("event-form").addEventListener("submit",submitEvent);$("gift-form").addEventListener("submit",submitGift);
  $("post-file").addEventListener("change",e=>$("post-file-name").textContent=e.target.files[0]?.name||"");
  document.querySelectorAll('input[name="gift-type"]').forEach(r=>r.addEventListener("change",()=>{const needs=r.value==="media"&&r.checked;$("gift-file-label").classList.toggle("hidden",!needs);}));
  $("profile-chip").addEventListener("click",()=>toast(`Signed in as ${appState.user?.email||"you"}`));
}
bindUI();boot();

if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) { window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(console.warn)); }
