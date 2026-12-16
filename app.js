/* =====================================================================
   STORES REQUISITION - app.js
   Plain JavaScript (no framework, no build step), loaded by index.html.
   Data lives in Firebase Firestore (compat SDK 10.12.2, loaded in index.html).
   See CODE-GUIDE.md for the full map, data model and glossary.

   FILE LAYOUT (search for the section titles below, they appear as
   comment lines of the form: ---------- title ----------):
     config + helpers      Firebase config (FB), core helpers, data load/save (mut)
     passwords, login      sign-in flow
     icons                 icon paths (IP) and ic(name,size)
     v4 helpers            roles, photos, splash
     shell                 page frame per role: header, tabs, go(), swapView()
     shop / cart           requester shopping and cart, approver choice
     requests              approvals, release, all requests
     RS history, receipt   history view and the printable RS slip
     export, Records       CSV/print exports and the Records tab
     activity log          admin log
     help + tour           Help Center and guided tour
     stock                 stock list and editing
     live + notifications  real-time updates, bell, sounds
     cross-device sync     cart and read marks synced through doc ud_<email>
     Settings              account, notifications, roles
     inbox, stock history, users

   QUICK GLOSSARY OF SHORT NAMES
     D        the shared database document (users, reqs, codes, log, cfg)
     U        the signed-in user (U.role = active role, U.roles = all roles)
     r / l    a request / one line of a request;  i = a catalog item;  c = a cart line
     mut(fn)  the safe way to change D: reloads, applies fn, saves, then refreshes
     lg(text) add an entry to the activity log (inside mut)
     go(view) switch tab;  shell() builds the whole page;  swapView() swaps content only
     nm(email) name of a user;  rsn(id) 5-digit RS number;  dt(v) date;  tg(r) status tag
     mine(r)  is this request visible to me?  needs(r)  does it need my action?
     ic(n,s)  icon n at size s;  esc(s) HTML-escape;  money(v) 2-decimal peso amount
   ===================================================================== */
/* ===== VERSION + RELEASE NOTES =====
   To publish an update: add a new entry at the TOP of RELEASES (newest first),
   raise the stores-shell-vN number in sw.js, then upload the files.
   Users see a "new version" bar, and a "What's new" notification in the bell. */
const RELEASES = [
  {
    v: "5.2",
    d: "2026-12-05",
    notes: [
      "Admins can edit cost centers and GL accounts in Settings > Charge codes",
      "Sign in with Google (Microsoft sign-in is ready to switch on)",
      "Storekeepers can add new items and remove or replace item photos",
    ],
  },
  {
    v: "5.1",
    d: "2026-12-05",
    notes: [
      "Sign in with Google (Microsoft sign-in is ready to switch on)",
      "Storekeepers can add new items, and remove or replace item photos",
      "Item name and unit can now be corrected in Stock",
      "Add-to-cart animation is back and works on every screen size",
    ],
  },
  {
    v: "5.0",
    d: "2026-12-04",
    notes: [
      "Wider layout on PC and a cleaner phone header with an account menu",
      "Your cart and read notifications now sync between your phone and PC",
      "Choose whether all selected approvers or any one approver must approve",
      "Pick your notification sound in Settings",
      "New RS receipt that matches the paper slip, plus a new Help Center and guided tour",
    ],
  },
];
const APP_VERSION = RELEASES[0].v;

/* ===== SHARED DATABASE (Firebase Firestore) =====
   Paste your Firebase web-app settings below, exactly like in E-Gate Pass. */
const FB = {
  apiKey: "AIzaSyC241VT08pS7DYQBz1fW10foCvsEByXqL4",
  authDomain: "rsnpitf.firebaseapp.com",
  projectId: "rsnpitf",
  storageBucket: "rsnpitf.firebasestorage.app",
  messagingSenderId: "145450433572",
  appId: "1:145450433572:web:486f42ebc6bb864922ecb1",
};
/* Sign-in buttons on the login screen. Turn each on only after enabling that provider in
   Firebase console > Authentication > Sign-in method (Microsoft also needs an Entra app registration). */
const SSO = { google: true, microsoft: false };
if (!FB.apiKey) {
  document.getElementById("app").innerHTML =
    '<div class="card" style="max-width:440px;margin:10vh auto"><h2>Setup needed</h2><p>Paste your Firebase settings into the FB line of index.html (see the guide).</p></div>';
  throw new Error("Firebase settings missing");
}
firebase.initializeApp(FB);
const DB = firebase.firestore(),
  REF = DB.collection("stores").doc("main"),
  IC = DB.collection("stores_items");
const $ = (s) => document.querySelector(s),
  esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
    );
const money = (v) =>
  Number(v || 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const toast = (t) => {
  const m = $("#msg");
  m.textContent = t;
  m.style.display = "block";
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (m.style.display = "none"), 3500);
};
let D,
  U = null,
  ITEMS = [],
  IDX = {},
  view = "catalog",
  cart = [],
  q = "",
  found = [];
try {
  cart = JSON.parse(localStorage.getItem("cart") || "[]").filter((c) => c.m != "_demo");
} catch (e) {}
const saveCart = () => {
  try {
    localStorage.setItem("cart", JSON.stringify(cart));
  } catch (e) {}
  pushCart();
};
const CODES = [
  { "s": "Engineering - M&I and E&A", "k": "cc", "c": "526713816", "l": "" },
  { "s": "Engineering - M&I and E&A", "k": "gl", "c": "3647485", "l": "Operating Supplies" },
  { "s": "Engineering - M&I and E&A", "k": "gl", "c": "8124653", "l": "PPE" },
  { "s": "Engineering - IS", "k": "cc", "c": "494471898", "l": "Water" },
  { "s": "Engineering - IS", "k": "cc", "c": "451066661", "l": "Waste Water Treatment" },
  { "s": "Engineering - IS", "k": "cc", "c": "114183786", "l": "Steam" },
  { "s": "Engineering - IS", "k": "cc", "c": "818214358", "l": "Refrigeration" },
  { "s": "Engineering - IS", "k": "cc", "c": "640039811", "l": "Compressed Air" },
  { "s": "Engineering - IS", "k": "gl", "c": "3647485", "l": "Operating Supplies" },
  { "s": "Engineering - IS", "k": "gl", "c": "8124653", "l": "PPE" },
  { "s": "Engineering - Project", "k": "cc", "c": "698885963", "l": "" },
  { "s": "Engineering - Project", "k": "gl", "c": "3647485", "l": "Operating Supplies" },
  { "s": "Engineering - Project", "k": "gl", "c": "8124653", "l": "PPE" },
  { "s": "Production - Tower 1", "k": "cc", "c": "255854757", "l": "T1 - Process Common" },
  { "s": "Production - Tower 1", "k": "cc", "c": "798445141", "l": "T1 - F/P Common" },
  { "s": "Production - Tower 1", "k": "gl", "c": "3647485", "l": "Operating Supplies" },
  { "s": "Production - Tower 1", "k": "gl", "c": "8124653", "l": "PPE" },
  { "s": "Production - RTD", "k": "cc", "c": "577205236", "l": "RTD - Process Common" },
  { "s": "Production - RTD", "k": "cc", "c": "495009070", "l": "RTD - F/P Common" },
  { "s": "Production - RTD", "k": "gl", "c": "3647485", "l": "Operating Supplies" },
  { "s": "QA", "k": "cc", "c": "299690480", "l": "" },
  { "s": "QA", "k": "gl", "c": "3647485", "l": "Operating Supplies" },
  { "s": "QA", "k": "gl", "c": "8124653", "l": "PPE" },
  { "s": "QA", "k": "gl", "c": "5191228", "l": "Laboratory Materials" },
  { "s": "FSC", "k": "cc", "c": "668858153", "l": "" },
  { "s": "FSC", "k": "gl", "c": "3647485", "l": "Operating Supplies" },
  { "s": "FSC", "k": "gl", "c": "8124653", "l": "PPE" },
  { "s": "SHE", "k": "cc", "c": "144004144", "l": "" },
  { "s": "SHE", "k": "gl", "c": "7026378", "l": "" },
];
const seed = () => ({
  cfg: { domain: "demo.local", seq: 0 },
  codes: CODES,
  reqs: [],
  users: ["admin", "approver", "storekeeper", "requester"].map((r) => ({
    email: r + "@demo.local",
    name: "Demo " + r[0].toUpperCase() + r.slice(1),
    role: r,
    dept: "Stores",
    active: true,
  })),
});
async function loadD() {
  const s = await REF.get();
  if (s.exists) D = s.data();
  else {
    D = seed();
    await REF.set(D);
  }
}
async function mut(fn) {
  LOCK++;
  try {
    await loadD();
    const r = await fn();
    await REF.set(D);
    return r;
  } finally {
    LOCK--;
    if (U && LV) applyD(true);
  }
}

/* ---------- passwords ---------- */
const en = new TextEncoder(),
  hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join(""),
  newSalt = () => hex(crypto.getRandomValues(new Uint8Array(12)));
async function hashPw(p, s) {
  const k = await crypto.subtle.importKey("raw", en.encode(p), "PBKDF2", false, ["deriveBits"]);
  return hex(
    await crypto.subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", salt: en.encode(s), iterations: 100000 },
      k,
      256,
    ),
  );
}
const pwOk = (p) => p.length >= 8 && /[A-Za-z]/.test(p) && /\d/.test(p),
  pwMsg = "Password needs at least 8 characters, with letters and numbers.";

/* ---------- login (same flow as E-Gate Pass) ---------- */
function loginView() {
  $("#app").innerHTML =
    `<div class="lg"><div class="lg-b"><div class="lgc"><img src="logo.png" alt="Nestl&eacute;"><h2>Stores Requisition</h2><p>Technical Store &middot; Tanauan Factory</p></div>
  <div class="lgt"><div class="clk" id="lck2"></div><div class="cdt" id="ldt"></div><span class="onl" id="onl"></span></div>
  <div class="lgb-foot">Nestl&eacute; Philippines Inc.</div></div>
  <div class="lg-f"><h2>Welcome back</h2><p class="sub" style="margin-bottom:14px">Sign in with your company email to continue.</p>
  <label>Company email<div class="inp">${ic("usr", 18)}<input id="em" type="email" autocomplete="username" placeholder="name@${esc(D ? D.cfg.domain : "company.com")}"></div></label>
  <label>Password<div class="inp">${ic("lck", 18)}<input id="pw" type="password" autocomplete="current-password" placeholder="Enter your password"><button type="button" class="eye" id="eyeb" title="Show or hide password" onclick="togglePw()">${ic("eye", 18)}</button></div></label>
  <div id="caps" class="capsw">${ic("alert", 15)} Caps Lock is on</div>
  <button id="lgb" class="b lgbtn" onclick="doLogin()">Sign in</button>${ssoHtml()}
  <div class="lgh">First time? Sign in with your company email and you will be asked to create a password.</div><div class="lgv">Version 4 &middot; Firebase</div></div></div>`;
  const tick = () => {
    const c = $("#lck2");
    if (!c) {
      clearInterval(window._lt);
      return;
    }
    const n = new Date(),
      o = $("#onl"),
      on = navigator.onLine;
    c.textContent = n.toLocaleTimeString("en-PH", { hour: "2-digit", minute: "2-digit" });
    $("#ldt").textContent = n.toLocaleDateString("en-PH", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    });
    o.className = "onl" + (on ? "" : " off");
    o.textContent = on ? "System online" : "No connection";
  };
  clearInterval(window._lt);
  tick();
  window._lt = setInterval(tick, 1000);
  $("#pw").addEventListener("keydown", (e) => {
    if (e.key == "Enter") doLogin();
    $("#caps").style.display = e.getModifierState && e.getModifierState("CapsLock") ? "flex" : "none";
  });
}
function togglePw() {
  const p = $("#pw"),
    h = p.type == "password";
  p.type = h ? "text" : "password";
  $("#eyeb").innerHTML = ic(h ? "eyeoff" : "eye", 18);
}
async function doLogin() {
  const b = $("#lgb");
  if (b) {
    b.disabled = true;
    b.textContent = "Signing in…";
  }
  try {
    await _doLogin();
  } catch (e) {
    toast("Error: " + (e.message || e));
    console.error(e);
  }
  if (b && document.body.contains(b)) {
    b.disabled = false;
    b.textContent = "Sign in";
  }
}
async function _doLogin() {
  await loadD();
  const em = $("#em").value.trim().toLowerCase(),
    pw = $("#pw").value,
    d = D.users.find((x) => x.email == em);
  if (!em.endsWith("@" + D.cfg.domain)) return toast("Use your company email (@" + D.cfg.domain + ")");
  if (!d || !d.active) return toast("Incorrect email or password.");
  if (d.lu && d.lu > Date.now())
    return toast("Too many wrong attempts. Try again in " + Math.ceil((d.lu - Date.now()) / 6e4) + " min.");
  if (!d.pw) return pwModal(em, "Create your password", "This account has no password yet. " + pwMsg);
  if ((await hashPw(pw, d.pw.s)) != d.pw.h) {
    await mut(() => {
      const u = D.users.find((x) => x.email == em);
      u.fl = (u.fl || 0) + 1;
      if (u.fl >= 5) {
        u.lu = Date.now() + 3e5;
        u.fl = 0;
      }
    });
    return toast("Incorrect email or password.");
  }
  if (d.must)
    return pwModal(em, "Choose a new password", "You signed in with a temporary password. " + pwMsg);
  finish(em);
}
/* ---------- Google / Microsoft sign-in (Firebase Authentication) ---------- */
const GLOGO =
  '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>',
  MLOGO =
    '<svg width="18" height="18" viewBox="0 0 21 21" aria-hidden="true"><rect x="1" y="1" width="9" height="9" fill="#f25022"/><rect x="11" y="1" width="9" height="9" fill="#7fba00"/><rect x="1" y="11" width="9" height="9" fill="#00a4ef"/><rect x="11" y="11" width="9" height="9" fill="#ffb900"/></svg>';
function ssoHtml() {
  const b = [];
  if (SSO.google)
    b.push(`<button type="button" class="sso" onclick="ssoLogin('google')">${GLOGO}<span>Continue with Google</span></button>`);
  if (SSO.microsoft)
    b.push(`<button type="button" class="sso" onclick="ssoLogin('microsoft')">${MLOGO}<span>Continue with Microsoft</span></button>`);
  return b.length ? `<div class="orl"><span>or</span></div><div class="ssob">${b.join("")}</div>` : "";
}
function ssoErr(e) {
  const c = (e && e.code) || "";
  if (c == "auth/popup-closed-by-user" || c == "auth/cancelled-popup-request") return "Sign-in was cancelled.";
  if (c == "auth/popup-blocked") return "Your browser blocked the sign-in window. Allow pop-ups for this site and try again.";
  if (c == "auth/unauthorized-domain")
    return "This website address is not authorized yet. In Firebase: Authentication > Settings > Authorized domains.";
  if (c == "auth/operation-not-allowed")
    return "This sign-in method is not turned on yet in Firebase (Authentication > Sign-in method).";
  if (c == "auth/network-request-failed") return "No connection. Check your internet and try again.";
  return "Sign-in failed: " + ((e && e.message) || e);
}
async function ssoLogin(kind) {
  if (!window.firebase || !firebase.auth) return toast("Sign-in service is not available. Check your connection and reload.");
  const prov = kind == "google" ? new firebase.auth.GoogleAuthProvider() : new firebase.auth.OAuthProvider("microsoft.com");
  prov.setCustomParameters({ prompt: "select_account" });
  const btns = [...document.querySelectorAll(".sso")];
  btns.forEach((b) => (b.disabled = true));
  try {
    const r = await firebase.auth().signInWithPopup(prov);
    const em = (r.user.email || "").trim().toLowerCase();
    await loadD();
    const d = D.users.find((x) => x.email == em);
    if (!em || (kind == "google" && !r.user.emailVerified) || !d || !d.active) {
      await firebase.auth().signOut().catch(() => {});
      return toast("This account (" + (em || "no email") + ") is not registered in the system. Ask your admin to add your email.");
    }
    finish(em);
  } catch (e) {
    toast(ssoErr(e));
  } finally {
    btns.forEach((b) => {
      if (document.body.contains(b)) b.disabled = false;
    });
  }
}
function pwModal(em, t, n) {
  $("#modal").innerHTML =
    `<div class="ov"><div class="card"><h2>${t}</h2><p class="muted">${n}</p><label>New password<input id="p1" type="password" autocomplete="new-password"></label><label>Confirm password<input id="p2" type="password" autocomplete="new-password"></label>
  <div class="row" style="margin-top:12px"><button class="b" onclick="savePw('${esc(em)}')">Save and sign in</button><button class="b o" onclick="$('#modal').innerHTML=''">Cancel</button></div></div></div>`;
}
async function savePw(em) {
  const a = $("#p1").value;
  if (!pwOk(a)) return toast(pwMsg);
  if (a != $("#p2").value) return toast("The two passwords do not match.");
  const s = newSalt(),
    h = await hashPw(a, s);
  await mut(() => {
    const u = D.users.find((x) => x.email == em);
    u.pw = { s, h };
    u.must = false;
    u.fl = 0;
  });
  $("#modal").innerHTML = "";
  finish(em);
  toast("Password saved.");
}
function finish(em) {
  U = mkU(D.users.find((x) => x.email == em));
  startLive();
  try {
    sessionStorage.setItem("st_u", em);
  } catch (e) {}
  document.body.classList.add("app");
  applyPrefs();
  view = startPage();
  showSplash("Welcome, " + U.name.split(" ")[0] + "…");
  shell().then(() => {
    setTimeout(hideSplash, 700);
    let s = 0;
    try {
      s = localStorage.getItem("tour_" + em);
    } catch (e) {}
    if (!s) setTimeout(startTour, 500);
  });
}
function logout() {
  try {
    if (window.firebase && firebase.auth) firebase.auth().signOut();
  } catch (e) {}
  stopLive();
  U = null;
  document.documentElement.style.removeProperty("--fs");
  document.body.classList.remove("rm");
  const t = $("#tour");
  if (t) t.remove();
  document.body.classList.remove("app");
  try {
    sessionStorage.removeItem("st_u");
  } catch (e) {}
  loginView();
}

/* ---------- icons ---------- */
const IP = {
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  cart: '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.7 12.4a2 2 0 002 1.6h8.1a2 2 0 002-1.5L21 8H6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  box: '<path d="M21 8l-9-5-9 5v8l9 5 9-5V8zM3 8l9 5 9-5M12 13v8"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 015 .5c0 1.7-2.5 2-2.5 3.5M12 17h.01"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0116 0"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  send: '<path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"/>',
  out: '<path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9"/>',
  dl: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
};
IP.grid =
  '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>';
IP.tool =
  '<path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"/>';
IP.zap = '<path d="M13 2L3 14h9l-1 8 10-12h-9z"/>';
IP.shield = '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>';
IP.drop = '<path d="M12 2.7l5.7 5.7a8 8 0 11-11.4 0z"/>';
IP.cog =
  '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>';
IP.pkg =
  '<path d="M16.5 9.4L7.5 4.2M21 16V8a2 2 0 00-1-1.7l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.7l7 4a2 2 0 002 0l7-4a2 2 0 001-1.7zM3.3 7L12 12l8.7-5M12 22V12"/>';
IP.dots =
  '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>';
IP.usr = '<path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/>';
IP.lck = '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0110 0v4"/>';
IP.eye = '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>';
IP.eyeoff =
  '<path d="M17.9 17.9A10.9 10.9 0 0112 20C5 20 1 12 1 12a18 18 0 015.1-5.9M9.9 4.2A9 9 0 0112 4c7 0 11 8 11 8a18 18 0 01-2.2 3.2M1 1l22 22"/>';
IP.bell = '<path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0"/>';
IP.gear =
  '<path d="M12.22 2h-.44a2 2 0 00-2 2v.18a2 2 0 01-1 1.73l-.43.25a2 2 0 01-2 0l-.15-.08a2 2 0 00-2.73.73l-.22.38a2 2 0 00.73 2.73l.15.1a2 2 0 011 1.72v.51a2 2 0 01-1 1.74l-.15.09a2 2 0 00-.73 2.73l.22.38a2 2 0 002.73.73l.15-.08a2 2 0 012 0l.43.25a2 2 0 011 1.73V20a2 2 0 002 2h.44a2 2 0 002-2v-.18a2 2 0 011-1.73l.43-.25a2 2 0 012 0l.15.08a2 2 0 002.73-.73l.22-.39a2 2 0 00-.73-2.73l-.15-.08a2 2 0 01-1-1.74v-.5a2 2 0 011-1.74l.15-.09a2 2 0 00.73-2.73l-.22-.38a2 2 0 00-2.73-.73l-.15.08a2 2 0 01-2 0l-.43-.25a2 2 0 01-1-1.73V4a2 2 0 00-2-2z"/><circle cx="12" cy="12" r="3"/>';
IP.type = '<path d="M4 7V4h16v3M9 20h6M12 4v16"/>';
IP.home = '<path d="M3 11l9-8 9 8M5 10v10h14V10"/>';
IP.info = '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>';
IP.phone = '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/>';
IP.vol = '<path d="M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 010 7M19 5a9 9 0 010 14"/>';
IP.chev = '<path d="M9 18l6-6-6-6"/>';
IP.back = '<path d="M15 18l-6-6 6-6"/>';
IP.refresh = '<path d="M23 4v6h-6M1 20v-6h6M3.5 9a9 9 0 0114.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0020.5 15"/>';
IP.heart =
  '<path d="M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 00-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 000-7.8z"/>';
IP.camera =
  '<path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/><circle cx="12" cy="13" r="4"/>';
IP.edit = '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/>';
IP.print =
  '<path d="M6 9V2h12v7M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2M6 14h12v8H6z"/>';
IP.receipt = '<path d="M4 2v20l2-1.5L8 22l2-1.5L12 22l2-1.5L16 22l2-1.5L20 22V2zM8 8h8M8 12h8M8 16h5"/>';
IP.truck =
  '<path d="M1 3h15v13H1zM16 8h4l3 3v5h-7"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="19" r="2"/>';
