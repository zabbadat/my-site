// Slow TUT push-up pace: levels, phase guide, tracking-loss pause, unified ZA. Run: node test/push-slow.test.js
const fs = require("fs"), path = require("path");
const Slow = require("../push-slow.js"), P = require("../push-counter.js"), SS = require("../push-session.js");
const ZB = require("../zab-balance.js"), E = require("../zab-earn.js"), S = require("./lib/push-synth.js");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
let pass = 0, fail = 0; const check = (n, ok, why) => { ok ? pass++ : fail++; console.log((ok ? "PASS " : "FAIL ") + n + (ok || !why ? "" : " :: " + why)); };

check("levels: beginner 3x 3-1-3, standard 5x 5-3-5, advanced 8x 5-3-5",
  Slow.LEVELS.beginner.reps === 3 && Slow.LEVELS.beginner.downMs === 3000 && Slow.LEVELS.beginner.holdMs === 1000 && Slow.LEVELS.beginner.upMs === 3000
  && Slow.LEVELS.standard.reps === 5 && Slow.LEVELS.standard.downMs === 5000 && Slow.LEVELS.standard.holdMs === 3000 && Slow.LEVELS.standard.upMs === 5000
  && Slow.LEVELS.advanced.reps === 8);
check("rep range stays 3 to 8", Slow.clampReps(5, "standard") === 5 && Slow.clampReps(2, "standard") === 5 && Slow.clampReps(9, "advanced") === 8);
check("default counter limits stay pinned", P.DEFAULTS.maxRepMs === 6000 && P.DEFAULTS.topWinMs === 7000);
check("slow counter opts raise only the slow-pace timeouts", Slow.counterOpts().maxRepMs === 22000 && Slow.counterOpts().topWinMs === 24000 && P.DEFAULTS.maxRepMs === 6000);

function kps(seen) {
  return seen ? S.frameFor(0, S.BASE, 0) : [];
}
function play(pace, frames) {
  const out = [];
  for (const f of frames) out.push(pace.tick(f));
  return out;
}

{ // position + one calm breath, then top rest
  const p = Slow.createSlowPace({ level: "standard" }); p.reset(0);
  let st = p.tick({ t: 0, kps: kps(true), rom: 0 });
  check("recognized in position starts the calm breath", st.phase === "breath" && /calm breath/i.test(st.cue));
  st = p.tick({ t: 2000, kps: kps(true), rom: 0 });
  check("breath still running before 4 s", st.phase === "breath");
  st = p.tick({ t: 4000, kps: kps(true), rom: 0 });
  check("after one calm breath the guide waits at the top", st.phase === "top" && /Rest and breathe/i.test(st.cue));
}

{ // 5-3-5 guide and TUT only while under tension
  const p = Slow.createSlowPace({ level: "standard", reps: 5 }); p.reset(0);
  p.tick({ t: 0, kps: kps(true), rom: 0 });
  p.tick({ t: 4000, kps: kps(true), rom: 0 });
  let st = p.tick({ t: 4500, kps: kps(true), rom: 0.3 });
  check("lowering starts the inhale cue and honey-gold guide", st.phase === "down" && /Inhale/i.test(st.cue));
  st = p.tick({ t: 7000, kps: kps(true), rom: 0.6 });
  check("honey-gold guide moves down during the lower", st.phase === "down" && st.guide > 0.3, String(st.guide));
  st = p.tick({ t: 9500, kps: kps(true), rom: 1 });
  check("bottom hold cue", st.phase === "hold" && /Hold at the bottom/i.test(st.cue) && st.guide === 1);
  st = p.tick({ t: 12500, kps: kps(true), rom: 0.9 });
  check("press-up exhale cue", st.phase === "up" && /Exhale/i.test(st.cue));
  st = p.tick({ t: 17500, kps: kps(true), rom: 0.1, counted: true });
  check("after the press the user can rest at the top", st.phase === "top" && st.reps === 1);
  check("TUT accrued across down, hold and up, not the top rest", st.tutMs >= 12000 && st.tutMs <= 14000, String(st.tutMs));
}

{ // tracking loss pauses TUT and the guide
  const p = Slow.createSlowPace({ level: "standard" }); p.reset(0);
  p.tick({ t: 0, kps: kps(true), rom: 0 });
  p.tick({ t: 4000, kps: kps(true), rom: 0 });
  p.tick({ t: 4500, kps: kps(true), rom: 0.4 });
  const before = p.state().tutMs;
  let st = p.tick({ t: 6500, kps: [], rom: 0.5 });
  check("lost camera pauses and does not award untracked time", st.paused && st.tutMs === before && /Paused/i.test(st.cue), JSON.stringify(st));
  st = p.tick({ t: 8500, kps: kps(true), rom: 0.6 });
  check("tracking resume continues the same phase", !st.paused && (st.phase === "down" || st.phase === "hold"));
}

