// Sign in with Apple, direct return (Dec 15): phones go to Apple themselves; the edge handler hands Apple's credential to the homepage,
// which checks state + nonce and signs in with signInWithCredential. Firebase's redirect helper (white "missing initial state" page on
// iPhone Safari) is no longer on the phone path. Run: node test/apple-direct.test.js
const fs = require("fs"), path = require("path");
const A = require("../apple-auth.js");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const R = [];
const check = (n, ok, why) => { console.log((ok ? "PASS" : "FAIL") + "  " + n + (ok || !why ? "" : " :: " + why)); R.push(!!ok); };
const ID = "id_" + "tok" + "en";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (p) => b64({ alg: "RS256", kid: "k" }) + "." + b64(p) + ".sig";
const mem = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; }, _m: m }; };
(async () => {
  const c = globalThis.crypto;
  const now = Date.parse("2026-12-15T22:30:00-05:00");
  // 1. authorize URL
  const store = mem();
  const d = await A.prepareDirect({ crypto: c, storage: store, now: () => now });
  const u = new URL(d.url);
  check("goes to Apple's authorize page", u.origin + u.pathname === "https://appleid.apple.com/auth/authorize");
  check("client_id is the Services ID com.zabbadat.web", u.searchParams.get("client_id") === "com.zabbadat.web");
  check("redirect_uri is the already registered return URL", u.searchParams.get("redirect_uri") === "https://www.zabbadat.com/__/auth/handler");
  check("asks for code and the identity credential by form_post", u.searchParams.get("response_type") === "code " + ID && u.searchParams.get("response_mode") === "form_post");
  check("scopes name and email (spaces encoded as %20)", u.searchParams.get("scope") === "name email" && d.url.indexOf("scope=name%20email") > 0);
  check("state is zab_apple.<random>", /^zab_apple\.[0-9a-f]{32}$/.test(u.searchParams.get("state")));
  check("nonce sent to Apple is the SHA-256 hex of the saved raw nonce", u.searchParams.get("nonce") === await A.sha256Hex(c, d.rawNonce) && /^[0-9a-f]{64}$/.test(u.searchParams.get("nonce")));
  const pend = A.readPending(store, now + 1000);
  check("state and raw nonce are saved in localStorage for the return", pend && pend.state === d.state && pend.nonce === d.rawNonce);
  check("a pending sign-in older than 15 minutes is ignored", A.readPending(store, now + 16 * 60 * 1000) === null);
  const d2 = await A.prepareDirect({ crypto: c, storage: mem(), now: () => now });
  check("every start gets a new state and nonce", d2.state !== d.state && d2.rawNonce !== d.rawNonce);

  // 2. start(): phones and page-load starts use the direct flow, desktop keeps the popup
  const mk = () => ({ calls: [], OAuthProvider: class { constructor(id) { this.providerId = id; } addScope() {} }, signInWithPopup: async function (a, p) { this.calls.push("popup"); return { user: { uid: "u" } }; }, signInWithRedirect: async function () { this.calls.push("firebase-redirect"); } });
  const iphone = { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1", platform: "iPhone", maxTouchPoints: 5 };
  const win = { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36", platform: "Win32", maxTouchPoints: 0 };
  { const s = mk(); let direct = 0; const r = await A.start({ auth: {}, sdk: s, nav: iphone, direct: async () => { direct++; } });
    check("iPhone: direct Apple flow, never Firebase's redirect helper or a popup", r.redirected && direct === 1 && s.calls.length === 0); }
  { const s = mk(); let direct = 0; await A.start({ auth: {}, sdk: s, nav: win, forceRedirect: true, direct: async () => { direct++; } });
    check("page-load start (?zab_signin=apple): direct flow", direct === 1 && s.calls.length === 0); }
  { const s = mk(); let direct = 0; const r = await A.start({ auth: {}, sdk: s, nav: win, direct: async () => { direct++; } });
    check("desktop: Firebase popup unchanged", r.user && s.calls.join() === "popup" && direct === 0); }
  { const s = mk(); s.signInWithPopup = async function () { this.calls.push("popup"); throw Object.assign(new Error("b"), { code: "auth/popup-blocked" }); };
    let direct = 0; const r = await A.start({ auth: {}, sdk: s, nav: win, direct: async () => { direct++; } });
    check("desktop popup blocked: falls back to the direct flow", r.redirected && direct === 1 && s.calls.join() === "popup"); }

  // 3. homepage return checks
  const tok = jwt({ iss: "https://appleid.apple.com", aud: "com.zabbadat.web", exp: Math.floor(now / 1000) + 300, sub: "001.abc", nonce: await A.sha256Hex(c, d.rawNonce), email: "a@b.co" });
  const hash = "#zab_apple=" + tok + "&zab_apple_state=" + d.state + "&zab_apple_user=" + encodeURIComponent(JSON.stringify({ name: { firstName: "Jo", lastName: "Jo" }, email: "a@b.co" }));
  const back = A.readReturn(hash);
  check("reads the hand-off hash", back && back.cred === tok && back.state === d.state && back.user.name.firstName === "Jo");
  const ok = await A.checkReturn(back, pend, c, now);
  check("good return: sign in with the credential and the saved raw nonce", ok.action === "sign-in" && ok.cred === tok && ok.rawNonce === d.rawNonce && ok.name === "Jo Jo");
  check("state mismatch is refused", (await A.checkReturn(Object.assign({}, back, { state: "zab_apple.other" }), pend, c, now)).action === "error");
  check("no saved state (other browser or too late) is refused with a retry message", (await A.checkReturn(back, null, c, now)).action === "error");
  const badNonce = jwt({ iss: "https://appleid.apple.com", aud: "com.zabbadat.web", exp: Math.floor(now / 1000) + 300, nonce: "0".repeat(64) });
  check("nonce mismatch is refused", (await A.checkReturn({ cred: badNonce, state: d.state }, pend, c, now)).action === "error");
  const otherAud = jwt({ iss: "https://appleid.apple.com", aud: "com.other.app", exp: Math.floor(now / 1000) + 300 });
  check("another app's Apple credential is refused", (await A.checkReturn({ cred: otherAud, state: d.state }, pend, c, now)).action === "error");
  const expired = jwt({ iss: "https://appleid.apple.com", aud: "com.zabbadat.web", exp: Math.floor(now / 1000) - 600 });
  check("an expired credential is refused", (await A.checkReturn({ cred: expired, state: d.state }, pend, c, now)).action === "error");
  check("Apple cancel is quiet", (await A.checkReturn(A.readReturn("#zab_apple_err=user_cancelled_authorize&zab_apple_state=" + d.state), pend, c, now)).action === "cancelled");
  check("no hash: nothing to do", A.readReturn("#play") === null && (await A.checkReturn(null, pend, c, now)).action === "none");

  // 4. edge handler
  const mod = await import("../netlify/edge-functions/google-credential.js");
  const body = "state=" + d.state + "&code=c1&" + ID + "=" + tok + "&user=" + encodeURIComponent(JSON.stringify({ name: { firstName: "Jo" } }));
  const ret = mod.appleDirectReturn(body);
  const rh = new URLSearchParams(ret.hash);
  check("edge: direct Apple post becomes a hand-off with credential, state and user", rh.get("zab_apple") === tok && rh.get("zab_apple_state") === d.state && JSON.parse(rh.get("zab_apple_user")).name.firstName === "Jo");
  const deps = { clientId: mod.CLIENT_ID, now: () => now, proxy: async () => new Response("proxied") };
  const res = await mod.handleAuthRequest(new Request("https://www.zabbadat.com/__/auth/handler", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body }), deps);
  const page = await res.text();
  check("edge: hand-off page sends the visitor to /?zab_ain=1#zab_apple=...", res.status === 200 && page.indexOf("location.replace(\"/?zab_ain=1#zab_apple=") > 0 && page.indexOf("zabba-apple-return") > 0 && (res.headers.get("cache-control") || "").indexOf("no-store") >= 0);
  check("edge: the hand-off page is not white (dark background, visible text)", /background:#0e1412/.test(page) && /Signing in with Apple/.test(page));
  const cancel = mod.appleDirectReturn("error=user_cancelled_authorize&state=" + d.state);
  check("edge: Apple cancel is handed back as zab_apple_err", new URLSearchParams(cancel.hash).get("zab_apple_err") === "user_cancelled_authorize");
  const google = jwt({ iss: "https://accounts.google.com", aud: mod.CLIENT_ID, exp: Math.floor(now / 1000) + 300 });
  check("edge: a non-Apple credential under an Apple state is refused", new URLSearchParams(mod.appleDirectReturn("state=" + d.state + "&" + ID + "=" + google).hash).get("zab_apple_err"));
  check("edge: Firebase-started Apple posts (other states) still go to the Firebase proxy", mod.appleDirectReturn("state=AMbdmDx&code=c&" + ID + "=" + tok) === null && (await (await mod.handleAuthRequest(new Request("https://www.zabbadat.com/__/auth/handler", { method: "POST", body: "state=AMbdmDx&code=c&" + ID + "=" + tok }), deps)).text()) === "proxied");
  check("edge: phone Google post (no state) and the iOS app (zab_app) are not Apple returns", mod.appleDirectReturn(ID + "=" + google) === null && mod.appleDirectReturn("state=zab_app&credential=" + google) === null);
  check("edge: a malformed state is ignored", mod.appleDirectReturn("state=zab_apple.<x>&" + ID + "=" + tok) === null);

  // 5. homepage wiring
  check("homepage: Apple start passes the direct flow", /window\.ZabApple\.start\(\{[^}]*\}, nav: navigator, forceRedirect: !!fromLoad, direct: startAppleDirect \}\)/.test(html) && /async function startAppleDirect\(\)/.test(html) && /location\.assign\(d\.url\)/.test(html));
  check("homepage: return is consumed on load with signInWithCredential(OAuthProvider apple.com, rawNonce)", /await consumeAppleReturn\(\);/.test(html) && /new OAuthProvider\("apple\.com"\)\.credential\(\{ \["id" \+ "Tok" \+ "en"\]: d\.cred, rawNonce: d\.rawNonce \}\)/.test(html) && /await signInWithCredential\(auth, credential\)/.test(html));
  check("homepage: Apple return errors go through account merging", /authFailed\(ex, \{ provider: "apple", credential: credential \}, "Apple sign-in"\)/.test(html));
  check("homepage: zab_ain (Apple) is separate from zab_in (Google), so Google never reports a missing credential", /zab_ain=1/.test(html) && !/phoneGoogleCameBack\([^)]*zab_ain/.test(html));
  check("no retired lane name in the Apple files", !new RegExp("p" + "ona", "i").test(fs.readFileSync(path.join(__dirname, "..", "apple-auth.js"), "utf8") + fs.readFileSync(path.join(__dirname, "..", "netlify", "edge-functions", "google-credential.js"), "utf8")));
  console.log(R.filter(Boolean).length + "/" + R.length + " passed"); if (R.includes(false)) process.exit(1);
})();