IP.upload = '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>';
IP.alert = '<path d="M12 3l10 18H2zM12 10v5M12 18h.01"/>';
const PLU = {
  pc: "pcs",
  pce: "pcs",
  piece: "pieces",
  set: "sets",
  box: "boxes",
  roll: "rolls",
  pair: "pairs",
  bag: "bags",
  can: "cans",
  bottle: "bottles",
  pail: "pails",
  unit: "units",
  drum: "drums",
  sack: "sacks",
  pack: "packs",
  length: "lengths",
  sheet: "sheets",
  tube: "tubes",
  gallon: "gallons",
  carton: "cartons",
  bundle: "bundles",
  cartridge: "cartridges",
  coil: "coils",
  reel: "reels",
  ream: "reams",
  kit: "kits",
  lot: "lots",
  strip: "strips",
  stick: "sticks",
  piece: "pieces",
};
const pu = (q, u) => {
  u = String(u == null ? "" : u);
  if (Number(q) === 1) return u;
  const p = PLU[u.trim().toLowerCase().replace(/\.$/, "")];
  if (!p) return u;
  const c = u.charAt(0);
  return u === u.toUpperCase() && u !== u.toLowerCase()
    ? p.toUpperCase()
    : c !== c.toLowerCase()
      ? p.charAt(0).toUpperCase() + p.slice(1)
      : p;
};
Object.assign(IP, {
  cart: '<circle cx="8" cy="21" r="1.4"/><circle cx="19" cy="21" r="1.4"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  trash:
    '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><path d="M10 11v6M14 11v6"/>',
  grid: '<rect x="3" y="3" width="7.5" height="7.5" rx="1.8"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.8"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.8"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.8"/>',
  history:
    '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
  clip: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4M12 16h4M8 11h.01M8 16h.01"/>',
  clipcheck:
    '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
  users:
    '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  pulse:
    '<path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/>',
  warehouse:
    '<path d="M22 8.35V20a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8.35A2 2 0 0 1 3.26 6.5l8-3.2a2 2 0 0 1 1.48 0l8 3.2A2 2 0 0 1 22 8.35Z"/><path d="M6 18h12M6 14h12"/><rect x="6" y="10" width="12" height="12"/>',
  store:
    '<path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/><path d="M2 7h20"/><path d="M22 7v3a2 2 0 0 1-2 2 2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 16 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 12 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 8 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 4 12a2 2 0 0 1-2-2V7"/>',
  pkgok:
    '<path d="m16 16 2 2 4-4"/><path d="M21 10V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l2-1.14"/><path d="m7.5 4.27 9 5.15M3.29 7 12 12l8.71-5M12 22V12"/>',
  filetext:
    '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4M10 9H8M16 13H8M16 17H8"/>',
});
IP.info = '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>';
IP.wallet =
  '<path d="M20 12V8H6a2 2 0 0 1 0-4h12v4"/><path d="M4 6v12a2 2 0 0 0 2 2h14v-4"/><path d="M18 12a2 2 0 0 0 0 4h4v-4Z"/>';
const DUO = new Set([
  "bell",
  "box",
  "pkg",
  "shield",
  "drop",
  "user",
  "usr",
  "users",
  "clock",
  "help",
  "info",
  "store",
  "warehouse",
  "pkgok",
  "clip",
  "clipcheck",
  "filetext",
  "grid",
]);
const ic = (n, s = 18) =>
  `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="${DUO.has(n) ? "currentColor" : "none"}"${DUO.has(n) ? ' fill-opacity=".14"' : ""} stroke="currentColor" stroke-width="${s <= 16 ? 2 : 1.85}" stroke-linecap="round" stroke-linejoin="round">${IP[n]}</svg>`;

/* ---------- v4 helpers: roles, photos, splash ---------- */
const ROLES = ["requester", "approver", "storekeeper", "admin"],
  RL = (u) => (u.roles && u.roles.length ? u.roles : [u.role]);
let AR = null;
try {
  AR = sessionStorage.getItem("st_r");
} catch (e) {}
const mkU = (d) => {
  const rs = RL(d);
  return { ...d, roles: rs, role: rs.includes(AR) ? AR : rs[0] };
};
const rsn = (id) => String(id).replace(/\D/g, "").padStart(5, "0"),
  cm = () => {
    $("#modal").innerHTML = "";
    if (PEND) {
      PEND = 0;
      liveRefresh();
    }
  },
  PH = {},
  IMG = {},
  IM = { doc: (k) => REF.parent.doc("img_" + k) },
  PF = { doc: (k) => REF.parent.doc("proof_" + k) },
  ik = (m) => String(m).replace(/\//g, "_");
const showSplash = (t) => {
    $("#st").textContent = t || "Loading…";
    $("#splash").className = "";
  },
  hideSplash = () => {
    $("#splash").className = "off";
  };
const shrink = (f, mx, qa) =>
  new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => {
      const i = new Image();
      i.onload = () => {
        const k = Math.min(1, mx / Math.max(i.width, i.height)),
          c = document.createElement("canvas");
        c.width = i.width * k;
        c.height = i.height * k;
        c.getContext("2d").drawImage(i, 0, 0, c.width, c.height);
        ok(c.toDataURL("image/jpeg", qa));
      };
      i.onerror = no;
      i.src = r.result;
    };
    r.onerror = no;
    r.readAsDataURL(f);
  });
async function pick(inp, k, mx) {
  const f = inp.files[0];
  if (!f) return;
  try {
    PH[k] = await shrink(f, mx, 0.72);
    const p = $("#pv_" + k);
    p.src = PH[k];
    p.style.display = "block";
  } catch (e) {
    toast("Could not read that photo");
  }
}
const thumb = (m, s) =>
  `<span class="th" data-m="${esc(m)}"${s ? ` style="width:${s}px;height:${s}px;border-radius:8px;flex:none"` : ""}>${ic("box", s ? Math.round(s * 0.5) : 40)}</span>`;
async function hyd() {
  const els = [...document.querySelectorAll(".th[data-m]:not([data-d])")],
    ms = [...new Set(els.map((e) => e.dataset.m))].filter((m) => !(m in IMG));
  await Promise.all(
    ms.map(async (m) => {
      try {
        const d = await IM.doc(ik(m)).get();
        IMG[m] = d.exists ? d.data().i : null;
      } catch (e) {
        IMG[m] = null;
      }
    }),
  );
  els.forEach((e) => {
    e.dataset.d = 1;
    const v = IMG[e.dataset.m];
    if (v) e.innerHTML = `<img src="${v}" alt="">`;
  });
}
const whoH = () => {
  const ini = U.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return `<div class="who" title="Account" onclick="if(event.target.tagName!='SELECT')acctMenu()"><i class="wav">${esc(ini)}</i><div class="wt"><span class="wn">${esc(U.name)}</span>${U.roles.length > 1 ? `<select class="rs" title="Switch role" onchange="setRole(this.value)">${U.roles.map((r) => `<option ${r == U.role ? "selected" : ""}>${r}</option>`).join("")}</select>` : `<span class="wr">${U.role}</span>`}</div></div>`;
};
function acctMenu() {
  const ini = U.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  $("#modal").innerHTML =
    `<div class="ov sheet" onclick="if(event.target==this)cm()"><div class="card qs am"><div class="acct" style="border:0;padding:0;margin:0 0 10px"><i class="av">${esc(ini)}</i><div style="min-width:0"><h2 style="font-size:17px;margin:0">${esc(U.name)}</h2><div class="meta" style="word-break:break-all">${esc(U.email)}</div></div></div>${U.roles.length > 1 ? `<div class="seg" style="display:flex;margin:4px 0 10px">${U.roles.map((r) => `<button style="flex:1;text-transform:capitalize" class="${r == U.role ? "on" : ""}" onclick="cm();setRole('${r}')">${r}</button>`).join("")}</div>` : `<span class="tag" style="text-transform:capitalize">${U.role}</span>`}<div style="margin-top:8px"><button class="amb" onclick="cm();SEC='';go('set')">${ic("gear", 20)}Settings</button><button class="amb" onclick="cm();SEC='notif';go('set')">${ic("vol", 20)}Notification sound</button><button class="amb out" onclick="cm();askOut()">${ic("out", 20)}Sign out</button></div></div></div>`;
}
function setRole(r) {
  AR = r;
  try {
    sessionStorage.setItem("st_r", r);
  } catch (e) {}
  view = r == "requester" ? "shop" : "req";
  go(view);
}
function askOut() {
  $("#modal").innerHTML =
    `<div class="ov"><div class="card" style="text-align:center"><div style="color:var(--bad)">${ic("out", 40)}</div><h2>Sign out?</h2><p class="muted">Are you sure you want to sign out of Stores Requisition?</p><div class="row" style="justify-content:center"><button class="b o" onclick="cm()">Stay signed in</button><button class="b r" onclick="cm();logout()">Yes, sign out</button></div></div></div>`;
}

/* ---------- shell: each role sees only its own screens ---------- */
const TABS = {
  requester: [
    ["shop", "Shop", "store"],
    ["req", "My requests", "clip"],
    ["hist", "RS history", "history"],
    ["help", "Help", "help"],
  ],
  approver: [
    ["req", "Approvals", "clipcheck"],
    ["help", "Help", "help"],
  ],
  storekeeper: [
    ["req", "Release", "pkgok"],
    ["rec", "Records", "filetext"],
    ["stock", "Stock", "warehouse"],
    ["help", "Help", "help"],
  ],
  admin: [
    ["req", "Requests", "clip"],
    ["rec", "Records", "filetext"],
    ["log", "Activity log", "pulse"],
    ["stock", "Stock", "warehouse"],
    ["users", "Users", "users"],
    ["help", "Help", "help"],
  ],
};
const canPrice = () => ["approver", "storekeeper", "admin"].includes(U.role);
const VIEWS = {
  shop: () => shopV(),
  cart: () => cartV(),
  req: () => reqV(),
  hist: () => histV(),
  set: () => setV(),
  inbox: () => inboxV(),
  rec: () => recV(),
  stock: () => stockV(),
  users: () => usersV(),
  log: () => logV(),
  help: () => helpV(),
};
const lg = (t) => {
  D.log = [{ t: new Date().toISOString(), w: U.name, a: t }, ...(D.log || [])].slice(0, 500);
};
let SHK = "";
async function shell() {
  SHK = U.email + "|" + U.role;
  $("#app").innerHTML =
    `<header><img src="logo.png" alt=""><b><span class="hs">Stores </span>Requisition</b><span class="sp"></span><div class="hg">${U.role == "requester" ? `<button class="ib" id="cartb" title="View cart" onclick="go('cart')">${ic("cart", 20)}<span class="lb">Cart</span><i id="cbn" style="${cartQty() ? "" : "display:none"}">${cartQty()}</i></button>` : ""}<button class="ib" id="bellb" title="Notifications" onclick="bellPanel()">${ic("bell", 20)}<i id="bln" style="display:none">0</i></button></div><span class="vs"></span>${whoH()}<div class="hg hg2"><button class="ib" title="Settings" onclick="SEC='';go('set')">${ic("gear", 20)}</button><button class="ib" title="Sign out" onclick="askOut()">${ic("out", 20)}</button></div></header>
  <nav>${TABS[U.role].map(([k, l, i]) => `<button id="tab-${k}" class="${k == view ? "on" : ""}" onclick="${k == "req" ? "rf='todo';rq='';" : ""}go('${k}')">${ic(i, 18)}${l}</button>`).join("")}</nav><main id="main">Loading…</main>`;
  await loadD();
  U = mkU(D.users.find((x) => x.email == U.email) || U);
  const nn = D.reqs.filter(mine).filter(needs).length,
    tb = $("#tab-req");
  if (tb && nn) tb.insertAdjacentHTML("beforeend", `<i class="nb">${nn}</i>`);
  await VIEWS[view]();
  nbadge();
}
const go = (v) => {
  view = v;
  if (SHK == U.email + "|" + U.role && $("#main") && $("nav")) return swapView();
  return shell();
};
async function swapView() {
  const v = view;
  document.querySelectorAll("nav button").forEach((b) => b.classList.toggle("on", b.id == "tab-" + v));
  const ab = $("#tab-" + v),
    nv = $("nav");
  if (ab && nv && nv.scrollWidth > nv.clientWidth)
    nv.scrollTo({ left: Math.max(0, ab.offsetLeft - 24), behavior: "smooth" });
  await loadD();
  U = mkU(D.users.find((x) => x.email == U.email) || U);
  if (view != v) return;
  const nn = D.reqs.filter(mine).filter(needs).length,
    tb = $("#tab-req");
  if (tb) {
    const o = tb.querySelector(".nb");
    if (o) o.remove();
    if (nn) tb.insertAdjacentHTML("beforeend", `<i class="nb">${nn}</i>`);
  }
  await VIEWS[v]();
  scrollTo(0, 0);
  nbadge();
}
async function loadItems(force) {
  if (ITEMS.length && !force) return;
  const s = await IC.get();
  ITEMS = [];
  IDX = {};
  s.docs.forEach((d) =>
    JSON.parse(d.data().j).forEach((r) => {
      IDX[r[0]] = +d.id.slice(1);
      ITEMS.push({ m: r[0], d: r[1], u: r[2], s: r[3], p: r[4], c: r[5] || "", k: r[5] || autoCat(r[1]) });
    }),
  );
}

/* ---------- shop (requester only, no prices): shopping-app style ---------- */
let lim = 30,
  sf = "all";
const inCart = (m) => cart.find((c) => c.m == m),
  cartQty = () => cart.reduce((s, c) => s + c.q, 0);
const bar = () =>
  cart.length
    ? `<div id="bar" class="bar"><span>${ic("cart")} <b>${cartQty()}</b> item(s) in cart</span><button class="b" onclick="go('cart')">View cart</button></div>`
    : '<div id="bar"></div>';
const mini = () =>
  cart.length
    ? `<div class="mi2">${ic("cart", 22)}<span><b>${cartQty()} item(s)</b><em>${cart.length} line(s) in your cart</em></span></div><button class="b g" onclick="go('cart')">${ic("cart", 16)} View cart</button>`
    : `<div class="mi2 e">${ic("cart", 22)}<span><b>Your cart is empty</b><em>Add items to start a request</em></span></div>`;
function setBar() {
  const b = $("#bar");
  if (b) b.outerHTML = bar();
  const mn = $("#mini");
  if (mn) mn.innerHTML = mini();
  const n = $("#cbn");
  if (n) {
    n.textContent = cartQty();
    n.style.display = cartQty() ? "" : "none";
  }
}
const CI = {
    all: "grid",
    fav: "heart",
    "Spare parts": "cog",
    Consumables: "pkg",
    "PPE & safety": "shield",
    Electrical: "zap",
    "Lubricants & chemicals": "drop",
    Tools: "tool",
    Other: "dots",
  },
  CATS = [
    "Spare parts",
    "Consumables",
    "PPE & safety",
    "Electrical",
    "Lubricants & chemicals",
    "Tools",
    "Other",
  ];
const autoCat = (d) =>
  /cable ?tie|zip ?tie/i.test(d)
    ? "Consumables"
    : /glove|ear ?plug|earmuff|helmet|goggle|mask|respirator|safety|boot|vest|apron|face ?shield|hard ?hat/i.test(
          d,
        )
      ? "PPE & safety"
      : /\boil\b|grease|lubric|cleaner|solvent|sealant|paint|adhesive|glue|thinner|degreas|chemical|silicone/i.test(
            d,
          )
        ? "Lubricants & chemicals"
        : /cable|wire|switch|relay|fuse|lamp|bulb|breaker|contactor|sensor|terminal|socket|\bled\b|battery|motor/i.test(
              d,
            )
          ? "Electrical"
          : /wrench|plier|screwdriver|hammer|drill|\bsaw\b|cutter|spanner|\btool|gauge|allen/i.test(d)
            ? "Tools"
            : /bearing|belt|seal|gasket|bolt|\bnut\b|screw|washer|valve|pump|gear|chain|sprocket|coupling|spring|bushing|filter|o-?ring|pulley|shaft|fitting|hose|pipe|flange|bracket/i.test(
                  d,
                )
              ? "Spare parts"
              : /paper|\bpen\b|marker|tape|\brag|cloth|wipe|brush|\bbag|label|\bink\b|sponge|tissue|broom|towel/i.test(
                    d,
                  )
                ? "Consumables"
                : "Other";
let sc = "all",
  FQ = {};
const isFav = (m) => (U.favs || []).includes(m);
async function shopV() {
  await loadItems();
  FQ = {};
  D.reqs
    .filter((r) => r.by == U.email)
    .forEach((r) => r.lines.forEach((l) => (FQ[l.m] = (FQ[l.m] || 0) + 1)));
  const cnt = {};
  ITEMS.forEach((i) => (cnt[i.k] = (cnt[i.k] || 0) + 1));
  const cats = [
    ["all", "All items", ITEMS.length],
    ["fav", "Favorites", ITEMS.filter((i) => isFav(i.m) || FQ[i.m] >= 2).length],
    ...CATS.filter((c) => cnt[c]).map((c) => [c, c, cnt[c]]),
  ];
  $("#main").innerHTML =
    `<div class="sr">${ic("search")}<input id="q" placeholder="Search item or material number" value="${esc(q)}" oninput="lim=PER();draw()"></div><div class="shop"><aside class="cats"><div class="ch">${ic("grid", 16)} Categories</div>${cats.map(([k, l, n]) => `<button class="ct ${sc == k ? "on" : ""}" data-k="${esc(k)}" onclick="sc=this.dataset.k;lim=PER();shopV()">${ic(CI[k] || "dots", 17)}<span>${esc(l)}</span><em>${n}</em></button>`).join("")}<div class="mini" id="mini">${mini()}</div></aside><section><div class="chips">${[
      ["all", "Any stock"],
      ["in", "In stock"],
      ["low", "Low stock"],
    ]
      .map(
        ([k, l]) =>
          `<button class="${sf == k ? "on" : ""}" onclick="sf='${k}';lim=PER();shopV()">${l}</button>`,
      )
      .join(
        "",
      )}</div><div id="list" class="grid"></div><div id="more" style="text-align:center;margin-top:12px"></div></section></div>${bar()}`;
  draw();
}
function draw() {
  q = $("#q").value.trim();
  const t = q.toLowerCase(),
    gk = (i) => (sc == "all" ? CATS.indexOf(i.k) : sc == "fav" ? (isFav(i.m) ? 0 : 1) : 0),
    lab = (i) =>
      sc == "all" ? i.k : sc == "fav" ? (isFav(i.m) ? "★ Your favorites" : "Frequently requested") : "";
  const l = ITEMS.filter(
    (i) =>
      (!t || (i.d + " " + i.m).toLowerCase().includes(t)) &&
      (sc == "all" || (sc == "fav" ? isFav(i.m) || FQ[i.m] >= 2 : i.k == sc)) &&
      (sf == "all" || (sf == "in" ? i.s > 0 : i.s > 0 && i.s <= LOW())),
  ).sort((a, b) => gk(a) - gk(b));
  found = l.slice(0, lim);
  let last = "";
  $("#list").innerHTML =
    found
      .map((i, n) => {
        const c = inCart(i.m),
          h = lab(i),
          hd = h && h != last ? `<div class="gh">${esc(h)}</div>` : "";
        last = h;
        return (
          hd +
          `<div class="pc" data-n="${n}"><div class="pw">${thumb(i.m, 0)}${i.s <= 0 ? '<em class="bd out">Out of stock</em>' : i.s <= LOW() ? `<em class="bd low">${i.s} left</em>` : ""}${c ? `<em class="qb">${c.q}</em>` : ""}<button class="fv ${isFav(i.m) ? "on" : ""}" title="Favorite" onclick="tfav(${n})">${ic("heart", 17)}</button></div><div class="pb"><div class="pn">${esc(i.d)}</div><div class="meta">${esc(i.m)}</div><div class="meta">${i.s > 0 ? i.s + " " + esc(pu(i.s, i.u)) + " available" : "Unavailable"}</div>${c ? `<div class="inc"><span class="ok">${ic("check", 15)} In cart &middot; ${c.q}</span><button class="ib3" title="Change quantity" onclick="qOpen(${n})">${ic("edit", 16)}</button></div>` : `<button class="b add" ${i.s > 0 ? "" : "disabled"} onclick="qOpen(${n})">${ic("cart", 15)} Add to cart</button>`}</div></div>`
        );
      })
      .join("") ||
    (sc == "fav"
      ? '<div class="card meta" style="grid-column:1/-1">No favorites yet. Tap the heart on an item to pin it. Items you request often also appear here.</div>'
      : '<div class="card meta" style="grid-column:1/-1">No items found.</div>');
  $("#more").innerHTML =
    l.length > lim
      ? `<button class="b o" onclick="lim+=PER();draw()">Show more (${l.length - lim})</button>`
      : "";
  setBar();
  hyd();
}
function tfav(n) {
  const m = found[n].m,
    f = U.favs || [];
  U.favs = f.includes(m) ? f.filter((x) => x != m) : [...f, m];
  draw();
  const snap = [...U.favs];
  mut(() => {
    const u = D.users.find((x) => x.email == U.email);
    if (u) u.favs = snap;
  }).catch(() => toast("Could not save favorite"));
}
function fly(el) {
  const t = $("#cartb");
  if (!t || document.body.classList.contains("rm")) return;
  const bump = () => {
    t.classList.remove("bump");
    void t.offsetWidth;
    t.classList.add("bump");
  };
  if (matchMedia("(prefers-reduced-motion:reduce)").matches) return bump();
  const img = el && el.querySelector("img"),
    s = 64,
    a = el
      ? el.getBoundingClientRect()
      : { left: innerWidth / 2 - s / 2, top: innerHeight / 2 - s / 2, width: s, height: s },
    b = t.getBoundingClientRect(),
    x0 = a.left + a.width / 2 - s / 2,
    y0 = a.top + a.height / 2 - s / 2,
    f = document.createElement("div");
  f.className = "flyc";
  f.innerHTML = img ? `<img src="${img.src}" alt="">` : ic("box", 30);
  Object.assign(f.style, { left: x0 + "px", top: y0 + "px", width: s + "px", height: s + "px" });
  document.body.appendChild(f);
  const dx = b.left + b.width / 2 - (x0 + s / 2),
    dy = b.top + b.height / 2 - (y0 + s / 2);
  f.animate(
    [
      { transform: "translate(0,0) scale(1)", opacity: 1 },
      { transform: `translate(${dx * 0.5}px,${dy * 0.2 - 90}px) scale(.8)`, opacity: 1, offset: 0.45 },
      { transform: `translate(${dx}px,${dy}px) scale(.2)`, opacity: 0.4 },
    ],
    { duration: 780, easing: "cubic-bezier(.45,0,.75,.5)" },
  ).onfinish = () => {
    f.remove();
    bump();
  };
}
let QS = null;
const qItem = () => ITEMS.find((x) => x.m == QS.m);
function qOpen(n) {
  const i = found[n];
  if (!i || i.s <= 0) return;
  const c = inCart(i.m);
  QS = { n, m: i.m };
  if (P().quick && !c) {
    cart.push({ m: i.m, d: i.d, u: i.u, p: i.p, s: i.s, q: 1 });
    saveCart();
    fly(document.querySelector('#list [data-n="' + n + '"] .th'));
    draw();
    toast("1 x " + i.d + " added to cart");
    return;
  }
  $("#modal").innerHTML =
    `<div class="ov sheet" onclick="if(event.target==this)cm()"><div class="card qs"><div class="qh">${thumb(i.m, 0)}<div class="nm"><b>${esc(i.d)}</b><span class="meta">Material no. ${esc(i.m)}</span><span class="meta">${i.s} ${esc(pu(i.s, i.u))} available</span></div></div>
  <label style="text-align:center;margin-top:16px">How many do you need?</label><div class="qq"><button onclick="qStep(-1)">&minus;</button><input id="qi" type="number" inputmode="numeric" min="1" max="${i.s}" value="${c ? c.q : 1}" oninput="qStep(0)" onkeydown="if(event.key=='Enter')qOk()"><button onclick="qStep(1)">+</button></div>
  <div class="chips" style="justify-content:center;margin:0">${[5, 10, 20]
    .filter((x) => x < i.s)
    .concat([i.s])
    .map((x) => `<button onclick="qSet(${x})">${x == i.s ? "Max (" + x + ")" : x}</button>`)
    .join("")}</div>
  <div class="row" style="margin-top:14px"><button class="b o" onclick="cm()">Cancel</button><button class="b g" onclick="qOk()">${ic("cart", 16)} ${c ? "Update cart" : "Add to cart"}</button></div>${c ? `<button class="b o" style="width:100%;margin-top:8px;color:var(--bad)" onclick="qDel()">${ic("trash", 15)} Remove from cart</button>` : ""}</div></div>`;
  hyd();
}
function qStep(d) {
  const i = qItem(),
    e = $("#qi");
  let v = Math.round(+e.value || 0);
  if (d) v = Math.max(1, v + d);
  if (v > i.s) {
    v = i.s;
    toast("Only " + i.s + " in stock");
  }
  if (d || v) e.value = v;
}
function qSet(v) {
  $("#qi").value = v;
  qStep(0);
}
function qOk() {
  const i = qItem(),
    v = Math.round(+$("#qi").value || 0);
  if (v < 1) return toast("Enter a quantity of at least 1");
  if (v > i.s) return toast("Only " + i.s + " in stock");
  let c = inCart(i.m);
  const add = !c || v > c.q;
  if (!c) {
    c = { m: i.m, d: i.d, u: i.u, p: i.p, s: i.s, q: v };
    cart.push(c);
  } else {
    c.q = v;
    c.s = i.s;
  }
  saveCart();
  cm();
  if (add) fly(document.querySelector('#list [data-n="' + QS.n + '"] .th'));
  draw();
  toast(v + " x " + i.d + (add ? " added to cart" : " updated"));
}
function qDel() {
  const i = qItem();
  cart = cart.filter((x) => x.m != i.m);
  saveCart();
  cm();
  draw();
  toast("Removed from cart");
}
function qty(n, d) {
  const i = found[n];
  let c = inCart(i.m);
  if (d > 0 && i.s > 0 && (!c || c.q < i.s)) {
    fly(document.querySelector('#list [data-n="' + n + '"] .th'));
  }
  if (!c) {
    if (i.s <= 0) return;
    c = { m: i.m, d: i.d, u: i.u, p: i.p, s: i.s, q: 0 };
    cart.push(c);
  }
  c.q += d;
  if (c.q > i.s) {
    c.q = i.s;
    toast("Only " + i.s + " in stock");
  }
  if (c.q < 1) cart = cart.filter((x) => x != c);
  saveCart();
  draw();
}

