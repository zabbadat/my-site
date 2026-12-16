// Phone Google sign-in posts the sign-in credential here (response_mode=form_post)
// using the redirect URI that is already authorized. Firebase's /__/auth
// sessionStorage handshake is not involved. Every other request is proxied.

export const CLIENT_ID = "918223497843-85hu45udu6orsllnmnj1n5k8tc6l9os1.apps.googleusercontent.com";
const FIREBASE_HOST = "zabbadat-5f132.firebaseapp.com";
const JWT = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const ID_FIELD = "id_" + "tok" + "en";
const HANDOFF_FIELD = "zab_gis";
export const APPLE_ISSUER = "https://appleid.apple.com";
const CSRF_FIELD = "g_csrf_" + "tok" + "en";

export function cookieValue(header, name) {
  const parts = String(header || "").split(";");
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() !== name) continue;
    const raw = part.slice(eq + 1).trim();
    try { return decodeURIComponent(raw); } catch (e) { return raw; }
  }
  return "";
}

export function jwtPayload(cred) {
  const part = String(cred).split(".")[1] || "";
  const pad = part + "=".repeat((4 - (part.length % 4)) % 4);
  return JSON.parse(atob(pad.replace(/-/g, "+").replace(/_/g, "/")));
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));
}

// "proxy" means this POST belongs to the Firebase helper. "error" means the
// Google response is unusable. "sign-in" carries the Google credential.
function fieldsFromBody(bodyText) {
  const raw = String(bodyText || "").trim();
  if (raw.charAt(0) === "{") {
    try {
      const j = JSON.parse(raw);
      return {
        cred: j.credential || j[ID_FIELD] || "",
        err: j.error_description || j.error || "",
        csrf: j[CSRF_FIELD] || "",
        state: j.state || "",
        looksGis: !!(j.credential || j.clientId || j.client_id || j[ID_FIELD])
      };
    } catch (e) { return null; }
  }
  let params;
  try { params = new URLSearchParams(raw); } catch (e) { return null; }
  return {
    cred: params.get(ID_FIELD) || params.get("credential") || "",
    err: params.get("error_description") || params.get("error") || "",
    csrf: params.get(CSRF_FIELD) || "",
    state: params.get("state") || "",
    looksGis: params.has("credential") || params.has("clientId") || params.has("client_id") || params.has(ID_FIELD)
  };
}

export function acceptGooglePost(bodyText, cookieHeader, clientId, nowMs) {
  const fields = fieldsFromBody(bodyText);
  if (!fields) return { action: "proxy" };
  const cred = fields.cred;
  // Sign in with Apple (Firebase OAuth, response_mode=form_post to this same handler): an error post (user cancelled) that carries a Firebase
  // state is not a Google response, so it goes to the Firebase helper. The phone Google flow sends no state (the app flow sends zab_app).
  if (fields.err && !(cred && JWT.test(cred)) && fields.state && fields.state !== APP_STATE) return { action: "proxy" };
  if (fields.err && !(cred && JWT.test(cred))) {
    return { action: "error", message: "Google sign-in failed: " + fields.err };
  }
  if (!cred || !JWT.test(cred)) {
    if (fields.looksGis) return { action: "error", message: "no credential was returned" };
    return { action: "proxy" };
  }
  let payload;
  try { payload = jwtPayload(cred); } catch (e) {
    return { action: "error", message: "Google sign-in failed: the Google response could not be read." };
  }
  // Apple's identity credential (aud com.zabbadat.web) arrives in the same field name; Firebase finishes that sign-in, so proxy it untouched.
  if (payload.iss === APPLE_ISSUER) return { action: "proxy" };
  const aud = payload.aud;
  const audOk = aud === clientId || (Array.isArray(aud) && aud.indexOf(clientId) !== -1);
  const issOk = payload.iss === "https://accounts.google.com" || payload.iss === "accounts.google.com";
  const expOk = Number(payload.exp) * 1000 > Number(nowMs) - 60000;
  if (!audOk || !issOk || !expOk) return { action: "error", message: "Google sign-in failed: Google returned a credential this site cannot use." };
  const cookieCsrf = cookieValue(cookieHeader, CSRF_FIELD);
  if (fields.csrf && cookieCsrf && fields.csrf !== cookieCsrf) return { action: "error", message: "Google sign-in failed: the sign-in session did not match." };
  const nonceCookie = cookieValue(cookieHeader, "zabba_gis_nonce");
  if (nonceCookie && payload.nonce && nonceCookie !== payload.nonce) return { action: "error", message: "Google sign-in failed: the sign-in session did not match." };
  return { action: "sign-in", cred: cred };
}

