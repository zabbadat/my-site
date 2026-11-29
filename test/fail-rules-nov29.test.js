// Owner rule (Nov 29, 2026): a push-up / tuck set fails ONLY on (1) knees physically on the ground, (2) a clear give-up (lay down
// flat on the floor like done, stand up / leave, End set) and (3) the hip sag check, unchanged (sagDeg 35, sagMs 1500, "Collapsed").
// Shakiness, a slightly arched back, pike, elbows down and the chest alone at the floor never fail. Sets watch and the hold watch.
// Run: node test/fail-rules-nov29.test.js
const SS = require("../push-session.js"), C = require("../push-challenge.js"), SY = require("./lib/break-synth.js");
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? "PASS " : "FAIL ") + n + (x ? "  " + x : "")); };
let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
const shake = (P, a) => Object.fromEntries(Object.entries(P).map(([k, [x, y]]) => [k, [x + a * rnd(), y + a * rnd()]]));
const T = SY.POSE.top, B = SY.POSE.bottom;
const with_ = (o) => Object.assign({}, T, o);
const arch = with_({ hip: [345, 283] });           // hips 20 px under the plank line
const chestOnly = with_({ nose: [168, 333], shoulder: [205, 336], elbow: [250, 330], hip: [345, 300] }); // chest at the hands, hips held up
const elbowsDown = with_({ shoulder: [205, 320], elbow: [240, 338], nose: [168, 316] });
// the sag at the 35-degree line: body line from the first-rep baseline (top ~176 deg) dropping past 35 deg
const lineOf = (P) => SS.formFeatures(SY.kpsOf(P, { noise: 0 }), 0.3).line;
const WATCHES = [["Sets", () => SS.createFailureWatch({ startGraceMs: SS.START_GRACE_MS }), (t) => ({ frameW: 640, atTop: t < 9000, reps: 3 })],
  ["Hold (2:00 / tuck hold)", () => SS.createFailureWatch(C.HOLD_FAIL_OPTS), (t) => (t < 1500 ? { frameW: 640, atTop: true, reps: 1 } : { frameW: 640, atTop: false, reps: 2 })]];