/* ---------- cart + choose approvers ---------- */
const curP = (c) => {
  const i = ITEMS.find((x) => x.m == c.m);
  return i ? i.p : c.p;
};
const crows = () =>
  cart
    .map(
      (c, n) =>
        `<div class="ci">${thumb(c.m, 0)}<div class="nm"><b>${esc(c.d)}</b><span class="meta">Material no. ${esc(c.m)}</span><span class="meta">${c.s} ${esc(pu(c.s, c.u))} available in stock</span><div class="stp"><button onclick="cq(${n},-1)">${ic("minus", 16)}</button><b>${c.q}</b><button onclick="cq(${n},1)">${ic("plus", 16)}</button></div></div><button class="b o rmb" onclick="cq(${n},-999)">${ic("trash", 16)} Remove</button></div>`,
    )
    .join("");
const setSum = () => {
  document.querySelectorAll(".cn").forEach((e) => (e.textContent = cartQty()));
  document.querySelectorAll(".cm").forEach((e) => (e.textContent = cart.length));
  const n = $("#cbn");
  if (n) {
    n.textContent = cartQty();
    n.style.display = cartQty() ? "" : "none";
  }
};
function cq(n, d) {
  const c = cart[n];
  c.q += d;
  if (c.q > c.s) {
    c.q = c.s;
    toast("Only " + c.s + " in stock");
  }
  if (c.q < 1) cart.splice(n, 1);
  saveCart();
  if (!cart.length) return cartV();
  $("#cl").innerHTML = crows();
  setSum();
  hyd();
}
async function cartV() {
  await loadItems();
  const secs = [...new Set(D.codes.map((c) => c.s))],
    aps = D.users.filter((u) => RL(u).includes("approver") && u.active);
  if (!cart.length) {
    $("#main").innerHTML =
      `<div class="card" style="text-align:center;padding:40px"><div style="color:var(--mut)">${ic("cart", 44)}</div><h2>Your cart is empty</h2><button class="b" onclick="go('shop')">Browse items</button></div>`;
    return;
  }
  $("#main").innerHTML =
    `<button class="b o" onclick="go('shop')">${ic("back", 16)} Continue shopping</button><div class="cartg"><div><div class="card"><div class="ch2">${ic("cart")}<h2>My cart</h2><span class="cnt"><b class="cm">${cart.length}</b> item(s) &middot; <b class="cn">${cartQty()}</b> total qty</span></div><div id="cl">${crows()}</div></div></div>
  <aside><div class="card"><h2>${ic("receipt")} Charge to</h2><div class="row"><select id="sec" onchange="fillCodes()"><option value="">Section…</option>${secs.map((s) => `<option>${esc(s)}</option>`).join("")}</select><select id="cc"><option value="">Cost center…</option></select><select id="gl"><option value="">GL account…</option></select></div><textarea id="rem" placeholder="Remarks / purpose" rows="2"></textarea></div>
  <div class="card" id="apprs"><h2>${ic("check")} Approvers</h2><p class="meta" style="margin-top:0">Select one or more. Every selected approver must approve.</p>${aps.map((u) => `<label class="chk"><input type="checkbox" class="apc" value="${esc(u.email)}" onchange="apmShow()"><span><b>${esc(u.name)}</b><br><span class="meta">${esc(u.dept)}</span></span></label>`).join("") || '<p class="meta">No approvers yet. Ask the admin to add one.</p>'}<div id="apm" style="display:none;margin-top:12px;padding-top:8px;border-top:1px solid var(--line)"><b style="font-size:13px">When more than one approver is selected</b><label class="chk"><input type="radio" name="am" value="all" checked><span><b>All must approve</b><br><span class="meta">Moves on after every selected approver approves.</span></span></label><label class="chk"><input type="radio" name="am" value="any"><span><b>Anyone can approve</b><br><span class="meta">The first selected approver to approve is enough.</span></span></label></div></div>
  <div class="card sum"><h2>${ic("list")} Request summary</h2><div class="sr1"><span>Items</span><b class="cm">${cart.length}</b></div><div class="sr1"><span>Total quantity</span><b class="cn">${cartQty()}</b></div><button id="submit" class="b g" style="width:100%;height:48px;margin-top:14px" onclick="checkout()">${ic("send", 16)} Submit requisition</button><p class="meta" style="margin:8px 0 0">Your selected approvers will review this request.</p></div></aside></div>
  <div class="bar cbar"><span>${ic("cart")} <b class="cn">${cartQty()}</b> qty &middot; <b class="cm">${cart.length}</b> item(s)</span><button class="b g" onclick="checkout()">${ic("send", 16)} Submit requisition</button></div>`;
  const dc = U.dc;
  if (dc && dc.s && $("#sec")) {
    $("#sec").value = dc.s;
    fillCodes();
    if (dc.c) $("#cc").value = dc.c;
    if (dc.g) $("#gl").value = dc.g;
  }
  hyd();
}
function apmShow() {
  const e = $("#apm");
  if (e) e.style.display = document.querySelectorAll(".apc:checked").length > 1 ? "block" : "none";
}
function fillCodes() {
  const s = $("#sec").value,
    f = (k) =>
      D.codes
        .filter((c) => c.s == s && c.k == k)
        .map((c) => `<option value="${esc(c.c)}">${esc(c.c)} ${esc(c.l)}</option>`)
        .join("");
  $("#cc").innerHTML = "<option value=''>Cost center…</option>" + f("cc");
  $("#gl").innerHTML = "<option value=''>GL account…</option>" + f("gl");
}
async function checkout() {
  if (window._co) return;
  window._co = 1;
  try {
    await _checkout();
  } finally {
    window._co = 0;
  }
}
async function _checkout() {
  const section = $("#sec").value,
    cc = $("#cc").value,
    gl = $("#gl").value,
    apprs = [...document.querySelectorAll(".apc:checked")].map((x) => x.value),
    am =
      apprs.length > 1 && (document.querySelector('input[name="am"]:checked') || {}).value == "any"
        ? "any"
        : "all";
  if (!section || !cc || !gl) return toast("Choose section, cost center and GL account");
  if (!apprs.length) return toast("Select at least one approver");
  const over = cart.find((c) => c.q > c.s);
  if (over) return toast("Only " + over.s + " in stock for " + over.d);
  const id = await mut(() => {
    D.cfg.rs =
      Math.max(
        D.cfg.rs || 0,
        ...D.reqs.map((x) => +String(x.id).replace(/\D/g, "")).filter((n) => n < 30000),
      ) + 1;
    const id = "RS-" + String(D.cfg.rs).padStart(5, "0");
    D.reqs.unshift({
      id,
      by: U.email,
      name: U.name,
      dept: U.dept,
      section,
      cc,
      gl,
      remarks: $("#rem").value,
      status: "Submitted",
      at: new Date().toISOString(),
      apprs,
      am,
      ok: [],
      lines: cart.map((c) => ({ m: c.m, d: c.d, u: c.u, p: curP(c), q: c.q })),
    });
    lg("Submitted " + id);
    return id;
  });
  cart = [];
  saveCart();
  await go("req");
  doneModal(id);
}

/* ---------- requests (approvals / release / all, by role) ---------- */
let rf = "todo";
const nm = (e) => (D.users.find((u) => u.email == e) || { name: e }).name;
const needs = (r) =>
  ({
    requester: !["Closed", "Rejected", "Cancelled"].includes(r.status),
    approver: r.status == "Submitted" && (r.apprs || []).includes(U.email) && !(r.ok || []).includes(U.email),
    storekeeper: r.status == "Approved",
    admin: ["Submitted", "Approved"].includes(r.status),
  })[U.role];
const mine = (r) =>
  U.role == "requester" ? r.by == U.email : U.role == "approver" ? (r.apprs || []).includes(U.email) : true;
const itHead = [
  "RS No.",
  "Date",
  "Requester",
  "Section",
  "Cost center",
  "GL account",
  "Material",
  "Description",
  "Qty",
  "Price (\u20b1)",
  "Amount (\u20b1)",
  "Total (\u20b1)",
  "Status",
  "Approved by",
  "Released by",
  "Received by",
];
const itRows = (r, pr) => {
  const n = r.lines.length,
    g = `rowspan="${n}" class="g"`,
    gn = `rowspan="${n}" class="g num"`,
    dt = (v) => new Date(v).toLocaleDateString(),
    ap = (r.apprs || [])
      .map((e) => esc(nm(e)) + ((r.ok || []).includes(e) ? " \u2713" : " (pending)"))
      .join("<br>");
  return `<tbody class="rs">${r.lines.map((l, k) => `<tr>${k ? "" : `<td ${g}><b>${rsn(r.id)}</b></td><td ${g}>${dt(r.at)}</td><td ${g}>${esc(r.name)}<div class="meta">${esc(r.dept)}</div></td><td ${g}>${esc(r.section)}</td><td ${g}>${esc(r.cc)}</td><td ${g}>${esc(r.gl)}</td>`}<td>${esc(l.m)}</td><td class="w">${esc(l.d)}</td><td class="num">${l.q} ${esc(pu(l.q, l.u))}</td><td class="num">${money(l.p)}</td><td class="num">${money(l.q * (l.p || 0))}</td>${k ? "" : `<td ${gn}><b>${money(rtot(r))}</b></td><td ${g}>${pr ? esc(r.status) : `<span class="tag ${r.status}">${r.status}</span>`}</td><td ${g}>${ap}</td><td ${g}>${r.rel ? esc(r.rel.by) + `<div class="meta">${dt(r.rel.at)}</div>` : ""}</td><td ${g}>${r.rel ? esc(r.rel.to || "") : ""}</td>`}</tr>`).join("")}</tbody>`;
};
function printItems(L, sub) {
  const w = open("", "_blank");
  if (!w) return toast("Allow pop-ups to print");
  const cw = [4.5, 6, 8, 7.5, 6.5, 6.5, 6.5, 14, 3.5, 5, 5.5, 6, 5, 6.5, 5.5, 5];
  w.document.write(
    `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Records</title><style>@page{size:A4 landscape;margin:8mm}body{font:9.5px Arial,sans-serif;margin:0;color:#111}h2{color:#0f4c6b;margin:0 0 3px;font-size:15px}.s{color:#555;margin-bottom:6px}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{border:1px solid #999;padding:2px 4px;overflow-wrap:anywhere;vertical-align:middle;text-align:left}th{background:#e8edf1;font-size:9px}thead{display:table-header-group}tbody{break-inside:avoid;page-break-inside:avoid}.num{text-align:right}.meta{color:#666;font-size:8px}tbody.rs tr:first-child td{border-top:2px solid #444}</style></head><body><h2>Technical Store - transaction records</h2><div class="s">${esc(sub)}</div><table><colgroup>${cw.map((x) => `<col style="width:${x}%">`).join("")}</colgroup><thead><tr>${itHead.map((h) => `<th>${h}</th>`).join("")}</tr></thead>${L.map((r) => itRows(r, 1)).join("")}</table></body></html>`,
  );
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 500);
}
const rmatch = (r, t) => {
  if (!t) return true;
  const h = (
    "rs no. " +
    rsn(r.id) +
    " rs-" +
    rsn(r.id) +
    " " +
    [
      r.name,
      r.dept,
      r.section,
      r.cc,
      r.gl,
      r.status,
      r.remarks,
      r.rel && r.rel.by,
      r.rel && r.rel.to,
      new Date(r.at).toLocaleDateString(),
      r.at.slice(0, 10),
    ]
      .map((x) => x || "")
      .join(" ") +
    " " +
    r.lines.map((l) => l.m + " " + l.d).join(" ")
  ).toLowerCase();
  return t
    .toLowerCase()
    .split(/\s+/)
    .every((w) => h.includes(w));
};
let rq = "";
function reqList() {
  const all = D.reqs.filter(mine),
    t = rq.trim(),
    list = all.filter((r) => (t ? rmatch(r, t) : rf == "all" || (rf == "todo" ? needs(r) : r.status == rf)));
  $("#rl").innerHTML =
    (t
      ? `<div class="meta" style="margin-bottom:8px">${list.length} record(s) found in all statuses</div>`
      : "") + (list.map(rcard).join("") || '<div class="card meta">Nothing here.</div>');
  hyd();
}
function reqV() {
  const all = D.reqs.filter(mine),
    T = {
      requester: "My requests",
      approver: "Approvals",
      storekeeper: "Release queue",
      admin: "All requests",
    }[U.role];
  $("#main").innerHTML =
    `${tiles(all)}<div class="row" style="margin-bottom:8px"><h2 style="flex:1;margin:0">${T}</h2><div class="seg">${[
      ["todo", U.role == "requester" ? "Active" : "Needs action"],
      ["all", "All"],
    ]
      .map(
        ([k, l]) =>
          `<button class="${rf == k ? "on" : ""}" onclick="rf='${k}';rq='';reqV()">${l}${k == "todo" ? ` (${all.filter(needs).length})` : ""}</button>`,
      )
      .join(
        "",
      )}</div>${canExp() ? `<button class="b o" onclick="expModal()">${ic("dl", 16)} Export</button>` : ""}</div>
  <div class="sr">${ic("search")}<input id="rqs" placeholder="Search RS No., item, name, status, date…" value="${esc(rq)}" oninput="rq=this.value;reqList()"></div><div id="rl"></div>`;
  reqList();
}
const trk = (r) => {
  const bad = r.status == "Rejected" || r.status == "Cancelled",
    st = ["Submitted", "Approved", "Released", "Closed"],
    ix = st.indexOf(r.status),
    steps = bad ? [st[0], r.status] : st;
  return `<div class="trk">${steps
    .map((x, k) => {
      const done = bad ? k == 0 : k <= ix,
        cur = !bad && k == ix,
        c = bad && k == 1 ? "bad" : done ? "done" : "";
      return `<div class="tk ${c} ${cur ? "cur" : ""}"><i>${c == "bad" ? "\u2715" : done ? "\u2713" : k + 1}</i><span>${x == "Submitted" ? "Pending" : x}</span></div>`;
    })
    .join("")}</div>`;
};
async function reorder(id) {
  await loadItems();
  const r = D.reqs.find((x) => x.id == id);
  if (!r) return;
  let n = 0,
    sk = 0;
  r.lines.forEach((l) => {
    const i = ITEMS.find((x) => x.m == l.m);
    if (!i || i.s <= 0) {
      sk++;
      return;
    }
    const q = Math.min(l.q, i.s),
      c = inCart(i.m);
    if (c) c.q = Math.min(i.s, c.q + q);
    else cart.push({ m: i.m, d: i.d, u: i.u, p: i.p, s: i.s, q });
    n++;
  });
  saveCart();
  if (!n) return toast("None of these items are in stock right now");
  toast(n + " item(s) added to your cart" + (sk ? " (" + sk + " unavailable)" : ""));
  go("cart");
}
/* ---------- RS history (requester): full record + search for back reading ---------- */
let hq = "",
  hs = "all";
const HS = [
  ["all", "All"],
  ["Submitted", "Pending"],
  ["Approved", "Approved"],
  ["Released", "Released"],
  ["Closed", "Closed"],
  ["Rejected", "Rejected"],
  ["Cancelled", "Cancelled"],
];
function histV() {
  const all = D.reqs.filter(mine);
  $("#main").innerHTML =
    `<div class="card"><h2>${ic("clock")} RS history</h2><p class="muted" style="margin:0">Every requisition you have made. Search to find an RS for back reading, then tap it to open the full record.</p></div><div class="sr">${ic("search")}<input id="hqs" placeholder="Search RS No., item, material, status, date…" value="${esc(hq)}" oninput="hq=this.value;histList()"></div><div class="chips">${HS.map(([k, l]) => `<button class="${hs == k ? "on" : ""}" onclick="hs='${k}';histV()">${l} (${k == "all" ? all.length : all.filter((r) => r.status == k).length})</button>`).join("")}</div><div id="hl"></div>`;
  histList();
}
function histList() {
  const list = D.reqs
    .filter(mine)
    .filter((r) => (hs == "all" || r.status == hs) && rmatch(r, hq.trim()))
    .sort((a, b) => b.at.localeCompare(a.at));
  $("#hl").innerHTML =
    `<div class="meta" style="margin-bottom:8px">${list.length} record(s)</div>` +
    (list
      .map(
        (r) =>
          `<div class="card"><div class="row" style="cursor:pointer" onclick="hx('${r.id}')"><b style="flex:0 0 auto">RS No. ${rsn(r.id)}</b><span class="tag ${r.status}" style="flex:0 0 auto">${r.status}</span><span class="meta" style="flex:1;text-align:right">${new Date(r.at).toLocaleDateString()}</span></div><div class="meta" style="margin-top:4px">${r.lines.length} item(s): ${esc(
            r.lines
              .slice(0, 2)
              .map((l) => l.d)
              .join(", "),
          )}${r.lines.length > 2 ? " …" : ""}</div><div id="hd-${r.id}" style="display:none;margin-top:10px"></div></div>`,
      )
      .join("") || '<div class="card meta">No records found.</div>');
}
function hx(id) {
  const e = $("#hd-" + id);
  if (e.style.display == "block") {
    e.style.display = "none";
    return;
  }
  if (!e.innerHTML)
    e.innerHTML = rcard(D.reqs.find((r) => r.id == id)).replace(
      '<div class="card">',
      '<div style="border-top:1px solid var(--line);padding-top:8px">',
    );
  e.style.display = "block";
  hyd();
}
function rcard(r) {
  const pr = canPrice(),
    tot = r.lines.reduce((s, l) => s + l.q * (l.p || 0), 0),
    ap = r.apprs || [],
    ok = r.ok || [],
    own = r.by == U.email,
    sub = r.status == "Submitted",
    a = [],
    ro = U.role;
  if (sub && (ro == "admin" || (ro == "approver" && ap.includes(U.email) && !ok.includes(U.email))))
    a.push(
      `<button class="b g" onclick="act('${r.id}','ok')">${ic("check", 16)} Approve</button><button class="b r" onclick="act('${r.id}','no')">${ic("x", 16)} Reject</button>`,
    );
  if (r.status == "Approved" && ["storekeeper", "admin"].includes(ro))
    a.push(`<button class="b" onclick="relModal('${r.id}')">${ic("box", 16)} Release</button>`);
  if (r.status == "Released" && own)
    a.push(
      `<button class="b g" onclick="act('${r.id}','done')">${ic("check", 16)} Confirm received</button>`,
    );
  if (r.rel && r.rel.ph !== false)
    a.push(`<button class="b o" onclick="proof('${r.id}')">${ic("camera", 16)} Release photo</button>`);
  if (own && U.role == "requester")
    a.push(`<button class="b o" onclick="reorder('${r.id}')">${ic("cart", 16)} Request again</button>`);
  a.push(`<button class="b o" onclick="rcpt('${r.id}','pr')">${ic("receipt", 16)} Receipt copy</button>`);
  if (sub && own) a.push(`<button class="b o" onclick="act('${r.id}','cancel')">Cancel request</button>`);
  return `<div class="card"><div class="row" style="margin-bottom:6px"><b style="flex:0 0 auto">RS No. ${rsn(r.id)}</b><span class="tag ${r.status}" style="flex:0 0 auto">${r.status}</span><span class="meta" style="flex:1;text-align:right">${new Date(r.at).toLocaleString()}</span></div>
  <div class="meta">${esc(r.name)} · ${esc(r.dept)} · ${esc(r.section)} · CC ${esc(r.cc)} · GL ${esc(r.gl)}</div>
  <table style="margin:8px 0">${r.lines.map((l) => `<tr><td style="width:46px">${thumb(l.m, 40)}</td><td>${esc(l.d)}<div class="meta">${esc(l.m)}</div></td><td style="width:90px">${l.q} ${esc(pu(l.q, l.u))}</td>${pr ? `<td style="width:110px;text-align:right">₱${money(l.q * l.p)}</td>` : ""}</tr>`).join("")}${pr ? `<tr><td colspan="3" style="text-align:right"><b>Total</b></td><td style="text-align:right"><b>₱${money(tot)}</b></td></tr>` : ""}</table>
  ${trk(r)}${r.rel ? `<div class="meta" style="margin-bottom:6px">${ic("truck", 13)} Released ${new Date(r.rel.at).toLocaleString()} by ${esc(r.rel.by)}${r.rel.to ? " · received by " + esc(r.rel.to) : ""}</div>` : ""}${r.remarks ? `<div class="meta" style="margin-bottom:6px">Remarks: ${esc(r.remarks)}</div>` : ""}${ap.length ? `${ap.length > 1 ? `<div class="meta" style="margin-bottom:4px">${r.am == "any" ? "Any one approver can approve" : "All approvers must approve"}</div>` : ""}<div class="aps">${ap.map((e) => `<span class="ap ${ok.includes(e) ? "y" : ""}">${ic(ok.includes(e) ? "check" : "clock", 13)} ${esc(nm(e))}</span>`).join("")}</div>` : ""}${a.length ? `<div class="row acts" style="margin-top:10px">${a.join("")}</div>` : ""}</div>`;
}
async function act(id, a) {
  await mut(() => {
    const r = D.reqs.find((x) => x.id == id);
    r.ok = r.ok || [];
    const ap = r.apprs || [],
      isA = U.role == "admin" || (U.role == "approver" && ap.includes(U.email)),
      sub = r.status == "Submitted";
    if (a == "ok" && sub && isA) {
      if (U.role == "admin") r.ok = [...ap];
      else if (!r.ok.includes(U.email)) r.ok.push(U.email);
      r.okAt = r.okAt || {};
      const nw = new Date().toISOString();
      r.ok.forEach((e) => {
        if (!r.okAt[e]) r.okAt[e] = nw;
      });
      if (r.am == "any" ? r.ok.length > 0 : ap.every((e) => r.ok.includes(e))) r.status = "Approved";
      lg("Approved " + id + (U.role == "admin" ? " (admin)" : ""));
    } else if (a == "no" && sub && isA) {
      r.status = "Rejected";
      lg("Rejected " + id);
    } else if (a == "done" && r.status == "Released" && r.by == U.email) {
      r.status = "Closed";
      lg("Confirmed received " + id);
    } else if (a == "cancel" && sub && r.by == U.email) {
      r.status = "Cancelled";
      lg("Cancelled " + id);
    } else return toast("Not allowed.");
  });
  view == "hist" ? histV() : view == "inbox" ? inboxV() : reqV();
}
const tiles = (a) =>
  `<div class="tiles">${[
    ["todo", "Needs action", a.filter(needs).length, "clock", "tn"],
    ["Submitted", "Pending", a.filter((r) => r.status == "Submitted").length, "send", "ts"],
    ["Approved", "Approved", a.filter((r) => r.status == "Approved").length, "check", "ta"],
    ["Released", "Released", a.filter((r) => r.status == "Released").length, "truck", "tr"],
    ["Closed", "Closed", a.filter((r) => r.status == "Closed").length, "receipt", "tc"],
  ]
    .map(
      ([k, l, n, i, c]) =>
        `<button class="tile ${c} ${rf == k ? "on" : ""}" onclick="rf='${k}';rq='';reqV()">${ic(i, 20)}<b>${n}</b><span>${l}</span></button>`,
    )
    .join("")}</div>`;