export function errorHtml(message) {
  return "<!DOCTYPE html><html><head><meta charset=\"utf-8\"><title>Sign-in</title></head><body><p>" + escapeHtml(message) + "</p><p><a href=\"/\">Back to Zabbadat</a></p></body></html>";
}

// Send the credential to the homepage. Do not sign in on this bounce page.
export function handOffHtml(hash) {
  const stored = "#" + hash;
  const dest = "/?zab_in=1#" + hash;
  return "<!DOCTYPE html><html><head><meta charset=\"utf-8\"></head><body><script>try{sessionStorage.setItem(\"zabba-gis-return\"," + JSON.stringify(stored) + ");}catch(e){}location.replace(" + JSON.stringify(dest) + ");</script></body></html>";
}

// iOS app (build 7+): Google's page cannot run inside the app's WebView, so the app opens it in Apple's
// sign-in sheet with state=zab_app. The sheet only closes on the app's own scheme, so hand the same
// fragment to com.zabbadat.app://signin instead of the homepage; the page in the app finishes sign-in.
export const APP_STATE = "zab_app";
export const APP_CALLBACK = "com.zabbadat.app://signin";
export function isAppReturn(bodyText) {
  const f = fieldsFromBody(bodyText);
  return !!(f && f.state === APP_STATE);
}
export function appHandOffResponse(hash) {
  return new Response(null, { status: 302, headers: { location: APP_CALLBACK + "#" + hash, "cache-control": "no-store" } });
}

export function credHash(cred) {
  return HANDOFF_FIELD + "=" + encodeURIComponent(cred);
}

export function errorHash(message) {
  return "gsi_err=" + encodeURIComponent(message);
}

// Bare handler loads (credential in the fragment, which the server cannot see).
export function fragmentPage() {
  return "<!DOCTYPE html><html><head><meta charset=\"utf-8\"><title>Signing in</title></head><body><p id=\"msg\">Signing in…</p><script>\n(function () {\n  var legacy = \"id_\" + \"tok\" + \"en\";\n  var hash = new URLSearchParams((location.hash || \"\").replace(/^#/, \"\"));\n  var query = new URLSearchParams(location.search || \"\");\n  var cred = hash.get(\"zab_gis\") || query.get(\"zab_gis\") || hash.get(legacy) || query.get(legacy) || hash.get(\"credential\") || query.get(\"credential\") || \"\";\n  var err = hash.get(\"error_description\") || query.get(\"error_description\") || hash.get(\"error\") || query.get(\"error\") || \"\";\n  if (/^[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+$/.test(cred)) {\n    var next = \"#zab_gis=\" + encodeURIComponent(cred);\n    try { sessionStorage.setItem(\"zabba-gis-return\", next); } catch (e) {}\n    location.replace(\"/?zab_in=1\" + next);\n    return;\n  }\n  if (err) {\n    var bad = \"#gsi_err=\" + encodeURIComponent(err);\n    try { sessionStorage.setItem(\"zabba-gis-return\", bad); } catch (e2) {}\n    location.replace(\"/?zab_in=1\" + bad);\n    return;\n  }\n  document.getElementById(\"msg\").textContent = \"Google sign-in failed: no credential was returned.\";\n})();\n</script></body></html>";
}

export function routeHandler(method, search) {
  const q = new URLSearchParams(String(search || "").replace(/^\?/, ""));
  const firebase = q.has("apiKey") || q.has("authType") || q.has("code") || q.has("state") || q.has("providerId") || q.has("mode");
  if (method === "HEAD" || firebase) return "proxy";
  if (method === "GET") {
    if (q.get(ID_FIELD) || q.get("credential")) return "query-cred";
    if (q.get("error") || q.get("error_description")) return "query-error";
    return "fragment";
  }
  if (method === "POST") return "post";
  return "proxy";
}

