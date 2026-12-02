// Gyatt limbo squat ZAB: 1 ZAB per full 60 s set, server-checked (zab-earn.js, body-only claim like breath: no new collection,
// no firestore.rules change), once per set id, day cap 10, signed-out = no award. Cue text only when the award was made.
const fs = require("fs"), path = require("path"), vm = require("vm");
const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const E = require("../zab-earn.js"), Z = require("../zab-balance.js"), L = require("../limbo-squat-session.js");
const html = read("index.html"), pg = read("limbo-page.js"), rules = read("firestore.rules");
const R = []; const check = (n, ok, info) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}${!ok && info != null ? "  " + info : ""}`); R.push(!!ok); };
const mem = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; } }; };
check("server kind 'limbo' exists, day cap 10, no day-cap exemption", E.KINDS.limbo && E.KINDS.limbo.source === "limbo" && E.DAY_CAP.limbo === 10 && !E.NO_DAY_CAP.limbo);
check("client: limbo is a claim source, rate 1 ZAB per set, ledger label", Z.CLAIM_SOURCES.indexOf("limbo") >= 0 && Z.zabFor("limbo", 1) === 1 && Z.zabFor("limbo", 5) === 1 && Z.txLine({ source: "limbo", amount: 1, qty: 1, units: "sets" }).source === "Gyatt limbo squat");
check("hold length is 60 s (the payout threshold)", L.LIMBO.holdMs === 60000);
check("firestore.rules not needed: no limbos collection, server-only writes", !/limbos|limbo/i.test(rules));
check("host: awardLimbo -> awardZab('limbo', new set id, { ms, elapsed }); page claims only when signed in (H.user())", /awardLimbo: \(extra\) => awardZab\("limbo"/.test(html) && /!H\.user \|\| !H\.user\(\) \|\| !H\.awardLimbo/.test(pg) && /H\.awardLimbo\(\{ ms: Math\.round\(r\.underMs\), elapsed: Math\.round\(r\.ms\) \}\)/.test(pg));
check("cue text: 'Gyatt limbo squat set complete.' and, only when paid, 'Gyatt limbo squat set complete. One ZAB earned.'", L.PROMPT.complete + "." === "Gyatt limbo squat set complete." && L.PROMPT.earned + "." === "Gyatt limbo squat set complete. One ZAB earned." && /speak\(c\.paid \? SAY\.earned : SAY\.complete\)/.test(pg) && /if \(c\.paid\) \{ msg\(P\.earned \+ "\."\)/.test(pg));
check("signed out: no award, note says to sign in", /Sign in to earn 1 ZAB per set\./.test(pg) && /Sign in to earn 1 ZAB per set\./.test(html) && !/no ZAB yet/.test(html));
check("claim only for a finished 60 s set (reason goal), never End set / left the frame", /var claim = done \? claimSet\(r\) : null/.test(pg) && /var done = r\.reason === "goal"/.test(pg));
(async () => {
  const now = 1_700_000_000_000;
  function memFs(seed) { const db = Object.assign({}, seed || {}), key = (p) => p.join("/");
    return { db, ts: () => now, toMs: (v) => (v == null ? null : Number(v)), tx(fn) { const t = { get: (p) => Promise.resolve(db[key(p)] || null), set: (p, d) => { db[key(p)] = d; }, update: (p, patch) => { db[key(p)] = Object.assign({}, db[key(p)] || {}, patch); } }; return Promise.resolve(fn(t)); } }; }
  const rej = (p) => p.then(() => ({ status: 0 }), (e) => e);
  const f = memFs(), body = { source: "limbo", id: "set1", ms: 60120, elapsed: 75000 };
  const r = await E.claim(f, "u1", body, now, now - 1000);
  check("a full 60 s set credits exactly 1 ZAB (ledger + balance + claim marker)", r.credited === 1 && r.balance === 1 && !!f.db["zabClaims/limbo_limbos_set1"] && f.db["zabClaims/limbo_limbos_set1"].amount === 1, JSON.stringify(r));
  check("same set id again is rejected (409): idempotent per set", (await rej(E.claim(f, "u1", body, now, now - 1000))).status === 409);
  check("under 60 s under the line cannot earn", (await rej(E.claim(memFs(), "u1", { source: "limbo", id: "a1", ms: 59000, elapsed: 80000 }, now, now - 1000))).status === 422);
  check("a made-up huge time under the line cannot earn", (await rej(E.claim(memFs(), "u1", { source: "limbo", id: "a2", ms: 600000, elapsed: 700000 }, now, now - 1000))).status === 422);
  check("wall-clock time shorter than the time under the line cannot earn", (await rej(E.claim(memFs(), "u1", { source: "limbo", id: "a3", ms: 60100, elapsed: 20000 }, now, now - 1000))).status === 422);
  check("missing numbers / bad id rejected", (await rej(E.claim(memFs(), "u1", { source: "limbo", id: "a4" }, now, now - 1000))).status === 422 && (await rej(E.claim(memFs(), "u1", { source: "limbo", id: "bad id!", ms: 60100, elapsed: 70000 }, now, now - 1000))).status === 400);
  check("signed out (no uid) is refused", (await rej(E.claim(memFs(), "", body, now, now - 1000))).status === 401);
  const f2 = memFs(); let total = 0, capped = false;
  for (let i = 0; i < 14; i++) { const x = await E.claim(f2, "u1", { source: "limbo", id: "s" + i, ms: 60100, elapsed: 70000 }, now, now - 1000); total += x.credited; if (x.capped) capped = true; }
  check("daily cap: 14 sets in one Eastern day pay 10 ZAB, the rest are marked capped", total === 10 && capped, total);
  const f3 = memFs(); await E.claim(f3, "u1", { source: "limbo", id: "x", ms: 60100, elapsed: 70000 }, now, now - 1000);
  check("each user has their own balance and day cap (set ids are global, a repeated id is refused for anyone)", (await rej(E.claim(f3, "u2", { source: "limbo", id: "x", ms: 60100, elapsed: 70000 }, now, now - 1000))).status === 409 && (await E.claim(f3, "u2", { source: "limbo", id: "y", ms: 60100, elapsed: 70000 }, now, now - 1000)).credited === 1);
  const posted = []; await Z.claimEarn(async (c) => { posted.push(c); return { credited: 1, balance: 1 }; }, mem(), "limbo", "setA", { ms: 60100, elapsed: 70000 });
  check("claimEarn posts source, id, ms and elapsed", posted.length === 1 && posted[0].source === "limbo" && posted[0].id === "setA" && posted[0].ms === 60100 && posted[0].elapsed === 70000, JSON.stringify(posted));
  // the page flow with stubs: paid -> 'earned' cue; credited 0 / error -> 'complete'; signed out -> 'complete' + sign-in note
  async function flow(user, award) {
    const spoken = [], els = {}; const el = (id) => (els[id] = els[id] || { textContent: "", hidden: false, disabled: false, addEventListener() {}, getContext: () => null, style: {} });
    ["lbHoldBtn", "lbMsg", "lbStatus", "lbTime", "lbTimeToday", "lbSetsToday"].forEach(el);
    const H = { user: () => user, awardLimbo: award, zabNote: (r) => " +" + r.credited + " ZAB.", zabRing() {}, camFs() {}, sessionTouch() {}, stopCamTracks() {} };
    const ctx = { window: null, document: { getElementById: (id) => els[id] || null, addEventListener() {} }, performance: { now: () => 0 }, requestAnimationFrame() {}, setTimeout, localStorage: mem(), navigator: {}, console };
    ctx.window = ctx; ctx.ZabbadatLimbo = L; ctx.ZabSquatHost = H;
    ctx.ZabbadatGetSet = { plankSpeak: (t) => spoken.push(t), sayAndWait: (t) => { spoken.push(t); return Promise.resolve(true); }, interruptSpeak() {} };
    const i = pg.lastIndexOf("})();"); vm.runInNewContext(pg.slice(0, i) + "\n  window.__t = { endSet: endSet, st: st };\n" + pg.slice(i), ctx);
    ctx.__t.st.running = true; ctx.__t.endSet({ reason: "goal", why: "done", underMs: 60100, ms: 72000, pulses: 3 });
    await new Promise((x) => setTimeout(x, 20));
    return { spoken, msg: els.lbMsg.textContent, status: els.lbStatus.textContent };
  }
  const paid = await flow({ uid: "u" }, async () => ({ credited: 1, balance: 3 }));
  check("page: signed in + credited -> 'Done.' then 'Gyatt limbo squat set complete. One ZAB earned.', +1 ZAB shown", JSON.stringify(paid.spoken) === JSON.stringify(["Done.", "Gyatt limbo squat set complete. One ZAB earned."]) && paid.msg === "Gyatt limbo squat set complete. One ZAB earned." && /\+1 ZAB\./.test(paid.status), JSON.stringify(paid));
  const none = await flow({ uid: "u" }, async () => ({ credited: 0, capped: true }));
  check("page: signed in but capped/credited 0 -> 'complete' only (no 'One ZAB earned')", JSON.stringify(none.spoken) === JSON.stringify(["Done.", "Gyatt limbo squat set complete."]) && !/ZAB earned/.test(none.msg), JSON.stringify(none));
  const err = await flow({ uid: "u" }, async () => { throw new Error("x"); });
  check("page: award error -> 'complete' only", JSON.stringify(err.spoken) === JSON.stringify(["Done.", "Gyatt limbo squat set complete."]), JSON.stringify(err));
  let called = 0; const out = await flow(null, async () => { called++; return { credited: 1 }; });
  check("page: signed out -> no award call, 'complete' only, sign-in note", called === 0 && JSON.stringify(out.spoken) === JSON.stringify(["Done.", "Gyatt limbo squat set complete."]) && /Sign in to earn 1 ZAB per set\./.test(out.status), JSON.stringify(out));
  const f9 = R.filter((x) => !x).length; console.log(`${R.length - f9} passed, ${f9} failed`); process.exit(f9 ? 1 : 0);
})();
