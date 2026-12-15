// Dec 14 false-end fix: wider bad-form / lost-tracking windows, a stall guard and a bad-frame minimum. Run: node test/plank-false-end-dec14.test.js
const P = require("../plank-session.js");
const R = [];
const check = (n, ok) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}`); R.push(!!ok); };
const K = (o, score = 0.9) => Object.entries(o).map(([name, [x, y]]) => ({ name, x, y, score }));
const pose = (hipDy = 0, kneeDy = 0, j = 0) => K({
  left_shoulder: [100 + j, 300], left_elbow: [105, 360], left_wrist: [110, 400],
  left_hip: [300 - j, 310 + hipDy], left_knee: [400, 315 + kneeDy + hipDy / 2], left_ankle: [500 + j, 320]
});
const good = pose(), sag = pose(60);
const knees = K({ left_shoulder: [100, 300], left_hip: [300, 310], left_knee: [330, 400], left_ankle: [450, 400] });
const jitter = (t) => pose(0, 0, Math.sin(t / 37) * 1.5 + Math.cos(t / 91));
const seq = (from, to, f, dt = 33) => { const a = []; for (let t = from; t < to; t += dt) a.push([t, f(t)]); return a; };
function run(frames) { const h = P.createPlankHold(); let r, ended = null; for (const [t, k] of frames) { r = h.update(k, t); if (r.ended && !ended) ended = { t, r }; } return { r, ended }; }

check("windows: bad form 5000, lost tracking 4000, dropout gap 1000, kneeAngle still 140", P.PLANK.badMs === 5000 && P.PLANK.missMs === 4000 && P.PLANK.gapMs === 1000 && P.PLANK.kneeAngle === 140);
// A bad stretch of 4.5 s that is then fixed no longer ends the set (it used to end at 2.5 s).
let o = run(seq(0, 20000, jitter).concat(seq(20000, 24500, () => sag), seq(24500, 40000, jitter)));
check("a 4.5 s sag that is fixed does not end the hold", !o.ended && o.r.phase === "holding");
o = run(seq(0, 30000, jitter).concat(seq(30000, 33800, () => []), seq(33800, 50000, jitter)));
check("3.8 s of lost tracking at 30 s that comes back does not end the hold", !o.ended && o.r.phase === "holding");
o = run(seq(0, 60000, jitter).concat(seq(60000, 64500, () => knees), seq(64500, 80000, jitter)));
check("4.5 s of knee-like frames at 60 s that clear does not end the hold", !o.ended && o.r.phase === "holding");
// Real breaks still end, once the wider windows have passed.
o = run(seq(0, 30000, jitter).concat(seq(30000, 40000, () => sag)));
check("a real sag still ends the hold after about 5 s, credit rolled back to the start of the bad stretch", o.ended && o.ended.r.reason === "sag" && o.ended.t - 30000 >= 5000 && o.ended.t - 30000 <= 5200 && Math.abs(o.ended.r.ms - 28500) < 120);
o = run(seq(0, 30000, jitter).concat(seq(30000, 40000, () => [])));
check("real lost tracking still ends after about 4 s (left_frame)", o.ended && o.ended.r.reason === "left_frame" && o.ended.t - 30000 >= 4000 && o.ended.t - 30000 <= 4300);
// Stall guard: a frozen camera / blocked page must not turn two frames into a verdict.
o = run(seq(0, 30000, jitter).concat([[30033, sag]], [[36000, sag]], seq(36033, 50000, jitter)));
check("two sag frames either side of a 6 s stall do not end the hold", !o.ended && o.r.phase === "holding");
o = run(seq(0, 30000, jitter).concat([[30033, []]], [[37000, []]], seq(37033, 50000, jitter)));
check("two missing frames either side of a 7 s stall do not end the hold", !o.ended && o.r.phase === "holding");
o = run(seq(0, 30000, jitter).concat(seq(30000, 31000, () => sag, 500), [[36000, sag]], seq(36033, 50000, jitter)));
check("a handful of sparse sag frames (fewer than 6) cannot end the hold", !o.ended);
// Single bad frames and short flicker never end anything.
o = run(seq(0, 120000, (t) => (Math.floor(t / 33) % 40 === 0 ? sag : jitter(t))));
check("a lone sag frame every 40th frame for 2 min: still holding", !o.ended && o.r.phase === "holding");
o = run(seq(0, 120000, (t) => (Math.floor(t / 33) % 60 < 6 ? [] : jitter(t))));
check("0.2 s dropout every 2 s for 2 min: still holding", !o.ended && o.r.phase === "holding");
// Credited time stays on the real clock across a stall.
o = run(seq(0, 20000, jitter).concat([[27000, good]], seq(27033, 40000, jitter)));
check("credited time keeps counting in real time across a 7 s stall", !o.ended && o.r.ms > 37000);
const failed = R.filter((x) => !x).length; console.log(`${R.length - failed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
