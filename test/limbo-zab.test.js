// Gyatt limbo squat ZAB: 1 ZAB per full 60 s set. The SERVER issues the set start (id + server clock, zabLimboOpen/{uid}, admin only: no
// firestore.rules change); a claim must present that id, be unclaimed, belong to the same uid and arrive 60 s - 15 min of server time
// after the start. Once per set id, day cap 10, signed-out = no start, no claim. The cue says "One ZAB earned" only after a confirmed credit.
// QA forged cases (Dec 1): invented id, no start, too-early claim, other uid, replay, localStorage seed: all rejected.
const fs = require("fs"), path = require("path"), vm = require("vm");
const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const E = require("../zab-earn.js"), Z = require("../zab-balance.js"), L = require("../limbo-squat-session.js");
const html = read("index.html"), pg = read("limbo-page.js"), rules = read("firestore.rules").replace(/    \/\/ Gyatt Limbo Squat Battles rooms[\s\S]*?\n    }\n\n(?=    \/\/ Zabba Washer Battle rooms)/, "") /* limboBattles rooms (2026-12-02) are separate from the solo limbo earn */;
const R = []; const check = (n, ok, info) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}${!ok && info != null ? "  " + info : ""}`); R.push(!!ok); };
const mem = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; } }; };
check("server kind 'limbo' exists, day cap 10, no day-cap exemption", E.KINDS.limbo && E.KINDS.limbo.source === "limbo" && E.DAY_CAP.limbo === 10 && !E.NO_DAY_CAP.limbo);
check("client: limbo is a claim source, rate 1 ZAB per set, ledger label", Z.CLAIM_SOURCES.indexOf("limbo") >= 0 && Z.zabFor("limbo", 1) === 1 && Z.zabFor("limbo", 5) === 1 && Z.txLine({ source: "limbo", amount: 1, qty: 1, units: "sets" }).source === "Gyatt limbo squat");
check("hold length is 60 s (the payout threshold)", L.LIMBO.holdMs === 60000);
check("firestore.rules not needed: no limbos collection, server-only writes", !/limbos|limbo/i.test(rules));
check("host: awardLimbo -> awardZab('limbo', new set id, { ms, elapsed }); page claims only when signed in (H.user())", /awardLimbo: async \(id, extra\) => \{ const r = await awardZab\("limbo", id, extra\)/.test(html) && /startLimbo: async \(\) => \{ if \(!ZT \|\| !auth\.currentUser\) return null; const r = await zabPost\(\{ action: "limbo-start" \}\)/.test(html) && /!H\.user \|\| !H\.user\(\) \|\| !H\.awardLimbo/.test(pg) && /H\.awardLimbo\(id, \{ ms: Math\.round\(r\.underMs\) \}\)/.test(pg) && !/elapsed/.test(pg));
check("cue text: 'Gyatt limbo squat complete.' and, only when paid, 'Gyatt limbo squat complete. 1 ZAB earned.'", L.PROMPT.complete + "." === "Gyatt limbo squat complete." && L.PROMPT.earned + "." === "Gyatt limbo squat complete. 1 ZAB earned." && /speak\(c\.paid \? SAY\.earned : SAY\.complete\)/.test(pg) && /if \(c\.paid\) \{ msg\(P\.earned \+ "\."\)/.test(pg));
check("signed out: no award, note says to sign in", /Sign in to earn 1 ZAB per set\./.test(pg) && /Sign in to earn 1 <span class="zab"><span class="za-gold">ZA<\/span>[\s\S]*? per set\./.test(html) && !/no ZAB yet/.test(html));
check("claim only for a finished 60 s set (reason goal), never End set / left the frame", /var claim = done \? claimSet\(r\) : null/.test(pg) && /var done = r\.reason === "goal"/.test(pg));
(async () => {
  const T0 = 1_700_000_000_000, day = 86400000;
  function memFs(seed) { const db = Object.assign({}, seed || {}), key = (p) => p.join("/");
    return { db, ts: () => T0, toMs: (v) => (v == null ? null : Number(v)), tx(fn) { const t = { get: (p) => Promise.resolve(db[key(p)] || null), set: (p, d) => { db[key(p)] = d; }, update: (p, patch) => { db[key(p)] = Object.assign({}, db[key(p)] || {}, patch); } }; return Promise.resolve(fn(t)); } }; }
  const rej = (p) => p.then((r) => ({ status: 0, r }), (e) => e);
  const claim = (f, uid, id, ms, at) => E.claim(f, uid, { source: "limbo", id, ms }, at, T0 - 1000);
  let n = 0; const mkId = () => "srv" + (++n);
  // --- the start: server-made id + server time, signed in only ---
  check("start: signed out is refused (401); signed in gets a server-made id and the server start time", (await rej(E.startLimbo(memFs(), "", T0))).status === 401);
  const f = memFs(); const st = await E.startLimbo(f, "u1", T0, mkId);
  check("start returns { id, startedAt: server time } and stores it server-side (zabLimboOpen/u1), unclaimed", st.ok && st.id === "srv1" && st.startedAt === T0 && f.db["zabLimboOpen/u1"].id === "srv1" && f.db["zabLimboOpen/u1"].startedAt === T0 && !f.db["zabLimboOpen/u1"].claimed);
  check("the default id is random and valid (unguessable, [A-Za-z0-9_-])", /^[A-Za-z0-9_-]{16}$/.test((await E.startLimbo(memFs(), "u1", T0)).id));
  // --- forged cases (QA) ---
  check("FORGED invented client id with no start: rejected (403), nothing credited", (await rej(claim(memFs(), "u1", "forged1", 60000, T0 + 120000))).status === 403);
  check("FORGED invented id when a real start exists: rejected (403)", (await rej(claim(f, "u1", "forged2", 60000, T0 + 120000))).status === 403 && !f.db["zabClaims/limbo_limbos_forged2"]);
  check("FORGED 12 invented claims in a row: 0 ZAB credited", await (async () => { const g = memFs(); let c = 0; for (let i = 0; i < 12; i++) { const x = await rej(claim(g, "u1", "forged" + i, 60000, T0 + 120000)); if (x.r && x.r.credited) c += x.r.credited; } return c === 0 && !g.db["users/u1"]; })());
  check("FORGED too early: a real start claimed after 30 s of server time is refused (422)", (await rej(claim(f, "u1", "srv1", 60000, T0 + 30000))).status === 422 && !f.db["zabClaims/limbo_limbos_srv1"]);
  check("FORGED too early, client says 60 s but the server clock says 59.9 s: refused", (await rej(claim(f, "u1", "srv1", 60000, T0 + 59900))).status === 422);
  check("FORGED other uid: u2 presenting u1's real id is refused (403)", (await rej(claim(f, "u2", "srv1", 60000, T0 + 61000))).status === 403 && !f.db["users/u2"]);
  check("FORGED client time under the line below 60 s / or above 61 s: refused", (await rej(claim(f, "u1", "srv1", 59000, T0 + 61000))).status === 422 && (await rej(claim(f, "u1", "srv1", 61001, T0 + 90000))).status === 422);
  check("a claim for a start more than 15 minutes old is refused (410)", (await rej(claim(f, "u1", "srv1", 60000, T0 + 15 * 60000 + 1000))).status === 410);
  // --- the honest claim, then replay ---
  const ok = await claim(f, "u1", "srv1", 60100, T0 + 62000);
  check("honest claim 62 s after the server start credits exactly 1 ZAB (ledger, balance, claim marker, open doc consumed)", ok.credited === 1 && ok.balance === 1 && f.db["zabClaims/limbo_limbos_srv1"].amount === 1 && f.db["zabLimboOpen/u1"].claimed === true, JSON.stringify(ok));
  check("REPLAY of the same set id: refused (409), balance stays 1", (await rej(claim(f, "u1", "srv1", 60100, T0 + 70000))).status === 409 && f.db["users/u1"].zabBalance === 1);
  const st2 = await E.startLimbo(f, "u1", T0 + 100000, mkId);
  check("a new start replaces the old one: the old (even unclaimed) id can no longer be claimed", st2.id === "srv2" && (await rej(claim(f, "u1", "srv1", 60100, T0 + 170000))).status !== 0);
  const g3 = memFs(); await E.startLimbo(g3, "u1", T0, mkId); await E.startLimbo(g3, "u1", T0 + 5000, mkId);
  check("start, start again, claim the first id: refused (one open set per user)", (await rej(claim(g3, "u1", "srv3", 60100, T0 + 80000))).status === 403 && (await claim(g3, "u1", "srv4", 60100, T0 + 80000)).credited === 1);
  // --- daily cap: each ZAB needs its own real start + 60 s ---
  const h = memFs(); let total = 0, capped = 0, t = T0;
  for (let i = 0; i < 13; i++) { const s2 = await E.startLimbo(h, "u1", t, mkId); t += 61000; const x = await claim(h, "u1", s2.id, 60200, t); total += x.credited; if (x.capped) capped++; t += 1000; }
  check("daily cap: 13 honest sets in one Eastern day pay 10 ZAB, the rest are marked capped", total === 10 && capped === 3, JSON.stringify([total, capped]));
  // --- localStorage seed: stored claims never credit limbo ---
  const store = mem(); store.setItem("zdZabClaims", JSON.stringify([{ source: "limbo", id: "forgeA", ms: 60000 }, { source: "limbo", id: "forgeB", ms: 60000 }, { source: "squats", id: "keepme" }]));
  const posted = []; await Z.flushClaims(async (c) => { posted.push(c.source + ":" + c.id); return { credited: 0 }; }, store);
  check("localStorage seed: flushClaims posts NO limbo claim (and drops them); other sources still flush", posted.join() === "squats:keepme" && JSON.parse(store.getItem("zdZabClaims")).every((c) => c.source !== "limbo"), posted.join());
  const store2 = mem(); const p2 = []; await Z.claimEarn(async (c) => { p2.push(c); throw Object.assign(new Error("net"), { status: 503 }); }, store2, "limbo", "srvX", { ms: 60100 }).catch(() => {});
  check("a limbo claim is never queued in localStorage (even after a network error) and carries only source, id, ms", JSON.parse(store2.getItem("zdZabClaims") || "[]").length === 0 && JSON.stringify(Object.keys(p2[0]).sort()) === JSON.stringify(["id", "ms", "source"]));
  const s9 = memFs(); const seeded = await rej(E.claim(s9, "u1", { source: "limbo", id: "forgeA", ms: 60000 }, T0 + 120000, T0 - 1000));
  check("and even if a seeded claim reached the server it has no matching start: refused", seeded.status === 403);
  check("the server function routes { action: 'limbo-start' } to startLimbo (authenticated, same env as zab-earn)", /body\.action === "limbo-start"\) return json\(200, await E\.startLimbo\(wagerFs\(\), uid, Date\.now\(\)\)\)/.test(read("netlify/functions/zab-earn.js")) && /const uid = await uidFrom\(event\); if \(!uid\) return json\(401/.test(read("netlify/functions/zab-earn.js")));
  check("page: the start is requested during the countdown (before Go), signed in only", /st\.zabStart = H\.user && H\.user\(\) && H\.startLimbo \?/.test(pg) && pg.indexOf("st.zabStart = H.user") < pg.indexOf("st.countdown = GS && GS.makeNextSetCountdown") && pg.indexOf("st.countdown = GS && GS.makeNextSetCountdown") < pg.indexOf("st.set.start(now())"));
  check("client rate and label unchanged: 1 ZAB per set", Z.zabFor("limbo", 1) === 1);
  // --- the page flow with stubs ---
  async function flow(user, startId, award) {
    const spoken = [], els = {}; const el = (id) => (els[id] = els[id] || { textContent: "", hidden: false, disabled: false, addEventListener() {}, getContext: () => null, style: {} });
    ["lbHoldBtn", "lbMsg", "lbStatus", "lbTime", "lbTimeToday", "lbSetsToday"].forEach(el);
    const H = { user: () => user, awardLimbo: award, zabNote: (r) => " +" + r.credited + " ZAB.", zabRing() {}, camFs() {}, sessionTouch() {}, stopCamTracks() {} };
    const ctx = { window: null, document: { getElementById: (id) => els[id] || null, addEventListener() {} }, performance: { now: () => 0 }, requestAnimationFrame() {}, setTimeout, localStorage: mem(), navigator: {}, console };
    ctx.window = ctx; ctx.ZabbadatLimbo = L; ctx.ZabSquatHost = H;
    ctx.ZabbadatGetSet = { plankSpeak: (t) => spoken.push(t), sayAndWait: (t) => { spoken.push(t); return Promise.resolve(true); }, interruptSpeak() {} };
    const i = pg.lastIndexOf("})();"); vm.runInNewContext(pg.slice(0, i) + "\n  window.__t = { endSet: endSet, st: st };\n" + pg.slice(i), ctx);
    ctx.__t.st.running = true; ctx.__t.st.zabStart = Promise.resolve(startId);
    ctx.__t.endSet({ reason: "goal", why: "done", underMs: 60100, ms: 72000, pulses: 3 });
    await new Promise((x) => setTimeout(x, 20));
    return { spoken, msg: els.lbMsg.textContent, status: els.lbStatus.textContent };
  }
  const calls = [];
  const paid = await flow({ uid: "u" }, "srvA", async (id, extra) => { calls.push([id, extra]); return { credited: 1, balance: 3 }; });
  check("page: signed in, server id, credited -> 'Done.' then 'Gyatt limbo squat complete. 1 ZAB earned.'; claims the SERVER id with ms only", JSON.stringify(paid.spoken) === JSON.stringify(["Done.", "Gyatt limbo squat complete. 1 ZAB earned."]) && paid.msg === "Gyatt limbo squat complete. 1 ZAB earned." && /\+1 ZAB\./.test(paid.status) && JSON.stringify(calls) === JSON.stringify([["srvA", { ms: 60100 }]]), JSON.stringify([paid, calls]));
  const none = await flow({ uid: "u" }, "srvA", async () => ({ credited: 0, capped: true }));
  check("page: capped / credited 0 -> 'complete' only", JSON.stringify(none.spoken) === JSON.stringify(["Done.", "Gyatt limbo squat complete."]) && !/ZAB earned/.test(none.msg), JSON.stringify(none));
  const err = await flow({ uid: "u" }, "srvA", async () => { throw new Error("x"); });
  check("page: claim refused / error -> 'complete' only", JSON.stringify(err.spoken) === JSON.stringify(["Done.", "Gyatt limbo squat complete."]), JSON.stringify(err));
  let called = 0; const noStart = await flow({ uid: "u" }, null, async () => { called++; return { credited: 1 }; });
  check("page: signed in but the server start failed (no id) -> no claim, 'complete' only", called === 0 && JSON.stringify(noStart.spoken) === JSON.stringify(["Done.", "Gyatt limbo squat complete."]) && !/ZAB earned/.test(noStart.msg), JSON.stringify(noStart));
  const out = await flow(null, null, async () => { called++; return { credited: 1 }; });
  check("page: signed out -> no start, no claim, 'complete' only, sign-in note", called === 0 && JSON.stringify(out.spoken) === JSON.stringify(["Done.", "Gyatt limbo squat complete."]) && /Sign in to earn 1 ZAB per set\./.test(out.status), JSON.stringify(out));
  const f9 = R.filter((x) => !x).length; console.log(`${R.length - f9} passed, ${f9} failed`); process.exit(f9 ? 1 : 0);
})();
