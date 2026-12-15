// Sign in with Apple (Dec 14): the button (official Apple logo asset, HIG look, matched pair with Google), the popup/gate choices,
// the popup-vs-redirect strategy, the Firebase OAuthProvider setup, and the edge function letting Apple's form_post through.
// Run: node test/apple-signin.test.js
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const ROOT = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const R = []; const check = (n, ok, info) => { console.log((ok ? "PASS" : "FAIL") + "  " + n + (!ok && info != null ? "  " + info : "")); R.push(!!ok); };
const { mkDoc } = require("./lib/fake-dom.js");
const G = require("../signin-gate.js");
const A = require("../apple-auth.js");
const html = read("index.html"), proveHtml = read("prove.html"), proveJs = read("prove-stream.js"), css = read("auth-buttons.css"), svg = read("apple-logo-white.svg");
(async () => {

// ---------- 1. the official Apple logo asset ----------
const OFFICIAL_PATH_SHA256 = "d1fc966b3f45b4b831ae22b089bc2a114b2c8b9e0b0b5957ed60838464ae943f"; // path data of Apple's "Left White Logo Small" (Logo-Sign-in-with-Apple.dmg)
const d = (svg.match(/<path d="([^"]+)"/) || [])[1] || "";
check("apple-logo-white.svg carries Apple's own path data, byte for byte (sha256 of the official file's path)", crypto.createHash("sha256").update(d).digest("hex") === OFFICIAL_PATH_SHA256);
check("the asset is white, has no background rectangle and records its Apple Design Resources source", /fill="#FFFFFF"/.test(svg) && !/<rect/.test(svg) && /developer\.apple\.com\/design\/resources/.test(svg) && /Logo-Sign-in-with-Apple\.dmg/.test(svg));
check("no hand-drawn Apple logo anywhere: the pages and scripts only reference the asset file (no inline Apple path, no emoji logo)", !/\uF8FF|\u{1F34E}/u.test(html + read("signin-gate.js") + proveJs) && (html.match(/apple-logo-white\.svg/g) || []).length >= 1 && !/M12\.2337427/.test(html + read("signin-gate.js") + proveHtml + proveJs + css));

// ---------- 2. the #play button and the pair ----------
const apple = (html.match(/<button class="btn zd-sso zd-apple" id="signInAppleBtn"[^>]*>[\s\S]*?<\/button>/) || [""])[0];
check("#play has the Sign in with Apple button", !!apple);
check("the button shows the logo on the left (img first, official asset) and the text 'Sign in with Apple'", /^<button[^>]*><img class="zd-apple-logo" src="\/apple-logo-white\.svg" alt="" [^>]*><span>Sign in with Apple<\/span><\/button>$/.test(apple));
const iG = html.indexOf('id="signInBtn"'), iA = html.indexOf('id="signInAppleBtn"'), iX = html.indexOf('id="signInXBtn"');
check("order in #play: Google, Apple, X", iG > 0 && iG < iA && iA < iX);
check("Google and Apple carry the same pair class (zd-sso)", /<button class="btn zd-sso" id="signInBtn"/.test(html) && /class="btn zd-sso zd-apple"/.test(apple));
const pairRule = (css.match(/\.btn\.zd-sso\{[^}]*\}/) || [""])[0];
check("one shared rule sizes both: height, padding, radius (pill, like .btn), font size and gap", /min-height:48px/.test(pairRule) && /padding:\.85rem 1\.5rem/.test(pairRule) && /border-radius:999px/.test(pairRule) && /font-size:\.95rem/.test(pairRule) && /gap:\.55rem/.test(pairRule) && /border:1px solid transparent/.test(pairRule));
check("the logo is sized by its own rule that beats the page's generic img rules (.who img avatar), not by the avatar size; both buttons share a minimum width so the pair is the same size", /\.btn\.zd-sso \.zd-apple-logo\{[^}]*width:auto!important;height:1\.2em!important/.test(css) && /min-width:13rem/.test(pairRule));
check("the Apple look: black background, white text and logo, no per-button size overrides", /\.zd-apple[^{]*\{[^}]*background:#000!important/.test(css) && /\.zd-apple[^{]*\{[^}]*color:#fff!important/.test(css) && !/\.zd-apple(?!-logo)[^{]*\{[^}]*(padding|min-height|font-size|border-radius)/.test(css));
check("the .btn base the Google button already uses has the same radius and font size as the pair rule", /\.btn \{[^}]*border-radius: 999px[^}]*font-size: \.95rem/.test(html) && /padding: \.85rem 1\.5rem/.test(html));
check("both pages link auth-buttons.css", /rel="stylesheet" href="\/auth-buttons\.css"/.test(html) && /rel="stylesheet" href="\/auth-buttons\.css"/.test(proveHtml));
check("the hidden attribute still hides the buttons once signed in (display:inline-flex must not override it) and showUser toggles Apple with Google and X", /\.zd-sso\[hidden\]\{display:none!important\}/.test(css) && /\$\("signInAppleBtn"\)\.hidden = true;/.test(html) && /\$\("signInAppleBtn"\)\.hidden = false;/.test(html));
check("index.html loads apple-auth.js and imports OAuthProvider from the Firebase auth module", /<script src="\/apple-auth\.js">/.test(html) && /GoogleAuthProvider,TwitterAuthProvider, OAuthProvider, [^\n]*signInWithPopup/.test(html));

// ---------- 3. the sign-in popup (gate) ----------
{
  const calls = []; const doc = mkDoc();
  const g = G.createSignInGate({ document: doc, storage: null, isSignedIn: () => false, providers: ["google", "apple"], onProvider: (n, f) => calls.push([n, f]), onSignIn: (f) => calls.push(["more", f]) });
  const ok = g.requireSignIn("pushups", null, { camera: true });
  const gb = doc.find("signGateGoogle"), ab = doc.find("signGateApple");
  check("camera gate with providers: blocked, dialog shown, still no Practice", ok === false && g.isOpen() && !doc.find("signGatePractice"));
  check("the popup offers Sign in with Google and Sign in with Apple, Google first", !!gb && !!ab && gb.textContent === "Sign in with Google" && doc.findAll((e) => e.tag === "button").map((e) => e.id).slice(0, 2).join() === "signGateGoogle,signGateApple");
  check("the popup's Apple button: pair classes, official logo image first, then the text", ab.className === "btn zd-sso zd-apple" && gb.className === "btn zd-sso" && ab.children[0].tag === "img" && ab.children[0].src === "/apple-logo-white.svg" && ab.children[0].className === "zd-apple-logo" && ab.children[1].textContent === "Sign in with Apple" && ab.attrs["aria-label"] === "Sign in with Apple");
  check("old Sign in button is kept (same id) as 'More ways to sign in' and still goes to #play", doc.find("signGateSignIn").textContent === "More ways to sign in");
  doc.find("signGateApple").onclick();
  check("tapping Apple closes the popup and starts Apple for that feature", calls.length === 1 && calls[0][0] === "apple" && calls[0][1] === "pushups" && !g.isOpen());
  g.requireSignIn("plank", null, { camera: true }); doc.find("signGateGoogle").onclick();
  check("tapping Google starts Google", calls[1] && calls[1][0] === "google" && calls[1][1] === "plank" && !g.isOpen());
  g.requireSignIn("plank", null, { camera: true }); doc.find("signGateSignIn").onclick();
  check("More ways to sign in still calls onSignIn", calls[2] && calls[2][0] === "more" && !g.isOpen());
  const d2 = mkDoc(), g2 = G.createSignInGate({ document: d2, storage: null, isSignedIn: () => false, onSignIn: () => {} });
  g2.requireSignIn("pushups", null, { camera: true });
  check("a gate without providers is unchanged: one Sign in button, Cancel, no provider buttons", d2.find("signGateSignIn").textContent === "Sign in" && !d2.find("signGateApple") && !d2.find("signGateGoogle") && !!d2.find("signGateCancel"));
}
check("home gate passes providers google + apple and routes them to window.zabSignIn", /providers: \["google", "apple"\], onProvider: \(name\) => \{ if \(window\.zabSignIn\) window\.zabSignIn\.start\(name\); \}/.test(html));
check("prove page gate passes the same providers and sends the visitor to /?zab_signin=<provider>#play", /providers: \["google", "apple"\], onProvider: function \(name\) \{ try \{ root\.location\.href = "\/\?zab_signin=" \+ encodeURIComponent\(name\) \+ "#play"/.test(proveJs));
check("the home page starts ?zab_signin=apple|google on load (signed out only), after removing the parameter, with a redirect (no tap to open a popup)", /zab_signin/.test(html) && /history\.replaceState\(null, "", location\.pathname \+ \(q\.toString\(\)/.test(html) && /if \(want === "apple"\) startAppleSignIn\(true\)/.test(html) && /if \(auth\.currentUser\) return;/.test(html));
check("Cancel in the prove-page popup is no longer white (dark pill, lime text and border)", /\.sign-gate-box button\.btn\.ghost\{background:#0e1412;color:#b6ff3b;border:1px solid #b6ff3b\}/.test(proveHtml));

// ---------- 4. apple-auth.js: provider + strategy ----------
class FakeOAuthProvider { constructor(id) { this.providerId = id; this.scopes = []; } addScope(s) { this.scopes.push(s); } }
const mkSdk = (o) => Object.assign({ OAuthProvider: FakeOAuthProvider, calls: [], signInWithPopup: async function (a, p) { this.calls.push(["popup", p.providerId]); return { user: { uid: "u1" } }; }, signInWithRedirect: async function (a, p) { this.calls.push(["redirect", p.providerId]); } }, o || {});
{ const p = A.createProvider(mkSdk());
  check("provider is OAuthProvider('apple.com') with scopes email and name", p.providerId === "apple.com" && p.scopes.join() === "email,name"); }
const UA = {
  iphone: { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1", platform: "iPhone", maxTouchPoints: 5 },
  ipad: { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15", platform: "MacIntel", maxTouchPoints: 5 },
  android: { userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36", platform: "Linux armv8l", maxTouchPoints: 5 },
  macSafari: { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15", platform: "MacIntel", maxTouchPoints: 0 },
  win: { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36", platform: "Win32", maxTouchPoints: 0 }
};
check("iPhone Safari, iPadOS (as Mac) and Android use the same-tab redirect", A.usesRedirect(UA.iphone) && A.usesRedirect(UA.ipad) && A.usesRedirect(UA.android));
check("desktop Mac Safari and Windows Chrome use the popup", !A.usesRedirect(UA.macSafari) && !A.usesRedirect(UA.win));
{ const s = mkSdk(); const r = await A.start({ auth: {}, sdk: s, nav: UA.iphone });
  check("iPhone: signInWithRedirect only, never a popup; reports the page is leaving", r.redirected === true && s.calls.length === 1 && s.calls[0][0] === "redirect" && s.calls[0][1] === "apple.com"); }
{ const s = mkSdk(); const r = await A.start({ auth: {}, sdk: s, nav: UA.win });
  check("desktop: popup, returns the signed-in user", r.user && r.user.uid === "u1" && s.calls.length === 1 && s.calls[0][0] === "popup"); }
{ const s = mkSdk(); await A.start({ auth: {}, sdk: s, nav: UA.win, forceRedirect: true });
  check("a page-load start (no tap) on desktop uses the redirect", s.calls.length === 1 && s.calls[0][0] === "redirect"); }
{ const s = mkSdk({ signInWithPopup: async function () { this.calls.push(["popup"]); throw Object.assign(new Error("blocked"), { code: "auth/popup-blocked" }); } }); const r = await A.start({ auth: {}, sdk: s, nav: UA.win });
  check("desktop popup blocked -> falls back to the redirect", r.redirected === true && s.calls.map((c) => c[0]).join() === "popup,redirect"); }
{ const s = mkSdk({ signInWithPopup: async () => { throw Object.assign(new Error("closed"), { code: "auth/popup-closed-by-user" }); } }); const r = await A.start({ auth: {}, sdk: s, nav: UA.win });
  check("closing the popup is a quiet cancel, not an error", r.cancelled === true && !r.user); }
{ const s = mkSdk({ signInWithPopup: async () => { throw Object.assign(new Error("x"), { code: "auth/account-exists-with-different-credential" }); } }); let thrown = null; try { await A.start({ auth: {}, sdk: s, nav: UA.win }); } catch (e) { thrown = e; }
  check("other errors (account exists with a different credential) are rethrown to the caller", thrown && thrown.code === "auth/account-exists-with-different-credential"); }
check("home page wires the Apple button, Apple start and the redirect result", /\$\("signInAppleBtn"\)\.onclick = \(\) => \{ startAppleSignIn\(false\); \};/.test(html) && /window\.ZabApple\.start\(\{ auth, sdk: \{ OAuthProvider, signInWithPopup, signInWithRedirect \}, nav: navigator/.test(html) && /getRedirectResult\(auth\)\s*\.then/.test(html) && /res\.providerId === "apple\.com" \? "Signed in with Apple\."/.test(html));
check("Apple errors show on the sign-in note", /authFailed\(e, \{ provider: "apple" \}, "Apple sign-in"\)/.test(html));

// ---------- 5. edge function: Apple's form_post must reach Firebase ----------
{
  const mod = await import("../netlify/edge-functions/google-credential.js");
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const jwt = (p) => b64({ alg: "none" }) + "." + b64(p) + ".sig";
  const now = Date.parse("2026-12-14T20:00:00Z");
  const appleTok = jwt({ iss: "https://appleid.apple.com", aud: "com.zabbadat.web", exp: Math.floor(now / 1000) + 300, sub: "001.x", email: "a@b.co" });
  const post = "code=c1&id_" + "tok" + "en=" + appleTok + "&state=AMbdmDx&user=%7B%22name%22%3A%7B%7D%7D";
  check("Apple's form_post (identity credential with iss appleid.apple.com) is proxied to Firebase, not treated as a Google credential", mod.acceptGooglePost(post, "", mod.CLIENT_ID, now).action === "proxy");
  check("Apple's user-cancelled error post (it carries a Firebase state) is proxied", mod.acceptGooglePost("error=user_cancelled_authorize&state=AMbdmDx", "", mod.CLIENT_ID, now).action === "proxy");
  check("the phone Google error post (no state) is still shown as a Google error", mod.acceptGooglePost("error=access_denied&error_description=access_denied", "", mod.CLIENT_ID, now).action === "error");
  check("the iOS app Google error (state zab_app) is still a Google error", mod.acceptGooglePost("error=access_denied&state=zab_app", "", mod.CLIENT_ID, now).action === "error");
  const gTok = jwt({ iss: "https://accounts.google.com", aud: mod.CLIENT_ID, exp: Math.floor(now / 1000) + 300, nonce: "n" });
  check("a real Google credential post still signs in", mod.acceptGooglePost("id_" + "tok" + "en=" + gTok, "zabba_gis_nonce=n", mod.CLIENT_ID, now).action === "sign-in");
  const bad = jwt({ iss: "https://evil.example", aud: "x", exp: Math.floor(now / 1000) + 300 });
  check("a credential from any other issuer is still rejected", mod.acceptGooglePost("id_" + "tok" + "en=" + bad, "", mod.CLIENT_ID, now).action === "error");
  const route = await mod.handleAuthRequest(new Request("https://www.zabbadat.com/__/auth/handler", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: post }), { clientId: mod.CLIENT_ID, now: () => now, proxy: async () => new Response("proxied") });
  check("end to end through the handler: Apple's POST is passed to the Firebase proxy untouched", (await route.text()) === "proxied");
}
console.log(R.filter(Boolean).length + "/" + R.length + " passed"); if (R.includes(false)) process.exit(1);
})();
