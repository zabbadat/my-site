// Server-side personal-record ZAB: zabPrBest/{uid}_{move} compared to a verified session, never to zab-pr.js / localStorage.
// Run: node test/pr-zab.test.js
const fsx = require("fs"), path = require("path");
const E = require("../zab-earn.js"), Z = require("../zab-balance.js"), PR = require("../zab-pr.js");
const R = []; const check = (n, ok) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}`); R.push(!!ok); };
const read = (f) => fsx.readFileSync(path.join(__dirname, "..", f), "utf8");
function fakeFs(T) {
  const db = {};
  return { db, ts: () => T, toMs: (v) => (typeof v === "number" ? v : null),
    tx: async (fn) => { const w = []; const t = { get: async (p) => (db[p.join("/")] ? JSON.parse(JSON.stringify(db[p.join("/")])) : null),
      set: (p, d) => w.push([p.join("/"), d, false]), update: (p, d) => w.push([p.join("/"), d, true]) };
      const out = await fn(t); w.forEach(([k, d, u]) => { db[k] = u ? Object.assign({}, db[k], d) : d; }); return out; } };
}
const NOW = Date.parse("2026-11-03T15:00:00Z"), SINCE = NOW - 3600000; // 10:00 America/New_York
const NEXT = Date.parse("2026-11-04T15:00:00Z"); // next Eastern day
const st = (p) => p.then((r) => ({ ok: true, r }), (e) => ({ ok: false, status: e.status, msg: e.message }));
const html = read("index.html"), rules = read("firestore.rules"), fn = read("netlify/functions/zab-earn.js");

(async () => {
  check("one cap constant, default 1 PR ZAB per movement per Eastern day", E.PR_ZAB_PER_MOVE_PER_DAY === 1);
  check("client rate is 1 ZAB; source 'pr' is NOT a client claim source (no body value path)", Z.zabFor("pr", 1) === 1 && Z.CLAIM_SOURCES.indexOf("pr") < 0 && Z.CLAIM_SOURCES.indexOf("challenge") >= 0);
  check("prCandidate: every payment movement; limbo / limboPr return null (no double pay with limboPr)",
    E.prCandidate("pushups", { reps: 20 }, "u") && E.prCandidate("pushups", { reps: 20 }, "u").move === "pushups" && E.prCandidate("pushups", { reps: 20 }, "u").value === 20
    && E.prCandidate("tut", { tutMs: 80000 }, "u").move === "tut" && E.prCandidate("tut", { tutMs: 80000 }, "u").value === 80000
    && E.prCandidate("plank", { ms: 65000, holdSec: 65 }, "u").move === "plank" && E.prCandidate("plank", { ms: 65000, holdSec: 65 }, "u").value === 65000
    && E.prCandidate("plankTut", { ms: 90000, holdSec: 90 }, "u").move === "plank"
    && E.prCandidate("walk", { steps: 3000 }, "u").move === "walk" && E.prCandidate("walk", { steps: 3000 }, "u").value === 3000
    && E.prCandidate("squats", { reps: 40 }, "u").move === "squats"
    && E.prCandidate("breath", { minutes: 5 }, "u").move === "breath" && E.prCandidate("breath", { minutes: 5 }, "u").value === 5
    && E.prCandidate("challenge", { category: "challenge", ms: 110000 }, "u").move === "challenge" && E.prCandidate("challenge", { category: "challenge", ms: 110000 }, "u").value === 110000
    && E.prCandidate("hold", { category: "challenge", ms: 110000, holds: 3 }, "u").move === "challenge"
    && E.prCandidate("tutBattle", { players: { u: { tutMs: 150000 } } }, "u").move === "tut" && E.prCandidate("tutBattle", { players: { u: { tutMs: 150000 } } }, "u").value === 150000
    && E.prCandidate("limbo", { ms: 60000 }, "u") === null
    && E.prCandidate("limboPr", { prBeat: true }, "u") === null);

  check("prCandidate never uses a client 'value' or localStorage field on the session",
    E.prCandidate("plank", { ms: 20000, holdSec: 20, value: 999999, best: 999999 }, "u").value === 20000
    && E.prCandidate("pushups", { reps: 5, value: 9999 }, "u").value === 5);

  // --- first record pays nothing, stores server best ---
  const f = fakeFs(NOW);
  f.db["planks/a1"] = { uid: "u1", holdSec: 65, ms: 65000, source: "camera", createdAt: NOW - 1000 };
  f.db["users/u1"] = { uid: "u1", zabBalance: 0, lastTxId: "" };
  let r = await st(E.claim(f, "u1", { source: "plank", id: "a1" }, NOW, SINCE));
  check("first-ever plank record: session ZAB may pay, PR ZAB is 0, zabPrBest written",
    r.ok && r.r.credited === 1 && r.r.pr && r.r.pr.first === true && r.r.pr.credited === 0 && r.r.pr.best === 65000
    && f.db["zabPrBest/u1_plank"].best === 65000 && f.db["users/u1"].zabBalance === 1);

  f.db["planks/a2"] = { uid: "u1", holdSec: 90, ms: 90000, source: "camera", createdAt: NOW - 500 };
  r = await st(E.claim(f, "u1", { source: "plank", id: "a2" }, NOW, SINCE));
  check("strictly longer plank pays 1 PR ZAB and raises zabPrBest",
    r.ok && r.r.credited === 1 && r.r.pr.credited === 1 && r.r.pr.beaten === true && r.r.pr.prior === 65000 && r.r.pr.best === 90000
    && f.db["zabPrBest/u1_plank"].best === 90000 && f.db["users/u1"].zabBalance === 3
    && f.db["users/u1/zabLedger/pr-plank-" + E.etDay(NOW)] && f.db["zabClaims/pr_u1_plank_" + E.etDay(NOW)].amount === 1
    && f.db["zabEarnDay/u1_" + E.etDay(NOW)]["pr_plank"] === 1);

  f.db["planks/a3"] = { uid: "u1", holdSec: 80, ms: 80000, source: "camera", createdAt: NOW - 200 };
  const bestBefore = f.db["zabPrBest/u1_plank"].best, balBefore = f.db["users/u1"].zabBalance;
  r = await st(E.claim(f, "u1", { source: "plank", id: "a3" }, NOW, SINCE));
  check("a worse (or equal) session pays no PR and does not lower zabPrBest",
    r.ok && r.r.pr.credited === 0 && r.r.pr.beaten === false && f.db["zabPrBest/u1_plank"].best === bestBefore
    && f.db["users/u1"].zabBalance === balBefore + 1); // session plank ZAB still pays

  // cap: same movement, second beat same Eastern day
  f.db["planks/a4"] = { uid: "u1", holdSec: 120, ms: 120000, source: "camera", createdAt: NOW - 100 };
  r = await st(E.claim(f, "u1", { source: "plank", id: "a4" }, NOW, SINCE));
  check("second beat of the same movement on the same Eastern day: best rises, PR ZAB capped at 1",
    r.ok && r.r.pr.credited === 0 && r.r.pr.capped === true && r.r.pr.best === 120000
    && f.db["zabPrBest/u1_plank"].best === 120000 && f.db["zabEarnDay/u1_" + E.etDay(NOW)]["pr_plank"] === 1);

  // different movement same day still pays
  f.db["pushups/p1"] = { uid: "u1", reps: 20, ms: 30000, createdAt: NOW - 1000 };
  r = await st(E.claim(f, "u1", { source: "pushups", id: "p1" }, NOW, SINCE));
  check("first push-ups record same day: no PR ZAB (first server best)",
    r.ok && r.r.pr.first === true && r.r.pr.credited === 0 && f.db["zabPrBest/u1_pushups"].best === 20);
  f.db["pushups/p2"] = { uid: "u1", reps: 30, ms: 40000, createdAt: NOW - 800 };
  r = await st(E.claim(f, "u1", { source: "pushups", id: "p2" }, NOW, SINCE));
  check("a different movement can still earn its 1 PR ZAB the same Eastern day",
    r.ok && r.r.pr.credited === 1 && f.db["zabEarnDay/u1_" + E.etDay(NOW)]["pr_pushups"] === 1
    && f.db["zabEarnDay/u1_" + E.etDay(NOW)]["pr_plank"] === 1);

  // next Eastern day
  f.db["planks/a5"] = { uid: "u1", holdSec: 150, ms: 150000, source: "camera", createdAt: NEXT - 1000 };
  r = await st(E.claim(f, "u1", { source: "plank", id: "a5" }, NEXT, SINCE));
  check("next Eastern day: another 1 PR ZAB when the hold beats the server best",
    r.ok && r.r.pr.credited === 1 && E.etDay(NEXT) !== E.etDay(NOW)
    && f.db["zabClaims/pr_u1_plank_" + E.etDay(NEXT)].amount === 1
    && f.db["zabPrBest/u1_plank"].best === 150000);

  // replay / idempotency
  const bal = f.db["users/u1"].zabBalance, best = f.db["zabPrBest/u1_plank"].best;
  r = await st(E.claim(f, "u1", { source: "plank", id: "a5" }, NEXT, SINCE));
  check("replay of the same session is 409 and does not pay PR again",
    !r.ok && r.status === 409 && f.db["users/u1"].zabBalance === bal && f.db["zabPrBest/u1_plank"].best === best);

  // signed out
  r = await st(E.claim(f, null, { source: "plank", id: "a5" }, NOW, SINCE));
  check("signed-out claim is 401 (no PR, no session ZAB)", !r.ok && r.status === 401);

  // invented client 'pr' source / body value
  r = await st(E.claim(f, "u1", { source: "pr", id: "plank_x", move: "plank", value: 999999 }, NOW, SINCE));
  check("a direct source=pr claim (client-invented value) is rejected: unknown source", !r.ok && r.status === 400);

  // session doc wins over a spoofed body value
  const g = fakeFs(NOW);
  g.db["planks/k1"] = { uid: "u2", holdSec: 70, ms: 70000, source: "camera", createdAt: NOW - 1000 };
  g.db["zabPrBest/u2_plank"] = { uid: "u2", move: "plank", best: 60000, units: "ms" };
  g.db["users/u2"] = { uid: "u2", zabBalance: 0 };
  r = await st(E.claim(g, "u2", { source: "plank", id: "k1", value: 999999, best: 999999 }, NOW, SINCE));
  check("request body value/best is ignored: PR uses the session's 70 s, not 999999",
    r.ok && r.r.pr.credited === 1 && r.r.pr.best === 70000 && g.db["zabPrBest/u2_plank"].best === 70000);

  // localStorage cannot decide a payout (module never imported into claim)
  const store = { m: {}, getItem(k) { return this.m[k]; }, setItem(k, v) { this.m[k] = String(v); } };
  PR.update(store, "plank", "u2", 999999);
  const earnSrc = read("zab-earn.js").replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");
  check("editing the device zab-pr.js store does not change zabPrBest or pay (store is not in the earn path)",
    PR.get(store, "plank", "u2") === 999999 && g.db["zabPrBest/u2_plank"].best === 70000
    && !/zab-pr|localStorage|getItem\(/.test(earnSrc));

  // concurrent-style: pre-existing day claim marker means no second pay, best still rises
  const h = fakeFs(NOW);
  h.db["planks/c1"] = { uid: "u3", holdSec: 100, ms: 100000, source: "camera", createdAt: NOW - 1000 };
  h.db["zabPrBest/u3_plank"] = { uid: "u3", move: "plank", best: 50000, units: "ms" };
  h.db["zabClaims/pr_u3_plank_" + E.etDay(NOW)] = { uid: "u3", source: "pr", amount: 1 };
  h.db["zabEarnDay/u3_" + E.etDay(NOW)] = { uid: "u3", day: E.etDay(NOW), pr_plank: 1 };
  h.db["users/u3"] = { uid: "u3", zabBalance: 5 };
  r = await st(E.claim(h, "u3", { source: "plank", id: "c1" }, NOW, SINCE));
  check("concurrent / already-paid marker: session may pay, PR does not double, server best still rises",
    r.ok && r.r.pr.credited === 0 && r.r.pr.capped === true && h.db["zabPrBest/u3_plank"].best === 100000
    && h.db["users/u3"].zabBalance === 6); // +1 session only

  // B1: PR claim marker is per user (pr_{uid}_{move}_{day}), so one user's PR does not block another's
  const two = fakeFs(NOW);
  const day = E.etDay(NOW);
  two.db["planks/ua1"] = { uid: "ua", holdSec: 60, ms: 60000, source: "camera", createdAt: NOW - 2000 };
  two.db["planks/ua2"] = { uid: "ua", holdSec: 80, ms: 80000, source: "camera", createdAt: NOW - 1000 };
  two.db["planks/ub1"] = { uid: "ub", holdSec: 60, ms: 60000, source: "camera", createdAt: NOW - 2000 };
  two.db["planks/ub2"] = { uid: "ub", holdSec: 90, ms: 90000, source: "camera", createdAt: NOW - 1000 };
  two.db["users/ua"] = { uid: "ua", zabBalance: 0 };
  two.db["users/ub"] = { uid: "ub", zabBalance: 0 };
  const ua1 = await st(E.claim(two, "ua", { source: "plank", id: "ua1" }, NOW, SINCE));
  const ub1 = await st(E.claim(two, "ub", { source: "plank", id: "ub1" }, NOW, SINCE));
  const ua2 = await st(E.claim(two, "ua", { source: "plank", id: "ua2" }, NOW, SINCE));
  const ub2 = await st(E.claim(two, "ub", { source: "plank", id: "ub2" }, NOW, SINCE));
  check("two users beat their own plank PR the same Eastern day: both paid 1",
    ua1.ok && ua1.r.pr.first && ua1.r.pr.credited === 0
    && ub1.ok && ub1.r.pr.first && ub1.r.pr.credited === 0
    && ua2.ok && ua2.r.pr.credited === 1 && ub2.ok && ub2.r.pr.credited === 1
    && two.db["zabClaims/pr_ua_plank_" + day].amount === 1
    && two.db["zabClaims/pr_ub_plank_" + day].amount === 1
    && !two.db["zabClaims/pr_plank_" + day]
    && two.db["users/ua"].zabBalance === 3 && two.db["users/ub"].zabBalance === 3);
  two.db["planks/ua3"] = { uid: "ua", holdSec: 100, ms: 100000, source: "camera", createdAt: NOW - 100 };
  const ua3 = await st(E.claim(two, "ua", { source: "plank", id: "ua3" }, NOW, SINCE));
  check("same user second beat same day: 0 capped",
    ua3.ok && ua3.r.pr.credited === 0 && ua3.r.pr.capped === true && two.db["zabPrBest/ua_plank"].best === 100000);
  two.db["planks/ua4"] = { uid: "ua", holdSec: 120, ms: 120000, source: "camera", createdAt: NEXT - 1000 };
  const ua4 = await st(E.claim(two, "ua", { source: "plank", id: "ua4" }, NEXT, SINCE));
  check("same user next day: another 1 PR ZAB",
    ua4.ok && ua4.r.pr.credited === 1 && two.db["zabClaims/pr_ua_plank_" + E.etDay(NEXT)].amount === 1
    && two.db["zabPrBest/ua_plank"].best === 120000);

  // other movements: first then beat
  async function firstThenBeat(move, source, id1, doc1, id2, doc2, col, expectBest) {
    const x = fakeFs(NOW);
    x.db[col + "/" + id1] = Object.assign({ uid: "um", createdAt: NOW - 1000 }, doc1);
    x.db[col + "/" + id2] = Object.assign({ uid: "um", createdAt: NOW - 500 }, doc2);
    x.db["users/um"] = { uid: "um", zabBalance: 0 };
    const a = await st(E.claim(x, "um", { source, id: id1 }, NOW, SINCE));
    const b = await st(E.claim(x, "um", { source, id: id2 }, NOW, SINCE));
    return a.ok && a.r.pr && a.r.pr.first && a.r.pr.credited === 0
      && b.ok && b.r.pr.credited === 1 && x.db["zabPrBest/um_" + move].best === expectBest;
  }
  check("walk: most steps, first free, beat pays 1", await firstThenBeat("walk", "walk", "w1", { ms: 1800000, steps: 3000 }, "w2", { ms: 1800000, steps: 4000 }, "walkSessions", 4000));
  check("squats: most reps, first free, beat pays 1", await firstThenBeat("squats", "squats", "s1", { reps: 20, ms: 30000, source: "camera" }, "s2", { reps: 30, ms: 40000, source: "camera" }, "squats", 30));
  check("tut: longest tutMs, first free, beat pays 1", await firstThenBeat("tut", "tut", "t1", { reps: 12, ms: 80000, tutMs: 80000 }, "t2", { reps: 12, ms: 100000, tutMs: 100000 }, "pushups", 100000));

  const br = fakeFs(NOW);
  br.db["users/ub"] = { uid: "ub", zabBalance: 0 };
  const breathBody = (id, minutes) => ({ source: "breath", id, minutes, rounds: Math.round(minutes * 18 / 5), ms: Math.round(minutes * 18 / 5) * 16000, mode: "solo" });
  r = await st(E.claim(br, "ub", breathBody("b1", 3), NOW, SINCE));
  const r2 = await st(E.claim(br, "ub", breathBody("b2", 6), NOW, SINCE));
  check("breath: first completed minutes set the server best (0 PR); a longer session pays 1",
    r.ok && r.r.pr.first && r.r.pr.credited === 0 && r.r.pr.best === 3
    && r2.ok && r2.r.pr.credited === 1 && br.db["zabPrBest/ub_breath"].best === 6);

  const ch = fakeFs(NOW);
  ch.db["pushups/ch1"] = { uid: "uc", reps: 0, ms: 90000, tutMs: 0, holds: 0, category: "challenge", createdAt: NOW - 1000 };
  ch.db["pushups/ch2"] = { uid: "uc", reps: 0, ms: 110000, tutMs: 0, holds: 2, category: "challenge", createdAt: NOW - 500 };
  ch.db["users/uc"] = { uid: "uc", zabBalance: 0 };
  r = await st(E.claim(ch, "uc", { source: "challenge", id: "ch1" }, NOW, SINCE));
  const c2 = await st(E.claim(ch, "uc", { source: "challenge", id: "ch2" }, NOW, SINCE));
  check("challenge: first hold is free, a longer hold pays 1 PR ZAB and no session ZAB",
    r.ok && r.r.credited === 0 && r.r.pr.first && r.r.pr.credited === 0
    && c2.ok && c2.r.credited === 0 && c2.r.pr.credited === 1 && ch.db["zabPrBest/uc_challenge"].best === 110000);

  // limboPr double-pay guard
  const L = fakeFs(NOW);
  L.db["zabLimboOpen/ul"] = { uid: "ul", id: "L1", startedAt: NOW - 61000 };
  L.db["zabLimboBest/ul"] = { uid: "ul", bestMs: 60000 };
  L.db["users/ul"] = { uid: "ul", zabBalance: 0 };
  r = await st(E.claim(L, "ul", { source: "limbo", id: "L1", ms: 60000 }, NOW, SINCE));
  // a full 60s set that does not beat 60s record: no limboPr, and no generic pr
  const paidSet = r.ok && r.r.credited === 1 && !r.r.pr && !r.r.bonus;
  // start a second set that... limbo paid sets are always 60s so they can't beat 60s. Use endLimbo + shorter prior.
  const L2 = fakeFs(NOW);
  L2.db["zabLimboOpen/ul"] = { uid: "ul", id: "L2", startedAt: NOW - 61000 };
  L2.db["zabLimboBest/ul"] = { uid: "ul", bestMs: 30000 };
  L2.db["users/ul"] = { uid: "ul", zabBalance: 0 };
  const lb = await st(E.claim(L2, "ul", { source: "limbo", id: "L2", ms: 60000 }, NOW, SINCE));
  check("limbo claim never attaches generic pr; a beaten server record still pays only the existing limboPr bonus (1 ZAB), not a second PR",
    paidSet && lb.ok && lb.r.credited === 1 && !lb.r.pr && lb.r.prBeat === true && lb.r.bonus && lb.r.bonus.credited === 1
    && L2.db["users/ul"].zabBalance === 2 && !L2.db["zabPrBest/ul_limbo"]
    && L2.db["zabLimboBest/ul"].bestMs === 60000);

  // page wiring
  check("page: speak + toast run only after awardZab sees r.pr.credited from the server",
    /if \(r && r\.pr && r\.pr\.credited >= 0\.1\) \{ speakPrHit\(\); showPrHitToast\(\); \}/.test(html)
    && /G\.plankSpeak\("New personal record hit, one ZAB earned"\)/.test(html)
    && !/interruptSpeak\("PR hit/.test(html)
    && !/G\.muted\(/.test(html)
    && /id="prHitToast"/.test(html)
    && /function speakPrHit\(/.test(html));
  const hideCss = html.slice(html.indexOf('id="todaysHideCss"'), html.indexOf("</style>", html.indexOf('id="todaysHideCss"')));
  check("PR claim marker is per user (pr_{uid}_{move}_{day})",
    /"pr_" \+ uid \+ "_" \+ pr\.move \+ "_" \+ today/.test(read("zab-earn.js"))
    && !/\["zabClaims", "pr_" \+ pr\.move \+ "_" \+ today\]/.test(read("zab-earn.js")));
  check("PR toast CSS lives outside the todaysHideCss block",
    !/#prHitToast/.test(hideCss) && /#prHitToast\s*\{/.test(html));
  check("fullscreen plank hoists #plankMsg and #plankStatus above the cam-fs overlay",
    /body:has\(#plankWrap\.cam-fs\) #plankMsg/.test(html)
    && /body:has\(#plankWrap\.cam-fs\) #plankStatus/.test(html)
    && /z-index:\s*10001/.test(html));
  const holdFn = html.slice(html.indexOf("function newPlankHold("), html.indexOf("async function startPlankCam("));
  check("New hold resets the top session strip clock along with the HUD",
    /\$\("plankHudClock"\)\.textContent = "0:00"/.test(holdFn)
    && /paintArcadeStrip\(\{ reps: "—", clock: "0:00", plankClock: "0:00", live: true \}\)/.test(holdFn));

  check("page: awardZab does not send a localStorage PR or body value; signed-out returns credited 0 with no cue",
    /awardZab = async \(source, sessionId, extra\) => \{/.test(html)
    && /if \(!ZT \|\| !auth\.currentUser \|\| !sessionId\) return \{ credited: 0 \};/.test(html)
    && !/awardZab\("pr"/.test(html)
    && !/claimEarn\([^)]*prGet|claimEarn\([^)]*prUpdate/.test(html)
    && !/setAwardHook/.test(html + read("zab-pr.js")));
  check("page: saveRemotePush sends category only for the two-minute challenge; challenge then hold awards run in sequence",
    /if \(record\.category === "challenge"\) payload\.category = "challenge";/.test(html)
    && /awardZab\("challenge", id\)/.test(html)
    && /return awardZab\("challenge", id\)\.catch\(\(\) => null\)\.then\(\(a\) => \{/.test(html)
    && !/Promise\.all\(\[prP, holdP\]\)/.test(html));
  check("earn-rates fine print names the PR ZAB rule after the Gyatt Squats line",
    /Gyatt Squats have no daily cap\. Beat your existing record on a signed-in set and you earn 1 ZAB, once per movement per Eastern day\. Your first record sets the mark and does not pay\./.test(html));

  // rules: zabPrBest is not client-writable (no match = default deny). pushups category is optional "challenge" only.
  const pushBlk = (rules.match(/match \/pushups\/\{id\} \{[\s\S]*?allow update, delete: if false;\s*\}/) || [])[0] || "";
  const limboBlk = (rules.match(/match \/limboBattles\/\{code\} \{[\s\S]*?(?=\n    match \/)/) || [])[0] || "";
  check("rules: no client match for zabPrBest (admin SDK only, like zabLimboBest)",
    !/match \/zabPrBest/.test(rules) && !/zabPrBest/.test(rules) && !/match \/zabLimboBest/.test(rules));
  check("rules: pushups may include optional category == 'challenge' only",
    /'createdAt','category'/.test(pushBlk) && /!\('category' in request\.resource\.data\) \|\| request\.resource\.data\.category == 'challenge'/.test(pushBlk));
  check("rules: limboBattles block is still present and this change does not mention it",
    /match \/limboBattles\/\{code\}/.test(rules) && !/limboBattles/.test(pushBlk) && limboBlk.includes("match /limboBattles/{code}"));
  check("function comment: PR is not a client source", /Personal-record ZAB is not a client source/.test(fn));

  const bad = R.filter((x) => !x).length;
  console.log(`\n${R.length - bad}/${R.length} passed`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
