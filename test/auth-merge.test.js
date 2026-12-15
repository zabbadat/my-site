// Account merging (Dec 14): a second provider for the same email links to the existing account (same uid) instead of making a duplicate.
// Every pair among Google, Apple, X, email/password and email link; the wrong-password path; credential-already-in-use; data staying on the uid.
// Run: node test/auth-merge.test.js
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const R = []; const check = (n, ok, info) => { console.log((ok ? "PASS" : "FAIL") + "  " + n + (!ok && info != null ? "  " + info : "")); R.push(!!ok); };
const M = require("../auth-merge.js");
const { createFirebase } = require("./lib/fake-firebase.js");
const mkStore = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; }, m }; };
const EMAIL = "zab@example.com", PW = "pw-right";
const METHODS = ["google", "apple", "x", "password", "emaillink"];
const PID = { google: "google.com", apple: "apple.com", x: "twitter.com" };
function world(opts) {
  const fb = createFirebase(), notes = [], store = mkStore(); let t = 1000;
  const clock = { now: () => t, advance: (ms) => { t += ms; } };
  const mk = () => M.createMerger({ auth: fb.auth, sdk: fb.sdk, storage: store, now: clock.now, ui: { notice: (n) => notes.push(n) } });
  return Object.assign({ fb, notes, store, clock, mk, m: mk() }, opts || {});
}
const provider = (fb, k) => k === "google" ? new fb.sdk.GoogleAuthProvider() : k === "x" ? new fb.sdk.TwitterAuthProvider() : new fb.sdk.OAuthProvider("apple.com");
// a plain sign-in with one method (creates the account the first time)
async function signInWith(w, k, email) {
  const fb = w.fb; email = email || EMAIL;
  if (PID[k]) { fb.idp[PID[k]] = { sub: k + "-1", email }; return fb.sdk.signInWithPopup(fb.auth, provider(fb, k)); }
  if (k === "password") return fb.byEmail(email) ? fb.sdk.signInWithEmailAndPassword(fb.auth, email, PW) : fb.sdk.createUserWithEmailAndPassword(fb.auth, email, PW);
  await fb.sdk.sendSignInLinkToEmail(fb.auth, email, { url: "https://www.zabbadat.com/", handleCodeInApp: true });
  return fb.sdk.signInWithEmailLink(fb.auth, email, fb.sdk.lastLink);
}
// the second way in, wired like index.html (a failure goes to handleError with that provider's context)
async function secondWay(w, k) {
  const fb = w.fb;
  try {
    if (k === "google") { fb.idp["google.com"] = { sub: "google-2", email: EMAIL }; const c = fb.sdk.GoogleAuthProvider.credential(); try { await fb.sdk.signInWithCredential(fb.auth, c); } catch (e) { return { err: e, r: await w.m.handleError(e, { provider: "google", credential: c }) }; } return { err: null }; }
    if (k === "apple" || k === "x") { fb.idp[PID[k]] = { sub: k + "-2", email: EMAIL }; await fb.sdk.signInWithPopup(fb.auth, provider(fb, k)); return { err: null }; }
    if (k === "password") { await fb.sdk.createUserWithEmailAndPassword(fb.auth, EMAIL, "pw-new"); return { err: null }; }
    fb.flags.strictEmailLink = true;
    await fb.sdk.sendSignInLinkToEmail(fb.auth, EMAIL, { url: "https://www.zabbadat.com/", handleCodeInApp: true }); const link = fb.sdk.lastLink;
    try { await fb.sdk.signInWithEmailLink(fb.auth, EMAIL, link); } catch (e) { return { err: e, r: await w.m.handleError(e, { provider: "emaillink", email: EMAIL, link }) }; } return { err: null };
  } catch (e) {
    const ctx = k === "password" ? { provider: "password", email: EMAIL, password: "pw-new" } : { provider: k };
    return { err: e, r: await w.m.handleError(e, ctx) };
  }
}
(async () => {
  // ---------- 1. every pair: existing way E, then a second way N ----------
  for (const E of METHODS) for (const N of METHODS) {
    if (E === N) continue;
    const w = world(); await signInWith(w, E); const uid = w.fb.auth.currentUser.uid; await w.fb.sdk.signOut();
    const s = await secondWay(w, N);
    let ok = true, why = "";
    if (s.err) {
      ok = ok && s.r.handled === true && s.r.pending === true && !w.fb.auth.currentUser && w.fb.users.length === 1;
      const p = w.m.pending(); ok = ok && !!p && p.email === EMAIL; why = "pending/no-user:" + JSON.stringify(s.r) + " users=" + w.fb.users.length;
      const prompt = w.notes[w.notes.length - 1]; ok = ok && prompt.kind === "needs-reauth" && prompt.canCancel === true && /Google, Apple, X, your password, or an email link/.test(prompt.message) && prompt.message.indexOf(EMAIL) >= 0;
      await signInWith(w, E); const out = await w.m.onSignedIn(w.fb.auth.currentUser);
      ok = ok && (out.status === "linked" || out.status === "already-linked") && w.fb.auth.currentUser.uid === uid && w.fb.users.length === 1 && w.m.pending() === null; why += " out=" + out.status;
      if (out.status === "linked") ok = ok && w.fb.auth.currentUser.providerData.some((x) => x.providerId === (PID[N] || "password")) && w.fb.calls.filter((c) => c[0] === "linkWithCredential").length === 1;
    } else { // Firebase itself joined them (email link into a password account): still one user, same uid
      ok = w.fb.auth.currentUser && w.fb.auth.currentUser.uid === uid && w.fb.users.length === 1; why = "joined natively users=" + w.fb.users.length;
    }
    check("pair " + E + " then " + N + ": same email never makes a second user; the new provider ends up on the original uid", ok, why);
  }

  // ---------- 2. details of the flow ----------
  { const w = world(); await signInWith(w, "google"); await w.fb.sdk.signOut();
    const s = await secondWay(w, "apple");
    check("Apple after Google fails with auth/account-exists-with-different-credential and customData.email", s.err.code === "auth/account-exists-with-different-credential" && s.err.customData.email === EMAIL);
    check("the pending credential comes from OAuthProvider.credentialFromError (apple.com) and customData.email is saved", w.m.pending().providerId === "apple.com" && w.m.pending().email === EMAIL && w.m.pending().label === "Apple");
    check("the prompt names the method being added and offers every way (fetchSignInMethodsForEmail was empty)", /add Apple to it/.test(w.notes[w.notes.length - 1].message) && w.fb.calls.some((c) => c[0] === "fetchSignInMethodsForEmail") && !/It looks like/.test(w.notes[w.notes.length - 1].message)); }
  { const w = world(); await signInWith(w, "google"); await w.fb.sdk.signOut(); w.fb.sdk.fetchSignInMethodsForEmail = async () => ["google.com"];
    await secondWay(w, "apple");
    check("when Firebase does know the old method, the prompt says so (and still offers all)", /It looks like that was Google/.test(w.notes[w.notes.length - 1].message) && /Any way works/.test(w.notes[w.notes.length - 1].message)); }
  { const w = world(); const sub = w.fb.auth; const unsub = w.fb.onAuthStateChanged(sub, (u) => { w.pend = w.m.onSignedIn(u); });
    await signInWith(w, "x"); await w.fb.sdk.signOut(); await secondWay(w, "google");
    const uid0 = w.fb.users[0].uid; await signInWith(w, "x"); const out = await w.pend;
    check("wired as in the page (onAuthStateChanged -> onSignedIn): signing in the old way links Google to the same uid", out.status === "linked" && w.fb.auth.currentUser.uid === uid0 && w.fb.users.length === 1 && w.notes[w.notes.length - 1].kind === "linked"); unsub(); }

  // ---------- 3. wrong password during re-auth ----------
  { const w = world(); await signInWith(w, "password"); const uid = w.fb.auth.currentUser.uid; await w.fb.sdk.signOut();
    await secondWay(w, "google"); const callsBefore = w.fb.calls.length;
    let msg = ""; try { await w.fb.sdk.signInWithEmailAndPassword(w.fb.auth, EMAIL, "pw-WRONG"); } catch (e) { msg = w.m.reauthFailed(e, "That password"); }
    check("wrong password: clear message that nothing was linked and what to do", /isn't right for zab@example\.com/.test(msg) && /Nothing was linked/.test(msg) && /Try again, or use another way/.test(msg), msg);
    check("wrong password: nothing signed in, linkWithCredential never called, still one user", !w.fb.auth.currentUser && !w.fb.calls.slice(callsBefore).some((c) => c[0] === "linkWithCredential") && w.fb.users.length === 1);
    check("wrong password: the pending Google credential is kept for a retry", w.m.pending() && w.m.pending().providerId === "google.com" && w.m.pending().email === EMAIL);
    await w.fb.sdk.signInWithEmailAndPassword(w.fb.auth, EMAIL, PW); const out = await w.m.onSignedIn(w.fb.auth.currentUser);
    check("retry with the right password links Google to the same uid", out.status === "linked" && w.fb.auth.currentUser.uid === uid && w.fb.users.length === 1 && w.fb.auth.currentUser.providerData.some((p) => p.providerId === "google.com")); }
  { const w = world(); await signInWith(w, "password"); await w.fb.sdk.signOut(); await secondWay(w, "apple");
    const m1 = w.m.reauthFailed({ code: "auth/too-many-requests" }, "That password"), m2 = w.m.reauthFailed({ code: "auth/network-request-failed" }, "Google");
    check("other re-auth failures also say nothing was linked and keep the pending credential", /Nothing was linked/.test(m1) && /nothing was linked/.test(m2) && !!w.m.pending()); }

  // ---------- 4. guards ----------
  { const w = world(); await signInWith(w, "google"); await w.fb.sdk.signOut(); await secondWay(w, "apple");
    const callsBefore = w.fb.calls.length; await signInWith(w, "x", "other@example.com"); const out = await w.m.onSignedIn(w.fb.auth.currentUser);
    check("signing in as a DIFFERENT account never links: nothing attached, pending kept, user told", out.status === "mismatch" && !w.fb.calls.slice(callsBefore).some((c) => c[0] === "linkWithCredential") && !!w.m.pending() && /different account/.test(w.notes[w.notes.length - 1].message)); }
  { const w = world(); const u1 = w.fb.seedUser(EMAIL, "google.com", { sub: "google-1" }); w.fb.seedUser("old-apple@example.com", "apple.com", { sub: "apple-9" });
    w.fb.setUser(null);
    const e = w.fb.err("auth/account-exists-with-different-credential", { customData: { email: EMAIL, _resp: { providerId: "apple.com", sub: "apple-9", email: EMAIL, oauth: true } } });
    await w.m.handleError(e, { provider: "apple" }); w.fb.idp["google.com"] = { sub: "google-1", email: EMAIL }; await w.fb.sdk.signInWithPopup(w.fb.auth, new w.fb.sdk.GoogleAuthProvider());
    const before = JSON.stringify(w.fb.users); const out = await w.m.onSignedIn(w.fb.auth.currentUser);
    check("credential-already-in-use: friendly message, nothing joined, both accounts unchanged, pending dropped (retrying cannot help)", out.status === "in-use" && /already attached to a different Zabbadat account/.test(w.notes[w.notes.length - 1].message) && /unchanged/.test(w.notes[w.notes.length - 1].message) && JSON.stringify(w.fb.users) === before && w.m.pending() === null && w.fb.users.length === 2 && w.fb.auth.currentUser.uid === u1.uid); }
  { const w = world(); await signInWith(w, "google"); await w.fb.sdk.signOut(); await secondWay(w, "apple"); await signInWith(w, "google");
    w.fb.sdk.linkWithCredential = async () => { throw w.fb.err("auth/requires-recent-login"); }; let out = await w.m.onSignedIn(w.fb.auth.currentUser);
    check("requires-recent-login: asks to sign in once more and keeps the pending credential", out.status === "retry" && !!w.m.pending());
    w.fb.sdk.linkWithCredential = async () => { throw w.fb.err("auth/network-request-failed"); }; out = await w.m.onSignedIn(w.fb.auth.currentUser);
    check("any other link failure: says nothing was changed, keeps the pending credential for another try", out.status === "error" && /Nothing was changed/.test(w.notes[w.notes.length - 1].message) && !!w.m.pending()); }
  { const w = world(); await signInWith(w, "apple"); await w.fb.sdk.signOut(); await secondWay(w, "google"); await signInWith(w, "apple");
    w.fb.sdk.linkWithCredential = async () => { throw w.fb.err("auth/provider-already-linked"); }; const out = await w.m.onSignedIn(w.fb.auth.currentUser);
    check("provider-already-linked is treated as done, not an error", out.status === "already-linked" && w.m.pending() === null); }
  { const w = world(); await signInWith(w, "google"); await w.fb.sdk.signOut(); await secondWay(w, "apple"); w.m.cancel();
    check("Cancel drops the pending credential and clears the notice and storage", w.m.pending() === null && w.notes[w.notes.length - 1].kind === "cleared" && w.store.getItem(M.STORE_KEY) === null);
    await signInWith(w, "google"); const out = await w.m.onSignedIn(w.fb.auth.currentUser);
    check("after Cancel a normal sign-in links nothing", out.status === "none" && !w.fb.calls.some((c) => c[0] === "linkWithCredential")); }
  { const w = world(); const r1 = await w.m.handleError({ code: "auth/popup-closed-by-user" }, { provider: "apple" }), r2 = await w.m.handleError({ code: "auth/invalid-credential" }, { provider: "password" }), r3 = await w.m.handleError({ code: "auth/network-request-failed" }, {});
    check("other errors are not taken over by merging (the page shows them as before)", !r1.handled && !r2.handled && !r3.handled && w.m.pending() === null); }
  { const w = world(); await signInWith(w, "google"); await w.fb.sdk.signOut(); const e = w.fb.err("auth/account-exists-with-different-credential", { customData: {} });
    const r = await w.m.handleError(e, { provider: "apple" });
    check("a collision with no usable credential or email still explains and creates nothing", r.handled === true && r.pending === false && w.notes[w.notes.length - 1].kind === "error" && w.fb.users.length === 1 && !w.fb.auth.currentUser); }

  // ---------- 5. a same-tab redirect in between (page reload) ----------
  { const w = world(); await signInWith(w, "google"); const uid = w.fb.auth.currentUser.uid; await w.fb.sdk.signOut(); await secondWay(w, "apple");
    const saved = w.store.getItem(M.STORE_KEY);
    const m2 = w.mk(); // the page after the redirect
    check("pending credential survives a reload (sessionStorage), email and kind kept", !!saved && m2.pending() && m2.pending().email === EMAIL && m2.pending().providerId === "apple.com");
    await signInWith(w, "google"); const out = await m2.onSignedIn(w.fb.auth.currentUser);
    check("after the reload, signing in the old way links Apple to the same uid", out.status === "linked" && w.fb.auth.currentUser.uid === uid && w.fb.users.length === 1); }
  { const w = world(); await signInWith(w, "google"); await w.fb.sdk.signOut(); await secondWay(w, "password");
    check("a pending PASSWORD is never written to storage", w.store.getItem(M.STORE_KEY) === null && JSON.stringify(w.store.m).indexOf("pw-new") < 0 && !!w.m.pending() && w.m.pending().kind === "password"); }
  { const w = world(); await signInWith(w, "google"); await w.fb.sdk.signOut(); await secondWay(w, "apple"); w.clock.advance(M.TTL_MS + 1);
    const m2 = w.mk();
    check("a pending credential expires after 15 minutes", m2.pending() === null && w.m.pending() === null && w.store.getItem(M.STORE_KEY) === null); }
  { const w = world(); await signInWith(w, "google"); await w.fb.sdk.signOut(); await secondWay(w, "emaillink");
    const j = JSON.parse(w.store.getItem(M.STORE_KEY));
    check("a pending email link (EmailAuthProvider.credentialWithLink) is kept as email + link only", j.kind === "emaillink" && j.email === EMAIL && /oobCode=/.test(j.link) && !("cred" in j)); }
  { const w = world(); await signInWith(w, "google"); await w.fb.sdk.signOut(); const s = await secondWay(w, "password");
    const c = w.m.pending();
    check("password pairing uses EmailAuthProvider.credential: handled on email-already-in-use at sign-up, no duplicate user", s.err.code === "auth/email-already-in-use" && c.providerId === "password" && c.kind === "password" && w.fb.users.length === 1);
    await signInWith(w, "google"); const out = await w.m.onSignedIn(w.fb.auth.currentUser);
    check("then the password is linked to the Google account's uid and signing in with it works", out.status === "linked" && w.fb.auth.currentUser.providerData.some((p) => p.providerId === "password")); await w.fb.sdk.signOut();
    await w.fb.sdk.signInWithEmailAndPassword(w.fb.auth, EMAIL, "pw-new");
    check("the new password signs in to the same uid", w.fb.auth.currentUser.uid === w.fb.users[0].uid && w.fb.users.length === 1); }

  // ---------- 6. saved data stays on the merged uid ----------
  { // real bpp.js (the picker) in a sandbox + the Firestore documents keyed by uid
    const ls = {}; const localStorage = { getItem: (k) => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); }, removeItem: (k) => { delete ls[k]; } };
    const stub = () => new Proxy(function () {}, { get: (t, k) => (k === "style" ? {} : k === "classList" ? { add() {}, remove() {}, toggle() {} } : k === "dataset" ? {} : k === "querySelectorAll" ? () => [] : k === "querySelector" ? () => null : () => stub()), set: () => true, apply: () => stub() });
    const win = { console, localStorage, setTimeout, clearTimeout, Date, JSON, Promise, Math, Uint8Array, Image: function () {}, performance, navigator: {}, document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: () => stub(), addEventListener() {}, body: stub(), documentElement: stub() } };
    win.window = win; vm.createContext(win); vm.runInContext(read("bpp.js"), win); const BPP = win.ZabBpp;
    const db = { bppPics: {}, members: {}, proofLive: {} }, streamSettings = {};
    const fsAdapter = { watchConfig: () => () => {}, watchMember: () => () => {}, watchChoice: (uid, cb) => { cb(db.bppPics[uid] || null); return () => {}; }, watchPics: () => () => {} };
    const w = world(); await signInWith(w, "google"); const user = w.fb.auth.currentUser, uid = user.uid;
    const preset = BPP.PRESETS[1] || BPP.PRESETS[0];
    db.bppPics[uid] = { choice: preset.id, n: 0 }; db.proofLive["ABCD12"] = { uid, expireAt: 1 };
    ls["zd-prove-consent-" + uid] = "1"; streamSettings[uid] = { cover: preset.id, consent: true };
    BPP.onUser(user, fsAdapter);
    const choiceBefore = BPP.state.choice, cacheBefore = ls["zabBpp:" + uid];
    await w.fb.sdk.signOut(); BPP.onUser(null, fsAdapter);
    await secondWay(w, "apple"); await signInWith(w, "google"); const out = await w.m.onSignedIn(w.fb.auth.currentUser);
    const merged = w.fb.auth.currentUser; BPP.onUser(merged, fsAdapter);
    check("merge: same uid as before (the saved-data key)", out.status === "linked" && merged.uid === uid && w.fb.users.length === 1);
    check("profile picture (BPP): the picker loads the same choice for the merged uid, cache key zabBpp:<uid> unchanged, no second cache key", !!choiceBefore && BPP.state.choice === choiceBefore && BPP.state.choice === preset.id && ls["zabBpp:" + uid] === cacheBefore && Object.keys(ls).filter((k) => /^zabBpp:/.test(k)).join() === "zabBpp:" + uid);
    check("bppPics/<uid>: the picture choice is still addressed by the merged uid (no new document)", db.bppPics[merged.uid] && db.bppPics[merged.uid].choice === preset.id && Object.keys(db.bppPics).join() === uid);
    check("stream settings: consent key zd-prove-consent-<uid> and the cover choice still belong to the merged uid", ls["zd-prove-consent-" + merged.uid] === "1" && streamSettings[merged.uid].cover === preset.id && /"zd-prove-consent-" \+ \(\(S\.user && S\.user\.uid\) \|\| "local"\)/.test(read("prove-stream.js")));
    check("proofLive: the stream session document is still owned by the merged uid (rules compare request.auth.uid to resource.data.uid)", db.proofLive["ABCD12"].uid === merged.uid && /match \/proofLive\/\{code\}/.test(read("firestore.rules")) && /pr\(\)\.uid == request\.auth\.uid/.test(read("firestore.rules").slice(read("firestore.rules").indexOf("match /proofLive/{code}"))) && /resource\.data\.uid == request\.auth\.uid/.test(read("firestore.rules")));
    check("bppPics rules are keyed by the signed-in uid (owner only), so a merged account keeps its pictures", /match \/bppPics\/\{uid\}[\s\S]{0,400}bppOwner\(uid\)/.test(read("firestore.rules")) && /function bppOwner\(uid\) \{[^}]*request\.auth\.uid == uid/.test(read("firestore.rules")));
  }

  // ---------- 7. page wiring ----------
  const html = read("index.html");
  const consumeAt = html.indexOf("await consumePhoneGoogleReturn();"), mergerAt = html.indexOf("const merger = window.ZabAuthMerge.createMerger(");
  check("the merger is created before the phone Google return is processed (no use-before-define)", mergerAt > 0 && consumeAt > mergerAt);
  check("every provider failure goes through authFailed: phone/app Google (with its credential), Apple, X, the redirect result", /authFailed\(ex, \{ provider: "google", credential: GoogleAuthProvider\.credential\(c\) \}, "Google sign-in"\)/.test(html) && /authFailed\(e, \{ provider: "apple" \}, "Apple sign-in"\)/.test(html) && /authFailed\(e, \{ provider: "x" \}, "X sign-in"\)/.test(html) && /getRedirectResult\(auth\)\s*\.then[\s\S]{0,300}\.catch\(\(e\) => \{ authFailed\(e, \{\}, "Sign-in"\); \}\)/.test(html));
  check("email sign-up on an existing email, the wrong password re-auth and the email link all reach the merger", /e\.code === "auth\/email-already-in-use"\) \{ const m = await merger\.handleError\(e, \{ provider: "password"/.test(html) && /merger\.pending\(\)\) \{ eaShow\(merger\.reauthFailed\(e, "That password"\)\); return; \}/.test(html) && /merger\.handleError\(r\.error, \{ provider: "emaillink", email: r\.email, link: location\.href \}\)/.test(html));
  check("a sign-in finishes a pending merge (onAuthStateChanged -> merger.onSignedIn) and the notice has a Cancel button", /merger\.onSignedIn\(u\)\.catch\(\(\) => \{\}\);/.test(html) && /id="linkNotice"/.test(html) && /id="linkNoticeCancel"/.test(html) && /merger\.cancel\(\)/.test(html));
  check("the merge prompt fills the email box and switches the form to 'Sign in' (all methods stay on the #play box)", /eaSetMode\("signin"\)/.test(html) && /\$\("eaEmail"\)\.value = n\.email/.test(html));
  check("index.html loads auth-merge.js and imports EmailAuthProvider, linkWithCredential, fetchSignInMethodsForEmail", /<script src="\/auth-merge\.js">/.test(html) && /EmailAuthProvider, linkWithCredential, fetchSignInMethodsForEmail/.test(html));
  console.log(R.filter(Boolean).length + "/" + R.length + " passed"); if (R.includes(false)) process.exit(1);
})();
