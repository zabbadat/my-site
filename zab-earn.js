/* Server-verified ZAB earning (netlify/functions/zab-earn.js, admin SDK). Clients can no longer credit themselves
 * (firestore.rules deny client zabLedger creates and balance raises). A player asks for ZAB for ONE recorded session
 * they own; the server reads that session doc, works out the amount from the stored numbers (zab-balance.js rates),
 * applies the caps below, and in ONE transaction: writes the ledger entry, raises users/{uid}.zabBalance, keeps the
 * zabBoard total equal, adds to today's per-source total and writes the claim marker zabClaims/{source}_{col}_{id}.
 * A second claim for the same session and source fails (409), so repeats cannot double-credit.
 *
 * Sources -> session docs (all must be owned by the caller):
 *   pushups  pushups/{id}      reps            1 rep = 0.1 ZAB
 *   tut      pushups/{id}      tutMs (One long set only, written by the page)  60 s = 1 ZAB
 *   hold     pushups/{id}      holds (30-second top holds in that set)          0.5 ZAB each
 *   plank    planks/{id}       holdSec         60 s = 1 ZAB once per set (no extra for time past 60 s)
 *   plankTut planks/{id}       holdSec >= 80   1 ZAB once per set, stacks on the 60 s plank pay
 *   walk     walkSessions/{id} ms              10 min = 1 ZAB
 *   washers  games/{id}        verified 21     1 ZAB per game won
 *   tutBattle tutBattles/{code}  players[uid].tutMs of a finished TUT Battle (credited as source "tut")
 *   squats   squats/{id}       reps (Gyatt Squats, front camera)   10 reps = 1 ZAB per set (whole tens; NO daily cap)
 *   steps10k dailySteps/{uid}_{YYYY-MM-DD}  steps >= 10,000 on that Eastern day   4 ZAB once per person per day
 *   limbo    (server-issued set start)     Gyatt limbo squat: a full 60 s under the line = 1 ZAB per set (day cap 10)
 *             The page asks the server for a set start when the set begins (startLimbo: authenticated; the server makes the id
 *             and stores { id, startedAt: server time } in zabLimboOpen/{uid}, admin SDK only, so no rules change; one open set per
 *             user, a new start replaces the old). The claim must present that id (so it is this uid's current set), it must be
 *             unclaimed, and arrive 60 s to 15 min of SERVER time after the start. Once per set id (marker zabClaims/limbo_limbos_{id}
 *             plus the open doc is consumed). Client-chosen ids, claims with no start, early claims and other users' ids are refused.
 *   limboPr  (same server-issued set)      beat-your-record bonus: 1 ZAB on top of a PAID limbo set when that set beats the
 *             record the SERVER keeps in zabLimboBest/{uid} (admin SDK only, no rules change). The record is raised by paid sets
 *             (60 s) and by ended attempts reported through endLimbo (time capped by the server clock since the start, max 60 s).
 *             No earlier record = nothing to beat = no bonus. Paid automatically right after the limbo claim; a direct limboPr
 *             claim only works for this user's open set that the limbo claim flagged prBeat, once (marker zabClaims/limboPr_limbos_{id}).
 *             Because a paid set is always 60 s and the record never goes down, this can pay at most once per player.
 *   breath   (no client session doc)        completed minutes  2–4 min = 1 ZAB, 5+ min = 3 ZAB
 *             Claimed from the request body (minutes/rounds/ms) so it works under current Firestore rules
 *             without a breaths collection or a rules publish.
 *   challenge pushups/{id} with category=="challenge"  two-minute challenge hold (no session ZAB; used for PR only)
 *
 * Personal-record ZAB (source "pr" on the ledger, never a client-posted value):
 *   After a verified session claim, the server compares that session's measured value to zabPrBest/{uid}_{move}
 *   (admin SDK only, same pattern as zabLimboBest/{uid}). First server-side best writes the record and pays 0.
 *   A strictly greater value pays 1 ZAB, capped at PR_ZAB_PER_MOVE_PER_DAY (default 1) per movement per Eastern day.
 *   The localStorage zab-pr.js store is never read. Limbo is excluded here so it cannot double-pay with limboPr
 *   (limbo still uses zabLimboBest + the existing limboPr bonus only).
 * RESIDUAL RISK: those session docs are still written by the player's own browser. firestore.rules only bound them
 * (ranges, server time) and plausible() below adds sanity limits, so a determined player can still post invented
 * sessions within those limits. The caps (per claim, per source per UTC day) bound how much that is worth.
 * Node only. */
