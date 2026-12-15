/* Account merging (Dec 14). One person, one Zabbadat account, whichever way they sign in (Google, Apple, X, password, email link).
 * Firebase keeps one account per email address, so signing in with a second provider for an email that already has an account fails with
 * auth/account-exists-with-different-credential (or auth/email-already-in-use when the second way is a new password). Instead of making a duplicate
 * user or just showing an error, the failed credential is kept as "pending", the person is asked to sign in the way they did before (every method is
 * offered, because fetchSignInMethodsForEmail is empty under email-enumeration protection), and once they are in as the existing user the pending
 * credential is attached with linkWithCredential(user, pending). The uid never changes, so saved data (profile picture zabBpp:<uid>, bppPics,
 * stream and proofLive settings) stays on the same account.
 * Pure logic over an injected SDK (tests use an in-memory Firebase). Browser: window.ZabAuthMerge. */
(function (root) {
  var TTL_MS = 15 * 60 * 1000;
  var STORE_KEY = "zab-link-pending";
  var LABEL = { "google.com": "Google", "apple.com": "Apple", "twitter.com": "X", "password": "your password" };
  var KEY_BY_PROVIDER = { google: "google.com", apple: "apple.com", x: "twitter.com" };
  var WRONG_PASSWORD = { "auth/invalid-credential": 1, "auth/wrong-password": 1, "auth/invalid-login-credentials": 1, "auth/user-not-found": 1 };
  function lc(s) { return String(s || "").trim().toLowerCase(); }
  function labelOf(c, emailLink) { return emailLink ? "an email link" : (LABEL[c.providerId] || c.providerId); }
  function createMerger(o) {
    var sdk = o.sdk, auth = o.auth, storage = o.storage || null, now = o.now || function () { return Date.now(); }, ui = o.ui || {};
    var pending = null, shown = false, busy = false;
    function say(n) { try { if (ui.notice) ui.notice(n); } catch (e) {} }
    function persist() {
      try {
        if (!storage || !pending) return;
        // Passwords are never written to storage: a pending password only lives in memory (a full-page sign-in in between loses it, and the person is told to retry).
        if (pending.kind === "password") return;
        var body = pending.kind === "emaillink" ? { kind: "emaillink", email: pending.email, link: pending.link } : { kind: "oauth", cred: pending.credential.toJSON() };
        storage.setItem(STORE_KEY, JSON.stringify(Object.assign({ at: pending.at, email: pending.email, key: pending.key }, body)));
      } catch (e) {}
    }
    function forget() { pending = null; shown = false; try { if (storage) storage.removeItem(STORE_KEY); } catch (e) {} }
    function restore() {
      if (pending || !storage) return;
      try {
        var raw = storage.getItem(STORE_KEY); if (!raw) return;
        var j = JSON.parse(raw);
        if (!j || now() - j.at > TTL_MS) { storage.removeItem(STORE_KEY); return; }
        var c = j.kind === "emaillink" ? sdk.EmailAuthProvider.credentialWithLink(j.email, j.link) : sdk.OAuthProvider.credentialFromJSON(j.cred);
        if (c) pending = { kind: j.kind, key: j.key, email: j.email, credential: c, link: j.link, at: j.at };
      } catch (e) { try { storage.removeItem(STORE_KEY); } catch (e2) {} }
    }
    function expired() { if (pending && now() - pending.at > TTL_MS) { forget(); return true; } return false; }
    function info() { return pending ? { email: pending.email, providerId: pending.credential.providerId, kind: pending.kind, label: labelOf(pending.credential, pending.kind === "emaillink") } : null; }
    function credentialFor(err, ctx) {
      if (ctx && ctx.credential) return ctx.credential;
      var c = null, P = KEY_BY_PROVIDER[ctx && ctx.provider];
      try {
        if (P === "google.com" && sdk.GoogleAuthProvider) c = sdk.GoogleAuthProvider.credentialFromError(err);
        else if (P === "twitter.com" && sdk.TwitterAuthProvider) c = sdk.TwitterAuthProvider.credentialFromError(err);
        if (!c && sdk.OAuthProvider) c = sdk.OAuthProvider.credentialFromError(err);
        if (!c && sdk.GoogleAuthProvider) c = sdk.GoogleAuthProvider.credentialFromError(err);
        if (!c && sdk.TwitterAuthProvider) c = sdk.TwitterAuthProvider.credentialFromError(err);
      } catch (e) { c = null; }
      return c;
    }
    async function methodsHint(email) {
      try { if (sdk.fetchSignInMethodsForEmail) { var m = await sdk.fetchSignInMethodsForEmail(auth, email); return Array.isArray(m) ? m : []; } } catch (e) {}
      return [];
    }
    var METHOD_NAME = { "google.com": "Google", "apple.com": "Apple", "twitter.com": "X", "password": "a password", "emailLink": "an email link" };
    async function needsReauthNotice() {
      var p = pending, hint = await methodsHint(p.email);
      var known = hint.map(function (m) { return METHOD_NAME[m] || null; }).filter(Boolean);
      var msg = p.email + " already has a Zabbadat account that was set up another way. So that you keep one account and all your saved data, sign in the way you did before and we will add " + labelOf(p.credential, p.kind === "emaillink") + " to it."
        + (known.length ? " It looks like that was " + known.join(" or ") + "." : "")
        + " Any way works: Google, Apple, X, your password, or an email link.";
      shown = true;
      say({ kind: "needs-reauth", email: p.email, label: labelOf(p.credential, p.kind === "emaillink"), message: msg, canCancel: true });
    }
    // Called when a sign-in fails. Returns { handled: true } when the failure was a "second provider for an existing email" and merging took over.
    // ctx: { provider: "google"|"apple"|"x"|"password"|"emaillink", credential?, email?, password?, link? }
    async function handleError(err, ctx) {
      ctx = ctx || {}; var code = (err && err.code) || "";
      var cred = null, email = "";
      if (code === "auth/account-exists-with-different-credential") {
        if (ctx.provider === "password" && ctx.password) cred = sdk.EmailAuthProvider.credential(ctx.email || "", ctx.password);
        else if (ctx.provider === "emaillink" && ctx.link) cred = sdk.EmailAuthProvider.credentialWithLink(ctx.email || "", ctx.link);
        else cred = credentialFor(err, ctx);
        email = (err.customData && err.customData.email) || ctx.email || (cred && cred.email) || "";
      } else if (code === "auth/email-already-in-use" && ctx.provider === "password" && ctx.password) {
        email = ctx.email || ""; cred = sdk.EmailAuthProvider.credential(email, ctx.password);
      } else if (code === "auth/email-already-in-use" && ctx.provider === "emaillink" && ctx.link) {
        email = ctx.email || ""; cred = sdk.EmailAuthProvider.credentialWithLink(email, ctx.link);
      } else return { handled: false };
      if (!cred || !email) {
        say({ kind: "error", message: "That email already has a Zabbadat account that was set up another way, so we could not add this sign-in automatically. Sign in the way you did before, then add this one again.", canCancel: false });
        return { handled: true, pending: false };
      }
      var kind = ctx.provider === "emaillink" ? "emaillink" : (cred.providerId === "password" ? "password" : "oauth");
      pending = { kind: kind, key: ctx.provider || "", email: email, credential: cred, link: ctx.link, at: now() };
      persist(); await needsReauthNotice();
      return { handled: true, pending: true, email: email };
    }
    // A sign-in that was meant to re-sign-in to the existing account failed (wrong password, etc.): nothing is linked, the pending credential stays for a retry.
    function reauthFailed(err, methodName) {
      restore(); var code = (err && err.code) || "";
      var msg;
      if (WRONG_PASSWORD[code]) msg = "That password isn't right" + (pending ? " for " + pending.email : "") + ". Nothing was linked to your account. Try again, or use another way to sign in.";
      else if (code === "auth/too-many-requests") msg = "Too many attempts. Wait a moment, then try again. Nothing was linked to your account.";
      else msg = (methodName || "That sign-in") + " didn't work, so nothing was linked to your account. Try again or pick another way to sign in.";
      say({ kind: "wrong-password", message: msg, canCancel: !!pending });
      return msg;
    }
    function sameAccount(user, email) {
      if (lc(user.email) === lc(email)) return true;
      return (user.providerData || []).some(function (p) { return lc(p.email) === lc(email); });
    }
    function has(user, providerId) { return (user.providerData || []).some(function (p) { return p.providerId === providerId; }); }
    // Called on every auth state change with the signed-in user (or null).
    async function onSignedIn(user) {
      restore(); if (!pending || expired()) return { status: "none" };
      if (!user) { if (!shown) await needsReauthNotice(); return { status: "waiting" }; }
      if (busy) return { status: "busy" };
      var p = pending;
      if (!sameAccount(user, p.email)) {
        say({ kind: "mismatch", message: "You signed in as a different account, not the one for " + p.email + ". Nothing was linked. Sign in with the account for " + p.email + ", or cancel.", canCancel: true });
        return { status: "mismatch" };
      }
      var pid = p.credential.providerId;
      if (p.kind === "password" && has(user, pid)) { forget(); say({ kind: "linked", message: "You are signed in to your existing account, so no second account was made. To set or change its password, use Forgot password.", canCancel: false }); return { status: "already-linked", uid: user.uid }; }
      if (has(user, pid)) { forget(); say({ kind: "linked", message: labelOf(p.credential, p.kind === "emaillink") + " is already part of your account.", canCancel: false }); return { status: "already-linked", uid: user.uid }; }
      busy = true;
      try {
        await sdk.linkWithCredential(user, p.credential);
        try { if (user.reload) await user.reload(); } catch (e) {}
        forget(); say({ kind: "linked", message: labelOf(p.credential, p.kind === "emaillink") + " was added to your account. Next time you can sign in either way, and everything you saved stays put.", canCancel: false });
        return { status: "linked", uid: user.uid };
      } catch (e) {
        var c = (e && e.code) || "";
        if (c === "auth/provider-already-linked") { forget(); say({ kind: "linked", message: labelOf(p.credential, p.kind === "emaillink") + " is already part of your account.", canCancel: false }); return { status: "already-linked", uid: user.uid }; }
        if (c === "auth/credential-already-in-use" || c === "auth/email-already-in-use") {
          forget();
          say({ kind: "in-use", message: labelOf(p.credential, p.kind === "emaillink") + " is already attached to a different Zabbadat account, so the two could not be joined. Your current account is unchanged and nothing was lost. To use that other account, sign out and sign in with " + labelOf(p.credential, p.kind === "emaillink") + " directly; to join them, email zabbadat@gmail.com.", canCancel: false });
          return { status: "in-use" };
        }
        if (c === "auth/requires-recent-login") { say({ kind: "error", message: "For safety, please sign in once more, then we will finish adding " + labelOf(p.credential, p.kind === "emaillink") + ".", canCancel: true }); return { status: "retry" }; }
        say({ kind: "error", message: "We couldn't add " + labelOf(p.credential, p.kind === "emaillink") + " to your account just now. Nothing was changed. Please try again.", canCancel: true });
        return { status: "error", error: e };
      } finally { busy = false; }
    }
    function cancel() { forget(); say({ kind: "cleared", message: "", canCancel: false }); }
    return { handleError: handleError, onSignedIn: onSignedIn, reauthFailed: reauthFailed, cancel: cancel, pending: function () { restore(); return expired() ? null : info(); }, STORE_KEY: STORE_KEY };
  }
  var api = { createMerger: createMerger, STORE_KEY: STORE_KEY, TTL_MS: TTL_MS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.ZabAuthMerge = api;
})(typeof window !== "undefined" ? window : null);
