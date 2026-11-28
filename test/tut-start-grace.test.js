// Nov 28 2026 (owner): on the TUT side a set would not start. Since the Nov 25 give-up detector, a set that had counted no rep
// yet could end on the spot from set-up alone: not in view for 6 s ("Out of frame"), or rising into plank read as standing.
// Fix: set-up grace (START_GRACE_MS) before the first rep. Real give-ups still end a set once the user is in it.
// Run: node test/tut-start-grace.test.js
const SS = require("../push-session.js"), TB = require("../tut-battle.js"), SY = require("./lib/push-synth.js");
let pass = 0, fail = 0;
const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? "PASS " : "FAIL ") + n + (x != null ? "  [" + x + "]" : "")); };
const G = SS.START_GRACE_MS;
check("grace is 8 s", G === 8000, G);
// scenario driver: body(t) -> keypoints ([] = not in view); reps(t) -> counter reps at t
function runWatch(opts, body, reps, T) {
  const w = SS.createFailureWatch(opts); w.reset(0); let r = null;
  for (let t = 0; t <= T && !r; t += 33) r = w.update(body(t), t, 128, { frameW: 640, reps: reps ? reps(t) : 0, atTop: false });
  return r;
}
const plank = (t) => SY.frameFor(0, SY.BASE, t);
const risingIntoPlank = (t) => SY.frameFor(0, Object.assign({}, SY.BASE, { topY: SY.BASE.topY + Math.max(0, 1 - t / 1500) * 110 }), t);
const unseenUntil = (ms) => (t) => (t < ms ? [] : plank(t));
// 1. not in view for the first 7 s after Go, then in plank
check("no grace (old behaviour): not in view for 7 s ends the 0-rep set as frame", runWatch({}, unseenUntil(7000), null, 12000) === "frame");
check("grace: not in view until 7 s, then in plank: no end", runWatch({ startGraceMs: G }, unseenUntil(7000), null, 20000) === null);
check("grace: visible only from 10 s (past the grace + 6 s never-seen is not reached by 14 s): no end by 14 s", runWatch({ startGraceMs: G }, unseenUntil(10000), null, 14000) === null);
check("grace: never in view at all still ends as frame (after grace + 6 s)", runWatch({ startGraceMs: G }, () => [], null, 20000) === "frame");
// 2. rising from the floor into plank right after Go
const noGraceRise = runWatch({}, risingIntoPlank, null, 6000);
check("grace: rising from the floor into plank at Go: no end", runWatch({ startGraceMs: G }, risingIntoPlank, null, 20000) === null, "no-grace result: " + noGraceRise);
// 3. once a rep has counted, a real walk-out still ends the set quickly (grace is lifted by the first rep)
{ const body = (t) => (t < 3000 ? plank(t) : []); const reps = (t) => (t >= 1500 ? 1 : 0);
  check("grace lifted by rep 1: walking out of frame ends the set as frame", runWatch({ startGraceMs: G }, body, reps, 9000) === "frame"); }
// 4. 0 reps, in plank, then leaves after the grace: still ends
{ const body = (t) => (t < 9000 ? plank(t) : []);
  check("0 reps, in view through the grace, then leaves: ends as frame", runWatch({ startGraceMs: G }, body, null, 16000) === "frame"); }
// 5. kneel during set-up never ends it; kneel after the grace (still 0 reps) does
{ const K = (o) => Object.entries(o).map(([name, [x, y]]) => ({ name, x, y, score: 0.9 }));
  const kneel = () => K({ left_shoulder: [256, 170], right_shoulder: [384, 170], left_wrist: [240, 370], right_wrist: [400, 370], nose: [320, 140], left_hip: [300, 345], left_knee: [310, 362], right_hip: [340, 345], right_knee: [330, 362] });
  const early = (t) => (t < 4000 ? kneel() : plank(t));
  check("grace: knees on the floor for the first 4 s (getting set): no end", runWatch({ startGraceMs: G }, early, null, 20000) === null);
  check("old behaviour: the same 4 s kneel ended it", runWatch({}, early, null, 20000) === "knees");
  check("grace: kneeling past the grace ends it", runWatch({ startGraceMs: G }, () => kneel(), null, 14000) === "knees"); }
// 5b. the 2-minute hold: kneel / stand stay immediate (hold time is credited); only "not in view yet" gets longer (15 s)
{ const HF = require("../push-challenge.js").HOLD_FAIL_OPTS;
  const run = (body, T) => { const w = SS.createFailureWatch(HF); w.reset(0); let r = null; for (let t = 0; t <= T && !r; t += 33) r = w.update(body(t), t, 128, { frameW: 640, reps: 2, atTop: false }); return r; };
  check("2-minute hold: not in view until 7 s then plank: no end (was 'frame' at 6 s)", run(unseenUntil(7000), 20000) === null);
  check("2-minute hold: never in view still ends as frame (15 s)", run(() => [], 20000) === "frame");
  check("2-minute hold: leaves the frame after being seen: still ends fast", run((t) => (t < 2000 ? plank(t) : []), 8000) === "frame"); }
// 6. TUT Battle judge
{ const run = (opts, body, reps, T) => { const j = TB.createJudge(SS.createPostureGuard({ holdMs: TB.RULES.postureHoldMs }), opts); j.reset(0); let r = null;
    for (let t = 0; t <= T && !r; t += 33) r = j.update(body(t), t, 128, 640, false, { reps: reps ? reps(t) : 0 }); return r; };
  check("battle, no grace: not in view for 7 s loses as frame", run({}, unseenUntil(7000), null, 12000) === "frame");
  check("battle, grace: not in view until 7 s then plank: no loss", run({ startGraceMs: G }, unseenUntil(7000), null, 20000) === null);
  check("battle, grace: after rep 1, walking out of frame still loses", run({ startGraceMs: G }, (t) => (t < 3000 ? plank(t) : []), (t) => (t >= 1500 ? 1 : 0), 9000) === "frame");
  check("battle, grace: never in view still loses after the grace", run({ startGraceMs: G }, () => [], null, 20000) === "frame"); }
// 7. the page wires the grace into the solo TUT/Sets watch and the battle judge (and passes the battle rep count)
{ const html = require("fs").readFileSync(require("path").join(__dirname, "../index.html"), "utf8");
  check("page: solo failWatch is created with START_GRACE_MS", /const failWatch = .*createFailureWatch\(\{ startGraceMs: window\.ZabbadatSession\.START_GRACE_MS \}\)/.test(html));
  check("page: battle judge gets the grace and the battle rep count", /createJudge\(.*\{ startGraceMs: window\.ZabbadatSession\.START_GRACE_MS \}\)/.test(html) && /tbJudge\.update\(kps, now, .*\{ reps: tbMine\.reps \}\)/.test(html)); }
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
