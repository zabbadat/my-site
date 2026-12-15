/* Passwordless email-link sign-in (Dec 14). Pure logic over an injected Firebase auth SDK, exported for tests. Browser: window.ZabEmailLink.
 * send: sendSignInLinkToEmail(auth, email, { url: https://www.zabbadat.com/, handleCodeInApp: true }) and remember the email in localStorage.
 * On load: isLink -> complete (signInWithEmailLink). With no remembered email (the link was opened on another device) complete returns
 * { status: "need-email" } so the page can ask for it, then finish(email). cleanUrl strips the one-time link parameters afterwards. */
(function (root) {
  var STORE_KEY = "zabEmailForSignIn";
  var ACTION_URL = "https://www.zabbadat.com/";
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var LINK_PARAMS = ["apiKey", "oobCode", "mode", "lang", "continueUrl", "tenantId"];
  function friendly(e) {
    var c = (e && e.code) || "";
    var EA = (typeof module !== "undefined" && module.exports) ? require("./email-auth.js") : (root && root.ZabbaEmailAuth);
    return EA ? EA.friendlyError(e) : (c || "Something went wrong. Please try again.");
  }
  // Opening the link: an address that is not the one the link was sent to is auth/invalid-email; say that, not "doesn't look right".
  function linkError(e) {
    var c = (e && e.code) || "";
    if (c === "auth/invalid-email") return "That email doesn't match the address the link was sent to. Enter the address you asked for the link with.";
    return friendly(e);
  }
  function isDeadLink(e) { var c = (e && e.code) || ""; return c === "auth/invalid-action-code" || c === "auth/expired-action-code"; }
  function valid(email) { return EMAIL_RE.test(String(email || "").trim()); }
  function remembered(storage) { try { return (storage && storage.getItem(STORE_KEY)) || ""; } catch (e) { return ""; } }
  function forget(storage) { try { if (storage) storage.removeItem(STORE_KEY); } catch (e) {} }
  async function send(o) {
    var email = String(o.email || "").trim();
    if (!valid(email)) return { sent: false, error: "Please enter a valid email address." };
    try {
      await o.sdk.sendSignInLinkToEmail(o.auth, email, { url: o.url || ACTION_URL, handleCodeInApp: true });
    } catch (e) { return { sent: false, error: friendly(e), cause: e }; }
    try { if (o.storage) o.storage.setItem(STORE_KEY, email); } catch (e) {}
    return { sent: true, email: email };
  }
  function isLink(o) { try { return !!o.sdk.isSignInWithEmailLink(o.auth, o.href); } catch (e) { return false; } }
  // finish: sign in with the link. Needs the email: the argument, else the one remembered on this device.
  async function finish(o) {
    var email = String(o.email || remembered(o.storage) || "").trim();
    if (!email) return { status: "need-email" };
    try {
      var r = await o.sdk.signInWithEmailLink(o.auth, email, o.href);
      forget(o.storage);
      return { status: "ok", user: r && r.user, email: email, result: r };
    } catch (e) { return { status: "error", error: e, email: email, message: linkError(e), dead: isDeadLink(e) }; }
  }
  async function complete(o) {
    if (!isLink(o)) return { status: "none" };
    return finish(o);
  }
  // Same page, link parameters removed (history.replaceState), anything else in the query and the hash kept.
  function cleanUrl(loc, hist) {
    try {
      var q = new URLSearchParams(String(loc.search || "").replace(/^\?/, ""));
      LINK_PARAMS.forEach(function (k) { q.delete(k); });
      var s = q.toString();
      hist.replaceState(null, "", loc.pathname + (s ? "?" + s : "") + (loc.hash || ""));
    } catch (e) {}
  }
  var api = { STORE_KEY: STORE_KEY, ACTION_URL: ACTION_URL, valid: valid, send: send, isLink: isLink, finish: finish, complete: complete, cleanUrl: cleanUrl, linkError: linkError, isDeadLink: isDeadLink, remembered: remembered };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.ZabEmailLink = api;
})(typeof window !== "undefined" ? window : null);