"use strict";
const ZC = require("./zab-currency.js");
const ZB = require("./zab-balance.js");

// ---- OWNER DECISION: caps (ZAB). Per claim and per source per America/New_York day (resets at Eastern midnight, see capDay). ----
const CLAIM_CAP = 500;
const DAY_CAP = { pushups: 50, tut: 30, hold: 10, plank: 30, plankTut: 30, walk: 24, washers: 20, steps10k: 4, breath: 15, limbo: 10, limboPr: 10 };
// Sources with NO daily cap (owner, Nov 16: Gyatt Squats). Only CLAIM_CAP and the per-set rule cap (1000 reps = 100 ZAB) bound a claim.
const NO_DAY_CAP = { squats: true, challenge: true };
// Personal-record ZAB: one constant, 1 PR ZAB per movement per America/New_York day. Tunable here only.
const PR_ZAB_PER_MOVE_PER_DAY = 1;
const MAX_AGE_MS = 48 * 3600000;          // a session can be claimed for 48 h after it was recorded
const SLACK_MS = 10000;
const LIMBO_MIN_MS = 60000, LIMBO_MAX_MS = 15 * 60000; // a limbo claim must arrive 60 s to 15 min of server time after its start

const KINDS = {
  pushups:   { col: "pushups", source: "pushups" },
  tut:       { col: "pushups", source: "tut" },
  hold:      { col: "pushups", source: "hold" },
  plank:     { col: "planks", source: "plank" },
  plankTut:  { col: "planks", source: "plankTut" },
  walk:      { col: "walkSessions", source: "walk" },
  washers:   { col: "games", source: "washers" },
  tutBattle: { col: "tutBattles", source: "tut" },
  steps10k:  { col: "dailySteps", source: "steps10k" },
  squats:    { col: "squats", source: "squats" },
  breath:    { col: "breaths", source: "breath" },
  limbo:     { col: "limbos", source: "limbo" },
  limboPr:   { col: "limbos", source: "limboPr" },
  challenge: { col: "pushups", source: "challenge" }
};
const ID = /^[A-Za-z0-9_-]{1,60}$/;
const err = (status, message) => Object.assign(new Error(message), { status });
const isInt = (v) => typeof v === "number" && Number.isInteger(v);
const num = (v) => (typeof v === "number" && isFinite(v) ? v : NaN);
// Cap day for every source: the America/New_York calendar date (et-day.js; Eastern midnight, DST-safe via Intl).
// Same "YYYY-MM-DD" format, so zabEarnDay/{uid}_{day} doc ids are unchanged.
const ETD = require("./et-day.js");
const etDay = (ms) => ETD.key(ms);
const capDay = (src, ms) => etDay(ms);

