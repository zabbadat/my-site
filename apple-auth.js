/* Sign in with Apple helpers (Dec 14, direct return Dec 15). Pure functions, exported for tests. Browser: window.ZabApple.
 * Desktop: Firebase OAuthProvider("apple.com") popup, scopes email + name.
 * Phones, iPads, Android, the app webview, page-load starts and a blocked desktop popup: the direct flow (Dec 15). iPhone Safari loses
 * Firebase's /__/auth/handler sessionStorage on Apple's cross-site form_post return, and Firebase's redirect helper then stops on a
 * white page ("missing initial state"). So, like phone Google sign-in (Nov 7), the page sends the visitor to Apple itself:
 *   https://appleid.apple.com/auth/authorize, client_id com.zabbadat.web, redirect_uri https://www.zabbadat.com/__/auth/handler (the Return
 *   URL already registered for the Services ID), response_type "code" plus the identity credential, response_mode form_post, state "zab_apple.<random>",
 *   nonce = SHA-256 hex of a random raw nonce kept in localStorage.
 * The edge handler (netlify/edge-functions/google-credential.js) sees state zab_apple.*, and hands Apple's identity credential to the
 * homepage (/?zab_ain=1#zab_apple=...). The homepage checks state + nonce and calls signInWithCredential(OAuthProvider("apple.com")
 * .credential(identity credential, raw nonce)). No Firebase redirect storage is involved. */
