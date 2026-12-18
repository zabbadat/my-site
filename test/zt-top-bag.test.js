// "Top ZAB" line: zabBoard mirror entry, line text, hide rules, draft rules shape.
const fs = require("fs"), path = require("path"), vm = require("vm"), ZT = require("../zab-balance.js"), ZC = require("../zab-currency.js");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8"), rules = fs.readFileSync(path.join(__dirname, "..", "firestore.rules"), "utf8");
let pass = 0, fail = 0; const check = (n, ok) => { ok ? pass++ : fail++; console.log((ok ? "PASS " : "FAIL ") + n); };
check("line text", ZT.topLine({ name: "Zab", total: 12 }) === "Bank of Zabba \u2013 Top ZAB: Zab \u00b7 12 ZAB" && ZT.topLine({ name: "Zab", total: 1 }) === "Bank of Zabba \u2013 Top ZAB: Zab \u00b7 1 ZAB" && ZT.topLine({ name: "Zab", total: 1500 }) === "Bank of Zabba \u2013 Top ZAB: Zab \u00b7 1,500 ZAB");
check("hidden when empty / zero / missing", ZT.topLine(null) === null && ZT.topLine({ name: "Zab", total: 0 }) === null && ZT.topLine({}) === null);
check("never an email (entry and line)", ZT.boardEntry("u1", "zab@example.com", 3).name === "Player" && !/@/.test(ZT.topLine({ name: "a@b.co", total: 3 })));
check("entry shape uid/name/total only", JSON.stringify(ZT.boardEntry("u1", "Zab", 7.9)) === '{"uid":"u1","name":"Zab","total":7.9}');
const fn = (name) => { const i = html.indexOf("function " + name + "("); const e = html.indexOf("\n", i); const l = html.slice(i, e); return /\}\s*$/.test(l) && l.split("{").length === l.split("}").length ? l : html.slice(i, html.indexOf("\n}", i) + 2); };
{ const el = { textContent: "x", hidden: false }; const ctx = { $: () => el, ZT, window: { ZabCurrency: ZC }, document: {} }; vm.createContext(ctx); vm.runInContext(fn("paintTopBag"), ctx);
  ctx.paintTopBag({ name: "Zab", total: 4 }); const shown = !el.hidden && /^Bank of Zabba \u2013 Top <span class="zab"><span class="za-gold">ZA<\/span>[\s\S]*?<svg[\s\S]*<\/svg><\/span>: Zab \u00b7 4 <span class="zab"><span class="za-gold">ZA<\/span>[\s\S]*?/.test(el.innerHTML) && /zab-ring/.test(el.innerHTML || "");
  ctx.paintTopBag(null); check("paintTopBag shows the line, hides on null (empty / no permission / error)", shown && el.hidden && el.innerHTML === ""); }
{ const calls = []; let mode = "fail"; const ctx = { ZT, publicName: (s) => String(s).split("@")[0], displayNameOf: (u) => u.displayName || u.email,
    boardPost: (b) => { calls.push(JSON.stringify(b)); if (mode === "fail") return Promise.reject(Object.assign(new Error("down"), { status: 503 }));
      if (mode === "taken" && b.name === "zab") return Promise.reject(Object.assign(new Error("taken"), { status: 409 })); return Promise.resolve({ ok: true }); } };
  vm.createContext(ctx); vm.runInContext("var ztMirrored = null, ztBoardName = null;\n" + fn("mirrorBoard"), ctx);
  ctx.mirrorBoard({ uid: "u1", email: "zab@x.com" }, 5);
  setTimeout(() => { mode = "taken"; calls.length = 0; ctx.mirrorBoard({ uid: "u1", email: "zab@x.com" }, 5); ctx.mirrorBoard({ uid: "u1", email: "zab@x.com" }, 5);
  setTimeout(() => { const first = calls.slice(); calls.length = 0; mode = "ok"; ctx.mirrorBoard({ uid: "u1", email: "zab@x.com" }, 6);
  setTimeout(() => {
    check("mirror: claims the leaderboard name through zab-board (taken -> '<name> 1234'), retries after a failure, no duplicate calls, then only refreshes the total",
      first[0] === '{"name":"zab"}' && /^\{"name":"zab \d{4}"\}$/.test(first[1]) && first.length === 2 && calls.length === 1 && calls[0] === "{}");
    check("wiring: mirror from the profile snapshot, top query only while signed in, unsubscribed on sign-out", /paintZab\(n\); mirrorBoard\(u, n\);/.test(html) && /ztTopOff = onSnapshot\(query\(collection\(db, "zabBoard"\), orderBy\("total", "desc"\), limit\(1\)\), \(snap\) => paintTopBag\(snap\.empty \? null : snap\.docs\[0\]\.data\(\)\), \(\) => paintTopBag\(null\)\)/.test(html) && /if \(ztTopOff\) \{ ztTopOff\(\); ztTopOff = null; \}\s*ztMirrored = null;\s*if \(!u \|\| !ZT\) \{\s*paintZab\(null\); paintTopBag\(null\); paintHolders\("signedout"\);/.test(html));
    check("homepage #ztTop note left with the removed ZAB section", !/id="ztTop"/.test(html) && !/id="ztBalance"/.test(html));
    const m = rules.slice(rules.indexOf("match /zabBoard/{uid}"));
    check("rules: zabBoard signed-in read only; writes server-only (zab-board / zab-earn / zab-send)", /allow read: if request\.auth != null;\s*allow write: if false;/.test(m));
    check("users/{uid} stays owner-only read", /match \/users\/\{uid\} \{[\s\S]*?allow read: if request\.auth != null && request\.auth\.uid == uid;/.test(rules));
    console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); }, 20); }, 20); }, 20);
}