const canExp = () => ["storekeeper", "admin"].includes(U.role);

/* ---------- release with photo proof ---------- */
function relModal(id) {
  if (!canExp()) return;
  PH.rel = null;
  const r = D.reqs.find((x) => x.id == id);
  $("#modal").innerHTML =
    `<div class="ov"><div class="card"><h2>${ic("truck")} Release RS No. ${rsn(id)}</h2><p class="muted">Take or upload a photo of the items or of the person receiving them. The requester and approvers can view it.</p><div class="row"><button class="b" onclick="$('#rc').click()">${ic("camera", 16)} Take photo</button><button class="b o" onclick="$('#ru').click()">${ic("upload", 16)} Upload photo</button></div>
<input type="file" id="rc" accept="image/*" capture="environment" hidden onchange="pick(this,'rel',900)"><input type="file" id="ru" accept="image/*" hidden onchange="pick(this,'rel',900)"><img id="pv_rel" class="pv" alt="">
<label>Received by<input id="rt" placeholder="Name of person receiving" value="${esc(r ? r.name : "")}"></label><div class="row" style="margin-top:12px"><button id="rb" class="b g" onclick="doRelease('${id}')">${ic("check", 16)} Release items</button><button class="b o" onclick="cm()">Cancel</button></div></div></div>`;
}
async function doRelease(id) {
  if (!canExp()) return;
  if (!PH.rel && D.cfg.reqPhoto !== false) return toast("Please take or upload a photo first");
  const to = $("#rt").value.trim(),
    btn = $("#rb");
  btn.disabled = true;
  try {
    await loadD();
    const r = D.reqs.find((x) => x.id == id);
    if (!r || r.status != "Approved") throw Error("Request is not approved");
    await loadItems(true);
    const by = {},
      bal = {};
    r.lines.forEach((l) => {
      if (IDX[l.m] == null) throw Error("Item not in stock list: " + l.m);
      (by[IDX[l.m]] = by[IDX[l.m]] || []).push(l);
    });
    if (PH.rel) await PF.doc(id).set({ p: PH.rel, by: U.name, to, at: new Date().toISOString() });
    await DB.runTransaction(async (t) => {
      const ks = Object.keys(by),
        ds = await Promise.all(ks.map((k) => t.get(IC.doc("c" + k))));
      const out = ds.map((d, i) => {
        const a = JSON.parse(d.data().j);
        by[ks[i]].forEach((l) => {
          const row = a.find((x) => x[0] == l.m);
          if (!row || row[3] < l.q) throw Error("Not enough stock: " + l.m);
          row[3] -= l.q;
          bal[l.m] = row[3];
        });
        return [ks[i], a];
      });
      out.forEach(([k, a]) => t.update(IC.doc("c" + k), { j: JSON.stringify(a) }));
    });
    await Promise.all(
      r.lines.map((l) =>
        mvLog(l.m, [
          {
            t: new Date().toISOString(),
            k: "Release",
            q: -l.q,
            b: bal[l.m],
            by: U.name,
            n: "RS No. " + rsn(id) + " · " + r.name + (to ? " · received by " + to : ""),
          },
        ]),
      ),
    );
    await mut(() => {
      const x = D.reqs.find((y) => y.id == id);
      x.status = "Released";
      x.rel = { by: U.name, at: new Date().toISOString(), to, ph: !!PH.rel };
      lg("Released " + id);
    });
    ITEMS = [];
    PH.rel = null;
    cm();
    toast("Released. Stock updated and approvers can see the photo.");
  } catch (e) {
    toast(e.message);
    const b = $("#rb");
    if (b) b.disabled = false;
    return;
  }
  view == "inbox" ? inboxV() : reqV();
}
async function proof(id) {
  try {
    const d = await PF.doc(id).get();
    if (!d.exists) return toast("No photo found");
    const v = d.data();
    $("#modal").innerHTML =
      `<div class="ov"><div class="card" style="max-width:520px"><h2>${ic("camera")} Release photo · RS No. ${rsn(id)}</h2><img src="${v.p}" class="pv" style="display:block" alt=""><p class="muted">Released by ${esc(v.by)}${v.to ? " · received by " + esc(v.to) : ""}<br>${new Date(v.at).toLocaleString()}</p><button class="b o" onclick="cm()">Close</button></div></div>`;
  } catch (e) {
    toast(e.message);
  }
}

/* ---------- RS receipt copy (requester backup) ---------- */
function doneModal(id) {
  $("#modal").innerHTML =
    `<div class="ov"><div class="card" style="text-align:center"><div class="okc">${ic("check", 34)}</div><h2>Requisition submitted</h2><p class="muted" style="margin:0">Your requisition number</p><div class="rsn">RS No. ${rsn(id)}</div><p class="muted">Keep a copy of the receipt as backup of this request.</p><div class="row" style="justify-content:center"><button class="b" onclick="rcpt('${id}','dl')">${ic("dl", 16)} Save copy</button><button class="b o" onclick="rcpt('${id}','pr')">${ic("print", 16)} Print</button></div><button class="b o" style="margin-top:10px" onclick="cm()">Close</button></div></div>`;
}
const logoData = () =>
  fetch("logo-color.png")
    .then((r) => r.blob())
    .then(
      (b) =>
        new Promise((ok) => {
          const f = new FileReader();
          f.onload = () => ok(f.result);
          f.onerror = () => ok("");
          f.readAsDataURL(b);
        }),
    )
    .catch(() => "");