{ // optional halfway hold
  const p = Slow.createSlowPace({ level: "beginner", reps: 3, halfway: true }); p.reset(0);
  p.tick({ t: 0, kps: kps(true), rom: 0 });
  p.tick({ t: 4000, kps: kps(true), rom: 0 });
  let t = 4000;
  for (let i = 0; i < 3; i++) {
    p.tick({ t: t + 100, kps: kps(true), rom: 0.3 });
    p.tick({ t: t + 3200, kps: kps(true), rom: 1 });
    p.tick({ t: t + 4300, kps: kps(true), rom: 1 });
    p.tick({ t: t + 7400, kps: kps(true), rom: 0.1, counted: true });
    t += 8000;
  }
  const st = p.state();
  check("after the last beginner rep the optional halfway hold starts", st.phase === "halfway" && /90 degrees/i.test(st.cue), JSON.stringify(st));
  const hold = p.tick({ t: t + 1000, kps: kps(true), rom: 0.5 });
  check("halfway hold counts as time under tension", hold.tutMs > st.tutMs);
}

{ // unified ZA: same rates, same sources, same daily caps
  const preview = Slow.zaPreview(5, 65000, { pushups: (n) => ZB.zabFor("pushups", n), tut: (ms) => ZB.zabFor("tut", ZB.qtyFrom("tut", ms)), round: (x) => Math.round(x * 10) / 10 });
  check("5 slow reps + 65 s TUT = 0.5 + 1 ZA from existing rates", preview.pushups === 0.5 && preview.tut === 1 && preview.credited === 1.5, JSON.stringify(preview));
  check("no new ZA source or daily cap", !E.KINDS.slow && E.DAY_CAP.tut === 30 && E.DAY_CAP.pushups === 50 && E.DAY_CAP.hold === 10);
  const m = E.measure("tut", { uid: "u1", reps: 5, ms: 80000, tutMs: 65000 }, "u1", Date.now());
  check("server TUT measure uses the existing 60 s = 1 ZA rule", m.qty === 65 && m.amount === 1);
  const r = E.measure("pushups", { uid: "u1", reps: 5, ms: 80000, tutMs: 65000 }, "u1", Date.now());
  check("server push-up measure stays 1 rep = 0.1 ZA", r.qty === 5 && r.amount === 0.5);
}

{ // slow 13 s reps count only with the slow counter opts; default still rejects a 10 s rep
  S.reseed(5);
  const slowSegs = [...S.hold(1200), ...S.reps(3, 13000), ...S.hold(500)];
  const slow = S.run(P.createCounter, slowSegs, {}, Slow.counterOpts());
  check("slow pace counter counts 13 s reps", slow.reps === 3, String(slow.reps));
  S.reseed(5);
  const def = S.run(P.createCounter, [...S.hold(1200), ...S.reps(2, 1500), ...S.full(10000), ...S.reps(1, 1500), ...S.hold(500)]);
  check("default counter still rejects a 10 s rep", def.reps === 3, String(def.reps));
}

{ // 3 s bottom hold must not trip the default 3.5 s stuck rule once slow timeouts apply
  const e = SS.createSetEnd(); e.reset(0);
  const k = [{ name: "left_shoulder", x: 1, y: 1, score: 0.9 }];
  const counter = { top: 0, bottom: 1, smooth: 0.9 };
  e.update({ mode: "sets", reps: 1, t: 0, atTop: false, kps: k, counter, stuckMs: Slow.SET_END.stuckMs });
  let ended = null;
  for (let t = 100; t <= 4000; t += 100) ended = e.update({ mode: "sets", reps: 1, t, atTop: false, kps: k, counter, stuckMs: Slow.SET_END.stuckMs }) || ended;
  check("slow 3 s bottom hold does not end the set", ended == null, String(ended));
}

check("page: standard pace stays the default and existing mode buttons stay",
  html.includes('id="paceStandardBtn" aria-pressed="true"') && html.includes('id="modeSetsBtn" aria-pressed="false">OG push-ups</button>')
  && html.includes('id="modeLongBtn" aria-pressed="true">Plank Push Press TUT Set</button>'));
check("page: honey-gold guide, breath cues, side-camera setup, scientific TUT blurb, no history or country framing",
  /#slowPaceBar \{[^}]*background: #D4A017/.test(html) && /Inhale while lowering/.test(fs.readFileSync(path.join(__dirname, "..", "push-slow.js"), "utf8"))
  && /phone to the side/.test(html)
  && /id="tutScience">Time under tension is how long a muscle stays loaded\./.test(html)
  && /id="slowTutScience">Time under tension is how long a muscle stays loaded\./.test(html)
  && !/Soviet|Russia|USSR|FitBeacon|JUAV7bryQM0/i.test(html + fs.readFileSync(path.join(__dirname, "..", "push-slow.js"), "utf8")));
check("page: PFP cover still runs on every push-up pose frame",
  /ZabPfp\.frame\(vid, pose \? pose\.keypoints : \[\], tFrame\)/.test(html) && html.indexOf("ZabPfp.frame") < html.indexOf("pushCounter.update"));
check("page: slow TUT posts tutMs through the existing award path",
  /pushPaceIsSlow\(\) \? "sets" : pushMode/.test(html) && /awardZab\("pushups", id\), record\.tutMs > 0 \? awardZab\("tut", id\)/.test(html));
check("page: brand is Zabbadat only in the new user-facing files", !/Pona/i.test(html + fs.readFileSync(path.join(__dirname, "..", "push-slow.js"), "utf8")));
check("locked homepage hero h1 is unchanged", html.includes('<h1><span class="za-gold">Za</span>bbadat — health equity, gamified wellness, where real unaffiliated AI movement resides to go live &amp; grow your hive.</h1>'));

console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