// Server-side PR value taken from an already-verified session (never from the request body's "value" / localStorage).
// "Better" is always a strictly greater number. Limbo is omitted on purpose (existing zabLimboBest + limboPr only).
function prCandidate(kind, d, uid) {
  if (!d || kind === "limbo" || kind === "limboPr") return null;
  const n = (v) => (typeof v === "number" && isFinite(v) ? v : NaN);
  if (kind === "tutBattle") {
    const p = d.players && d.players[uid];
    const value = Math.round(n(p && p.tutMs));
    return value > 0 ? { move: "tut", value, units: "ms" } : null;
  }
  if (d.category === "challenge" || kind === "challenge") {
    const value = Math.round(n(d.ms));
    return value > 0 ? { move: "challenge", value, units: "ms" } : null;
  }
  if (kind === "pushups") {
    const value = Math.round(n(d.reps));
    return value > 0 ? { move: "pushups", value, units: "reps" } : null;
  }
  if (kind === "tut") {
    const value = Math.round(n(d.tutMs));
    return value > 0 ? { move: "tut", value, units: "ms" } : null;
  }
  if (kind === "plank" || kind === "plankTut") {
    const ms = n(d.ms), sec = n(d.holdSec);
    const value = Math.round(ms > 0 ? ms : (sec > 0 ? sec * 1000 : 0));
    return value > 0 ? { move: "plank", value, units: "ms" } : null;
  }
  if (kind === "walk") {
    const value = Math.round(n(d.steps));
    return value > 0 ? { move: "walk", value, units: "steps" } : null;
  }
  if (kind === "squats") {
    const value = Math.round(n(d.reps));
    return value > 0 ? { move: "squats", value, units: "reps" } : null;
  }
  if (kind === "breath") {
    const value = Math.round(n(d.minutes));
    return value > 0 ? { move: "breath", value, units: "minutes" } : null;
  }
  return null;
}