for (const [name, make, ex] of WATCHES) {
  const run = (poseAt, ms = 40000) => { const w = make(); w.reset(0); for (let t = 0; t <= ms; t += 1000 / 30) { const f = w.update(SY.kpsOf(poseAt(t)), t, 0, ex(t)); if (f) return { f, t: Math.round(t) }; } return null; };
  const after = (P, from = 9000) => (t) => (t < from ? T : typeof P === "function" ? P(t) : P);
  check(`${name}: steady plank 40 s: no fail`, run(() => T) === null);
  check(`${name}: shaky plank (+-10 px every point, every frame) 40 s: no fail`, run(() => shake(T, 20)) === null);
  check(`${name}: slightly arched back (hips 20 px low, body line ${Math.round(lineOf(arch))} vs ${Math.round(lineOf(T))} deg): no fail`, run(after(arch)) === null);
  check(`${name}: shaky AND slightly arched: no fail`, run(after((t) => shake(arch, 20))) === null);
  check(`${name}: pike (hips high): no fail`, run(after(SY.POSE.pike)) === null);
  check(`${name}: elbows down at the floor: no fail`, run(after(elbowsDown)) === null);
  check(`${name}: chest at the floor 30 s with the hips held up: no fail (old 4 s chest collapse removed)`, run(after(chestOnly)) === null);
  { const r = run(after(SY.POSE.sag)); check(`${name}: hip sag past 35 deg (line ${Math.round(lineOf(SY.POSE.sag))} deg) held: fails 'collapse' ('${SS.FAIL_TEXT.collapse}') after ~1.5 s`, r && r.f === "collapse" && r.t - 9000 >= 1500 && r.t - 9000 < 2600 && SS.FAIL_TEXT.collapse === "Collapsed", JSON.stringify(r)); }
  { const r = run(after((t) => (t < 9000 + 1200 ? SY.POSE.sag : T))); check(`${name}: hip sag only 1.2 s then back up: no fail`, r === null, JSON.stringify(r)); }
  { const r = run(after(SY.POSE.knees)); check(`${name}: knees on the ground: fails 'knees'`, r && r.f === "knees", JSON.stringify(r)); }
  { const r = run(after(SY.POSE.collapse)); check(`${name}: lay down flat (chest and hips on the floor), no push: 'gaveup' ('${SS.FAIL_TEXT.gaveup}') after 5 s`, r && r.f === "gaveup" && r.t - 9000 >= 5000 && r.t - 9000 < 6000, JSON.stringify(r)); }
  { const r = run(after((t) => ((t - 9000) % 6000 < 3000 ? SY.POSE.collapse : T))); check(`${name}: flat on the floor 3 s then back up, repeated: no fail`, r === null, JSON.stringify(r)); }
  { const r = run(after(B)); check(`${name}: parked at the bottom of a chest-down rep (hips up): never a lay-down`, !r || r.f !== "gaveup", JSON.stringify(r)); }
  { const grind = (t) => { const f = Math.min(1, (t - 9000) / 12000); const o = {}; for (const j of Object.keys(T)) o[j] = [SY.POSE.collapse[j][0] + (T[j][0] - SY.POSE.collapse[j][0]) * f, SY.POSE.collapse[j][1] + (T[j][1] - SY.POSE.collapse[j][1]) * f]; return o; };
    const r = run(after(grind)); check(`${name}: slow 12 s grind up from flat on the floor: never 'gaveup'`, !r || r.f !== "gaveup", JSON.stringify(r)); }
  { const r = run(after(SY.POSE.stand)); check(`${name}: stood up: give-up 'standing'`, r && r.f === "standing", JSON.stringify(r)); }
  // ---- knees: down ONLY when a seen knee is on the floor line (hands, y 340) for a full 1 s (owner, 6:09 PM) ----
  const bentAir = with_({ hip: [380, 205], knee: [420, 280], ankle: [520, 300] }); // knees bent ~129 deg (under the 140 deg angle), 60 px above the hand line
  const kneeDeg = (P) => { const v1 = [P.hip[0] - P.knee[0], P.hip[1] - P.knee[1]], v2 = [P.ankle[0] - P.knee[0], P.ankle[1] - P.knee[1]]; return Math.round(Math.acos((v1[0] * v2[0] + v1[1] * v2[1]) / Math.hypot(...v1) / Math.hypot(...v2)) * 180 / Math.PI); };
  { const r = run(after(bentAir), 40000); check(`${name}: bent knees (${kneeDeg(bentAir)} deg) 60 px above the hand line for 31 s: never fails`, r === null, JSON.stringify(r)); }
  { const r = run(after((t) => shake(bentAir, 20)), 40000); check(`${name}: shaky (+-10 px) with the knees up for 31 s: never fails`, r === null, JSON.stringify(r)); }
  { const r = run(after(SY.POSE.knees)); check(`${name}: knee on the floor line held: fails 'knees' ('${SS.FAIL_TEXT.knees}') after a full 1 s`, r && r.f === "knees" && r.t - 9000 >= 1000 && r.t - 9000 < 1600 && SS.FAIL_TEXT.knees === "Knees down", JSON.stringify(r)); }
  { const r = run(after((t) => (t < 9800 ? SY.POSE.knees : T))); check(`${name}: knee on the floor 0.8 s, then lifted: no fail`, r === null, JSON.stringify(r)); }
  { const sag80 = with_({ hip: [345, 343] }); const r = run(after(sag80)); check(`${name}: 80 px hip sag reports 'collapse' ('Collapsed'), not 'knees'`, r && r.f === "collapse", JSON.stringify(r)); }
  { const hidden = (t) => SY.kpsOf(SY.POSE.knees).map((k) => (/knee/.test(k.name) ? Object.assign({}, k, { score: 0.1 }) : k));
    const w = make(); w.reset(0); let r = null; for (let t = 0; t <= 20000 && !r; t += 1000 / 30) { const f = w.update(t < 9000 ? SY.kpsOf(T) : hidden(t), t, 0, ex(t)); if (f) r = { f, t }; }
    check(`${name}: kneel with the knees not seen (score 0.1): never 'knees'`, !r || r.f !== "knees", JSON.stringify(r)); }
  { const noWr = (t) => SY.kpsOf(SY.POSE.knees).filter((k) => !/wrist/.test(k.name));
    const w = make(); w.reset(0); let r = null; for (let t = 0; t <= 20000 && !r; t += 1000 / 30) { const f = w.update(t < 9000 ? SY.kpsOf(T) : noWr(t), t, 0, ex(t)); if (f) r = { f, t }; }
    check(`${name}: kneel with no wrists seen (no floor line): never 'knees'`, !r || r.f !== "knees", JSON.stringify(r)); }
}
check("rules: knees-on-floor only (kneeFloorOnly), endOn has no form / elbows, sag and layDown on; sag 35 deg / 1500 ms unchanged; hold opts only neverSeenMs",
  SS.FAIL.kneeFloorOnly === true && !SS.GUARD.kneeFloorOnly && !("form" in SS.FAIL.endOn) && !("elbows" in SS.FAIL.endOn) && SS.FAIL.endOn.sag === true && SS.FAIL.endOn.layDown === true && SS.FAIL.sagDeg === 35 && SS.FAIL.sagMs === 1500 && JSON.stringify(C.HOLD_FAIL_OPTS) === '{"neverSeenMs":15000}');
check("TUT rules untouched: TUT_DONE 80 s / 10 reps, HOLD_REWARD 30 s / 0.5, HOLD_CHALLENGE 120 s", SS.TUT_DONE.minMs === 80000 && SS.TUT_DONE.minReps === 10 && SS.HOLD_REWARD.holdMs === 30000 && SS.HOLD_REWARD.zab === 0.5 && C.HOLD_CHALLENGE.durationMs === 120000);
console.log(`\n${pass} passed, ${fail} failed`); if (fail) process.exit(1);
