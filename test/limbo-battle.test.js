// Gyatt Limbo Squat Battles: running clocks, no countdown; fire-line scoring. Run: node test/limbo-battle.test.js
const fs = require("fs"), path = require("path");
const L = require("../limbo-battle.js");
const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
const R = []; const check = (n, ok, why) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || why == null ? "" : " :: " + why}`); R.push(!!ok); };

check("module exports scorer, decide, and rooms-blocked note", !!(L && L.createScorer && L.decide && L.alreadyAhead && L.RULES && L.ROOMS_BLOCKED));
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

check("forfeit applies only before Go, not after startAt / live", L.forfeitBeforeGo({ status: "waiting", players: { a: { leftAt: 1 }, b: {} } }) && L.forfeitBeforeGo({ status: "waiting", players: { a: { leftAt: 1 }, b: {} } }).loser === "a" && L.forfeitBeforeGo({ status: "live", startAt: 1, players: { a: { leftAt: 1 }, b: {} } }) == null);

const sec = html.slice(html.indexOf('<section id="limbobattles">'), html.indexOf("</section>", html.indexOf('<section id="limbobattles">')) + 10);
check("section #limbobattles is always visible (not a tabpanel) with heading, rules, create/join, both clocks, ranking",
  /<section id="limbobattles">/.test(html) && /<h2>Gyatt Limbo Squat Battles<\/h2>/.test(sec)
  && !/role="tabpanel"/.test(sec) && !/\shidden>/.test(sec.slice(0, 80))
  && /id="glbRules"/.test(sec) && /no countdown/.test(sec) && /counts up from 0:00/.test(sec)
  && /3 seconds/.test(sec) && /0\.5 seconds/.test(sec) && /before Go/.test(sec)
  && /id="glbCreate"/.test(sec) && /id="glbJoin"/.test(sec) && /id="glbReady"/.test(sec)
  && /id="glbP1Clock">0:00</.test(sec) && /id="glbP2Clock">0:00</.test(sec)
  && /id="glbRankBody"/.test(sec));
check("hub card and deep link #limbobattles are present; not an Activate & Earn tab",
  /href="#limbobattles" data-battle="limbobattles"/.test(html) && /<h3>Gyatt Limbo Squat Battles<\/h3>/.test(html)
  && !/id="pe-tab-limbobattles"/.test(html) && !/PE_TABS = \[[^\]]*limbobattles/.test(html));
check("limbo-battle.js is loaded; create/join do not call wager or write a tut/plank collection",
  /src="\/limbo-battle\.js"/.test(html) && /function glbPaint/.test(html)
  && !/mkWager\("limbo"/.test(html) && !/mkBattleFs\("limboBattles"\)/.test(html)
  && !/mkBattleFs\("tutBattles"\).*glb/.test(html));
check("solo Gyatt Limbo Squat IDs in #squats are unchanged (no glb/lb clash on the hold button)",
  /id="lbHoldBtn"/.test(html) && html.split('id="lbHoldBtn"').length === 2 && html.split('id="glbCreate"').length === 2);

check("hash routing scrolls #limbobattles / #plank / #battles / #tutbattles instead of treating them as A&E tabs; #plank-prompt remaps to #plank",
  /if \(name === "plank-prompt"\) name = "plank";/.test(html)
  && /name === "tutbattles" \|\| name === "plank" \|\| name === "battles" \|\| name === "limbobattles"/.test(html)
  && /PE_TABS = \["zab", "washerbattle", "steps"\]/.test(html)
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

const f = R.filter((x) => !x).length; console.log(`\n${R.length - f}/${R.length} passed`); process.exit(f ? 1 : 0);