// Session doc -> { qty, amount } or throws 422 (implausible / not earnable). Pure (tested in test/zab-earn.test.js).
function measure(kind, d, uid, nowMs) {
  const bad = (why) => { throw err(422, "Session can't earn ZAB: " + why + "."); };
  if (!d) throw err(404, "No such session.");
  if (kind === "tutBattle") {
    const p = d.players && d.players[uid];
    if (!p) throw err(403, "Not your session.");
    if (d.startAt == null || !(d.status === "done" || nowMs > d.startAt + 180000)) bad("battle not finished");
    const tutMs = num(p.tutMs), reps = num(p.reps || 0);
    if (!(tutMs >= 0) || tutMs > 180000 + SLACK_MS) bad("TUT longer than the battle");
    if (reps > tutMs / 400 + 1) bad("too many reps for the time");
    const qty = Math.floor(tutMs / 1000);
    return { qty, units: "seconds", amount: ZB.zabFor("tut", qty) };
  }
  if (d.uid !== uid) throw err(403, "Not your session.");
  if (kind === "pushups" || kind === "tut" || kind === "hold") {
    const reps = d.reps, ms = num(d.ms);
    if (!isInt(reps) || reps < 0 || reps > 5000 || !(ms >= 0)) bad("bad push-up record");
    if (ms > 3 * 3600000) bad("set longer than 3 hours");
    if (reps > ms / 400 + 1) bad("more than 2.5 reps a second");
    if (kind === "pushups") return { qty: reps, units: "reps", amount: ZB.zabFor("pushups", reps) };
    if (kind === "tut") {
      if (!isInt(d.tutMs) || d.tutMs <= 0) bad("no time under tension recorded");
      if (d.tutMs > ms + SLACK_MS) bad("time under tension longer than the set");
      const qty = Math.min(7200, Math.floor(d.tutMs / 1000));
      return { qty, units: "seconds", amount: ZB.zabFor("tut", qty) };
    }
    if (!isInt(d.holds) || d.holds <= 0) bad("no 30-second holds recorded");
    if (d.holds * 30000 > ms + SLACK_MS) bad("more holds than the set time allows");
    return { qty: d.holds, units: "holds", amount: ZC.roundZab(d.holds * 0.5) };
  }
  if (kind === "squats") {
    // Matches firestore.rules /squats: camera sets only, 0..1000 reps, set no longer than 3 h, at most ~1.4 squats a second.
    const reps = d.reps, ms = num(d.ms);
    if (d.source !== "camera" || !isInt(reps) || reps < 0 || reps > 1000 || !(ms >= 0)) bad("bad squat record");
    if (ms > 3 * 3600000) bad("set longer than 3 hours");
    if (reps > ms / 700 + 1) bad("more squats than the set time allows");
    return { qty: reps, units: "reps", amount: ZB.zabFor("squats", reps) };
  }
  if (kind === "plank" || kind === "plankTut") {
    if (d.source !== "camera" || !isInt(d.holdSec) || d.holdSec < 0 || d.holdSec > 7200) bad("bad plank record");
    if (kind === "plankTut") {
      if (d.holdSec < 80) bad("shorter than 80 seconds");
      return { qty: 80, units: "seconds", amount: ZB.zabFor("plankTut", 80) };
    }
    const qty = Math.min(60, d.holdSec);
    return { qty, units: "seconds", amount: ZB.zabFor("plank", qty) };
  }
  if (kind === "walk") {
    // Match the client (walk-session.js MIN_MS = 600000) and firestore.rules (ms >= 600000): under 10 min cannot earn.
    // No practical time cap on the client; keep a 24 h sanity bound.
    if (!isInt(d.ms) || d.ms > 24 * 3600000 || !isInt(d.steps)) bad("bad walk record");
    if (d.ms < 600000) bad("shorter than 10 minutes");
    const minutes = Math.floor(d.ms / 60000);
    if (d.steps < minutes * 30) bad("fewer than 30 steps a minute");
    if (d.steps > minutes * 250 + 250) bad("more than 250 steps a minute");
    return { qty: minutes, units: "minutes", amount: ZB.zabFor("walk", minutes) };
  }
  if (kind === "steps10k") {
    // The day doc (Eastern date) must hold 10,000+ steps and be today's or yesterday's Eastern day (a late post after midnight).
    if (!isInt(d.steps) || d.steps < 10000) bad("fewer than 10,000 steps that day");
    const today = etDay(nowMs), yest = etDay(ETD.startMs(nowMs) - 3600000);
    if (d.date !== today && d.date !== yest) bad("that day is over");
    return { qty: 10000, units: "steps", amount: ZB.zabFor("steps10k", 10000) };
  }
  if (kind === "washers") {
    if (d.verified !== true || d.score !== 21 || !isInt(d.ms) || d.ms < 60000) bad("not a verified win");
    return { qty: 1, units: "wins", amount: ZB.zabFor("washers", 1) };
  }
  if (kind === "breath") {
    // Body-only session: no breaths/{id} read. minutes 1–10, rounds must match 16 s cycles, elapsed must match a full set.
    if (d.uid !== uid) throw err(403, "Not your session.");
    const minutes = d.minutes, rounds = d.rounds, ms = num(d.ms);
    if (!isInt(minutes) || minutes < 1 || minutes > 10) bad("bad breath minutes");
    const wantRounds = Math.round(minutes * 18 / 5);
    if (!isInt(rounds) || rounds !== wantRounds) bad("rounds don't match the session");
    const expected = rounds * 16000;
    if (!(ms >= expected - 2500) || ms > expected + 30000) bad("session time doesn't match");
    const amount = ZB.breathZabFor(minutes);
    if (!(amount >= 0.1)) bad("shorter than 2 minutes");
    return { qty: minutes, units: "minutes", amount };
  }
  if (kind === "limbo") {
    // d = { uid, ms (time under the line, client), startedAt (SERVER time of the set start) }. The server clock is the proof:
    // at least 60 s must have really passed since the server issued the start, and no more than 15 min.
    const el = nowMs - num(d.startedAt), ms = num(d.ms);
    if (!(el >= LIMBO_MIN_MS)) bad("less than 60 seconds since the set started");
    if (el > LIMBO_MAX_MS) throw err(410, "That set is too old to claim.");
    if (!(ms >= 60000) || ms > 61000 || ms > el + 2000) bad("not a full 60 seconds under the line");
    return { qty: 1, units: "sets", amount: ZB.zabFor("limbo", 1) };
  }
  if (kind === "limboPr") {
    // d = { uid, prBeat } from this user's server-side open set (set by the limbo claim, never by the request body).
    if (d.prBeat !== true) bad("that set did not beat your record");
    return { qty: 1, units: "sets", amount: ZB.zabFor("limboPr", 1) };
  }
  if (kind === "challenge") {
    if (d.category !== "challenge") bad("not a two-minute challenge session");
    const ms = num(d.ms);
    if (!(ms > 0) || ms > 180000 + SLACK_MS) bad("bad challenge record");
    return { qty: Math.floor(ms / 1000), units: "seconds", amount: 0 };
  }
  throw err(400, "Unknown source.");
}

