/* Sign in with Apple helpers (Dec 14). Pure functions, exported for tests. Browser: window.ZabApple.
 * Firebase OAuthProvider("apple.com"), scopes email + name. Strategy: phones, iPads and the app webview use signInWithRedirect
 * (a popup is unreliable on iPhone Safari; the redirect returns to the same page and getRedirectResult finishes it); desktop uses
 * the popup, and falls back to the redirect when the browser blocks it. authDomain is www.zabbadat.com, so the redirect handler is
 * same-origin (https://www.zabbadat.com/__/auth/handler, the Return URL registered for the Services ID com.zabbadat.web). */
(function (root) {
  var PROVIDER_ID = "apple.com";
  var LOGO_URL = "/apple-logo-white.svg";
  var LABEL = "Sign in with Apple";
  function createProvider(sdk) {
    var p = new sdk.OAuthProvider(PROVIDER_ID);
    p.addScope("email"); p.addScope("name");
    return p;
  }
  // iPhone / iPad (also iPadOS posing as a Mac) / Android: same-tab redirect. Desktop: popup.
  function usesRedirect(nav) {
    var ua = String((nav && nav.userAgent) || "");
    var touchMac = !!(nav && nav.platform === "MacIntel" && Number(nav.maxTouchPoints) > 1);
    return /iPad|iPhone|iPod/.test(ua) || touchMac || /Android/.test(ua);
  }
  var CANCELLED = { "auth/popup-closed-by-user": 1, "auth/cancelled-popup-request": 1, "auth/user-cancelled": 1 };
  var REDIRECT_FALLBACK = { "auth/popup-blocked": 1, "auth/operation-not-supported-in-this-environment": 1 };
  // opts: { forceRedirect } (a page-load start has no tap, so a popup would be blocked).
  // Resolves { redirected:true } (the page is leaving), { cancelled:true } (stay signed out, no error), or { user, result }. Throws other errors
  // (account-exists-with-different-credential is handled by the caller through ZabAuthMerge).
  async function start(o) {
    var auth = o.auth, sdk = o.sdk, provider = createProvider(sdk);
    if (o.forceRedirect || usesRedirect(o.nav)) { await sdk.signInWithRedirect(auth, provider); return { redirected: true }; }
    try {
      var result = await sdk.signInWithPopup(auth, provider);
      return { user: result && result.user, result: result };
    } catch (e) {
      var c = (e && e.code) || "";
      if (CANCELLED[c]) return { cancelled: true };
      if (REDIRECT_FALLBACK[c]) { await sdk.signInWithRedirect(auth, provider); return { redirected: true }; }
      throw e;
    }
  }
  var api = { PROVIDER_ID: PROVIDER_ID, LOGO_URL: LOGO_URL, LABEL: LABEL, createProvider: createProvider, usesRedirect: usesRedirect, start: start };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.ZabApple = api;
})(typeof window !== "undefined" ? window : null);