async function rcpt(id, mode) {
  await loadD();
  const r = D.reqs.find((x) => x.id == id);
  if (!r) return;
  const lg = await logoData(),
    ok = r.ok || [],
    n = Math.max(12, r.lines.length),
    dt = (v) =>
      v ? new Date(v).toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "numeric" }) : "";
  const rows = Array.from({ length: n }, (_, k) => {
    const l = r.lines[k];
    return l
      ? `<tr><td>${l.q} ${esc(pu(l.q, l.u))}</td><td>${esc(l.d)}</td><td>${esc(l.m)}</td></tr>`
      : "<tr><td></td><td></td><td></td></tr>";
  }).join("");
  const box = (t, name, d) =>
    `<div><b>${t}</b><div class="nm">${esc(name || "")}</div><div class="dt">${esc(d || "")}</div><div class="n">Printed Name &amp; Signature</div></div>`;
  const h = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>RS No. ${rsn(r.id)}</title><style>@page{size:A4 portrait;margin:10mm}body{font:14.5px Calibri,"Segoe UI",Arial,sans-serif;margin:0;color:#111}.f{border:1.6px solid #222;max-width:190mm;margin:6px auto;page-break-inside:avoid}
.h{display:flex;border-bottom:1.6px solid #222;min-height:64px}.lo{width:17%;flex:none;box-sizing:border-box;border-right:1.6px solid #222;display:flex;flex-direction:row;align-items:center;gap:5px;padding:4px 6px;overflow:hidden}.lo img{height:30px;width:auto}.lo i{font:italic 11.5px/1.25 Georgia,serif;white-space:nowrap}.t{flex:1;display:flex;align-items:center;justify-content:center;font-size:19px;font-weight:700;text-align:center;white-space:nowrap;padding:0 6px}.no{width:19%;flex:none;box-sizing:border-box;border-left:1.6px solid #222;position:relative;display:flex;align-items:center;justify-content:center}.no span{position:absolute;left:8px;top:5px;font-size:11px;font-weight:600}.no b{color:#d22;font:26px "Courier New",monospace;letter-spacing:2px;text-align:center}
.dp{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:8px 12px;border-bottom:1.6px solid #222;min-height:62px}.dp .c{line-height:2.1;font-size:14.5px}.dl{flex:none;font-size:17px;font-weight:700}.dv{flex:1;text-align:center;font-size:21px;font-weight:400}.ck{display:inline-block;width:11px;height:11px;border:1.4px solid #222;margin-right:4px;vertical-align:-1px;text-align:center;font-size:9px;line-height:10px}.ul{display:inline-block;min-width:110px;border-bottom:1px solid #222;font-weight:700;text-align:center}
table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{border:1px solid #222;padding:3px 8px;height:${n > 12 ? 20 : 24}px;text-align:left}th{font-size:13.5px;text-align:center}tr>*:first-child{border-left:0;width:17%}tr>*:last-child{border-right:0;width:19%}tbody td:first-child{text-align:center}thead tr:first-child th{border-top:0}
.rm{border-top:1.6px solid #222;padding:6px 12px;min-height:34px}.sg{display:grid;grid-template-columns:.75fr 1fr 1fr 1fr 1fr;border-top:1.6px solid #222}.sg>div{border-right:1px solid #222;padding:5px 8px;min-height:96px;font-size:13px;display:flex;flex-direction:column}.sg>div:last-child{border:0}.sg .nm{text-align:center;margin-top:auto;padding-bottom:3px;font-weight:600;font-size:15px;min-height:18px}.sg .dt{text-align:center;font-size:10.5px;color:#444;margin-top:2px}.sg .n{border-top:1px solid #222;padding-top:2px;text-align:center;font-size:11.5px}.ft{max-width:190mm;margin:4px auto;font-size:11px;color:#666}</style></head><body>
<div class="f"><div class="h"><div class="lo">${lg ? `<img src="${lg}" alt="">` : "<b>Nestl&eacute;</b>"}<i>Good Food,<br>Good Life</i></div><div class="t">TECHNICAL STORES REQUISITION SLIP</div><div class="no"><span>RS No.</span><b>${rsn(r.id)}</b></div></div>
<div class="dp"><div class="dl">Department/Section:</div><div class="dv">${esc(r.section)}</div><div class="c"><div><span class="ck">&#10003;</span>Cost Center No. <span class="ul">${esc(r.cc)}</span></div><div><span class="ck">&#10003;</span>GL Account No. <span class="ul">${esc(r.gl)}</span></div></div></div>
<table><thead><tr><th>QUANTITY/<br>Unit of Measure</th><th>DESCRIPTION</th><th>Item No.</th></tr></thead><tbody>${rows}</tbody></table>
<div class="rm">Remarks: ${esc(r.remarks || "")}</div>
<div class="sg"><div><b>Date:</b><div class="nm" style="margin-top:14px">${dt(r.at)}</div></div>${box("Requested by:", r.name, "")}${box(
    "Approved by:",
    (r.apprs || [])
      .filter((e) => ok.includes(e))
      .map(nm)
      .join(", "),
    "",
  )}${box("Storekeeper:", r.rel ? r.rel.by : "", "")}${box("Received by:", r.rel ? r.rel.to : "", "")}</div></div>
<div class="ft">Status: ${esc(r.status)} · Electronic copy generated ${new Date().toLocaleString()}</div></body></html>`;
  if (mode == "dl") {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([h], { type: "text/html" }));
    a.download = "RS-" + rsn(r.id) + ".html";
    a.click();
  } else {
    const w = open("", "_blank");
    if (!w) return toast("Allow pop-ups to print");
    w.document.write(h);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 500);
  }
}

/* ---------- export (storekeeper + admin only) ---------- */
function expModal() {
  if (!canExp()) return;
  const t = new Date().toISOString().slice(0, 10);
  $("#modal").innerHTML =
    `<div class="ov"><div class="card"><h2>${ic("dl")} Export records</h2><div class="row"><label>From date<input id="xf" type="date" value="${t.slice(0, 8)}01"></label><label>To date<input id="xt" type="date" value="${t}"></label></div><label class="chk"><input type="radio" name="xm" value="file" checked> File (CSV, opens in Excel)</label><label class="chk"><input type="radio" name="xm" value="print"> Print / Save as PDF</label><div class="row" style="margin-top:12px"><button class="b" onclick="doExport()">${ic("dl", 16)} Export</button><button class="b o" onclick="cm()">Cancel</button></div></div></div>`;
}
async function doExport() {
  if (!canExp()) return;
  const f = $("#xf").value,
    t = $("#xt").value,
    m = document.querySelector("[name=xm]:checked").value;
  if (!f || !t || f > t) return toast("Choose a valid From and To date");
  await loadD();
  const a = new Date(f + "T00:00:00"),
    b = new Date(t + "T23:59:59.999"),
    L = D.reqs.filter((r) => {
      const d = new Date(r.at);
      return d >= a && d <= b;
    });
  if (!L.length) return toast("No records in that date range");
  const rows = [
    [
      "RS No.",
      "Date",
      "Requester",
      "Dept",
      "Section",
      "CC",
      "GL",
      "Status",
      "Material",
      "Description",
      "UoM",
      "Qty",
      "Unit price",
      "Amount",
      "Released by",
      "Received by",
    ],
  ];
  L.forEach((r) =>
    r.lines.forEach((l) =>
      rows.push([
        rsn(r.id),
        r.at.slice(0, 10),
        r.name,
        r.dept,
        r.section,
        r.cc,
        r.gl,
        r.status,
        l.m,
        l.d,
        l.u,
        l.q,
        l.p || 0,
        money(l.q * (l.p || 0)),
        r.rel ? r.rel.by : "",
        r.rel ? r.rel.to || "" : "",
      ]),
    ),
  );
  await mut(() => lg("Exported " + L.length + " requests (" + f + " to " + t + ", " + m + ")"));
  if (m == "file") {
    const safe = (v) => {
        v = String(v ?? "");
        return '"' + (/^[=+\-@]/.test(v) ? "'" + v : v).replace(/"/g, '""') + '"';
      },
      x = document.createElement("a");
    x.href = URL.createObjectURL(
      new Blob(["\ufeff" + rows.map((r) => r.map(safe).join(",")).join("\n")], { type: "text/csv" }),
    );
    x.download = "requisitions_" + f + "_to_" + t + ".csv";
    x.click();
  } else {
    const w = open("", "_blank");
    if (!w) return toast("Allow pop-ups to print");
    w.document.write(
      `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Requisition records</title><style>body{font:12px system-ui,sans-serif;margin:16px}h2{color:#0f4c6b;margin:0 0 4px}table{width:100%;border-collapse:collapse;margin-top:8px}td,th{border:1px solid #bbb;padding:3px 5px;text-align:left}th{background:#eee}</style></head><body><h2>Technical Store requisitions</h2><div>${f} to ${t} · ${L.length} request(s)</div><table>${rows.map((r, i) => `<tr>${r.map((c) => (i ? `<td>${esc(c)}</td>` : `<th>${esc(c)}</th>`)).join("")}</tr>`).join("")}</table></body></html>`,
    );
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 400);
  }
  cm();
  toast("Export ready");
}

/* ---------- Records tab (storekeeper + admin): main data record ---------- */
let rc = { f: "", t: "", s: "all", sec: "all", q: "", m: "rs", o: "new", p: 1, n: 25 };
const ldt = (r) => {
    const d = new Date(r.at);
    return (
      d.getFullYear() +
      "-" +
      String(d.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(d.getDate()).padStart(2, "0")
    );
  },
  rtot = (r) => r.lines.reduce((s, l) => s + l.q * (l.p || 0), 0);
const recList = () =>
  D.reqs
    .filter(
      (r) =>
        (!rc.f || ldt(r) >= rc.f) &&
        (!rc.t || ldt(r) <= rc.t) &&
        (rc.s == "all" || r.status == rc.s) &&
        (rc.sec == "all" || r.section == rc.sec) &&
        rmatch(r, rc.q.trim()),
    )
    .sort((a, b) => (rc.o == "new" ? b.at.localeCompare(a.at) : a.at.localeCompare(b.at)));
function recV() {
  if (!canExp()) return go("req");
  const secs = [...new Set(D.reqs.map((r) => r.section))].filter(Boolean).sort();
  $("#main").innerHTML =
    `<div class="card"><div class="row"><h2 style="flex:2;margin:0">${ic("receipt")} Transaction records</h2><button class="b" onclick="recExport('file')">${ic("dl", 16)} Export CSV</button><button class="b o" onclick="recExport('print')">${ic("print", 16)} Print</button></div><p class="muted" style="margin:6px 0 0">Main record of every requisition. Filters apply to the table, the totals and the export.</p></div>
  <div class="card"><div class="row"><label>From date<input type="date" value="${rc.f}" onchange="rc.f=this.value;rc.p=1;recDraw()"></label><label>To date<input type="date" value="${rc.t}" onchange="rc.t=this.value;rc.p=1;recDraw()"></label><label>Status<select onchange="rc.s=this.value;rc.p=1;recDraw()">${["all", "Submitted", "Approved", "Released", "Closed", "Rejected", "Cancelled"].map((x) => `<option value="${x}" ${rc.s == x ? "selected" : ""}>${x == "all" ? "All statuses" : x}</option>`).join("")}</select></label><label>Section<select onchange="rc.sec=this.value;rc.p=1;recDraw()"><option value="all">All sections</option>${secs.map((x) => `<option ${rc.sec == x ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></label></div>
  <div class="row" style="margin-top:8px"><input placeholder="Search RS No., item, name, status…" value="${esc(rc.q)}" oninput="rc.q=this.value;rc.p=1;recDraw()" class="rsrch"><div class="seg" style="flex:none">${[
    ["rs", "By RS"],
    ["item", "With items"],
  ]
    .map(
      ([k, l]) =>
        `<button class="${rc.m == k ? "on" : ""}" onclick="rc.m='${k}';rc.p=1;recV()">${l}</button>`,
    )
    .join(
      "",
    )}</div><select style="flex:1" onchange="rc.o=this.value;recDraw()"><option value="new" ${rc.o == "new" ? "selected" : ""}>Newest first</option><option value="old" ${rc.o == "old" ? "selected" : ""}>Oldest first</option></select><button class="b o" style="flex:none" onclick="rc={f:'',t:'',s:'all',sec:'all',q:'',m:rc.m,o:'new',p:1,n:rc.n};recV()">Reset</button></div></div><div id="rcb"></div>`;
  recDraw();
}
function recDraw() {
  const L = recList(),
    F = L,
    tot = L.reduce((s, r) => s + rtot(r), 0),
    N = F.length,
    pg = Math.max(1, Math.ceil(N / rc.n));
  rc.p = Math.min(rc.p, pg);
  const a = (rc.p - 1) * rc.n,
    P = F.slice(a, a + rc.n),
    tg = (r) => `<span class="tag ${r.status}">${r.status}</span>`,
    dt = (v) => new Date(v).toLocaleDateString();
  const mob = matchMedia("(max-width:700px)").matches;
  const emp = (n) =>
    `<tr><td colspan="${n}" class="meta" style="text-align:center;padding:24px">No records match these filters.</td></tr>`;
  const head =
    rc.m == "rs"
      ? [
          "RS No.",
          "Date",
          "Requester",
          "Section",
          "Cost center",
          "GL account",
          "Items",
          "Amount",
          "Status",
          "Approved by",
          "Released by",
          "Received by",
          "",
        ]
      : itHead;
  const body =
    rc.m == "rs"
      ? P.map(
          (r) =>
            `<tr><td><b>${rsn(r.id)}</b></td><td>${dt(r.at)}</td><td>${esc(r.name)}<div class="meta">${esc(r.dept)}</div></td><td>${esc(r.section)}</td><td>${esc(r.cc)}</td><td>${esc(r.gl)}</td><td class="num">${r.lines.length}</td><td class="num">₱${money(rtot(r))}</td><td>${tg(r)}</td><td>${(r.apprs || []).map((e) => esc(nm(e)) + ((r.ok || []).includes(e) ? " ✓" : "")).join("<br>")}</td><td>${r.rel ? esc(r.rel.by) + `<div class="meta">${dt(r.rel.at)}</div>` : ""}</td><td>${r.rel ? esc(r.rel.to || "") : ""}</td><td><button class="b o" onclick="recOpen('${r.id}')">View</button></td></tr>`,
        )
      : P.map((r) => itRows(r));
  $("#rcb").innerHTML =
    `<div class="tiles"><div class="tile ts">${ic("filetext")}<b>${L.length}</b><span>Records</span></div><div class="tile ta">${ic("list")}<b>${L.reduce((s, r) => s + r.lines.length, 0)}</b><span>Item lines</span></div><div class="tile tr">${ic("wallet")}<b>₱${money(tot)}</b><span>Total value</span></div><div class="tile tn">${ic("clock")}<b>${L.filter((r) => r.status == "Submitted" || r.status == "Approved").length}</b><span>Not yet released</span></div></div>
  ${mob ? recCards(P) : `<div class="rtw"><table class="rt ${rc.m == "item" ? "rt2" : ""}"><thead><tr>${head.map((h, i) => `<th class="${(rc.m == "rs" ? /Amount|Items/ : /Qty|Price|Amount|Total/).test(h) ? "num" : ""}">${h}</th>`).join("")}</tr></thead>${rc.m == "rs" ? `<tbody>${body.join("") || emp(head.length)}</tbody>` : body.join("") || `<tbody>${emp(head.length)}</tbody>`}</table></div>`}
  <div class="row" style="margin-top:10px;justify-content:space-between"><span class="meta" style="flex:none">${N ? `Showing ${a + 1}-${Math.min(a + rc.n, N)} of ${N}` : "No rows"}</span><span class="row" style="flex:none;gap:6px"><button class="b o" style="flex:none" ${rc.p <= 1 ? "disabled" : ""} onclick="rc.p--;recDraw()">‹ Prev</button><span class="meta" style="flex:none">Page ${rc.p} / ${pg}</span><button class="b o" style="flex:none" ${rc.p >= pg ? "disabled" : ""} onclick="rc.p++;recDraw()">Next ›</button><select style="flex:none;min-width:0;width:auto" onchange="rc.n=+this.value;rc.p=1;recDraw()">${[25, 50, 100].map((x) => `<option ${rc.n == x ? "selected" : ""}>${x}</option>`).join("")}</select></span></div>`;
}
function recCards(P) {
  const dt = (v) => new Date(v).toLocaleDateString();
  return (
    P.map(
      (
        r,
      ) => `<div class="rcd"><div class="rch"><b>RS No. ${rsn(r.id)}</b><span class="tag ${r.status}">${r.status == "Submitted" ? "Pending" : r.status}</span></div><div class="rcm">${dt(r.at)} &middot; ${esc(r.name)} (${esc(r.dept)})</div><div class="rcm">${esc(r.section)}</div><div class="rcm">CC ${esc(r.cc)} &middot; GL ${esc(r.gl)}</div>
  ${rc.m == "item" ? `<div class="rci">${r.lines.map((l) => `<div><span>${esc(l.d)}<br><span class="meta">${esc(l.m)}</span></span><b>${l.q} ${esc(pu(l.q, l.u))}<br><span class="meta">\u20b1${money(l.q * (l.p || 0))}</span></b></div>`).join("")}</div>` : `<div class="rcm" style="margin:8px 0">${r.lines.length} item(s)</div>`}
  <div class="rcf2"><span>Total</span><span>\u20b1${money(rtot(r))}</span></div><div class="rcm">Approved by: ${(r.apprs || []).map((e) => esc(nm(e)) + ((r.ok || []).includes(e) ? " \u2713" : " (pending)")).join(", ") || "-"}</div>${r.rel ? `<div class="rcm">Released by: ${esc(r.rel.by)} &middot; ${dt(r.rel.at)}${r.rel.to ? " &middot; received by " + esc(r.rel.to) : ""}</div>` : ""}<button class="b o" style="margin-top:10px;width:100%" onclick="recOpen('${r.id}')">View details</button></div>`,
    ).join("") || '<div class="card meta">No records match these filters.</div>'
  );
}
function recOpen(id) {
  const r = D.reqs.find((x) => x.id == id);
  if (r)
    $("#modal").innerHTML =
      `<div class="ov"><div style="max-width:680px;width:100%;max-height:92vh;overflow:auto">${rcard(r)}<button class="b o" style="margin-top:8px" onclick="cm()">Close</button></div></div>`;
  hyd();
}
function outRows(rows, fn, title, sub, m) {
  if (m == "file") {
    const safe = (v) => {
        v = String(v && v.t !== undefined ? v.t : (v ?? ""));
        return '"' + (/^[=+\-@]/.test(v) ? "'" + v : v).replace(/"/g, '""') + '"';
      },
      x = document.createElement("a");
    x.href = URL.createObjectURL(
      new Blob(["\ufeff" + rows.map((r) => r.map(safe).join(",")).join("\n")], { type: "text/csv" }),
    );
    x.download = fn + ".csv";
    x.click();
  } else {
    const w = open("", "_blank");
    if (!w) return toast("Allow pop-ups to print");
    w.document.write(
      `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>@page{size:A4 landscape;margin:10mm}body{font:11px system-ui,sans-serif;margin:0}h2{color:#0f4c6b;margin:0 0 4px}table{width:100%;border-collapse:collapse;margin-top:8px}td,th{border:1px solid #bbb;padding:3px 5px;text-align:left}th{background:#eee}thead{display:table-header-group}.in{margin:0;width:100%}.in td,.in th{border:0;border-bottom:1px dotted #bbb;padding:1px 4px}.in th{background:none;font-size:9px;color:#666}tr{page-break-inside:avoid}</style></head><body><h2>${esc(title)}</h2><div>${esc(sub)}</div><table><thead><tr>${rows[0].map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${rows
        .slice(1)
        .map((r) => `<tr>${r.map((c) => `<td>${c && c.h !== undefined ? c.h : esc(c)}</td>`).join("")}</tr>`)
        .join("")}</tbody></table></body></html>`,
    );
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 500);
  }
}
async function recExport(m) {
  if (!canExp()) return;
  const L = recList();
  if (!L.length) return toast("No records to export");
  const ap = (r) =>
    (r.apprs || [])
      .filter((e) => (r.ok || []).includes(e))
      .map(nm)
      .join("; ");
  const rows =
    rc.m == "rs"
      ? [
          [
            "RS No.",
            "Date",
            "Requester",
            "Dept",
            "Section",
            "Cost center",
            "GL account",
            "Status",
            "Items",
            "Amount",
            "Approved by",
            "Released by",
            "Release date",
            "Received by",
          ],
          ...L.map((r) => [
            rsn(r.id),
            ldt(r),
            r.name,
            r.dept,
            r.section,
            r.cc,
            r.gl,
            r.status,
            r.lines.length,
            money(rtot(r)),
            ap(r),
            r.rel ? r.rel.by : "",
            r.rel ? ldt({ at: r.rel.at }) : "",
            r.rel ? r.rel.to || "" : "",
          ]),
        ]
      : [
          [
            "RS No.",
            "Date",
            "Requester",
            "Section",
            "Cost center",
            "GL account",
            "Material",
            "Description",
            "Qty",
            "UoM",
            "Price",
            "Amount",
            "Total",
            "Status",
            "Approved by",
            "Released by",
            "Release date",
            "Received by",
          ],
          ...L.flatMap((r) =>
            r.lines.map((l, k) => {
              const f = !k;
              return [
                f ? rsn(r.id) : "",
                f ? ldt(r) : "",
                f ? r.name : "",
                f ? r.section : "",
                f ? r.cc : "",
                f ? r.gl : "",
                l.m,
                l.d,
                l.q,
                l.u,
                money(l.p),
                money(l.q * (l.p || 0)),
                f ? money(rtot(r)) : "",
                f ? r.status : "",
                f ? ap(r) : "",
                f && r.rel ? r.rel.by : "",
                f && r.rel ? ldt({ at: r.rel.at }) : "",
                f && r.rel ? r.rel.to || "" : "",
              ];
            }),
          ),
        ];
  const sub =
    (rc.f || "start") +
    " to " +
    (rc.t || "today") +
    " · status: " +
    rc.s +
    " · section: " +
    rc.sec +
    (rc.q ? " · search: " + rc.q : "") +
    " · " +
    L.length +
    " record(s) · total P" +
    money(L.reduce((s, r) => s + rtot(r), 0));
  await mut(() => lg("Exported Records tab (" + L.length + " RS, " + m + ")"));
  if (rc.m == "item" && m == "print") printItems(L, sub);
  else
    outRows(
      rows,
      "records_" + (rc.f || "all") + "_to_" + (rc.t || "all"),
      "Technical Store - transaction records",
      sub,
      m,
    );
  toast("Export ready");
}

/* ---------- activity log (admin) ---------- */
function logV() {
  $("#main").innerHTML =
    `<div class="card"><h2>Activity log</h2><div class="tbl"><table><tr><th>When</th><th>Who</th><th>Action</th></tr>${(D.log || []).map((e) => `<tr><td>${new Date(e.t).toLocaleString()}</td><td>${esc(e.w)}</td><td>${esc(e.a)}</td></tr>`).join("") || "<tr><td colspan=3>No activity yet.</td></tr>"}</table></div></div>`;
}

/* ---------- help + guided tour ---------- */
const HELP = {
  requester: {
    intro:
      "Request items from the technical store, send them for approval and follow them until they reach you.",
    steps: [
      [
        "Find your items",
        "Open Shop. Search by name or material number, or narrow down with the categories, Favorites and stock filters.",
      ],
      [
        "Add to your cart",
        "Press Add, then use + and − for the quantity. Your cart is saved to your account, so it also appears on your other devices.",
      ],
      [
        "Fill in the charge details",
        "In the cart, choose your section, then the cost center and GL account.",
      ],
      [
        "Choose your approvers",
        "Tick one or more approvers. With two or more you can choose All must approve or Anyone can approve.",
      ],
      ["Submit", "Press Submit. Your RS number is created and the approvers are notified."],
      [
        "Track and receive",
        "Follow the status in My requests. When the items arrive, press Confirm received.",
      ],
      ["Keep a copy", "Use Receipt copy for a printable RS. Open RS history to find any past RS."],
    ],
    tabs: [
      ["shop", "store", "Shop", "Browse, search and add items to your cart."],
      ["req", "clip", "My requests", "Status of every request and Confirm received."],
      ["hist", "history", "RS history", "Search all of your past requisition slips."],
    ],
    tips: [
      "Tap the heart on an item to keep it in Favorites.",
      "Tap the bell for notifications. Choose your notification tone in Settings.",
      "You can stay signed in on your phone and PC at the same time. Cart and read marks stay in sync.",
    ],
    faq: [
      [
        "Why can't I add an item?",
        "Items marked Out of stock can't be added. Ask the storekeeper to restock.",
      ],
      [
        "What does Anyone can approve mean?",
        "The request moves to the storekeeper as soon as one of your selected approvers approves. All must approve waits for every selected approver.",
      ],
      [
        "My cart looks different on another device",
        "Make sure you are signed in with the same account and online. The cart syncs within a moment.",
      ],
    ],
  },
  approver: {
    intro: "Review the requests that name you and decide quickly, from your phone or PC.",
    steps: [
      [
        "Open Approvals",
        "Requests that name you appear under Needs action, and you are notified when a new one arrives.",
      ],
      ["Review the request", "Check the items, quantities, amounts and the charge details."],
      [
        "Approve or reject",
        "Press Approve or Reject. If the requester chose Anyone can approve, your approval is enough. If they chose All must approve, the request moves on once everyone has approved.",
      ],
      ["Look back", "Switch the filter to All to see past requests and their status."],
    ],
    tabs: [["req", "clipcheck", "Approvals", "Requests waiting for you, and your history."]],
    tips: [
      "Tap the bell for notifications. Choose your notification tone in Settings.",
      "Use the filter at the top to switch between Needs action and All.",
    ],
    faq: [
      [
        "Another approver already approved. Do I still need to?",
        "If the requester chose Anyone can approve, the request moves on and leaves your queue. Otherwise it still waits for you.",
      ],
    ],
  },
  storekeeper: {
    intro: "Release approved requests, keep stock accurate and keep a clean transaction record.",
    steps: [
      ["Open Release", "Approved requests wait here for you."],
      ["Prepare the items", "Pick the items listed on the request."],
      [
        "Release",
        "Press Release, then take or upload a photo of the items or the receiver. Stock is deducted automatically and approvers can see the photo.",
      ],
      [
        "Use Records",
        "The full transaction record. Filter by date, status or section, search, sort, then export or print.",
      ],
      ["Manage stock", "Add new items, restock, edit prices, add or remove item photos, or import a list."],
    ],
    tabs: [
      ["req", "pkgok", "Release", "Approved requests waiting to be released."],
      ["rec", "filetext", "Records", "Full transaction record, export and print."],
      ["stock", "warehouse", "Stock", "Add items, levels, restocking, prices and photos."],
    ],
    tips: ["Tap the bell for notifications. Choose your notification tone in Settings."],
    faq: [["Where do I see what a section has withdrawn?", "Open Records and filter by section."]],
  },
  admin: {
    intro: "Oversee every request, keep stock and users in order, and audit activity.",
    steps: [
      ["Monitor requests", "Approve or reject any request and follow every status."],
      ["Check Records", "Filter, search, export or print the full transaction record."],
      ["Review the activity log", "See who did what and when."],
      ["Keep stock accurate", "Add new items, restock, edit prices and photos, or import the list."],
      ["Manage users", "Add people, tick one or more roles and reset passwords."],
      ["Keep charge codes current", "Open Settings, then Charge codes, to add, edit or remove cost centers and GL accounts for each section."],
    ],
    tabs: [
      ["req", "clip", "Requests", "Every request and its status."],
      ["rec", "filetext", "Records", "Full transaction record, export and print."],
      ["log", "pulse", "Activity log", "Who did what and when."],
      ["stock", "warehouse", "Stock", "Add items, levels, restocking, prices and photos."],
      ["users", "users", "Users", "People, roles and passwords."],
    ],
    tips: ["Tap the bell for notifications. Choose your notification tone in Settings."],
    faq: [],
  },
};
function helpV() {
  const H = HELP[U.role],
    multi = U.roles.length > 1,
    gh = (sm, t, i) =>
      `<div class="gh"><i>${ic(i, 20)}</i><div><small>${sm}</small><h3>${t}</h3></div></div>`;
  $("#main").innerHTML =
    `<div class="ghd"><div><span class="gchip">${U.role} guide</span><h2>Help Center</h2><p>${H.intro}</p></div><button class="b" onclick="startTour()">${ic("help", 18)} Start guided tour</button></div>
<div class="ggrid"><div><div class="gcard">${gh("Getting started", "Step-by-step guide", "clip")}<ol class="gst">${H.steps.map(([t, d], i) => `<li><i>${i + 1}</i><div><b>${t}</b><p>${d}</p></div></li>`).join("")}</ol></div></div>
<div><div class="gcard">${gh("Your workspace", "Available tabs", "grid")}${H.tabs.map(([v, i, l, d]) => `<button class="gtab" onclick="go('${v}')"><span>${ic(i, 20)}</span><div><b>${l}</b><p>${d}</p></div><em>&rsaquo;</em></button>`).join("")}</div>
${multi ? `<div class="gcard">${gh("Account", "More than one role", "users")}<p class="meta" style="margin:0 0 14px;line-height:1.55">You are working as <b style="text-transform:capitalize">${U.role}</b>. Each role shows its own tabs.</p><button class="b o" onclick="SEC='roles';go('set')">${ic("users", 16)} Switch role</button></div>` : ""}
<div class="gcard">${gh("Good to know", "Tips", "info")}<ul class="gtp">${H.tips
      .concat([
        "On a phone, open your avatar menu for Settings and Sign out. On a PC they are at the top right.",
      ])
      .map((t) => `<li>${t}</li>`)
      .join("")}</ul></div>
${H.faq.length ? `<div class="gcard gfq">${gh("Support", "Common questions", "help")}${H.faq.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join("")}</div>` : ""}</div></div>`;
}
const TOUR = {
  requester: [
    [
      "shop",
      "#tab-shop",
      "Welcome to Shop",
      "Everything you can request from the technical store is listed here, grouped by category.",
      "store",
    ],
    [
      "shop",
      "#q",
      "Search fast",
      "Type an item name or material number. Use the categories, Favorites and stock filters to narrow the list.",
      "search",
    ],
    [
      "shop",
      ".pc .add,.pc .stp",
      "Add items",
      "Press Add, then use + and − to set the quantity. Out-of-stock items can't be added.",
      "cart",
    ],
    [
      "shop",
      "#cartb",
      "Your cart",
      "Your count appears here. The cart is saved to your account, so it also shows on your other devices.",
      "cart",
    ],
    [
      "cart",
      "#sec",
      "Charge to",
      "Choose the section, then the cost center and GL account the items are charged to.",
      "clip",
    ],
    [
      "cart",
      "#apprs",
      "Choose approvers",
      "Tick one or more approvers. With two or more, pick whether all must approve or anyone can approve.",
      "clipcheck",
    ],
    [
      "cart",
      "#submit",
      "Submit",
      "Send the requisition. You get an RS number and your approvers are notified.",
      "check",
    ],
    [
      "req",
      "#tab-req",
      "Track your requests",
      "Follow each status here. Press Confirm received when the items arrive, and use Receipt copy for a printable RS.",
      "clip",
    ],
    ["hist", "#tab-hist", "RS history", "Search any past RS.", "history"],
    [
      "req",
      "#bellb",
      "Notifications",
      "Status changes arrive here. Pick your notification tone in Settings.",
      "bell",
    ],
    [
      "help",
      "#tab-help",
      "Need this again?",
      "Open Help for the full guide, or replay this tour from Settings.",
      "help",
    ],
  ],
  approver: [
    [
      "req",
      "#tab-req",
      "Approvals",
      "Requests that name you as approver appear here, and you are notified when one arrives.",
      "clipcheck",
    ],
    [
      "req",
      ".seg",
      "Needs action",
      "Needs action shows what is waiting for you. Switch to All to see past requests.",
      "clip",
    ],
    [
      "req",
      ".acts",
      "Approve or reject",
      "Review the items and amounts, then press Approve or Reject. If the requester chose Anyone can approve, your approval is enough.",
      "check",
    ],
    [
      "req",
      "#bellb",
      "Notifications",
      "New requests and updates arrive here. Pick your notification tone in Settings.",
      "bell",
    ],
    ["help", "#tab-help", "Help", "Open Help for the full guide, or replay this tour from Settings.", "help"],
  ],
  storekeeper: [
    [
      "req",
      "#tab-req",
      "Release queue",
      "Approved requests wait here for you to prepare and hand over.",
      "pkgok",
    ],
    [
      "req",
      ".acts",
      "Release",
      "Press Release to hand over the items. Add a photo of the items or the receiver. Stock is deducted automatically.",
      "pkgok",
    ],
    [
      "rec",
      "#tab-rec",
      "Records",
      "The full transaction record. Filter by date, status or section, search, sort, then export or print.",
      "filetext",
    ],
    [
      "stock",
      "#tab-stock",
      "Stock",
      "Add new items, check levels, restock, edit prices, add or remove photos, or import a list.",
      "warehouse",
    ],
    [
      "req",
      "#bellb",
      "Notifications",
      "New approved requests arrive here. Pick your notification tone in Settings.",
      "bell",
    ],
    ["help", "#tab-help", "Help", "Open Help for the full guide, or replay this tour from Settings.", "help"],
  ],
  admin: [
    ["req", "#tab-req", "Requests", "Approve or reject any request and follow every status.", "clip"],
    ["req", ".seg", "Filters", "Needs action shows what is waiting. All shows the full history.", "clip"],
    [
      "rec",
      "#tab-rec",
      "Records",
      "Filter, search, export or print the full transaction record.",
      "filetext",
    ],
    ["log", "#tab-log", "Activity log", "See who did what and when.", "pulse"],
    ["stock", "#tab-stock", "Stock", "Add new items, restock, edit prices and photos, or import the list.", "warehouse"],
    ["users", "#tab-users", "Users", "Add people, tick one or more roles and reset passwords.", "users"],
    [
      "req",
      "#bellb",
      "Notifications",
      "Updates arrive here. Pick your notification tone in Settings.",
      "bell",
    ],
    ["help", "#tab-help", "Help", "Open Help for the full guide, or replay this tour from Settings.", "help"],
  ],
};
function tourSteps() {
  const b = TOUR[U.role].slice();
  if (U.roles.length > 1)
    b.splice(b.length - 1, 0, [
      "req",
      ".who",
      "Switch role",
      "You have more than one role. Open your avatar menu or Settings, then Switch role, to change the role you work as.",
      "users",
    ]);
  return b;
}
let tI = 0,
  tS = [];
function startTour() {
  tS = tourSteps();
  tI = 0;
  if (!$("#tour"))
    document.body.insertAdjacentHTML(
      "beforeend",
      '<div id="tour"><div class="tspot"></div><div class="arr"></div><div class="tip"></div></div>',
    );
  tShow();
}
function endTour() {
  const t = $("#tour");
  if (t) t.remove();
  try {
    localStorage.setItem("tour_" + U.email, "1");
  } catch (e) {}
  if (cart.some((c) => c.m == "_demo")) {
    cart = cart.filter((c) => c.m != "_demo");
    saveCart();
  }
  go(U.role == "requester" ? "shop" : "req");
}
function tGo(d) {
  tI += d;
  if (tI >= tS.length) endTour();
  else tShow();
}
async function tShow() {
  const [v, sel, t, x] = tS[tI];
  if (v == "cart" && !cart.length)
    cart.push({ m: "_demo", d: "Sample item (shown for the tour only)", u: "pc", p: 0, s: 99, q: 1 });
  if (v != "cart" && cart.some((c) => c.m == "_demo")) cart = cart.filter((c) => c.m != "_demo");
  if (v != view) await go(v);
  const el = $(sel);
  if (el) el.scrollIntoView({ block: "center" });
  tPlace(el, t, x);
}
function tPlace(el, t, x) {
  const sp = $(".tspot"),
    tip = $(".tip"),
    ar = $(".arr"),
    n = tS.length,
    W = innerWidth,
    H = innerHeight,
    tw = Math.min(350, W - 24);
  if (!tip) return;
  tip.style.width = tw + "px";
  tip.innerHTML = `<div class="tgbar"><i style="width:${((tI + 1) / n) * 100}%"></i></div><div class="tth"><span class="tgi">${ic(tS[tI][4] || "help", 20)}</span><div><div class="tgk">Step ${tI + 1} of ${n}</div><h3>${t}</h3></div></div><p>${x}</p><div class="row" style="justify-content:space-between"><button class="b o" onclick="endTour()">Skip tour</button><span style="display:flex;gap:8px;flex:0 0 auto">${tI ? `<button class="b o" onclick="tGo(-1)">Back</button>` : ""}<button class="b" onclick="tGo(1)">${tI == n - 1 ? "Finish" : "Next"}</button></span></div>`;
  if (!el) {
    sp.style.cssText = "left:50%;top:50%;width:0;height:0";
    ar.style.display = "none";
    tip.style.left = (W - tw) / 2 + "px";
    tip.style.top = Math.max(20, H / 2 - 100) + "px";
    return;
  }
  const r = el.getBoundingClientRect(),
    p = 6;
  sp.style.cssText = `left:${r.left - p}px;top:${r.top - p}px;width:${r.width + p * 2}px;height:${r.height + p * 2}px`;
  const th = tip.offsetHeight,
    below = r.bottom + th + 44 < H;
  ar.style.display = "block";
  ar.className = "arr " + (below ? "up" : "down");
  tip.style.left = Math.min(Math.max(12, r.left + r.width / 2 - tw / 2), W - tw - 12) + "px";
  tip.style.top = (below ? r.bottom + p + 24 : r.top - p - 24 - th) + "px";
  ar.style.left = Math.min(Math.max(16, r.left + r.width / 2 - 8), W - 32) + "px";
  ar.style.top = (below ? r.bottom + p + 6 : r.top - p - 18) + "px";
}
addEventListener("resize", () => {
  if ($("#tour")) tShow();
});
addEventListener("keydown", (e) => {
  if (!$("#tour")) return;
  if (e.key == "Escape") endTour();
  else if (e.key == "ArrowRight") tGo(1);
  else if (e.key == "ArrowLeft" && tI) tGo(-1);
});

/* ---------- stock ---------- */
let sfl = "all";
async function stockV() {
  await loadItems();
  const low = ITEMS.filter((i) => i.s <= LOW()).length;
  $("#main").innerHTML =
    `<div class="card"><h2>${ic("box")} Stock and restocking (${ITEMS.length} items)</h2>${low ? `<div class="alr">${ic("alert", 16)} ${low} item(s) low or out of stock</div>` : ""}<div class="row"><input id="sq" placeholder="Search stock…" oninput="stockList()"><button class="b g" onclick="addItemModal()">${ic("plus", 16)} Add item</button><div class="seg">${[
      ["all", "All"],
      ["low", "Low / out"],
    ]
      .map(([k, l]) => `<button class="${sfl == k ? "on" : ""}" onclick="sfl='${k}';stockV()">${l}</button>`)
      .join("")}</div></div>
  <p class="muted">Tap Edit to restock, change the price, name or photo. Use Add item to create a new item. Or import a CSV (material_no, description, uom, stock, unit_price) to replace the whole list.</p><label class="b o" style="display:inline-flex;width:auto;margin:0;cursor:pointer">${ic("upload", 16)} Import CSV<input type="file" id="f" accept=".csv" hidden onchange="importCsv(this.files[0])"></label><div id="sl" style="margin-top:10px"></div></div>`;
  stockList();
}
function stockList() {
  const t = ($("#sq").value || "").toLowerCase(),
    l = ITEMS.filter(
      (i) => (!t || (i.d + " " + i.m).toLowerCase().includes(t)) && (sfl == "all" || i.s <= LOW()),
    ).slice(0, 100);
  $("#sl").innerHTML =
    l
      .map(
        (i) =>
          `<div class="it">${thumb(i.m, 52)}<div class="nm"><b>${esc(i.d)}</b><span class="meta">${esc(i.m)} &middot; ${esc(i.k)}</span><span class="meta"><em class="sk ${i.s <= 0 ? "st-out" : i.s <= LOW() ? "st-low" : ""}">${i.s} ${esc(pu(i.s, i.u))} in stock</em> &middot; ₱${money(i.p)}</span></div><span class="ia"><button class="b o" onclick="editItem(${ITEMS.indexOf(i)})">${ic("edit", 15)} Edit</button><button class="b o" onclick="mvView(${ITEMS.indexOf(i)})">${ic("list", 15)} History</button></span></div>`,
      )
      .join("") || '<div class="meta">No items found.</div>';
  hyd();
}
function editItem(ix) {
  if (!canExp()) return;
  const i = ITEMS[ix];
  PH.it = null;
  PH.rm = 0;
  $("#modal").innerHTML =
    `<div class="ov"><div class="card"><h2>${ic("edit")} Edit item</h2><div class="meta">Material no. ${esc(i.m)}</div><div class="row"><label>Description<input id="ed" value="${esc(i.d)}"></label><label style="max-width:130px">Unit (UoM)<input id="eu" value="${esc(i.u)}"></label></div>
  <div class="row" style="margin:10px 0"><span style="flex:0 0 auto">${thumb(i.m, 84)}</span><button class="b o" onclick="$('#ic1').click()">${ic("camera", 16)} Take</button><button class="b o" onclick="$('#ic2').click()">${ic("upload", 16)} Upload photo</button><button class="b o" onclick="rmPhoto()">${ic("trash", 16)} Remove photo</button></div>
  <input type="file" id="ic1" accept="image/*" capture="environment" hidden onchange="pick(this,'it',480)"><input type="file" id="ic2" accept="image/*" hidden onchange="pick(this,'it',480)"><img id="pv_it" class="pv" alt="">
  <div class="row"><label>Stock on hand<input id="es" type="number" min="0" value="${i.s}"></label><label>Add restock (+)<input id="ea" type="number" min="0" placeholder="0"></label><label>Unit price (₱)<input id="ep" type="number" min="0" step="0.01" value="${i.p}"></label></div>
  <label>Category (used to group the shop)<select id="ec"><option value="">Auto (${esc(autoCat(i.d))})</option>${CATS.map((c) => `<option ${i.c == c ? "selected" : ""}>${c}</option>`).join("")}</select></label><div class="row" style="margin-top:12px"><button class="b g" onclick="saveItem(${ix})">Save changes</button><button class="b o" onclick="cm()">Cancel</button></div></div></div>`;
  hyd();
}
async function saveItem(ix) {
  if (!canExp()) return;
  const i = ITEMS[ix],
    s = Math.max(0, Math.round(+$("#es").value || 0)) + Math.max(0, Math.round(+$("#ea").value || 0)),
    p = Math.max(0, +$("#ep").value || 0),
    k = IDX[i.m],
    cv = $("#ec").value,
    nd = ($("#ed").value || "").trim() || i.d,
    nu = ($("#eu").value || "").trim() || i.u,
    o = { s: i.s, p: i.p };
  try {
    await DB.runTransaction(async (t) => {
      const d = await t.get(IC.doc("c" + k)),
        a = JSON.parse(d.data().j),
        row = a.find((x) => x[0] == i.m);
      if (!row) throw Error("Item not found");
      row[1] = nd;
      row[2] = nu;
      row[3] = s;
      row[4] = p;
      if (cv) row[5] = cv;
      else row.splice(5);
      t.update(IC.doc("c" + k), { j: JSON.stringify(a) });
    });
    if (PH.it) {
      await IM.doc(ik(i.m)).set({ i: PH.it });
      IMG[i.m] = PH.it;
    } else if (PH.rm) {
      await IM.doc(ik(i.m)).delete();
      IMG[i.m] = null;
    }
    const bs = Math.max(0, Math.round(+$("#es").value || 0)),
      ad = s - bs,
      en = [],
      tn = new Date().toISOString();
    if (bs != o.s)
      en.push({ t: tn, k: "Adjustment", q: bs - o.s, b: bs, by: U.name, n: "Stock count corrected" });
    if (ad > 0) en.push({ t: tn, k: "Restock", q: ad, b: s, by: U.name, n: "Restocked" });
    if (p != o.p)
      en.push({
        t: tn,
        k: "Price",
        q: 0,
        b: s,
        by: U.name,
        n: "\u20b1" + money(o.p) + " to \u20b1" + money(p),
      });
    await mvLog(i.m, en.reverse());
    i.s = s;
    i.p = p;
    i.d = nd;
    i.u = nu;
    i.c = cv;
    i.k = cv || autoCat(i.d);
    await mut(() =>
      lg("Edited " + i.m + ": stock " + o.s + " to " + s + ", price " + money(o.p) + " to " + money(p)),
    );
    cm();
    toast("Item updated");
    stockV();
  } catch (e) {
    toast(e.message);
  }
}
function rmPhoto() {
  PH.it = null;
  PH.rm = 1;
  const p = $("#pv_it");
  if (p) {
    p.style.display = "none";
    p.removeAttribute("src");
  }
  const t = document.querySelector("#modal .th");
  if (t) t.innerHTML = ic("box", 42);
  toast("Photo will be removed when you save.");
}
function addItemModal() {
  if (!canExp()) return;
  PH.it = null;
  PH.rm = 0;
  $("#modal").innerHTML =
    `<div class="ov"><div class="card"><h2>${ic("plus")} Add item</h2><p class="meta" style="margin-top:0">Create a new item in the stock list. It appears in the shop right away.</p>
  <div class="row"><label>Material number<input id="an_m" placeholder="e.g. 149802197" autocomplete="off"></label><label style="max-width:130px">Unit (UoM)<input id="an_u" value="pc"></label></div>
  <label>Description<input id="an_d" placeholder="Item name"></label>
  <div class="row"><label>Stock on hand<input id="an_s" type="number" min="0" value="0"></label><label>Unit price (₱)<input id="an_p" type="number" min="0" step="0.01" value="0"></label></div>
  <label>Category (used to group the shop)<select id="an_c"><option value="">Auto</option>${CATS.map((c) => `<option>${c}</option>`).join("")}</select></label>
  <div class="row" style="margin:10px 0"><button class="b o" onclick="$('#ic1').click()">${ic("camera", 16)} Take photo</button><button class="b o" onclick="$('#ic2').click()">${ic("upload", 16)} Upload photo</button></div>
  <input type="file" id="ic1" accept="image/*" capture="environment" hidden onchange="pick(this,'it',480)"><input type="file" id="ic2" accept="image/*" hidden onchange="pick(this,'it',480)"><img id="pv_it" class="pv" alt="">
  <div class="row" style="margin-top:12px"><button class="b g" onclick="saveNewItem()">Add item</button><button class="b o" onclick="cm()">Cancel</button></div></div></div>`;
}
async function saveNewItem() {
  if (!canExp()) return;
  const m = $("#an_m").value.trim(),
    d = $("#an_d").value.trim(),
    u = $("#an_u").value.trim() || "pc",
    s = Math.max(0, Math.round(+$("#an_s").value || 0)),
    p = Math.max(0, +$("#an_p").value || 0),
    cv = $("#an_c").value;
  if (!m || !d) return toast("Enter the material number and the description.");
  if (/[\/\s]/.test(m)) return toast("The material number cannot contain spaces or slashes.");
  try {
    await loadItems(true);
    if (IDX[m] !== undefined) return toast("That material number already exists.");
    const last = Object.values(IDX).reduce((a, b) => Math.max(a, b), 0),
      row = [m, d, u, s, p];
    if (cv) row.push(cv);
    let kk = last;
    await DB.runTransaction(async (t) => {
      const ref = IC.doc("c" + last),
        sn = await t.get(ref),
        a = sn.exists ? JSON.parse(sn.data().j) : [];
      if (a.some((x) => x[0] == m)) throw Error("That material number already exists.");
      if (a.length < 400) {
        kk = last;
        a.push(row);
        t.set(ref, { j: JSON.stringify(a) });
      } else {
        kk = last + 1;
        t.set(IC.doc("c" + kk), { j: JSON.stringify([row]) });
      }
    });
    IDX[m] = kk;
    ITEMS.push({ m, d, u, s, p, c: cv, k: cv || autoCat(d) });
    if (PH.it) {
      await IM.doc(ik(m)).set({ i: PH.it });
      IMG[m] = PH.it;
    }
    if (s > 0)
      await mvLog(m, [{ t: new Date().toISOString(), k: "Restock", q: s, b: s, by: U.name, n: "Item added to the list" }]);
    await mut(() => lg("Added item " + m + " (" + d + "), stock " + s + ", price " + money(p)));
    cm();
    toast("Item added");
    stockV();
  } catch (e) {
    toast(e.message || "Could not add the item.");
  }
}
function parseCsv(t) {
  const rows = [];
  let r = [],
    c = "",
    q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch == '"') {
        if (t[i + 1] == '"') {
          c += '"';
          i++;
        } else q = false;
      } else c += ch;
    } else if (ch == '"') q = true;
    else if (ch == ",") {
      r.push(c);
      c = "";
    } else if (ch == "\n") {
      r.push(c);
      rows.push(r);
      r = [];
      c = "";
    } else if (ch != "\r") c += ch;
  }
  if (c || r.length) {
    r.push(c);
    rows.push(r);
  }
  return rows;
}
async function importCsv(file) {
  if (!file) return;
  const rows = parseCsv(await file.text()),
    h = rows.shift().map((x) => x.trim().toLowerCase()),
    ix = (k) => h.indexOf(k);
  if (ix("material_no") < 0) return toast("Column material_no not found");
  const oc = {},
    seen = {},
    all = [];
  ITEMS.forEach((i) => {
    if (i.c) oc[i.m] = i.c;
  });
  rows.forEach((r) => {
    const m = (r[ix("material_no")] || "").trim();
    if (m && !seen[m]) {
      seen[m] = 1;
      all.push(
        [
          m,
          r[ix("description")] || "",
          r[ix("uom")] || "",
          +r[ix("stock")] || 0,
          +r[ix("unit_price")] || 0,
        ].concat(
          (ix("category") >= 0 && (r[ix("category")] || "").trim()) || oc[m]
            ? [(ix("category") >= 0 && (r[ix("category")] || "").trim()) || oc[m]]
            : [],
        ),
      );
    }
  });
  try {
    const old = await IC.get(),
      n = Math.ceil(all.length / 400);
    for (let c = 0; c < n; c++) {
      await IC.doc("c" + c).set({ j: JSON.stringify(all.slice(c * 400, c * 400 + 400)) });
      toast("Importing " + Math.min((c + 1) * 400, all.length) + " / " + all.length);
    }
    await Promise.all(old.docs.filter((d) => +d.id.slice(1) >= n).map((d) => d.ref.delete()));
    ITEMS = [];
    toast("Imported " + all.length + " items");
    stockV();
  } catch (e) {
    toast(e.message);
  }
}

/* ---------- live updates + notifications ---------- */
let LV = null,
  LOCK = 0,
  PEND = 0,
  PREV = null,
  NQ = [];
const NI = {
  need: "clock",
  appr: "check",
  rej: "x",
  can: "x",
  rel: "truck",
  rdy: "box",
  cls: "receipt",
  sum: "bell",
};
const sigMap = (a) => {
  const m = {};
  a.forEach((r) => (m[r.id] = { st: r.status, ok: [...(r.ok || [])], rel: !!r.rel }));
  return m;
};
const snapKey = () => "st_snap_" + U.email,
  nKey = () => "st_n_" + U.email;
const loadN = () => {
    try {
      NQ = JSON.parse(localStorage.getItem(nKey()) || "[]");
    } catch (e) {
      NQ = [];
    }
  },
  saveN = () => {
    try {
      localStorage.setItem(nKey(), JSON.stringify(NQ.slice(0, 100)));
    } catch (e) {}
    syncRd();
  };
/* ---------- cross-device sync: cart + read marks (doc ud_<email>) ---------- */
let UL = null,
  UD = { rd: {}, ready: 0 },
  LASTR = {},
  CTO = null;
const DEV = Math.random().toString(36).slice(2);
const udRef = () => REF.parent.doc("ud_" + ik(U.email));
function pushCart() {
  clearTimeout(CTO);
  CTO = setTimeout(() => {
    CTO = null;
    if (!U) return;
    udRef()
      .set(
        {
          cart: cart.map((c) => ({ m: c.m, d: c.d, u: c.u, p: c.p, s: c.s, q: c.q })),
          cartBy: DEV,
          cartAt: Date.now(),
        },
        { merge: true },
      )
      .catch(() => {});
  }, 350);
}
function cartSync() {
  setBar();
  setSum();
  if (view == "shop" && $("#list")) draw();
  else if (view == "cart") {
    if (cart.length && $("#cl")) {
      $("#cl").innerHTML = crows();
      hyd();
    } else cartV();
  }
}
function syncRd() {
  if (!U || !UD.ready) return;
  const ch = {};
  let any = 0;
  NQ.forEach((n) => {
    const v = n.r ? 1 : 0;
    if (LASTR[n.id] !== v) {
      ch[n.id] = v;
      LASTR[n.id] = v;
      any = 1;
    }
  });
  if (any)
    udRef()
      .set({ rd: ch }, { merge: true })
      .catch(() => {});
}
function startUD() {
  if (UL) {
    UL();
    UL = null;
  }
  UD = { rd: {}, ready: 0 };
  LASTR = {};
  const em = U.email;
  let o = "";
  try {
    o = localStorage.getItem("cart_o") || "";
    localStorage.setItem("cart_o", em);
  } catch (e) {}
  if (o && o != em) {
    cart = [];
    try {
      localStorage.setItem("cart", "[]");
    } catch (e) {}
  }
  UL = udRef().onSnapshot(
    (sn) => {
      if (!U || U.email != em || sn.metadata.hasPendingWrites) return;
      const d = sn.exists ? sn.data() : null,
        first = !UD.ready;
      if (!d) {
        UD.ready = 1;
        if (cart.length) pushCart();
        cartSync();
        return;
      }
      UD.rd = d.rd || {};
      if (!CTO && (first || (d.cartBy && d.cartBy !== DEV)) && Array.isArray(d.cart)) {
        const sg = (a) => a.map((c) => c.m + ":" + c.q).join("|");
        if (sg(d.cart) !== sg(cart)) {
          cart = d.cart.map((c) => ({ ...c }));
          try {
            localStorage.setItem("cart", JSON.stringify(cart));
          } catch (e) {}
          cartSync();
        }
      }
      let ch = 0;
      NQ.forEach((n) => {
        const v = UD.rd[n.id];
        if (v === undefined) return;
        const cv = v ? 1 : 0;
        if (LASTR[n.id] !== cv) {
          LASTR[n.id] = cv;
          if ((n.r ? 1 : 0) != cv) {
            n.r = cv;
            ch++;
          }
        }
      });
      UD.ready = 1;
      if (ch) {
        try {
          localStorage.setItem(nKey(), JSON.stringify(NQ.slice(0, 100)));
        } catch (e) {}
        nbadge();
        liveRefresh();
      }
      if (first) syncRd();
      const ks = Object.keys(UD.rd);
      if (ks.length > 300) {
        const old = ks.filter((k) => !NQ.some((n) => n.id == k)).slice(0, 200),
          x = {};
        old.forEach((k) => (x[k] = firebase.firestore.FieldValue.delete()));
        if (old.length)
          udRef()
            .set({ rd: x }, { merge: true })
            .catch(() => {});
      }
    },
    (e) => console.error("ud", e),
  );
}
function evsFor(pm, reqs) {
  const E = [],
    em = U.email,
    sk = RL(U).includes("storekeeper"),
    rs = (r) => "RS No. " + rsn(r.id),
    ev = (k, r, role, title, body) =>
      E.push({
        k,
        rid: r.id,
        role,
        title,
        body,
        eid: (k + "_" + role + "_" + r.id + "_" + r.status + "_" + (r.ok || []).length).replace(
          /[^\w-]/g,
          "_",
        ),
      });
  reqs.forEach((r) => {
    const p = pm[r.id],
      isReq = r.by == em,
      isAp = (r.apprs || []).includes(em);
    if (!p) {
      if (isAp && r.status == "Submitted")
        ev(
          "need",
          r,
          "approver",
          "New request for approval",
          rs(r) + " · " + r.name + " · " + r.lines.length + " item(s)",
        );
      return;
    }
    if (r.status != p.st) {
      if (r.status == "Approved") {
        if (isReq)
          ev(
            "appr",
            r,
            "requester",
            "Request approved",
            rs(r) + " was approved. The storekeeper will release it.",
          );
        if (sk)
          ev(
            "rdy",
            r,
            "storekeeper",
            "Ready to release",
            rs(r) + " · " + r.name + " · " + r.lines.length + " item(s)",
          );
      } else if (r.status == "Rejected") {
        if (isReq) ev("rej", r, "requester", "Request rejected", rs(r) + " was rejected.");
      } else if (r.status == "Cancelled") {
        if (isAp && p.st == "Submitted")
          ev("can", r, "approver", "Request cancelled", rs(r) + " was cancelled by " + r.name + ".");
        if (sk && p.st == "Approved")
          ev("can", r, "storekeeper", "Request cancelled", rs(r) + " was cancelled by " + r.name + ".");
      } else if (r.status == "Released") {
        if (isReq)
          ev(
            "rel",
            r,
            "requester",
            "Items released",
            rs(r) + " is released. Please confirm when you receive it.",
          );
        if (isAp)
          ev(
            "rel",
            r,
            "approver",
            "Items released",
            rs(r) + " was released by " + (r.rel ? r.rel.by : "the storekeeper") + " (photo attached).",
          );
      } else if (r.status == "Closed") {
        if (r.rel && r.rel.by == U.name)
          ev("cls", r, "storekeeper", "Receipt confirmed", rs(r) + " was received by " + r.name + ".");
      }
    } else if (r.status == "Submitted" && isReq && (r.ok || []).length > p.ok.length) {
      const who = r.ok
        .filter((e) => !p.ok.includes(e))
        .map(nm)
        .join(", ");
      ev(
        "appr",
        r,
        "requester",
        "Approval update",
        rs(r) + " approved by " + who + " (" + r.ok.length + " of " + (r.apprs || []).length + ").",
      );
    }
  });
  return E;
}
function applyD(own) {
  if (!U || !D) return;
  if (PREV !== null && !own) {
    let E = evsFor(PREV, D.reqs);
    if (E.length > 6)
      E = [
        {
          k: "sum",
          rid: null,
          role: null,
          title: "New updates",
          body: E.length + " updates on your requisitions while you were away.",
        },
      ];
    E.forEach(pushN);
  }
  PREV = sigMap(D.reqs);
  try {
    localStorage.setItem(snapKey(), JSON.stringify(PREV));
  } catch (e) {}
  nbadge();
  if (!own) liveRefresh();
}
function startLive() {
  stopLive();
  loadN();
  PREV = null;
  try {
    PREV = JSON.parse(localStorage.getItem(snapKey()));
  } catch (e) {}
  LV = REF.onSnapshot(
    (sn) => {
      if (!U || !sn.exists || sn.metadata.hasPendingWrites || LOCK > 0) return;
      D = sn.data();
      applyD(false);
    },
    (e) => console.error("live", e),
  );
  startUD();
  checkWhatsNew();
  setTimeout(permAsk, 2500);
}
function stopLive() {
  if (LV) {
    LV();
    LV = null;
  }
  if (UL) {
    UL();
    UL = null;
  }
  PREV = null;
  NQ = [];
  const n = $("#nt"),
    p = $("#np");
  if (n) n.innerHTML = "";
  if (p) p.remove();
  document.title = "Stores Requisition";
}
function liveRefresh() {
  if (!U || !D) return;
  if ($("#modal").innerHTML.trim()) {
    PEND = 1;
    return;
  }
  const ae = document.activeElement,
    id = ae && ae.id ? ae.id : "";
  try {
    if (view == "req") reqV();
    else if (view == "hist") histV();
    else if (view == "rec") recDraw();
    else if (view == "inbox") inbRead();
    else if (view == "log" && VIEWS.log) VIEWS.log();
  } catch (e) {
    console.error(e);
  }
  if (id) {
    const e = $("#" + id);
    if (e && e.focus) {
      e.focus();
      try {
        e.setSelectionRange(e.value.length, e.value.length);
      } catch (x) {}
    }
  }
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && U && D) liveRefresh();
});
function nbadge() {
  if (!U) return;
  const u = NQ.filter((n) => !n.r).length,
    b = $("#bln");
  if (b) {
    b.textContent = u > 9 ? "9+" : u;
    b.style.display = u ? "" : "none";
  }
  document.title = (u ? "(" + u + ") " : "") + "Stores Requisition";
  document.querySelectorAll("#tab-req .nb").forEach((e) => e.remove());
  const nn = D ? D.reqs.filter(mine).filter(needs).length : 0,
    tb = $("#tab-req");
  if (tb && nn) tb.insertAdjacentHTML("beforeend", `<i class="nb">${nn}</i>`);
}
const nmode = () => {
  try {
    return localStorage.getItem("st_ns_" + U.email) || "sound";
  } catch (e) {
    return "sound";
  }
};
const SND_URI =
  // Base64 "Classic" notification sound: this very long line is expected.
  "data:audio/wav;base64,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";
let SND = null;
function snd() {
  if (!SND) {
    SND = new Audio(SND_URI);
    SND.preload = "auto";
  }
  return SND;
}
function actx() {
  const a = window._ac || (window._ac = new (window.AudioContext || window.webkitAudioContext)());
  if (a.state == "suspended") a.resume();
  return a;
}
function unlockSnd() {
  try {
    actx();
  } catch (e) {}
  if (window._su) return;
  const a = snd();
  a.muted = true;
  const p = a.play();
  if (p && p.then)
    p.then(() => {
      a.pause();
      a.currentTime = 0;
      a.muted = false;
      window._su = 1;
    }).catch(() => {
      a.muted = false;
    });
}
document.addEventListener("pointerdown", unlockSnd, { passive: true });
document.addEventListener("keydown", unlockSnd);
const TONES = [
  ["classic", "Classic"],
  ["chime", "Chime"],
  ["bell", "Bell"],
  ["marimba", "Marimba"],
  ["pop", "Pop"],
  ["double", "Double beep"],
  ["alert", "Urgent"],
  ["soft", "Soft"],
];
const TN = {
  chime: [
    [880, 0, 0.45],
    [1318, 0.13, 0.7],
  ],
  bell: [
    [1047, 0, 1.3],
    [2093, 0, 0.7, "sine", 0.3],
    [3140, 0, 0.4, "sine", 0.15],
  ],
  marimba: [
    [523, 0, 0.35, "triangle"],
    [659, 0.12, 0.35, "triangle"],
    [784, 0.24, 0.5, "triangle"],
  ],
  pop: [
    [420, 0, 0.12],
    [760, 0.04, 0.14, "sine", 0.6],
  ],
  double: [
    [988, 0, 0.14, "triangle"],
    [988, 0.2, 0.14, "triangle"],
  ],
  alert: [
    [880, 0, 0.12, "square", 0.35],
    [880, 0.18, 0.12, "square", 0.35],
    [880, 0.36, 0.12, "square", 0.35],
    [1175, 0.54, 0.25, "square", 0.35],
  ],
  soft: [
    [440, 0, 0.5, "sine", 0.6],
    [587, 0.18, 0.8, "sine", 0.6],
  ],
};
const ntone = () => {
  try {
    return localStorage.getItem("st_nt_" + U.email) || "classic";
  } catch (e) {
    return "classic";
  }
};
function playTone(t) {
  try {
    const x = actx(),
      n = x.currentTime;
    (TN[t] || []).forEach(([f, st, d, w, g]) => {
      const o = x.createOscillator(),
        v = x.createGain();
      o.type = w || "sine";
      o.frequency.value = f;
      v.gain.setValueAtTime(0.0001, n + st);
      v.gain.exponentialRampToValueAtTime((g || 1) * 0.6, n + st + 0.01);
      v.gain.exponentialRampToValueAtTime(0.0001, n + st + d);
      o.connect(v);
      v.connect(x.destination);
      o.start(n + st);
      o.stop(n + st + d + 0.05);
    });
  } catch (e) {}
}
function ding(t) {
  t = typeof t == "string" ? t : ntone();
  if (t == "classic") dingC();
  else playTone(t);
}
function setTone(t) {
  try {
    localStorage.setItem("st_nt_" + U.email, t);
  } catch (e) {}
  ding(t);
}
function dingC() {
  const a = snd();
  a.muted = false;
  a.volume = 1;
  a.currentTime = 0;
  const p = a.play();
  if (p && p.catch)
    p.catch(() => {
      try {
        const x = actx(),
          o = x.createOscillator(),
          g = x.createGain();
        o.frequency.value = 880;
        g.gain.setValueAtTime(0.8, x.currentTime);
        g.gain.exponentialRampToValueAtTime(0.0001, x.currentTime + 0.6);
        o.connect(g);
        g.connect(x.destination);
        o.start();
        o.stop(x.currentTime + 0.65);
      } catch (e) {}
    });
}
const vib = () => {
  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
};
function notifAlert(n) {
  const m = nmode();
  if (m == "sound") {
    ding();
    vib();
  } else if (m == "vibrate") vib();
}
const nmdHtml = () =>
  `<div class="nmd"><span>${ic("bell", 15)} Alert</span><div class="seg">${[["sound", "Sound"], ...(navigator.vibrate ? [["vibrate", "Vibrate only"]] : []), ["mute", "Mute"]].map(([k, l]) => `<button class="${nmode() == k ? "on" : ""}" onclick="setNMode('${k}')">${l}</button>`).join("")}</div></div>`;
function setNMode(m) {
  try {
    localStorage.setItem("st_ns_" + U.email, m);
  } catch (e) {}
  if (m == "sound") ding();
  if (m != "mute") vib();
  const p = $("#np");
  if (p) p.innerHTML = npHtml();
  if (view == "set") setV();
}
/* ---------- app updates: "new version" bar + "What's new" notification ---------- */
let UPD_SHOWN = false;
function showUpdate() {
  if (UPD_SHOWN || $("#updbar")) return;
  UPD_SHOWN = true;
  const d = document.createElement("div");
  d.id = "updbar";
  d.className = "updbar";
  d.setAttribute("role", "status");
  d.innerHTML = `<span>${ic("bell", 20)}</span><div><b>A new version is available</b><small>Refresh to get the latest update.</small></div><button class="b" onclick="location.reload()">Refresh</button><button class="b o" onclick="this.parentNode.remove()">Later</button>`;
  document.body.appendChild(d);
}
function watchUpdates(reg) {
  if (!navigator.serviceWorker) return;
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (had) showUpdate();
  });
  if (!reg) return;
  const chk = () => reg.update().catch(() => {});
  setInterval(chk, 30 * 60 * 1000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) chk();
  });
}
function checkWhatsNew() {
  if (!U) return;
  const k = "st_ver_" + U.email;
  let old = null;
  try {
    old = localStorage.getItem(k);
    localStorage.setItem(k, APP_VERSION);
  } catch (e) {
    return;
  }
  if (old == APP_VERSION) return;
  const rel = RELEASES[0];
  pushN({
    k: "sys",
    rid: null,
    role: null,
    title: "What's new in version " + rel.v,
    body: rel.notes.join(" \u2022 "),
    eid: "sys_" + rel.v,
  });
}
function pushN(n) {
  if (!catOn(n.k)) return;
  n.id = n.eid || Date.now() + "-" + Math.random().toString(36).slice(2, 6);
  if (NQ.some((x) => x.id == n.id)) return;
  n.t = Date.now();
  n.r = UD.rd && UD.rd[n.id] ? 1 : 0;
  NQ.unshift(n);
  saveN();
  nbadge();
  if (n.r) return;
  if (document.hidden) {
    if ("Notification" in window && Notification.permission == "granted") sysNotify(n);
    else notifAlert(n);
  } else {
    banner(n);
    notifAlert(n);
  }
  if (view == "inbox") {
    if (document.activeElement && document.activeElement.id == "ibq") inbList();
    else inboxV();
  }
  const p = $("#np");
  if (p) p.innerHTML = npHtml();
}
function sysNotify(n) {
  if (!("Notification" in window) || Notification.permission != "granted") return;
  const o = {
    body: n.body,
    icon: "icon-192.png",
    badge: "icon-192.png",
    tag: (n.rid || "x") + n.k,
    data: { rid: n.rid },
    vibrate: [200, 100, 200],
  };
  if (nmode() == "mute") {
    o.silent = true;
    delete o.vibrate;
  }
  (navigator.serviceWorker ? navigator.serviceWorker.getRegistration() : Promise.resolve())
    .then((r) => (r ? r.showNotification(n.title, o) : new Notification(n.title, o)))
    .catch(() => {
      try {
        new Notification(n.title, o);
      } catch (e) {}
    });
}
function banner(n) {
  const nt = $("#nt"),
    b = document.createElement("div");
  b.className = "nbn " + n.k;
  b.innerHTML = `<i>${ic(NI[n.k] || "bell", 18)}</i><div class="nx"><b>${esc(n.title)}</b><span>${esc(n.body)}</span></div><button class="nxc" aria-label="Dismiss">${ic("x", 14)}</button>`;
  b.onclick = (e) => {
    b.remove();
    if (!e.target.closest(".nxc")) openNotif(n.id);
  };
  nt.appendChild(b);
  setTimeout(() => b.classList.add("out"), 7000);
  setTimeout(() => b.remove(), 7500);
  while (nt.children.length > 3) nt.firstChild.remove();
}
const ago = (t) => {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1
    ? "Just now"
    : m < 60
      ? m + " min ago"
      : m < 1440
        ? Math.round(m / 60) + " hr ago"
        : new Date(t).toLocaleDateString();
};
function npHtml() {
  const can = "Notification" in window && Notification.permission == "default";
  return (
    `<div class="nph"><span>${ic("bell", 16)} Notifications</span>${NQ.some((n) => !n.r) ? '<button onclick="readAll()">Mark all read</button>' : ""}</div>${nmdHtml()}${can ? `<div class="ni" style="background:#fdf3dc;cursor:default"><div class="nx"><b>Get alerts on your phone or PC</b><button class="b" style="margin-top:6px;padding:6px 12px" onclick="askPerm()">Turn on notifications</button></div></div>` : ""}` +
    (NQ.length
      ? NQ.map(
          (n) =>
            `<div class="ni ${n.k} ${n.r ? "" : "un"}" onclick="openNotif('${n.id}')"><i>${ic(NI[n.k] || "bell", 17)}</i><div><b>${esc(n.title)}</b><span>${esc(n.body)}</span><em>${ago(n.t)}</em></div></div>`,
        ).join("")
      : '<div class="npe">No notifications yet.</div>')
  );
}
function bellPanel() {
  IBS = "";
  go("inbox");
}
function bellPanelOld() {
  const p = $("#np");
  if (p) {
    p.remove();
    return;
  }
  const d = document.createElement("div");
  d.id = "np";
  d.innerHTML = npHtml();
  document.body.appendChild(d);
  setTimeout(() => document.addEventListener("click", npClose), 0);
}
function npClose(e) {
  const p = $("#np");
  if (!p) {
    document.removeEventListener("click", npClose);
    return;
  }
  if (!p.contains(e.target) && !e.target.closest("#bellb")) {
    p.remove();
    document.removeEventListener("click", npClose);
  }
}
function readAll() {
  NQ.forEach((n) => (n.r = 1));
  saveN();
  nbadge();
  const p = $("#np");
  if (p) p.innerHTML = npHtml();
}
async function openNotif(id) {
  const n = NQ.find((x) => x.id == id);
  if (!n) return;
  n.r = 1;
  saveN();
  nbadge();
  const p = $("#np");
  if (p) p.remove();
  if (n.role && U.role != n.role && RL(U).includes(n.role)) {
    AR = n.role;
    try {
      sessionStorage.setItem("st_r", n.role);
    } catch (e) {}
    view = n.role == "requester" ? "shop" : "req";
    await go(view);
  }
  IBS = id;
  await go("inbox");
}
function permAsk() {
  if (!U || !("Notification" in window) || Notification.permission != "default") return;
  try {
    if (localStorage.getItem("st_np_" + U.email)) return;
  } catch (e) {}
  const b = document.createElement("div");
  b.id = "npa";
  b.className = "nbn";
  b.style.cursor = "default";
  b.innerHTML = `<i>${ic("bell", 18)}</i><div class="nx"><b>Turn on notifications?</b><span>Get an alert when a request needs you, even when the app is in the background.</span><div class="nact"><button class="b" onclick="askPerm()">Turn on</button><button class="b o" onclick="laterPerm()">Later</button></div></div>`;
  $("#nt").appendChild(b);
}
function laterPerm() {
  try {
    localStorage.setItem("st_np_" + U.email, "1");
  } catch (e) {}
  const a = $("#npa");
  if (a) a.remove();
}
async function askPerm() {
  const a = $("#npa");
  if (a) a.remove();
  if (!("Notification" in window)) return toast("This browser does not support notifications");
  const r = await Notification.requestPermission();
  try {
    localStorage.setItem("st_np_" + U.email, "1");
  } catch (e) {}
  toast(r == "granted" ? "Notifications are on" : "Notifications are blocked in your browser settings");
  const p = $("#np");
  if (p) p.innerHTML = npHtml();
}
if (navigator.serviceWorker)
  navigator.serviceWorker.addEventListener("message", (e) => {
    if (e.data && e.data.rid && U) {
      const n = NQ.find((x) => x.rid == e.data.rid);
      if (n) openNotif(n.id);
      else if (D.reqs.some((r) => r.id == e.data.rid)) recOpen(e.data.rid);
    }
  });

/* ---------- Settings (account-style) ---------- */
const PD = { tsize: 1, rm: 0, quick: 0, per: 30, start: "", nc: { act: 1, upd: 1, neg: 1, cls: 1 } };
const P = () => {
  let p = {};
  try {
    p = JSON.parse(localStorage.getItem("st_pf_" + U.email) || "{}");
  } catch (e) {}
  return { ...PD, ...p, nc: { ...PD.nc, ...(p.nc || {}) } };
};
const PER = () => P().per || 30,
  LOW = () => (D && D.cfg && D.cfg.low) || 5;
function setP(k, v) {
  const p = P();
  p[k] = v;
  try {
    localStorage.setItem("st_pf_" + U.email, JSON.stringify(p));
  } catch (e) {}
  applyPrefs();
}
function applyPrefs() {
  const p = P();
  document.documentElement.style.setProperty("--fs", p.tsize);
  document.body.classList.toggle("rm", !!p.rm);
}
function setPref(k, v) {
  if (k == "tsize" || k == "per") v = +v;
  setP(k, v);
  if (k == "per") lim = PER();
  setV();
}
const setNc = (c, on) => setP("nc", { ...P().nc, [c]: on ? 1 : 0 });
const catOf = (k) =>
    ({ need: "act", rdy: "act", appr: "upd", rel: "upd", rej: "neg", can: "neg", cls: "cls" })[k] || "",
  catOn = (k) => {
    const c = catOf(k);
    return !c || !!P().nc[c];
  };
const startPage = () => {
  const p = P().start;
  return p && TABS[U.role].some((t) => t[0] == p) ? p : U.role == "requester" ? "shop" : "req";
};
let SEC = "",
  DIP = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  DIP = e;
});
const SECS = () => {
  const r = U.role,
    st = r == "storekeeper" || r == "admin";
  return [
    ["profile", "usr", "Your profile", "Name, email, department and roles"],
    ...(U.roles.length > 1 ? [["roles", "users", "Switch role", "Choose which role you work as"]] : []),
    ["security", "lck", "Login & security", "Change your password"],
    ["notif", "bell", "Notifications", "Alerts, sound and vibration"],
    ["display", "type", "Display & preferences", "Text size, animations and start page"],
    ...(r == "requester"
      ? [["shopping", "cart", "Shopping preferences", "Quick add and default charge-to"]]
      : []),
    ...(st ? [["store", "box", "Store settings", "Low-stock level and release rules"]] : []),
    ...(r == "admin" ? [["codes", "receipt", "Charge codes", "Cost centers and GL accounts per section"]] : []),
    ["about", "info", "Help & about", "Guided tour, install app and version"],
  ];
};
const srow = (i, t, d, c) =>
  `<div class="srow"><i>${ic(i, 18)}</i><div class="sx"><b>${t}</b>${d ? `<span>${d}</span>` : ""}</div><div class="sc">${c || ""}</div></div>`;
const sw = (on, fn) =>
  `<label class="sw"><input type="checkbox" ${on ? "checked" : ""} onchange="${fn}"><s></s></label>`;
const segs = (key, opts, cur) =>
  `<div class="seg">${opts.map(([k, l]) => `<button class="${String(cur) == String(k) ? "on" : ""}" onclick="setPref('${key}','${k}')">${l}</button>`).join("")}</div>`;
/* ---------- charge codes editor (admin) ---------- */
let CE = null;
const cSec = (sec) =>
  `<div class="ccard"><h4>${esc(sec)}</h4>${CE.map((c, i) =>
    c.s == sec
      ? `<div class="crow"><span class="tag">${c.k == "cc" ? "Cost center" : "GL account"}</span><input value="${esc(c.c)}" inputmode="numeric" placeholder="Code" oninput="CE[${i}].c=this.value.trim()"><input value="${esc(c.l)}" placeholder="Description (optional)" oninput="CE[${i}].l=this.value"><button class="b o" title="Remove" onclick="cDel(${i})">${ic("trash", 16)}</button></div>`
      : "",
  ).join("")}<div class="row"><button class="b o" data-s="${esc(sec)}" onclick="cAdd(this.dataset.s,'cc')">${ic("plus", 14)} Cost center</button><button class="b o" data-s="${esc(sec)}" onclick="cAdd(this.dataset.s,'gl')">${ic("plus", 14)} GL account</button></div></div>`;
function cRender() {
  const el = $("#cdl");
  if (el) el.innerHTML = [...new Set(CE.map((c) => c.s))].map(cSec).join("");
}
function codesEd() {
  CE = D.codes.map((c) => ({ ...c }));
  return `<p class="meta" style="margin-top:0">These codes appear in the cart under Charge to. Changes apply to new requests only; past requests keep the codes they were submitted with.</p>
  <div id="cdl">${[...new Set(CE.map((c) => c.s))].map(cSec).join("")}</div>
  <div class="row" style="margin-top:12px"><input id="ns" placeholder="New section name"><button class="b o" onclick="cAddSec()">${ic("plus", 16)} Add section</button></div>
  <div class="row" style="margin-top:12px"><button class="b g" onclick="cSave()">Save codes</button><button class="b o" onclick="cDefault()">Load the app's default list</button></div>`;
}
function cAdd(s, k) {
  CE.push({ s, k, c: "", l: "" });
  cRender();
}
function cDel(i) {
  CE.splice(i, 1);
  cRender();
}
function cAddSec() {
  const n = ($("#ns").value || "").trim();
  if (!n) return toast("Enter a section name.");
  if (CE.some((c) => c.s == n)) return toast("That section already exists.");
  CE.push({ s: n, k: "cc", c: "", l: "" });
  $("#ns").value = "";
  cRender();
}
function cDefault() {
  CE = CODES.map((c) => ({ ...c }));
  cRender();
  toast("Default list loaded. Press Save codes to apply it.");
}
async function cSave() {
  if (U.role != "admin") return;
  const clean = CE.filter((c) => c.c && c.c.trim()).map((c) => ({ s: c.s, k: c.k, c: c.c.trim(), l: (c.l || "").trim() })),
    seen = new Set();
  for (const c of clean) {
    const key = c.s + "|" + c.k + "|" + c.c;
    if (seen.has(key)) return toast("Duplicate code " + c.c + " in " + c.s + ".");
    seen.add(key);
  }
  await mut(() => {
    D.codes = clean;
    lg("Charge codes updated (" + clean.length + " codes)");
  });
  toast("Charge codes saved.");
  go("set");
}
const RD = {
  requester: "Browse items, build a cart and submit requisitions",
  approver: "Review and approve requests",
  storekeeper: "Release items, records and stock",
  admin: "Manage requests, users and the activity log",
};
const SECV = {
  codes: () => codesEd(),
  roles: () =>
    `<p class="meta" style="margin-top:0">You have ${U.roles.length} roles. Each role shows its own screens. Choose the one you want to work as.</p>` +
    U.roles
      .map(
        (r) =>
          `<button class="amb rl${r == U.role ? " on" : ""}" onclick="setRole('${r}')"><i>${ic({ requester: "cart", approver: "clipcheck", storekeeper: "pkgok", admin: "shield" }[r] || "user", 20)}</i><span style="flex:1"><b style="text-transform:capitalize">${r}</b><em style="display:block;font-style:normal;font-weight:400;font-size:12.5px;color:var(--mut)">${RD[r]}</em></span>${r == U.role ? '<span class="tag Approved">Active</span>' : ""}</button>`,
      )
      .join(""),
  profile: () =>
    srow("usr", "Name", "", `<span class="sv">${esc(U.name)}</span>`) +
    srow("send", "Email", "", `<span class="sv">${esc(U.email)}</span>`) +
    srow("box", "Department", "", `<span class="sv">${esc(U.dept || "-")}</span>`) +
    srow("shield", "Roles", "", U.roles.map((r) => `<span class="tag">${r}</span>`).join("")) +
    '<p class="meta" style="margin:10px 0 0">To change these details, ask the admin.</p>',
  security: () =>
    `<label>Current password<input id="cp0" type="password" autocomplete="current-password"></label><label>New password<input id="cp1" type="password" autocomplete="new-password"></label><label>Confirm new password<input id="cp2" type="password" autocomplete="new-password"></label><p class="meta">${pwMsg}</p><button class="b" onclick="changePw()">${ic("lck", 16)} Update password</button>`,
  notif: () => {
    const np = "Notification" in window ? Notification.permission : "x",
      c = P().nc;
    return (
      srow(
        "phone",
        "Notifications on this device",
        "Pop-up alerts, also when the app is in the background",
        np == "granted"
          ? '<span class="tag Approved">On</span>'
          : np == "denied"
            ? '<span class="tag Rejected">Blocked in browser</span>'
            : np == "default"
              ? '<button class="b" onclick="askPerm().then(setV)">Turn on</button>'
              : '<span class="tag">Not supported</span>',
      ) +
      srow(
        "vol",
        "Alert type",
        "Sound and vibration on this device",
        `<div class="seg">${[["sound", "Sound"], ...(navigator.vibrate ? [["vibrate", "Vibrate only"]] : []), ["mute", "Mute"]].map(([k, l]) => `<button class="${nmode() == k ? "on" : ""}" onclick="setNMode('${k}')">${l}</button>`).join("")}</div>`,
      ) +
      srow(
        "vol",
        "Notification sound",
        "Pick the tone used for new alerts",
        `<select onchange="setTone(this.value)">${TONES.map(([k, l]) => `<option value="${k}"${ntone() == k ? " selected" : ""}>${l}</option>`).join("")}</select><button class="b o" onclick="ding()">${ic("vol", 15)} Play</button>`,
      ) +
      srow(
        "bell",
        "Test alert",
        "Play the notification sound",
        `<button class="b o" onclick="ding()">Test sound</button>${navigator.vibrate ? '<button class="b o" onclick="vib()">Test vibration</button>' : ""}`,
      ) +
      srow(
        "clock",
        "Needs my action",
        "New requests to approve, items ready to release",
        sw(c.act, "setNc('act',this.checked)"),
      ) +
      srow(
        "truck",
        "Progress of my requests",
        "When a request is approved or released",
        sw(c.upd, "setNc('upd',this.checked)"),
      ) +
      srow(
        "x",
        "Rejected or cancelled",
        "When a request is rejected or cancelled",
        sw(c.neg, "setNc('neg',this.checked)"),
      ) +
      srow(
        "receipt",
        "Receipt confirmations",
        "When a requester confirms the items were received",
        sw(c.cls, "setNc('cls',this.checked)"),
      )
    );
  },
  display: () =>
    srow(
      "type",
      "Text size",
      "Make text smaller or larger",
      segs(
        "tsize",
        [
          [0.92, "Small"],
          [1, "Normal"],
          [1.12, "Large"],
        ],
        P().tsize,
      ),
    ) +
    srow(
      "refresh",
      "Reduce animations",
      "Turn off sliding and moving effects",
      sw(P().rm, "setPref('rm',this.checked?1:0)"),
    ) +
    srow(
      "home",
      "Start page",
      "The screen you see first after signing in",
      `<select onchange="setPref('start',this.value)"><option value="">Default</option>${TABS[U.role]
        .filter((t) => t[0] != "help")
        .map((t) => `<option value="${t[0]}" ${P().start == t[0] ? "selected" : ""}>${t[1]}</option>`)
        .join("")}</select>`,
    ) +
    (U.role == "requester"
      ? srow(
          "grid",
          "Items per page",
          "How many items the shop shows at a time",
          segs(
            "per",
            [
              [30, "30"],
              [60, "60"],
              [100, "100"],
            ],
            P().per,
          ),
        )
      : ""),
  shopping: () => {
    const u = U.dc || {},
      secs = [...new Set(D.codes.map((c) => c.s))];
    return (
      srow(
        "cart",
        "Quick add",
        "Add one piece straight to the cart without the quantity box",
        sw(P().quick, "setPref('quick',this.checked?1:0)"),
      ) +
      `<div class="srow" style="display:block"><b>Default charge-to</b><div class="meta" style="margin-bottom:8px">Fills the section, cost center and GL account in your cart automatically.</div><div class="row"><select id="ds" onchange="dsFill()"><option value="">Section…</option>${secs.map((s) => `<option ${u.s == s ? "selected" : ""}>${esc(s)}</option>`).join("")}</select><select id="dcc"><option value="">Cost center…</option></select><select id="dgl"><option value="">GL account…</option></select></div><div class="row" style="margin-top:10px"><button class="b" onclick="saveDc()">Save</button><button class="b o" onclick="clearDc()">Clear</button></div></div>`
    );
  },
  store: () =>
    srow(
      "alert",
      "Low-stock level",
      "Items at or below this quantity are flagged as low stock",
      `<input type="number" id="lw" min="1" value="${LOW()}" style="width:90px"><button class="b" onclick="saveStore()">Save</button>`,
    ) +
    srow(
      "camera",
      "Require a photo when releasing",
      "Turn off if items may be released without a photo",
      sw(D.cfg.reqPhoto !== false, "saveReq(this.checked)"),
    ),
  about: () =>
    srow(
      "help",
      "Guided tour",
      "Replay the step-by-step tour",
      '<button class="b o" onclick="startTour()">Start</button>',
    ) +
    srow(
      "phone",
      "Install app",
      "Add Stores Requisition to your home screen",
      DIP
        ? '<button class="b" onclick="installApp()">Install</button>'
        : '<span class="sv">Use your browser menu: Add to Home screen</span>',
    ) +
    srow(
      "refresh",
      "Refresh app",
      "Clear saved files and load the latest version",
      '<button class="b o" onclick="refreshApp()">Refresh</button>',
    ) +
    srow(
      "x",
      "Reset preferences",
      "Return the settings on this device to default",
      '<button class="b o" onclick="resetP()">Reset</button>',
    ) +
    srow(
      "info",
      "Version",
      "Nestl&eacute; Philippines Inc. &middot; Tanauan Factory",
      '<span class="sv">' + APP_VERSION + "</span>",
    ),
};
function setV() {
  if (!SEC) {
    const ini = U.name
      .split(" ")
      .map((w) => w[0])
      .slice(0, 2)
      .join("")
      .toUpperCase();
    $("#main").innerHTML =
      `<div class="acct"><div class="av">${esc(ini)}</div><div><h2>Hello, ${esc(U.name.split(" ")[0])}</h2><div class="meta">${esc(U.email)}</div><div class="chipr">${U.roles.map((r) => `<span class="tag">${r}</span>`).join("")}</div></div></div><div class="sgrid">${SECS()
        .map(
          ([k, i, t, d]) =>
            `<button class="scard" onclick="SEC='${k}';setV()"><i>${ic(i, 22)}</i><span><b>${t}</b><em>${d}</em></span>${ic("chev", 18)}</button>`,
        )
        .join("")}</div><button class="b o sout" onclick="askOut()">${ic("out", 16)} Sign out</button>`;
    return;
  }
  const s = SECS().find((x) => x[0] == SEC);
  if (!s) {
    SEC = "";
    return setV();
  }
  $("#main").innerHTML =
    `<button class="b o" onclick="SEC='';setV()">${ic("back", 16)} Settings</button><div class="card" style="margin-top:12px"><div class="shd"><i>${ic(s[1], 22)}</i><div><h2 style="margin:0">${s[2]}</h2><div class="meta">${s[3]}</div></div></div>${SECV[SEC]()}</div>`;
  if (SEC == "shopping") dsFill(true);
}
async function changePw() {
  const c = $("#cp0").value,
    a = $("#cp1").value;
  if (!pwOk(a)) return toast(pwMsg);
  if (a != $("#cp2").value) return toast("The two passwords do not match.");
  await loadD();
  const u = D.users.find((x) => x.email == U.email);
  if (!u || !u.pw || (await hashPw(c, u.pw.s)) != u.pw.h) return toast("Current password is incorrect.");
  const s = newSalt(),
    h = await hashPw(a, s);
  await mut(() => {
    const x = D.users.find((y) => y.email == U.email);
    x.pw = { s, h };
    x.must = false;
    x.fl = 0;
    lg("Password changed: " + U.email);
  });
  ["cp0", "cp1", "cp2"].forEach((i) => ($("#" + i).value = ""));
  toast("Password updated.");
}
function dsFill(keep) {
  const s = $("#ds").value,
    u = U.dc || {},
    f = (k, sel) =>
      D.codes
        .filter((c) => c.s == s && c.k == k)
        .map(
          (c) =>
            `<option value="${esc(c.c)}" ${keep && sel == c.c ? "selected" : ""}>${esc(c.c)} ${esc(c.l)}</option>`,
        )
        .join("");
  $("#dcc").innerHTML = "<option value=''>Cost center…</option>" + f("cc", u.c);
  $("#dgl").innerHTML = "<option value=''>GL account…</option>" + f("gl", u.g);
}
async function saveDc() {
  const dc = { s: $("#ds").value, c: $("#dcc").value, g: $("#dgl").value };
  if (!dc.s || !dc.c || !dc.g) return toast("Choose section, cost center and GL account");
  await mut(() => {
    const u = D.users.find((x) => x.email == U.email);
    u.dc = dc;
  });
  U.dc = dc;
  toast("Default saved.");
}
async function clearDc() {
  await mut(() => {
    const u = D.users.find((x) => x.email == U.email);
    delete u.dc;
  });
  delete U.dc;
  toast("Default cleared.");
  setV();
}
async function saveStore() {
  const v = Math.max(1, Math.round(+$("#lw").value || 5));
  await mut(() => {
    D.cfg.low = v;
    lg("Low-stock level set to " + v);
  });
  toast("Saved.");
}
async function saveReq(on) {
  await mut(() => {
    D.cfg.reqPhoto = !!on;
    lg("Release photo " + (on ? "required" : "optional"));
  });
  toast("Saved.");
}
function installApp() {
  if (!DIP) return;
  DIP.prompt();
  DIP.userChoice.finally(() => {
    DIP = null;
    setV();
  });
}
function refreshApp() {
  (window.caches
    ? caches.keys().then((k) => Promise.all(k.map((x) => caches.delete(x))))
    : Promise.resolve()
  ).then(() => location.reload());
}
function resetP() {
  ["st_pf_", "st_ns_", "st_np_", "st_nt_"].forEach((p) => {
    try {
      localStorage.removeItem(p + U.email);
    } catch (e) {}
  });
  applyPrefs();
  toast("Preferences reset.");
  setV();
}

/* ---------- Notification inbox (mail-style view) ---------- */
let IBF = "all",
  IBQ = "",
  IBS = "";
const KL = {
  need: "Action needed",
  rdy: "Action needed",
  appr: "Update",
  rel: "Update",
  rej: "Alert",
  can: "Alert",
  cls: "Info",
  sum: "Summary",
};
const dayLbl = (t) => {
  const d = new Date(t);
  return d.toDateString() == new Date().toDateString()
    ? "Today"
    : d.toDateString() == new Date(Date.now() - 864e5).toDateString()
      ? "Yesterday"
      : d.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" });
};
const tLbl = (t) => {
  const d = new Date(t);
  return d.toDateString() == new Date().toDateString()
    ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
};
const ibFilter = () =>
  NQ.filter(
    (n) =>
      (IBF == "all" || (IBF == "unread" ? !n.r : IBF == "act" ? catOf(n.k) == "act" : catOf(n.k) != "act")) &&
      (!IBQ.trim() || (n.title + " " + n.body).toLowerCase().includes(IBQ.trim().toLowerCase())),
  );
function inboxV() {
  const un = NQ.filter((n) => !n.r).length;
  $("#main").innerHTML =
    `<div class="mail${IBS ? " sel" : ""}"><div class="ml"><div class="mh"><h2>${ic("bell", 18)} Inbox${un ? ` <span class="mc">${un}</span>` : ""}</h2><span class="mact"><button class="mb" title="Mark all as read" onclick="inbAll()">${ic("check", 17)}</button><button class="mb" title="Delete read messages" onclick="inbClear()">${ic("trash", 17)}</button><button class="mb" title="Notification settings" onclick="SEC='notif';go('set')">${ic("gear", 17)}</button></span></div>
  <div class="sr2">${ic("search", 16)}<input id="ibq" placeholder="Search messages" value="${esc(IBQ)}" oninput="IBQ=this.value;inbList()"></div>
  <div class="chips" style="margin:0 12px 8px">${[
    ["all", "All"],
    ["unread", "Unread"],
    ["act", "Action needed"],
    ["upd", "Updates"],
  ]
    .map(([k, l]) => `<button class="${IBF == k ? "on" : ""}" onclick="IBF='${k}';inboxV()">${l}</button>`)
    .join("")}</div><div id="ibl"></div></div><div class="mr" id="ibr"></div></div>`;
  inbList();
  inbRead();
}
function inbList() {
  const L = ibFilter();
  let last = "";
  $("#ibl").innerHTML =
    L.map((n) => {
      const d = dayLbl(n.t),
        h = d != last ? `<div class="mdh">${d}</div>` : "";
      last = d;
      return (
        h +
        `<div class="mi ${n.k} ${n.r ? "" : "un"} ${IBS == n.id ? "on" : ""}" onclick="inbSel('${n.id}')"><i>${ic(NI[n.k] || "bell", 17)}</i><div class="mx"><div class="mt"><b>${esc(n.title)}</b><em>${tLbl(n.t)}</em></div><span>${esc(n.body)}</span></div>${n.r ? "" : "<u></u>"}</div>`
      );
    }).join("") || '<div class="npe">No messages.</div>';
}
function inbRead() {
  const n = NQ.find((x) => x.id == IBS),
    el = $("#ibr");
  if (!el) return;
  if (!n) {
    el.innerHTML = `<div class="mempty">${ic("bell", 42)}<p>Select a message to read it</p></div>`;
    return;
  }
  const r = n.rid ? D.reqs.find((x) => x.id == n.rid) : null,
    sw2 = n.role && U.role != n.role && RL(U).includes(n.role);
  el.innerHTML = `<div class="mtb"><button class="mb mback" onclick="IBS='';inboxV()">${ic("back", 17)} Inbox</button><span class="sp"></span><button class="mb" onclick="inbUnread('${n.id}')">${ic("send", 16)} Mark unread</button><button class="mb" onclick="inbDel('${n.id}')">${ic("trash", 16)} Delete</button></div>
  <div class="mbody"><div class="msub"><span class="mk ${n.k}">${KL[n.k] || "Message"}</span><h2>${esc(n.title)}</h2></div><div class="mfrom"><i class="mav">${ic(NI[n.k] || "bell", 18)}</i><div><b>Stores Requisition</b><span>to ${esc(U.name)}</span></div><em>${new Date(n.t).toLocaleString()}</em></div><p class="mtxt">${esc(n.body)}</p>
  ${sw2 ? `<div class="alr" style="justify-content:space-between;flex-wrap:wrap">This message is for your ${n.role} role.<button class="b" onclick="inbRole('${n.role}')">Switch to ${n.role}</button></div>` : ""}
  ${r ? `<div class="mrh">${ic("receipt", 16)} Request details</div>${rcard(r)}` : n.rid ? '<div class="meta">This request is no longer available.</div>' : ""}</div>`;
  hyd();
}
function inbSel(id) {
  IBS = id;
  const n = NQ.find((x) => x.id == id);
  if (n && !n.r) {
    n.r = 1;
    saveN();
    nbadge();
  }
  inboxV();
}
function inbUnread(id) {
  const n = NQ.find((x) => x.id == id);
  if (n) {
    n.r = 0;
    saveN();
    nbadge();
  }
  IBS = "";
  inboxV();
}
function inbDel(id) {
  NQ = NQ.filter((x) => x.id != id);
  saveN();
  nbadge();
  IBS = "";
  inboxV();
}
function inbAll() {
  NQ.forEach((n) => (n.r = 1));
  saveN();
  nbadge();
  inboxV();
}
function inbClear() {
  NQ = NQ.filter((n) => !n.r);
  if (!NQ.some((n) => n.id == IBS)) IBS = "";
  saveN();
  nbadge();
  inboxV();
  toast("Read messages deleted.");
}
async function inbRole(r) {
  AR = r;
  try {
    sessionStorage.setItem("st_r", r);
  } catch (e) {}
  await go("inbox");
}

/* ---------- stock movement history ---------- */
async function mvLog(m, es) {
  if (!es.length) return;
  try {
    const r = REF.parent.doc("mv_" + ik(m)),
      d = await r.get();
    await r.set({ l: [...es, ...(d.exists ? d.data().l : [])].slice(0, 300) });
  } catch (e) {}
}
async function mvView(ix) {
  const i = ITEMS[ix];
  $("#modal").innerHTML =
    `<div class="ov"><div class="card" style="max-width:680px"><h2>${ic("list")} Stock history</h2><b>${esc(i.d)}</b><div class="meta">${esc(i.m)} · on hand ${i.s} ${esc(pu(i.s, i.u))}</div><div id="mvb" class="meta" style="margin:12px 0">Loading…</div><button class="b o" onclick="cm()">Close</button></div></div>`;
  try {
    const d = await REF.parent.doc("mv_" + ik(i.m)).get(),
      l = d.exists ? d.data().l : [];
    $("#mvb").innerHTML = l.length
      ? `<div style="overflow-x:auto"><table><tr><th>Date</th><th>Type</th><th>Qty</th><th>Balance</th><th>Details</th></tr>${l.map((e) => `<tr><td>${new Date(e.t).toLocaleString()}</td><td>${esc(e.k)}</td><td style="color:${e.q < 0 ? "var(--bad)" : "var(--ok)"}"><b>${e.q ? (e.q > 0 ? "+" : "") + e.q : ""}</b></td><td>${e.b ?? ""}</td><td>${esc(e.n || "")}<div class="meta">${esc(e.by || "")}</div></td></tr>`).join("")}</table></div>`
      : "No movements recorded yet. Releases and restocks from now on will appear here.";
  } catch (x) {
    $("#mvb").textContent = x.message;
  }
}

/* ---------- users (admin adds people, like E-Gate Pass) ---------- */
function usersV() {
  $("#main").innerHTML =
    `<div class="card"><h2>Who can use the system</h2><div class="tbl"><table><tr><th>Name</th><th>Email / Dept</th><th>Role</th><th></th></tr>${D.users
      .map(
        (
          u,
          i,
        ) => `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}<div class="muted">${esc(u.dept)} · ${u.active ? "Active" : "Disabled"}${u.pw ? "" : " · no password yet"}</div></td>
  <td>${ROLES.map((r) => `<label class="chk" style="padding:2px 0;border:0"><input type="checkbox" ${RL(u).includes(r) ? "checked" : ""} onchange="setRoles(${i},'${r}',this.checked)">${r}</label>`).join("")}</td>
  <td>${u.email == U.email ? "" : `<button class="b o" onclick="tempPw(${i})">Set temp password</button> <button class="b ${u.active ? "r" : "g"}" onclick="setUser(${i},'active',${!u.active})">${u.active ? "Disable" : "Enable"}</button>`}</td></tr>`,
      )
      .join("")}</table></div></div>
  <div class="card"><h2>Add a person</h2><div class="row"><input id="n_name" placeholder="Full name"><input id="n_em" type="email" placeholder="Company email"><input id="n_dept" placeholder="Department"></div>
  <div class="row"><select id="n_role"><option>requester</option><option>approver</option><option>storekeeper</option><option>admin</option></select><input id="n_pw" placeholder="Temporary password"><button class="b" onclick="addUser()">Add person</button></div></div>
  <div class="card"><h2>Company email domain</h2><div class="row"><input id="dom" value="${esc(D.cfg.domain)}"><button class="b" onclick="saveDom()">Save</button></div><p class="muted">Only emails ending in this domain can sign in, for example nestle.com.</p></div>`;
}
async function setRoles(i, r, on) {
  await loadD();
  const u = D.users[i],
    set = new Set(RL(u));
  on ? set.add(r) : set.delete(r);
  if (!set.size) {
    toast("A person needs at least one role.");
    return usersV();
  }
  await mut(() => {
    const x = D.users[i];
    x.roles = ROLES.filter((y) => set.has(y));
    x.role = x.roles[0];
    lg("Roles of " + x.email + ": " + x.roles.join(", "));
  });
  toast("Roles saved.");
  usersV();
}
async function setUser(i, k, v) {
  await mut(() => {
    D.users[i][k] = v;
    lg("Changed " + k + " of " + D.users[i].email);
  });
  usersV();
}
async function tempPw(i) {
  const p = prompt("Temporary password for " + D.users[i].name + " (8+ characters, letters and numbers):");
  if (!p) return;
  if (!pwOk(p)) return toast(pwMsg);
  const s = newSalt(),
    h = await hashPw(p, s);
  await mut(() => {
    Object.assign(D.users[i], { pw: { s, h }, must: true, fl: 0, lu: 0 });
  });
  toast("Temporary password set. They choose a new one at sign-in.");
  usersV();
}
async function addUser() {
  const v = (k) => $("#n_" + k).value.trim(),
    em = v("em").toLowerCase();
  if (!v("name") || !em.includes("@") || !v("dept")) return toast("Enter name, email and department.");
  if (!em.endsWith("@" + D.cfg.domain)) return toast("Use an email ending in @" + D.cfg.domain);
  if (!pwOk(v("pw"))) return toast(pwMsg);
  const s = newSalt(),
    h = await hashPw(v("pw"), s);
  const ok = await mut(() => {
    if (D.users.some((u) => u.email == em)) return false;
    D.users.push({
      email: em,
      name: v("name"),
      role: v("role"),
      roles: [v("role")],
      dept: v("dept"),
      active: true,
      pw: { s, h },
      must: true,
    });
    lg("Added user " + em);
    return true;
  });
  toast(ok ? "Person added." : "That email already has access.");
  usersV();
}
async function saveDom() {
  const d = $("#dom").value.trim().toLowerCase().replace(/^@/, "");
  if (!d.includes(".")) return toast("Enter a domain like nestle.com");
  await mut(() => {
    D.cfg.domain = d;
  });
  toast("Saved. Existing emails must use the new domain to sign in.");
  usersV();
}

if ("serviceWorker" in navigator)
  navigator.serviceWorker
    .register("sw.js")
    .then(watchUpdates)
    .catch(() => {});
(async () => {
  const t0 = Date.now();
  try {
    await loadD();
    let e = null;
    try {
      e = sessionStorage.getItem("st_u");
    } catch (x) {}
    const u = e && D.users.find((x) => x.email == e && x.active);
    if (u) finish(e);
    else loginView();
  } catch (e) {
    $("#app").innerHTML =
      '<div class="card" style="max-width:420px;margin:10vh auto"><h2>Cannot reach the database</h2><p>' +
      esc(e.message) +
      '</p><p class="muted">Check the Firebase settings in index.html and that the Firestore rules are published.</p></div>';
  }
  setTimeout(hideSplash, Math.max(0, 1200 - (Date.now() - t0)));
})();
