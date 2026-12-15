// Passwordless email-link sign-in (Dec 14): send, complete on the same device, the other-device email prompt, error paths, URL clean-up.
// Run: node test/email-link.test.js
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const R = []; const check = (n, ok, info) => { console.log((ok ? "PASS" : "FAIL") + "  " + n + (!ok && info != null ? "  " + info : "")); R.push(!!ok); };
const L = require("../email-link.js"), EA = require("../email-auth.js");
const { createFirebase } = require("./lib/fake-firebase.js");
const mkStore = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; }, m }; };
const html = read("index.html");
(async () => {
  // ---------- send ----------
  { const fb = createFirebase(), st = mkStore();
    const r = await L.send({ auth: fb.auth, sdk: fb.sdk, storage: st, email: "  Zab@Example.com " });
    const c = fb.calls.find((x) => x[0] === "sendSignInLinkToEmail");
    check("send: sendSignInLinkToEmail(auth, email, { url: https://www.zabbadat.com/, handleCodeInApp: true })", r.sent === true && !!c && c[1] === "Zab@Example.com" && c[2].url === "https://www.zabbadat.com/" && c[2].handleCodeInApp === true && Object.keys(c[2]).length === 2);
    check("send: the address is remembered in localStorage for the return trip", st.getItem("zabEmailForSignIn") === "Zab@Example.com" && L.STORE_KEY === "zabEmailForSignIn");
  }
  { const fb = createFirebase(), st = mkStore();
    const r = await L.send({ auth: fb.auth, sdk: fb.sdk, storage: st, email: "not-an-email" });
    check("send: a bad address is refused before Firebase is called and nothing is stored", r.sent === false && /valid email/.test(r.error) && fb.calls.length === 0 && st.getItem("zabEmailForSignIn") === null); }
  { const fb = createFirebase(), st = mkStore(); fb.sdk.sendSignInLinkToEmail = async () => { throw fb.err("auth/quota-exceeded"); };
    const r = await L.send({ auth: fb.auth, sdk: fb.sdk, storage: st, email: "a@b.co" });
    check("send: a Firebase failure shows a plain message and stores nothing", r.sent === false && /Too many sign-in emails/.test(r.error) && st.getItem("zabEmailForSignIn") === null); }
  { const fb = createFirebase(), st = mkStore(); fb.sdk.sendSignInLinkToEmail = async () => { throw fb.err("auth/operation-not-allowed"); };
    const r = await L.send({ auth: fb.auth, sdk: fb.sdk, storage: st, email: "a@b.co" });
    check("send: if the provider were ever off, the old 'isn't enabled yet' text is gone", r.sent === false && !/enabled yet/.test(r.error) && /Google, Apple or X/.test(r.error)); }

  // ---------- complete on the same device ----------
  { const fb = createFirebase(), st = mkStore();
    await L.send({ auth: fb.auth, sdk: fb.sdk, storage: st, email: "zab@example.com" });
    const link = fb.sdk.lastLink;
    const r = await L.complete({ auth: fb.auth, sdk: fb.sdk, storage: st, href: link });
    check("complete: isSignInWithEmailLink then signInWithEmailLink with the remembered address; signed in", r.status === "ok" && !!fb.auth.currentUser && fb.auth.currentUser.email === "zab@example.com" && fb.calls.map((c) => c[0]).slice(-2).join() === "isSignInWithEmailLink,signInWithEmailLink");
    check("complete: the remembered address is cleared after use", st.getItem("zabEmailForSignIn") === null);
    check("complete: one user was created", fb.users.length === 1); }
  { const fb = createFirebase(), st = mkStore();
    const r = await L.complete({ auth: fb.auth, sdk: fb.sdk, storage: st, href: "https://www.zabbadat.com/?utm=1" });
    check("a normal page load (not an email link) does nothing and never calls signInWithEmailLink", r.status === "none" && !fb.calls.some((c) => c[0] === "signInWithEmailLink")); }

  // ---------- other device: no remembered address ----------
  { const fb = createFirebase(), phone = mkStore(), laptop = mkStore();
    await L.send({ auth: fb.auth, sdk: fb.sdk, storage: phone, email: "zab@example.com" });
    const link = fb.sdk.lastLink;
    const r1 = await L.complete({ auth: fb.auth, sdk: fb.sdk, storage: laptop, href: link });
    check("other device: no stored address -> asks for it (need-email), nothing signed in, signInWithEmailLink not called yet", r1.status === "need-email" && !fb.auth.currentUser && !fb.calls.some((c) => c[0] === "signInWithEmailLink"));
    const wrong = await L.finish({ auth: fb.auth, sdk: fb.sdk, storage: laptop, href: link, email: "someone@else.com" });
    check("other device: a different address fails with a clear message, stays signed out and can retry", wrong.status === "error" && /doesn't match the address the link was sent to/.test(wrong.message) && wrong.dead === false && !fb.auth.currentUser);
    const ok = await L.finish({ auth: fb.auth, sdk: fb.sdk, storage: laptop, href: link, email: " ZAB@example.com " });
    check("other device: the right address (any case) finishes the sign-in", ok.status === "ok" && fb.auth.currentUser.email === "zab@example.com"); }
  { const fb = createFirebase(), st = mkStore();
    await L.send({ auth: fb.auth, sdk: fb.sdk, storage: st, email: "zab@example.com" }); const link = fb.sdk.lastLink;
    await L.complete({ auth: fb.auth, sdk: fb.sdk, storage: st, href: link }); await fb.sdk.signOut(); st.setItem("zabEmailForSignIn", "zab@example.com");
    const again = await L.complete({ auth: fb.auth, sdk: fb.sdk, storage: st, href: link });
    check("a link used twice is refused with 'expired or already used' and flagged dead (URL gets cleaned, no retry loop)", again.status === "error" && again.dead === true && /expired or was already used/.test(again.message) && !fb.auth.currentUser); }

  // ---------- URL clean-up ----------
  { const hist = []; const loc = { pathname: "/", search: "?apiKey=k&oobCode=abc&mode=signIn&lang=en&continueUrl=x&ref=friend", hash: "#play" };
    L.cleanUrl(loc, { replaceState: (a, b, u) => hist.push(u) });
    check("cleanUrl removes apiKey, oobCode, mode, lang and continueUrl and keeps other parameters and the hash", hist[0] === "/?ref=friend#play");
    const h2 = []; L.cleanUrl({ pathname: "/", search: "?oobCode=abc&mode=signIn", hash: "" }, { replaceState: (a, b, u) => h2.push(u) });
    check("cleanUrl leaves a bare path when nothing else is in the query", h2[0] === "/"); }

  // ---------- page wiring ----------
  check("index.html: 'Email me a sign-in link' button in the email form, plus the other-device email form", /<button class="btn ghost" id="eaLinkBtn" type="button">Email me a sign-in link<\/button>/.test(html) && /<form class="email-auth" id="linkEmailAsk"[^>]*hidden>/.test(html) && /id="linkEmailAskInput" type="email"/.test(html));
  check("index.html imports sendSignInLinkToEmail, isSignInWithEmailLink, signInWithEmailLink and loads email-link.js", /sendSignInLinkToEmail, isSignInWithEmailLink, signInWithEmailLink/.test(html) && /<script src="\/email-link\.js">/.test(html));
  check("index.html: send goes through ZabEmailLink.send with localStorage; on load an email link is completed (isLink -> finishEmailLink)", /ZabEmailLink\.send\(\{ auth, sdk: emailLinkSdk, storage: localStorage, email \}\)/.test(html) && /if \(window\.ZabEmailLink\.isLink\(\{ auth, sdk: emailLinkSdk, href: location\.href \}\)\) finishEmailLink\(""\);/.test(html));
  check("index.html: after a good sign-in the URL is cleaned; a dead link is cleaned and explained; the other-device prompt shows the form", /EL\.cleanUrl\(location, history\); \$\("linkEmailAsk"\)\.hidden = true;/.test(html) && /if \(r\.dead\) \{ EL\.cleanUrl/.test(html) && /r\.status === "need-email"\) \{ \$\("linkEmailAsk"\)\.hidden = false/.test(html));
  check("the signed-in view hides the other-device form too", /\$\("emailAuth"\)\.hidden = true;\s*\$\("linkEmailAsk"\)\.hidden = true;/.test(html));
  check("email-auth.js no longer says email sign-up 'isn't enabled yet'", !/enabled yet/.test(read("email-auth.js")) && !/enabled yet/.test(html));
  check("the email address is never put in the link URL by the page (the link's url is exactly the home page)", L.ACTION_URL === "https://www.zabbadat.com/");
  console.log(R.filter(Boolean).length + "/" + R.length + " passed"); if (R.includes(false)) process.exit(1);
})();
