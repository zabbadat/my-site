// Gyatt limbo squat count-up HUD, old-record voice, server-kept record and the +1 ZAB beat-your-record bonus (Dec 2).
// Bonus is server-paid (zab-earn.js limboPr) from zabLimboBest/{uid} (admin SDK only, no firestore.rules / env / Firebase change).
const fs = require("fs"), path = require("path");
const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const E = require("../zab-earn.js"), Z = require("../zab-balance.js"), PR = require("../zab-pr.js"), L = require("../limbo-squat-session.js");
const html = read("index.html"), pg = read("limbo-page.js"), rules = read("firestore.rules").replace(/    \/\/ Gyatt Limbo Squat Battles rooms[\s\S]*?\n    }\n\n(?=    \/\/ Zabba Washer Battle rooms)/, "") /* the limboBattles room rules (2026-12-02) are not part of the solo limbo earning */, fn = read("netlify/functions/zab-earn.js");
const R = []; const check = (n, ok, info) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}${!ok && info != null ? "  " + info : ""}`); R.push(!!ok); };
const mem = () => { const m = {}; return { m, getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; } }; };
(async () => {
  const T0 = 1_700_000_000_000;
  function memFs(seed) { const db = Object.assign({}, seed || {}), key = (p) => p.join("/");
    return { db, ts: () => T0, toMs: (v) => (v == null ? null : Number(v)), tx(f) { const t = { get: (p) => Promise.resolve(db[key(p)] || null), set: (p, d) => { db[key(p)] = d; }, update: (p, patch) => { db[key(p)] = Object.assign({}, db[key(p)] || {}, patch); } }; return Promise.resolve(f(t)); } }; }
  const rej = (p) => p.then((r) => ({ status: 0, r }), (e) => e);
  let n = 0; const mkId = () => "srv" + (++n);
  const claim = (f, uid, id, ms, at, source) => E.claim(f, uid, { source: source || "limbo", id, ms }, at, T0 - 1000);

  // ---- server record + bonus ----
  check("kinds: limboPr exists (col limbos), own day cap 10; limbo day cap still 10; no rules change", E.KINDS.limboPr && E.KINDS.limboPr.source === "limboPr" && E.DAY_CAP.limboPr === 10 && E.DAY_CAP.limbo === 10 && !/limbo/i.test(rules));
  check("client: limboPr rate 1 ZAB, never queued in localStorage", Z.zabFor("limboPr", 1) === 1 && Z.CLAIM_SOURCES.indexOf("limboPr") >= 0);
  const f = memFs();
  let s = await E.startLimbo(f, "u1", T0, mkId);
  check("start reports no server record yet (bestMs 0)", s.bestMs === 0);
  let c = await claim(f, "u1", s.id, 60000, T0 + 62000);
  check("first paid set with NO earlier record: 1 ZAB, no bonus (nothing to beat), record 1:00 kept server-side", c.credited === 1 && !c.prBeat && !c.bonus && f.db["zabLimboBest/u1"].bestMs === 60000, JSON.stringify(c));
  s = await E.startLimbo(f, "u1", T0 + 100000, mkId);
  c = await claim(f, "u1", s.id, 60000, T0 + 170000);
  check("record already 1:00: a paid set cannot beat it (sets are 60 s), so no second bonus", s.bestMs === 60000 && c.credited === 1 && !c.bonus);

  const g = memFs();
  s = await E.startLimbo(g, "u2", T0, mkId);
  let e = await E.endLimbo(g, "u2", { id: s.id, ms: 59000 }, T0 + 30000);
  check("ended attempt: time capped by the server clock (claimed 59 s after 30 s -> 32 s kept), no ZAB", e.ok && e.recorded === 32000 && e.bestMs === 32000 && !g.db["users/u2"]);
  check("an ended set can no longer be claimed (409)", (await rej(claim(g, "u2", s.id, 60000, T0 + 65000))).status === 409);
  check("endLimbo: signed out 401, invented id 403, other user 403, repeat 409",
    (await rej(E.endLimbo(g, "", { id: s.id, ms: 1000 }, T0 + 31000))).status === 401 &&
    (await rej(E.endLimbo(g, "u2", { id: "made-up", ms: 1000 }, T0 + 31000))).status === 403 &&
    (await rej(E.endLimbo(g, "u9", { id: s.id, ms: 1000 }, T0 + 31000))).status === 403 &&
    (await rej(E.endLimbo(g, "u2", { id: s.id, ms: 1000 }, T0 + 31000))).status === 409);
  s = await E.startLimbo(g, "u2", T0 + 40000, mkId);
  check("start reports the server record (32 s) so the page can say it next time", s.bestMs === 32000);
  c = await claim(g, "u2", s.id, 60000, T0 + 102000);
  check("paid set beats the 32 s record: 1 ZAB + 1 ZAB bonus, record now 1:00", c.credited === 1 && c.prBeat && c.bonus && c.bonus.credited === 1 && c.bonus.balance === 2 && g.db["zabLimboBest/u2"].bestMs === 60000, JSON.stringify(c));
  check("bonus has its own ledger entry and claim marker (limboPr)", Object.keys(g.db).some((k) => /^users\/u2\/zabLedger\/limboPr-/.test(k)) && !!g.db["zabClaims/limboPr_limbos_" + s.id]);
  check("bonus replay refused (409)", (await rej(claim(g, "u2", s.id, 0, T0 + 103000, "limboPr"))).status === 409);

  // forged bonus claims
  const h = memFs();
  s = await E.startLimbo(h, "u3", T0, mkId);
  check("direct limboPr for an unpaid set: refused (403)", (await rej(claim(h, "u3", s.id, 0, T0 + 70000, "limboPr"))).status === 403);
  check("direct limboPr with an invented id: refused (403)", (await rej(claim(h, "u3", "invented1", 0, T0 + 70000, "limboPr"))).status === 403);
  await claim(h, "u3", s.id, 60000, T0 + 70000);
  check("direct limboPr for a paid set that did NOT beat a record: refused (422)", (await rej(claim(h, "u3", s.id, 0, T0 + 71000, "limboPr"))).status === 422);

  // cap interaction: limbo day cap reached -> standard pays 0 -> no bonus, record still rises
  const day = E.capDay("limbo", T0 + 70000);
  const k = memFs({ ["zabEarnDay/u4_" + day]: { uid: "u4", day, limbo: 10 }, "zabLimboBest/u4": { uid: "u4", bestMs: 20000 } });
  s = await E.startLimbo(k, "u4", T0, mkId);
  c = await claim(k, "u4", s.id, 60000, T0 + 70000);
  check("limbo day cap (10) reached: set pays 0, so no bonus even though the record was beaten; record still updates", c.credited === 0 && !c.bonus && !c.prBeat && k.db["zabLimboBest/u4"].bestMs === 60000, JSON.stringify(c));
  check("function routes action limbo-end to endLimbo", /body\.action === "limbo-end"\) return json\(200, await E\.endLimbo\(wagerFs\(\), uid, body, Date\.now\(\)\)\)/.test(fn));

  // ---- device record (zab-pr.js) ----
  const st = mem();
  check("PR keys per movement and uid; limbo keeps zabLimboBestMs.<uid>", PR.key("limbo", "u1") === "zabLimboBestMs.u1" && PR.key("plank", "u1") === "zabPlankBestMs.u1" && PR.key("limbo", "") === "" && PR.key("nope", "u1") === "");
  let u = PR.update(st, "limbo", "u1", 47000);
  check("first record: stored, not 'beaten'", u.best === 47000 && !u.beaten && u.first && st.m["zabLimboBestMs.u1"] === "47000");
  u = PR.update(st, "limbo", "u1", 30000);
  check("a lower time never lowers the record", u.best === 47000 && !u.beaten && st.m["zabLimboBestMs.u1"] === "47000");
  u = PR.update(st, "limbo", "u1", 60000);
  check("a higher time raises it at once and reports beaten", u.best === 60000 && u.beaten && u.prev === 47000);
  check("signed out (no uid): nothing stored", !PR.update(st, "limbo", "", 9000).best && Object.keys(st.m).length === 1);
  check("spoken record lines: 47 s, singular 1 s, 1 minute, 1 minute 20 seconds; none for 0",
    PR.recordLine(47000) === "Your record is 47 seconds." && PR.recordLine(1000) === "Your record is 1 second." && PR.recordLine(60000) === "Your record is 1 minute." && PR.recordLine(80000) === "Your record is 1 minute 20 seconds." && PR.recordLine(0) === "" && PR.NO_RECORD_LINE === "No record yet. Set one.");

  // ---- page ----
  check("HUD: count-up from 0:00 with label 'Time held' (no 'To go'), Done still at 60 s", /lbHudGoal"\)\.textContent = t;/.test(pg) && /HUD_COUNTING = "Time held"/.test(pg) && !/To go/.test(pg) && !/To go/.test(html.slice(html.indexOf('id="lbHud"'), html.indexOf('id="lbHud"') + 800)) && L.LIMBO.holdMs === 60000);
  check("old record spoken before the countdown (signed in with a record only), never over One, two, three, Go",
    pg.indexOf("PR.recordLine(bestMs())") > 0 && pg.indexOf("PR.recordLine(bestMs())") < pg.indexOf("makeNextSetCountdown({ line: SAY.start })") && /function bestMs\(\) \{ var u = uid\(\); return u && PR \?/.test(pg));
  check("PR updates at once on every set end (signed in); unpaid attempts reported to the server record", /keepBest\(r\.underMs\); \/\/ PR updates at once/.test(pg) && /H\.endLimbo\(id, Math\.round\(r\.underMs\)\)/.test(pg));
  check("bonus cue only when the server paid it: 'New record. Plus one ZAB.' and ' New record: +1 ZAB bonus.'", /bonus: !!\(res && res\.credited > 0 && res\.bonus && res\.bonus\.credited > 0\)/.test(pg) && /record: "New record\. Plus one ZAB" \}/.test(read("limbo-squat-session.js")) && /RECORD_NOTE = " New record: \+1 ZAB bonus\."/.test(pg));
  check("index loads zab-pr.js; host has endLimbo and syncs the server record", /<script src="\/zab-pr\.js"><\/script>/.test(html) && /endLimbo: async \(id, ms\) =>/.test(html) && /prSync\("limbo", r\.bestMs\)/.test(html));
  const bad = R.filter((x) => !x).length; console.log(`\n${R.length - bad}/${R.length} passed`); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