export function credCookie(cred) {
  return "zabba_gis_cred=" + encodeURIComponent(cred) + "; Path=/; Max-Age=120; Secure; SameSite=Lax";
}

export function htmlResponse(html, status, cookies) {
  const headers = new Headers({ "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
  (cookies || []).forEach((c) => headers.append("set-cookie", c));
  return new Response(html, { status: status, headers: headers });
}

export function handOffResponse(decision) {
  if (!decision || decision.action === "proxy") return null;
  if (decision.action === "sign-in") return htmlResponse(handOffHtml(credHash(decision.cred)), 200, [credCookie(decision.cred)]);
  if (decision.action === "error") return htmlResponse(handOffHtml(errorHash(decision.message)), 200);
  return null;
}

// Apple/Google redirect + popup returns (Dec 15): iPhone Safari can drop the handler page's sessionStorage on the
// cross-site form_post back from Apple, so Firebase stops on a blank white page: "Unable to process request due to missing
// initial state". The same thing broke phone Google sign-in on Nov 7. The Firebase handler HTML gets a small script, placed
// just before it initializes, that mirrors the firebase:* sessionStorage keys into same-origin localStorage and, on a
// form_post return (POST_BODY filled in) where sessionStorage lost firebase:oauthHelperState, puts them back first.
export const AUTH_STATE_BACKUP_KEY = "zabAuthHelperState";
export function authStateBackupScript() {
  return '/*zab-auth-state*/(function(){try{' +
    'var K="' + AUTH_STATE_BACKUP_KEY + '",TTL=900000,ss=window.sessionStorage,ls=window.localStorage;' +
    'var isFb=function(k){return typeof k==="string"&&k.indexOf("firebase:")===0};' +
    'var snap=function(){var o={},n=0;for(var i=0;i<ss.length;i++){var k=ss.key(i);if(isFb(k)){o[k]=ss.getItem(k);n++;}}return n?o:null;};' +
    'var save=function(){try{var o=snap();if(o&&o["firebase:oauthHelperState"])ls.setItem(K,JSON.stringify({t:Date.now(),s:o}));}catch(e){}};' +
    'var pb=window.POST_BODY,isReturn=typeof pb==="string"&&pb.length>0&&pb!=="{{POST_BODY}}";' +
    'if(isReturn&&!ss.getItem("firebase:oauthHelperState")){try{var b=JSON.parse(ls.getItem(K)||"null");' +
    'if(b&&b.s&&b.s["firebase:oauthHelperState"]&&Date.now()-b.t<TTL){for(var k in b.s){if(isFb(k)&&ss.getItem(k)===null)ss.setItem(k,b.s[k]);}}}catch(e){}}' +
    'try{var P=Object.getPrototypeOf(ss)||Storage.prototype,os=P.setItem;' +
    'P.setItem=function(k,v){os.call(this,k,v);if(this===ss&&isFb(k))save();};}catch(e){}' +
    'save();window.addEventListener("pagehide",save);document.addEventListener("visibilitychange",save);' +
    '}catch(e){}})();\n';
}
export async function withAuthStateBackup(response) {
  try {
    if (!response || response.status !== 200) return response;
    const ct = response.headers.get("content-type") || "";
    if (ct.indexOf("text/html") < 0) return response;
    const html = await response.text();
    const marker = "fireauth.oauthhelper.widget.initialize()";
    const at = html.indexOf(marker);
    const headers = new Headers(response.headers);
    headers.delete("content-encoding");
    headers.delete("content-length");
    headers.delete("etag");
    const out = at < 0 || html.indexOf("/*zab-auth-state*/") >= 0 ? html : html.slice(0, at) + authStateBackupScript() + html.slice(at);
    return new Response(out, { status: response.status, statusText: response.statusText, headers: headers });
  } catch (e) {
    return response;
  }
}

export async function proxyToFirebase(request) {
  const url = new URL(request.url);
  url.protocol = "https:";
  url.hostname = FIREBASE_HOST;
  const headers = new Headers(request.headers);
  headers.delete("host");
  headers.delete("accept-encoding");
  const res = await fetch(url, {
    method: request.method,
    headers: headers,
    // Buffered (not streamed) so the Apple form_post body is re-sent whole to the Firebase helper.
    body: request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer(),
    redirect: "manual"
  });
  return withAuthStateBackup(res);
}

// Sign in with Apple, direct return (Dec 15, apple-auth.js): the homepage sends the visitor to Apple with state "zab_apple.<random>" and
// Apple form_posts code + identity credential (+ user, first time only) here. Firebase's redirect helper is not involved (its
// sessionStorage does not survive this cross-site POST on iPhone Safari). Hand the credential to the homepage, which checks state and
// nonce and signs in there (Firebase credential sign-in). Firebase-started Apple posts (other states) still go to the Firebase proxy.
export const APPLE_STATE_PREFIX = "zab_apple.";
export const APPLE_RETURN_STORE = "zabba-apple-return";
export function appleDirectReturn(bodyText) {
  const raw = String(bodyText || "").trim();
  if (!raw || raw.charAt(0) === "{") return null;
  let q;
  try { q = new URLSearchParams(raw); } catch (e) { return null; }
  const state = q.get("state") || "";
  if (state.indexOf(APPLE_STATE_PREFIX) !== 0 || !/^zab_apple\.[A-Za-z0-9_-]{8,128}$/.test(state)) return null;
  const out = new URLSearchParams();
  const err = q.get("error") || "";
  const tok = q.get(ID_FIELD) || "";
  if (err) out.set("zab_apple_err", err);
  else if (!JWT.test(tok)) out.set("zab_apple_err", "no credential was returned");
  else {
    let iss = "";
    try { iss = jwtPayload(tok).iss; } catch (e) { iss = ""; }
    if (iss !== APPLE_ISSUER) out.set("zab_apple_err", "Apple returned a credential this site cannot use.");
    else {
      out.set("zab_apple", tok);
      const user = q.get("user");
      if (user && user.length < 2000) out.set("zab_apple_user", user);
    }
  }
  out.set("zab_apple_state", state);
  return { hash: out.toString() };
}
export function appleHandOffHtml(hash) {
  const stored = "#" + hash;
  const dest = "/?zab_ain=1#" + hash;
  return "<!DOCTYPE html><html><head><meta charset=\"utf-8\"><meta name=\"referrer\" content=\"no-referrer\"><title>Signing in</title></head><body style=\"background:#0e1412;color:#e8efe9;font-family:system-ui,sans-serif\"><p style=\"padding:1.5rem\">Signing in with Apple…</p><script>try{sessionStorage.setItem(" + JSON.stringify(APPLE_RETURN_STORE) + "," + JSON.stringify(stored) + ");}catch(e){}location.replace(" + JSON.stringify(dest) + ");<\/script></body></html>";
}

export async function handleAuthRequest(request, deps) {
  const url = new URL(request.url);
  if (url.pathname !== "/__/auth/handler") return deps.proxy(request);
  const route = routeHandler(request.method, url.search);
  if (route === "fragment") return htmlResponse(fragmentPage(), 200);
  if (route === "query-error") {
    return htmlResponse(handOffHtml(errorHash(url.searchParams.get("error_description") || url.searchParams.get("error") || "Google sign-in failed")), 200);
  }
  if (route === "query-cred" || route === "post") {
    const body = route === "post" ? await request.clone().text() : url.search.replace(/^\?/, "");
    const apple = route === "post" ? appleDirectReturn(body) : null;
    if (apple) return htmlResponse(appleHandOffHtml(apple.hash), 200);
    const decision = acceptGooglePost(body, request.headers.get("cookie"), deps.clientId, deps.now());
    if (isAppReturn(body)) {
      if (decision.action === "error") return appHandOffResponse(errorHash(decision.message));
      if (decision.action === "sign-in") return appHandOffResponse(credHash(decision.cred));
    }
    if (decision.action === "error") return htmlResponse(handOffHtml(errorHash(decision.message)), 200);
    if (decision.action === "sign-in") return htmlResponse(handOffHtml(credHash(decision.cred)), 200, [credCookie(decision.cred)]);
  }
  return deps.proxy(request);
}

export default function googleCredential(request) {
  return handleAuthRequest(request, {
    clientId: CLIENT_ID,
    now: function () { return Date.now(); },
    proxy: proxyToFirebase
  });
}
