// Gyatt Limbo Squat Battles: running clocks, no countdown; fire-line scoring. Run: node test/limbo-battle.test.js
const fs = require("fs"), path = require("path");
const L = require("../limbo-battle.js");
const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
const R = []; const check = (n, ok, why) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || why == null ? "" : " :: " + why}`); R.push(!!ok); };

check("module exports scorer, decide, room writes; the rooms-blocked note is gone", !!(L && L.createScorer && L.decide && L.alreadyAhead && L.RULES && L.publishHold && L.publishStop && L.endRoom && L.stale && L.claimGone && L.forfeitOf) && L.ROOMS_BLOCKED === undefined);
check("no 60 s countdown / duration on the battle module", L.RULES.durationMs == null && L.RULES.tieMs === 500 && L.RULES.frameGoneMs === 3000 && L.RULES.silenceMs === 30000);
check("fmt counts up from 0:00", L.fmt(0) === "0:00" && L.fmt(1000) === "0:01" && L.fmt(60000) === "1:00" && L.fmt(75000) === "1:15");

{ const s = L.createScorer();
  s.start(0);
  s.tick({ t: 100, under: true, inFrame: true, drop: 0.5 });
  s.tick({ t: 5100, under: true, inFrame: true, drop: 0.55 });
  const a = s.state();
  check("clock counts up only while under the fire line", a.holdMs === 5100 && a.clock === "0:05" && a.counting === true && !a.stopped);
  s.tick({ t: 5300, under: false, inFrame: true, drop: 0.2, risen: true });
  const b = s.state();
  check("rising above the fire line stops that clock for good", b.stopped === true && b.stopReason === "over" && b.holdMs === 5100);
  s.tick({ t: 20000, under: true, inFrame: true, drop: 0.7 });
  check("a stopped clock never starts again", s.state().holdMs === 5100 && s.state().stopped === true);
}

{ const s = L.createScorer();
  s.start(0);
  s.tick({ t: 0, under: true, inFrame: true, drop: 0.5 });
  s.tick({ t: 2000, under: true, inFrame: true, drop: 0.5 });
  s.tick({ t: 2500, under: true, inFrame: false });
  check("a brief leave does not stop the clock yet", s.state().stopped === false && s.state().holdMs === 2000);
  s.tick({ t: 5500, under: false, inFrame: false });
  check("leaving the frame for 3 s stops the clock for good", s.state().stopped === true && s.state().stopReason === "frame");
}

{ const s = L.createScorer();
  s.start(0);
  s.tick({ t: 0, under: false, inFrame: true, drop: 0.1 });
  s.tick({ t: 3000, under: false, inFrame: true, drop: 0.1 });
  check("starting over the line does not stop the clock until a hold has begun", s.state().stopped === false && s.state().holdMs === 0);
  s.tick({ t: 4000, under: true, inFrame: true, drop: 0.5 });
  s.tick({ t: 9000, under: true, inFrame: true, drop: 0.62 });
  check("deepest position is tracked while under the line", s.state().holdMs === 6000 && s.state().deepest >= 0.62);
}

check("already ahead only when the runner leads by more than 0.5 s", L.alreadyAhead(10000, 10400) === false && L.alreadyAhead(10000, 10500) === false && L.alreadyAhead(10000, 10501) === true);

{ const room = (a, b) => ({ players: { a: a, b: b } });
  const d1 = L.decide(room({ holdMs: 12000, deepest: 0.4, stopped: true }, { holdMs: 18000, deepest: 0.3, stopped: true }));
  check("longer hold wins when both clocks have stopped", d1 && d1.status === "done" && d1.winnerUid === "b" && d1.loserUid === "a");
  const d2 = L.decide(room({ holdMs: 10000, deepest: 0.7, stopped: true }, { holdMs: 10400, deepest: 0.4, stopped: true }));
  check("within 0.5 s, deeper position wins", d2 && d2.status === "done" && d2.winnerUid === "a");
  const d3 = L.decide(room({ holdMs: 10000, deepest: 0.5, stopped: true }, { holdMs: 10300, deepest: 0.5, stopped: true }));
  check("within 0.5 s and same depth is a draw", d3 && d3.status === "draw");
  const d4 = L.decide(room({ holdMs: 8000, deepest: 0.4, stopped: true }, { holdMs: 12000, deepest: 0.4, stopped: false }));
  check("battle ends immediately when one clock is stopped and the other is already ahead", d4 && d4.status === "done" && d4.winnerUid === "b");
  const d5 = L.decide(room({ holdMs: 8000, deepest: 0.4, stopped: true }, { holdMs: 8200, deepest: 0.4, stopped: false }));
  check("battle continues if the runner is not yet ahead by more than 0.5 s", d5 == null);
}

check("forfeit: a seat that left loses; a claimGone on a seat means the other seat was silent; both left is no winner",
  (() => { const f1 = L.forfeitOf({ players: { a: { leftAt: 1 }, b: {} } }), f2 = L.forfeitOf({ players: { a: {}, b: { claimGone: true } } }), f3 = L.forfeitOf({ players: { a: { leftAt: 1 }, b: { leftAt: 2 } } });
    return f1.loser === "a" && f1.winner === "b" && f1.reason === "left" && f2.loser === "a" && f2.winner === "b" && f2.reason === "gone" && f3.both === true && L.forfeitOf({ players: { a: {}, b: {} } }) == null; })());

const limboAt = html.search(/<section id="limbobattles"[^>]*>/);
const sec = html.slice(limboAt, html.indexOf("</section>", limboAt) + 10);
check("section #limbobattles is a battles-hub tabpanel with heading, rules, create/join, both clocks, ranking",
  /<section id="limbobattles"[^>]*role="tabpanel"/.test(html) && /<h2>Gyatt Limbo Squat Battles<\/h2>/.test(sec)
  && /role="tabpanel"/.test(sec) && /data-battle-tab="limbobattles"/.test(html)
  && /id="glbRules"/.test(sec) && /no countdown/.test(sec) && /counts up from 0:00/.test(sec)
  && /3 seconds/.test(sec) && /0\.5 seconds/.test(sec) && /before Go/.test(sec)
  && /id="glbCreate"/.test(sec) && /id="glbJoin"/.test(sec) && /id="glbReady"/.test(sec)
  && /id="glbP1Clock">0:00</.test(sec) && /id="glbP2Clock">0:00</.test(sec)
  && /id="glbP1">Waiting…</.test(sec) && /id="glbP2">Waiting…</.test(sec)
  && /id="glbRankBody"/.test(sec));
check("hub card and deep link #limbobattles are present; not an Activate & Earn tab",
  /data-battle-tab="limbobattles"[^>]*aria-controls="limbobattles"[^>]*>Gyatt Limbo Squat Battles<\/button>/.test(html)
  && !/id="pe-tab-limbobattles"/.test(html) && !/PE_TABS = \[[^\]]*limbobattles/.test(html));
check("limbo-battle.js is loaded; rooms are on limboBattles (live start, no countdown state), no wager, no blocked status",
  /src="\/limbo-battle\.js"/.test(html) && /function glbPaint/.test(html)
  && /const nameEl = \$\("glbP" \+ \(i \+ 1\)\)/.test(html) && /if \(nameEl\) nameEl\.textContent/.test(html)
  && /const glbFs = mkBattleFs\("limboBattles"\)/.test(html) && /BR\.controller\(glbFs, \{ leadMs: 3000, startStatus: "live" \}\)/.test(html)
  && !/mkWager\("limbo"/.test(html) && !/wagerGate\("limbo"/.test(html) && !/glbBlocked|ROOMS_BLOCKED|aren't live yet/.test(html)
  && !/mkBattleFs\("tutBattles"\).*glb/.test(html) && /glb\.createRoom\(u\)/.test(html) && /glb\.joinRoom\(/.test(html) && /glb\.setReady\(/.test(html)
  && /GLBm\.publishHold\(/.test(html) && /GLBm\.publishStop\(/.test(html) && /GLBm\.endRoom\(/.test(html) && /glbPres = mkPresence/.test(html) && /id="glbRematch"/.test(html));
check("solo Gyatt Limbo Squat IDs in #squats are unchanged (no glb/lb clash on the hold button)",
  /id="lbHoldBtn"/.test(html) && html.split('id="lbHoldBtn"').length === 2 && html.split('id="glbCreate"').length === 2);

check("hash routing scrolls #limbobattles / #plank / #battles / #tutbattles; #plank-prompt remaps to #plank; Activate & Earn tabs are gone",
  /if \(name === "plank-prompt"\) name = "plank";/.test(html)
  && /function peApplyHash/.test(html)
  && ["tutbattles", "plank", "battles", "limbobattles"].every((id) => new RegExp('<section[^>]*\\bid="' + id + '"').test(html))
  && !/PE_TABS/.test(html)
  && !/id="pe-tab-plank"/.test(html) && !/id="pe-tab-battles"/.test(html) && !/id="pe-tab-tutbattles"/.test(html));

check("record placeholder and tenths format", L.NO_RECORD === "No record yet — be the first." && L.NEW_RECORD === "New record!" && L.fmtTenths(0) === "0:00.0" && L.fmtTenths(1000) === "0:01.0" && L.fmtTenths(12340) === "0:12.3" && L.fmtTenths(61500) === "1:01.5");
check("recordText empty is the exact placeholder", L.recordText(null) === "No record yet — be the first." && L.recordText({}) === "No record yet — be the first." && L.recordText({ holdMs: 0 }) === "No record yet — be the first.");
check("recordText is m:ss.s plus name when present", L.recordText({ holdMs: 75400, name: "Ava" }) === "1:15.4 Ava" && L.recordText({ holdMs: 75400 }) === "1:15.4");
{
  const rooms = [
    { status: "live", players: { a: { holdMs: 999999, name: "Skip" } } },
    { status: "done", players: { a: { holdMs: 12000, name: "Ann" }, b: { holdMs: 18100, name: "Bo" } } },
    { status: "done", players: { c: { result: { holdMs: 20000 }, name: "Cee" }, d: { holdMs: 5000, name: "Dee" } } },
    { status: "done", players: { e: { holdMs: 0, name: "Zero" } } }
  ];
  const best = L.bestHold(rooms);
  check("bestHold picks the longest done hold (seat holdMs or result.holdMs) and ignores live rooms", best && best.holdMs === 20000 && best.name === "Cee" && L.recordText(best) === "0:20.0 Cee");
}
check("limbo record card is in #limbobattles with placeholder and Record to beat label, before create/join",
  /id="glbRecordCard"/.test(sec) && /id="glbRecordVal">No record yet — be the first\.</.test(sec)
  && /id="glbRecordLabel">Record to beat</.test(sec) && /id="glbRecordNew">New record!</.test(sec)
  && sec.indexOf("glbRecordCard") < sec.indexOf("glbCreate"));
check("limbo record query is a limited status==done scan (no undeployed index)", L.RECORD_QUERY && L.RECORD_QUERY.collection === "limboBattles" && L.RECORD_QUERY.status === "done" && L.RECORD_QUERY.orderBy == null && L.RECORD_QUERY.limit === 200
  && /fetchDoneRooms\("limboBattles"/.test(html) && /where\("status", "==", "done"\)/.test(html));

// ---- room writes against an in-memory adapter (same shape as battle-rooms.js fs) ----
function memFs() {
  const docs = {}; const TS = { __ts: true }; let clock = 1000;
  const setPath = (o, path, v) => { const ks = path.split("."); let c = o; ks.slice(0, -1).forEach((k) => { c[k] = c[k] || {}; c = c[k]; }); const w = (o) => { if (o === TS) return clock++; if (o && typeof o === "object") Object.keys(o).forEach((k) => { o[k] = w(o[k]); }); return o; }; c[ks[ks.length - 1]] = w(v); };
  const patch = (code, p) => { Object.keys(p).forEach((k) => setPath(docs[code], k, p[k])); };
  return { docs, ts: () => TS, toMs: (v) => (typeof v === "number" ? v : null), del: () => undefined,
    tx: async (code, fn) => fn({ get: () => (docs[code] ? JSON.parse(JSON.stringify(docs[code])) : null), set: (d) => { const walk = (o) => { Object.keys(o).forEach((k) => { if (o[k] && o[k].__ts) o[k] = clock++; else if (o[k] && typeof o[k] === "object") walk(o[k]); }); return o; }; docs[code] = walk(JSON.parse(JSON.stringify(d))); }, update: (p) => patch(code, p) }),
    update: async (code, p) => patch(code, p), watch: (code, cb) => { setTimeout(() => cb(docs[code] ? JSON.parse(JSON.stringify(docs[code])) : null), 0); return () => {}; } };
}
const BRm = require("../battle-rooms.js");
(async () => {
  const fs = memFs(); let t = 5000;
  const ctl = BRm.controller(fs, { leadMs: 3000, startStatus: "live", now: () => t, rand: () => 0.1 });
  const code = await ctl.createRoom({ uid: "a", name: "Ann" });
  check("create: waiting room, one seat, no stake, startAt null", fs.docs[code].status === "waiting" && fs.docs[code].startAt === null && Object.keys(fs.docs[code].players).join() === "a" && !("stake" in fs.docs[code]));
  await ctl.joinRoom(code, { uid: "b", name: "Bo" });
  check("join: second seat only has name / ready / joinedAt", Object.keys(fs.docs[code].players.b).sort().join() === "joinedAt,name,ready");
  await ctl.setReady(code, { uid: "a" }, true); await ctl.setReady(code, { uid: "b" }, true);
  check("both ready: status goes straight to live with one shared startAt (no countdown status)", fs.docs[code].status === "live" && Number.isInteger(fs.docs[code].startAt));
  { const f2 = memFs(), c2 = BRm.controller(f2, { leadMs: 3000, now: () => 1, rand: () => 0.2 }), cc = await c2.createRoom({ uid: "x", name: "X" });
    await c2.joinRoom(cc, { uid: "y", name: "Y" }); await c2.setReady(cc, { uid: "x" }, true); await c2.setReady(cc, { uid: "y" }, true);
    check("default controller still uses the countdown status (other battles unchanged)", f2.docs[cc].status === "countdown"); }
  await L.publishHold(fs, code, "a", { holdMs: 2500.4, deepest: 0.62 });
  check("publishHold: integer ms + depth on my own seat only", fs.docs[code].players.a.holdMs === 2500 && fs.docs[code].players.a.deepest === 0.62 && !("holdMs" in fs.docs[code].players.b));
  await L.publishHold(fs, code, "a", { holdMs: 9e9, deepest: 99 });
  check("publishHold clamps to the rules caps (2 h, depth 5)", fs.docs[code].players.a.holdMs === 7200000 && fs.docs[code].players.a.deepest === 5);
  check("endRoom does nothing while both clocks run", (await L.endRoom(fs, code)) === false && fs.docs[code].status === "live");
  await L.publishHold(fs, code, "a", { holdMs: 4000, deepest: 0.7 });
  await L.publishStop(fs, code, "a", { holdMs: 4000, deepest: 0.7, stopReason: "over" });
  check("publishStop: final hold + stopped + stopReason + server stoppedAt", fs.docs[code].players.a.stopped === true && fs.docs[code].players.a.stopReason === "over" && typeof fs.docs[code].players.a.stoppedAt === "number");
  await L.publishHold(fs, code, "b", { holdMs: 4300, deepest: 0.5 });
  check("one stopped, other ahead by <= 0.5 s: not over yet", (await L.endRoom(fs, code)) === false);
  await L.publishHold(fs, code, "b", { holdMs: 5200, deepest: 0.5 });
  check("one stopped, other more than 0.5 s ahead: runner wins, room done with clock reason + server endedAt", (await L.endRoom(fs, code)) === "done" && fs.docs[code].status === "done" && fs.docs[code].winnerUid === "b" && fs.docs[code].loserUid === "a" && fs.docs[code].loseReason === "clock" && typeof fs.docs[code].endedAt === "number");
  check("a finished room cannot be ended again", (await L.endRoom(fs, code)) === false);
  check("resultText covers win / lose / draw / left / gone", L.resultText(fs.docs[code], "b") === "You held under the fire line longer." && L.resultText(fs.docs[code], "a") === "Opponent held under the fire line longer."
    && /Draw/.test(L.resultText({ status: "done", loseReason: "draw" }, "a")) && /left/.test(L.resultText({ status: "done", loseReason: "left", winnerUid: "a", loserUid: "b" }, "a")) && /silent/.test(L.resultText({ status: "done", loseReason: "gone", winnerUid: "a", loserUid: "b" }, "b")));
  // draw
  const f3 = memFs(); f3.docs.D = { status: "live", startAt: 1, players: { a: { holdMs: 4000, deepest: 0.7, stopped: true }, b: { holdMs: 4200, deepest: 0.7, stopped: true } } };
  check("both stopped, within 0.5 s, same depth: written as a draw", (await L.endRoom(f3, "D")) === "draw" && f3.docs.D.status === "done" && f3.docs.D.loseReason === "draw" && !("winnerUid" in f3.docs.D));
  // silence / leave
  const f4 = memFs(); f4.docs.S = { status: "live", startAt: 10000, players: { a: { seenAt: 12000 }, b: { seenAt: 11000 } } };
  check("stale: not before 30 s of silence, only against a seat that has not stopped / left", L.stale(f4.docs.S, "a", 41000, f4.toMs) === false && L.stale(f4.docs.S, "a", 41001, f4.toMs) === true
    && L.stale(Object.assign({}, f4.docs.S, { players: { a: {}, b: { stopped: true } } }), "a", 99999, f4.toMs) === false && L.stale(Object.assign({}, f4.docs.S, { status: "waiting" }), "a", 99999, f4.toMs) === false);
  check("claimGone writes only my own seat, once the opponent is stale", (await L.claimGone(f4, "S", "a", 41001)) === true && f4.docs.S.players.a.claimGone === true && !("claimGone" in f4.docs.S.players.b) && (await L.claimGone(f4, "S", "a", 41001)) === false);
  check("after claimGone the silent seat loses by forfeit (gone)", (await L.endRoom(f4, "S")) === "forfeit" && f4.docs.S.loseReason === "gone" && f4.docs.S.winnerUid === "a" && f4.docs.S.loserUid === "b");
  const f5 = memFs(); f5.docs.L = { status: "live", startAt: 1, players: { a: { leftAt: 5 }, b: {} } };
  check("a seat that left loses by forfeit (left)", (await L.endRoom(f5, "L")) === "forfeit" && f5.docs.L.loseReason === "left" && f5.docs.L.loserUid === "a");
  finishRooms();
})().catch((e) => { check("room writes ran without throwing", false, e && e.stack); finishRooms(); });
// ---- the published rules block ----
const rules = fs.readFileSync(path.join(__dirname, "../firestore.rules"), "utf8");
const lbk = rules.slice(rules.indexOf("match /limboBattles/{code} {"), rules.indexOf("// Zabba Washer Battle rooms"));
check("firestore.rules: limboBattles block exists (read signed-in, no delete, create needs a 4-char code and a fresh room)",
  lbk.length > 500 && /allow read: if signedIn\(\);/.test(lbk) && /allow delete: if false;/.test(lbk) && /code\.matches\('\^\[A-HJ-NP-Z2-9\]\{4\}\$'\)/.test(lbk) && /function newRoom\(\)/.test(lbk));
check("firestore.rules: no stake / wager anywhere in the limbo block", !/stake|wager|zabOk/i.test(lbk.replace(/\/\/.*$/gm, "")));
check("firestore.rules: no countdown state; waiting -> live with one shared startAt within 15 s; done only through endOk",
  !/'countdown'/.test(lbk) && /n\(\)\.status == 'live' && n\(\)\.startAt is int/.test(lbk) && /n\(\)\.startAt < request\.time\.toMillis\(\) \+ 15000/.test(lbk) && /n\(\)\.status == 'done' && endOk\(\)/.test(lbk));
check("firestore.rules: heartbeat + claimGone + leftAt on own seat, 30 s stale, server time; holds bounded by the shared clock, stop is write-once",
  /p\.seenAt == request\.time/.test(lbk) && /> 30000/.test(lbk) && /'claimGone'/.test(lbk) && /p\.leftAt == request\.time/.test(lbk)
  && /p\.holdMs <= request\.time\.toMillis\(\) - d\(\)\.startAt \+ 2000/.test(lbk) && /!\('stopped' in o\)/.test(lbk) && /p\.stoppedAt == request\.time/.test(lbk));
check("firestore.rules: the rest of the file is untouched by the limbo block (other battle matches still present, once each)",
  ["battles", "tutBattles", "washersBattles", "tutBattleStats"].every((c) => (rules.match(new RegExp("match /" + c + "/\\{", "g")) || []).length === 1) && (rules.match(/match \/limboBattles\/\{code\}/g) || []).length === 1);
let pendingRooms = true;
function finishRooms() { if (!pendingRooms) return; pendingRooms = false; const f = R.filter((x) => !x).length; console.log(`\n${R.length - f}/${R.length} passed`); process.exit(f ? 1 : 0); }