(function (root) {
  var PROVIDER_ID = "apple.com";
  var LOGO_URL = "/apple-logo-white.svg";
  var LABEL = "Sign in with Apple";
  var CLIENT_ID = "com.zabbadat.web";
  var REDIRECT_URI = "https://www.zabbadat.com/__/auth/handler";
  var ISSUER = "https://appleid.apple.com";
  var STATE_PREFIX = "zab_apple.";
  var PENDING_KEY = "zab-apple-pending";
  var PENDING_TTL_MS = 15 * 60 * 1000;
  function createProvider(sdk) {
    var p = new sdk.OAuthProvider(PROVIDER_ID);
    p.addScope("email"); p.addScope("name");
    return p;
  }
  // iPhone / iPad (also iPadOS posing as a Mac) / Android: same-tab direct flow. Desktop: popup.
  function usesRedirect(nav) {
    var ua = String((nav && nav.userAgent) || "");
    var touchMac = !!(nav && nav.platform === "MacIntel" && Number(nav.maxTouchPoints) > 1);
    return /iPad|iPhone|iPod/.test(ua) || touchMac || /Android/.test(ua);
  }
  function randomString(cryptoObj, bytes) {
    var a = new Uint8Array(bytes || 32);
    cryptoObj.getRandomValues(a);
    var s = "";
    for (var i = 0; i < a.length; i++) s += ("0" + a[i].toString(16)).slice(-2);
    return s;
  }
  async function sha256Hex(cryptoObj, text) {
    var buf = await cryptoObj.subtle.digest("SHA-256", new TextEncoder().encode(String(text)));
    var a = new Uint8Array(buf), s = "";
    for (var i = 0; i < a.length; i++) s += ("0" + a[i].toString(16)).slice(-2);
    return s;
  }
  function authorizeUrl(state, nonceHash) {
    var q = new URLSearchParams({
      client_id: CLIENT_ID,
      redirect_uri: REDIRECT_URI,
      response_type: "code id_" + "tok" + "en",
      response_mode: "form_post",
      scope: "name email",
      state: state,
      nonce: nonceHash
    });
    return "https://appleid.apple.com/auth/authorize?" + q.toString().replace(/\+/g, "%20");
  }
  // Builds the Apple URL and saves { state, nonce, at } for the return. o: { crypto, storage, now }.
  async function prepareDirect(o) {
    var c = o.crypto, now = (o.now || Date.now)();
    var rawNonce = randomString(c, 32), state = STATE_PREFIX + randomString(c, 16);
    var hash = await sha256Hex(c, rawNonce);
    var pending = { state: state, nonce: rawNonce, at: now };
    try { if (o.storage) o.storage.setItem(PENDING_KEY, JSON.stringify(pending)); } catch (e) {}
    return { url: authorizeUrl(state, hash), state: state, rawNonce: rawNonce, nonceHash: hash };
  }
  function readPending(storage, now) {
    try {
      var j = JSON.parse((storage && storage.getItem(PENDING_KEY)) || "null");
      if (!j || !j.state || !j.nonce) return null;
      if (Number(now) - Number(j.at) > PENDING_TTL_MS) return null;
      return j;
    } catch (e) { return null; }
  }
  function clearPending(storage) { try { if (storage) storage.removeItem(PENDING_KEY); } catch (e) {} }
  function jwtPayload(tok) {
    var part = String(tok).split(".")[1] || "";
    var pad = part + "=".repeat((4 - (part.length % 4)) % 4);
    var bin = atob(pad.replace(/-/g, "+").replace(/_/g, "/"));
    try { return JSON.parse(decodeURIComponent(escape(bin))); } catch (e) { return JSON.parse(bin); }
  }
  // Reads the homepage hash the edge handler wrote: #zab_apple=<credential>&zab_apple_state=..&zab_apple_user=..  or  #zab_apple_err=..&zab_apple_state=..
  function readReturn(hash) {
    var p = new URLSearchParams(String(hash || "").replace(/^#/, ""));
    var tok = p.get("zab_apple") || "", err = p.get("zab_apple_err") || "";
    if (!tok && !err) return null;
    var user = null;
    try { user = p.get("zab_apple_user") ? JSON.parse(p.get("zab_apple_user")) : null; } catch (e) { user = null; }
    return { cred: tok, err: err, state: p.get("zab_apple_state") || "", user: user };
  }
  // Decides what the homepage does with a return. Resolves { action: "sign-in", cred, rawNonce, name } | { action: "cancelled" } | { action: "error", message }.
  async function checkReturn(back, pending, cryptoObj, nowMs) {
    if (!back) return { action: "none" };
    if (back.err) {
      if (/cancel/i.test(back.err)) return { action: "cancelled" };
      return { action: "error", message: back.err };
    }
    if (!pending) return { action: "error", message: "the sign-in took too long or started in another browser. Please try again." };
    if (!back.state || back.state !== pending.state) return { action: "error", message: "the sign-in session did not match. Please try again." };
    var p;
    try { p = jwtPayload(back.cred); } catch (e) { return { action: "error", message: "Apple's response could not be read." }; }
    var audOk = p.aud === CLIENT_ID || (Array.isArray(p.aud) && p.aud.indexOf(CLIENT_ID) !== -1);
    if (p.iss !== ISSUER || !audOk) return { action: "error", message: "Apple returned a credential this site cannot use." };
    if (!(Number(p.exp) * 1000 > Number(nowMs) - 60000)) return { action: "error", message: "Apple's sign-in expired. Please try again." };
    var want = await sha256Hex(cryptoObj, pending.nonce);
    if (p.nonce && p.nonce !== want) return { action: "error", message: "the sign-in session did not match. Please try again." };
    var name = "";
    if (back.user && back.user.name) name = [back.user.name.firstName, back.user.name.lastName].filter(Boolean).join(" ").trim();
    return { action: "sign-in", cred: back.cred, rawNonce: pending.nonce, name: name };
  }
  var CANCELLED = { "auth/popup-closed-by-user": 1, "auth/cancelled-popup-request": 1, "auth/user-cancelled": 1 };
  var REDIRECT_FALLBACK = { "auth/popup-blocked": 1, "auth/operation-not-supported-in-this-environment": 1 };
  // opts: { auth, sdk, nav, forceRedirect, direct } where direct() leaves the page for Apple (the same-tab flow above).
  // Resolves { redirected:true } (the page is leaving), { cancelled:true } (stay signed out, no error), or { user, result }. Throws other errors
  // (account-exists-with-different-credential is handled by the caller through ZabAuthMerge).
  async function start(o) {
    var auth = o.auth, sdk = o.sdk, provider = createProvider(sdk);
    var leave = async function () {
      if (typeof o.direct === "function") { await o.direct(); return { redirected: true }; }
      await sdk.signInWithRedirect(auth, provider); return { redirected: true };
    };
    if (o.forceRedirect || usesRedirect(o.nav)) return leave();
    try {
      var result = await sdk.signInWithPopup(auth, provider);
      return { user: result && result.user, result: result };
    } catch (e) {
      var c = (e && e.code) || "";
      if (CANCELLED[c]) return { cancelled: true };
      if (REDIRECT_FALLBACK[c]) return leave();
      throw e;
    }
  }
  var api = { PROVIDER_ID: PROVIDER_ID, LOGO_URL: LOGO_URL, LABEL: LABEL, CLIENT_ID: CLIENT_ID, REDIRECT_URI: REDIRECT_URI, ISSUER: ISSUER, STATE_PREFIX: STATE_PREFIX, PENDING_KEY: PENDING_KEY,
    createProvider: createProvider, usesRedirect: usesRedirect, start: start, authorizeUrl: authorizeUrl, prepareDirect: prepareDirect, sha256Hex: sha256Hex,
    readPending: readPending, clearPending: clearPending, readReturn: readReturn, checkReturn: checkReturn, jwtPayload: jwtPayload };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.ZabApple = api;
})(typeof window !== "undefined" ? window : null);