// fs adapter as zaba-wager.js: tx(fn(t)), t.get(path) -> data|null, t.set, t.update, ts(), toMs(v).
// sinceMs: sessions recorded before this (ms) cannot be claimed (they were credited by the old client-side path).
function claim(fs, uid, body, nowMs, sinceMs) {
  body = body || {};
  if (!uid) return Promise.reject(err(401, "Sign in to earn ZAB."));
  const kind = String(body.source || ""), id = String(body.id || "");
  const K = Object.prototype.hasOwnProperty.call(KINDS, kind) ? KINDS[kind] : null;
  if (!K) return Promise.reject(err(400, "Unknown source."));
  if (!ID.test(id)) return Promise.reject(err(400, "Bad session id."));
  const now = nowMs || Date.now(), src = K.source, today = capDay(src, now);
  function credit(t, d, created) {
    if (created == null) throw err(422, "Session has no time.");
    if (created < (sinceMs || 0)) throw err(410, "Sessions from before server-checked earning can't be claimed.");
    if (now - created > MAX_AGE_MS) throw err(410, "That session is too old to claim.");
    const m = measure(kind, d, uid, now);
    const key = kind === "tutBattle" ? id + "_" + created : id;
    const claimId = src + "_" + K.col + "_" + key, txId = (src + "-" + K.col.slice(0, 2) + key).slice(0, 120);
    const refs = { claim: ["zabClaims", claimId], user: ["users", uid], dayDoc: ["zabEarnDay", uid + "_" + today], board: ["zabBoard", uid] };
    const pr = prCandidate(kind, d, uid);
    const prBestRef = pr ? ["zabPrBest", uid + "_" + pr.move] : null;
    const prClaimRef = pr ? ["zabClaims", "pr_" + uid + "_" + pr.move + "_" + today] : null;
    const gets = [t.get(refs.claim), t.get(refs.user), t.get(refs.dayDoc), t.get(refs.board)];
    if (pr) { gets.push(t.get(prBestRef)); gets.push(t.get(prClaimRef)); }
    return Promise.all(gets).then((arr) => {
      const prior = arr[0], u = arr[1], dd = arr[2], b = arr[3], prBest = pr ? arr[4] : null, prPaid = pr ? arr[5] : null;
      if (prior) throw err(409, "ZAB for that session was already claimed.");
      const used = dd && ZC.isZab(dd[src]) ? dd[src] : 0;
      const left = NO_DAY_CAP[src] ? Infinity : ZC.roundZab(Math.max(0, DAY_CAP[src] - used)); // roundZab(Infinity) is 0, so no-cap stays outside it
      const amount = ZC.roundZab(Math.min(m.amount, CLAIM_CAP, left));
      const ts = fs.ts();
      t.set(refs.claim, { uid, source: src, col: K.col, id, amount, wanted: m.amount, at: ts });
      let bal = u && ZC.isZab(u.zabBalance) ? ZC.roundZab(u.zabBalance) : 0;
      let dayOut = Object.assign({}, dd || { uid, day: today });
      let lastTx = txId;
      if (amount >= 0.1) {
        bal = ZC.roundZab(bal + amount);
        t.set(["users", uid, "zabLedger", txId], { uid, type: "earn", source: src, amount, units: m.units, qty: m.qty, setId: key.slice(0, 60), session: K.col + "/" + id, createdAt: ts });
        dayOut[src] = ZC.roundZab(used + amount);
      }
      let prRes = null;
      if (pr) {
        const priorBest = prBest && num(prBest.best) > 0 ? prBest.best : 0;
        prRes = { credited: 0, beaten: false, first: priorBest <= 0, best: priorBest, prior: priorBest, move: pr.move };
        if (pr.value > priorBest) {
          t.set(prBestRef, { uid, move: pr.move, best: pr.value, units: pr.units, updatedAt: now });
          prRes.best = pr.value;
          if (priorBest <= 0) {
            prRes.first = true;
          } else {
            prRes.beaten = true; prRes.first = false; prRes.prior = priorBest;
            const prUsed = ZC.isZab(dayOut["pr_" + pr.move]) ? dayOut["pr_" + pr.move] : 0;
            const prAmt = prPaid ? 0 : ZC.roundZab(Math.min(ZB.zabFor("pr", 1), CLAIM_CAP, Math.max(0, PR_ZAB_PER_MOVE_PER_DAY - prUsed)));
            if (prAmt >= 0.1) {
              const prTxId = ("pr-" + pr.move + "-" + today).slice(0, 120);
              t.set(prClaimRef, { uid, source: "pr", move: pr.move, col: "zabPrBest", id: pr.move + "_" + today, amount: prAmt, session: K.col + "/" + id, at: ts });
              t.set(["users", uid, "zabLedger", prTxId], { uid, type: "earn", source: "pr", amount: prAmt, units: "records", qty: 1, setId: (pr.move + "_" + today).slice(0, 60), session: K.col + "/" + id, createdAt: ts });
              dayOut["pr_" + pr.move] = ZC.roundZab(prUsed + prAmt);
              bal = ZC.roundZab(bal + prAmt);
              lastTx = prTxId;
              prRes.credited = prAmt; prRes.capped = false; prRes.balance = bal;
            } else {
              prRes.capped = true;
            }
          }
        }
      }
      const paid = amount >= 0.1 || (prRes && prRes.credited >= 0.1);
      if (paid) {
        if (u) t.update(refs.user, { zabBalance: bal, lastTxId: lastTx, updatedAt: ts });
        else t.set(refs.user, { uid, zabBalance: bal, lastTxId: lastTx, createdAt: ts, updatedAt: ts });
        t.set(refs.dayDoc, Object.assign({}, dayOut, { updatedAt: ts }));
        if (b) t.update(refs.board, { total: bal, updatedAt: ts });
      }
      const out = { ok: true, credited: amount >= 0.1 ? amount : 0, capped: amount < m.amount, balance: bal };
      if (prRes) out.pr = prRes;
      return out;
    });
  }
  // Breath Equity: no client-writable session collection under current rules. Measure from the request body.
  if (kind === "limbo") {
    // Needs the server-issued start: zabLimboOpen/{uid} = { id, startedAt, claimed? } written by startLimbo (admin only).
    const openRef = ["zabLimboOpen", uid], bestRef = ["zabLimboBest", uid];
    return fs.tx((t) => Promise.all([t.get(openRef), t.get(bestRef)]).then(([open, best]) => {
      if (!open || open.id !== id) throw err(403, "No such set for you.");  // invented id, no start, another user's id, or an older set
      if (open.claimed || open.ended) throw err(409, "ZAB for that session was already claimed.");
      const d = { uid, ms: Math.floor(Number(body.ms)), startedAt: open.startedAt };
      const prior = best && num(best.bestMs) > 0 ? best.bestMs : 0;
      return credit(t, d, open.startedAt).then((res) => {
        // The record this set sets: its measured time, never more than the 60 s set (measure() already bounded it by the server clock).
        const setMs = Math.min(LIMBO_MIN_MS, d.ms), bestMs = Math.max(prior, setMs);
        const prBeat = res.credited > 0 && prior > 0 && setMs > prior; // bonus only on top of a paid set, and only over a real earlier record
        t.set(openRef, Object.assign({}, open, { claimed: true, claimedAt: now, prBeat, priorBestMs: prior }));
        if (bestMs > prior) t.set(bestRef, { uid, bestMs, updatedAt: now });
        return Object.assign({}, res, { bestMs, prBeat });
      });
    })).then((res) => {
      if (!res.prBeat) return res;
      return claim(fs, uid, { source: "limboPr", id }, now, sinceMs).then((bonus) => Object.assign({}, res, { bonus }), () => Object.assign({}, res, { bonus: { credited: 0 } }));
    });
  }
  if (kind === "limboPr") {
    const openRef = ["zabLimboOpen", uid];
    return fs.tx((t) => t.get(openRef).then((open) => {
      if (!open || open.id !== id || !open.claimed) throw err(403, "No such set for you.");
      if (open.prClaimed) throw err(409, "ZAB for that session was already claimed.");
      return credit(t, { uid, prBeat: open.prBeat === true }, open.startedAt).then((res) => { t.set(openRef, Object.assign({}, open, { prClaimed: true })); return res; });
    }));
  }
  if (kind === "breath") {
    const d = {
      uid,
      minutes: Math.floor(Number(body.minutes)),
      rounds: Math.floor(Number(body.rounds)),
      ms: Math.floor(Number(body.ms)),
      mode: body.mode === "camera" ? "camera" : "solo"
    };
    return fs.tx((t) => {
      try { return credit(t, d, now); }
      catch (e) { return Promise.reject(e); }
    });
  }
  return fs.tx((t) => t.get([K.col, id]).then((d) => {
    if (!d) throw err(404, "No such session.");
    if (kind === "steps10k" && (d.uid !== uid || id !== uid + "_" + d.date)) throw err(403, "Not your day.");
    const created = fs.toMs(kind === "steps10k" ? d.updatedAt : d.createdAt); // day docs carry updatedAt only
    return credit(t, d, created);
  }));
}
// A signed-in player's set begins: the SERVER makes the set id and records its start (server clock). One open set per user:
// a new start replaces the previous one (its id can no longer be claimed). fs adapter as claim(); newId() -> fresh id.
function startLimbo(fs, uid, nowMs, newId) {
  if (!uid) return Promise.reject(err(401, "Sign in to earn ZAB."));
  const now = nowMs || Date.now(), id = String((newId || (() => require("crypto").randomBytes(12).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")))());
  return fs.tx((t) => Promise.all([t.get(["zabLimboOpen", uid]), t.get(["zabLimboBest", uid])]).then(([, best]) => {
    t.set(["zabLimboOpen", uid], { uid, id, startedAt: now });
    return { ok: true, id, startedAt: now, bestMs: best && num(best.bestMs) > 0 ? best.bestMs : 0 };
  }));
}
// An attempt that ends before the full 60 s (End set, left the frame): it pays nothing, but its time can raise the
// server-kept record (zabLimboBest/{uid}) so a later full set can beat it. The time is capped by the SERVER clock since this
// set's start (plus the same 2 s slack as the claim) and by the 60 s set; once ended, the set can no longer be claimed.
function endLimbo(fs, uid, body, nowMs) {
  if (!uid) return Promise.reject(err(401, "Sign in to earn ZAB."));
  body = body || {};
  const id = String(body.id || ""), now = nowMs || Date.now();
  if (!ID.test(id)) return Promise.reject(err(400, "Bad session id."));
  const openRef = ["zabLimboOpen", uid], bestRef = ["zabLimboBest", uid];
  return fs.tx((t) => Promise.all([t.get(openRef), t.get(bestRef)]).then(([open, best]) => {
    if (!open || open.id !== id) throw err(403, "No such set for you.");
    if (open.claimed || open.ended) throw err(409, "That set already ended.");
    const el = now - num(open.startedAt), ms = Math.floor(Number(body.ms));
    if (!(el >= 0) || el > LIMBO_MAX_MS) throw err(410, "That set is too old.");
    const rec = Math.max(0, Math.min(isFinite(ms) ? ms : 0, el + 2000, LIMBO_MIN_MS));
    const prior = best && num(best.bestMs) > 0 ? best.bestMs : 0, bestMs = Math.max(prior, rec);
    t.set(openRef, Object.assign({}, open, { ended: true, endedAt: now, endedMs: rec }));
    if (bestMs > prior) t.set(bestRef, { uid, bestMs, updatedAt: now });
    return { ok: true, bestMs, recorded: rec };
  }));
}
module.exports = { endLimbo, startLimbo, LIMBO_MIN_MS, LIMBO_MAX_MS, CLAIM_CAP, DAY_CAP, NO_DAY_CAP, MAX_AGE_MS, PR_ZAB_PER_MOVE_PER_DAY, KINDS, measure, prCandidate, claim, capDay, etDay };
