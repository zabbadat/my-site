// Tolerate bad form, catch surrender. Borderline form only warns. A blatant kneel or a full
// collapse ends the hold after its window. Weak knees and the far leg never end it.
// Run: node test/plank-surrender.test.js
const fs = require("fs"), path = require("path");
const P = require("../plank-session.js");
const SS = require("../push-session.js");
const SY = require("./lib/break-synth.js");
const R = [];
const check = (n, ok, info) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}${info && !ok ? " (" + info + ")" : ""}`); R.push(!!ok); };
const seq = (from, to, f, dt = 33) => { const a = []; for (let t = from; t < to; t += dt) a.push([t, typeof f === "function" ? f(t) : f]); return a; };
function run(frames) {
  const h = P.createPlankHold(); let r, ended = null;
  for (const [t, k] of frames) { r = h.update(k, t, { w: 640, h: 480 }); if (r.ended && !ended) ended = { t, r }; }
  return { r, ended };
}
const K = (o, score = 0.9) => Object.entries(o).map(([name, [x, y]]) => ({ name, x, y, score }));
const straight = (t, kneeScore) => {
  const j = Math.sin(t / 37);
  const k = K({
    left_shoulder: [80 + j, 220], left_elbow: [90, 310], left_wrist: [100, 390],
    left_hip: [300, 278], left_knee: [410, 332], left_ankle: [520, 385]
  });
  k.forEach((p) => { if (p.name === "left_knee") p.score = kneeScore == null ? 0.25 : kneeScore; });
  // Far side is noisier and, if it were trusted, would look folded. Its summed score stays lower.
  k.push({ name: "right_shoulder", x: 86, y: 226, score: 0.15 }, { name: "right_elbow", x: 96, y: 300, score: 0.12 },
    { name: "right_wrist", x: 106, y: 390, score: 0.1 }, { name: "right_hip", x: 200, y: 360, score: 0.2 },
    { name: "right_knee", x: 210, y: 390, score: 0.45 }, { name: "right_ankle", x: 280, y: 395, score: 0.2 });
  return k;
};
const dip = (t) => straight(t, 0.22 + (Math.floor(t / 33) % 5) * 0.015).map((p) => (Math.floor(t / 33) % 12 === 0 ? Object.assign({}, p, { score: 0.22 }) : p));
const sag = (t) => SY.kpsOf(SY.POSE.sag, { noise: 1.2 });
const knees = () => SY.kpsOf(SY.POSE.knees, { noise: 0 });
const collapse = () => SY.kpsOf(SY.POSE.collapse, { noise: 0 });

check("windows are explicit", P.PLANK.kneesMs === 2000 && P.PLANK.collapseMs === 2000 && P.PLANK.quitMs === 8000 && P.PLANK.kneeSure === 0.5 && P.PLANK.kneeAngle === 140 && P.PLANK.kneeWarn === 155 && P.PLANK.floorFrac === 0.12 && P.PLANK.collapseFloorFrac === 0.10 && P.PLANK.presentMin === 0.2);

{
  const { r, ended } = run(seq(0, 3000, (t) => straight(t, 0.9)).concat(seq(3000, 130000, (t) => straight(t, 0.22 + (t % 70) / 1000))));
  check("weak knee 0.22-0.29 on a straight body for 2 min does not end", !ended && r.phase === "holding" && r.frame === "ok" && r.ms > 120000, JSON.stringify({ frame: r.frame, phase: r.phase, ms: r.ms, reason: r.reason }));
}
{
  const { r, ended } = run(seq(0, 3000, (t) => straight(t, 0.9)).concat(seq(3000, 130000, dip)));
  check("confidence dips and a noisy far leg for 2 min do not end", !ended && r.phase === "holding" && r.ms > 120000, JSON.stringify({ frame: r.frame, phase: r.phase, ms: r.ms, reason: r.reason }));
}
{
  const { r, ended } = run(seq(0, 4000, (t) => straight(t, 0.9)).concat(seq(4000, 130000, sag)));
  check("borderline sag for 2 min warns only", !ended && r.phase === "holding" && r.warning && r.frame === "sag", JSON.stringify({ frame: r.frame, warning: r.warning, reason: r.reason }));
}
{
  const { ended } = run(seq(0, 4000, (t) => straight(t, 0.9)).concat(seq(4000, 12000, knees)));
  check("clear knees-down ends after about 2s", ended && ended.r.reason === "knees" && ended.t - 4000 >= 2000 && ended.t - 4000 <= 2600, JSON.stringify(ended && { t: ended.t, ms: ended.r.ms, reason: ended.r.reason }));
}
{
  const { ended } = run(seq(0, 4000, (t) => straight(t, 0.9)).concat(seq(4000, 12000, collapse)));
  check("full collapse ends after about 2s", ended && ended.r.reason === "collapse" && ended.t - 4000 >= 2000 && ended.t - 4000 <= 2600, JSON.stringify(ended && { t: ended.t, reason: ended.r.reason }));
}
{
  const alt = (t) => (Math.floor(t / 33) % 2 === 0 ? knees() : collapse());
  const h = P.createPlankHold({ filter: false });
  let ended = null, r;
  for (const [t, k] of seq(0, 4000, (t) => straight(t, 0.9)).concat(seq(4000, 9000, alt))) {
    r = h.update(k, t, { w: 640, h: 480 });
    if (r.ended && !ended) ended = { t, r };
  }
  check("alternating knees and collapse frames end after about 2s", ended && (ended.r.reason === "knees" || ended.r.reason === "collapse") && ended.t - 4000 >= 2000 && ended.t - 4000 <= 2600, JSON.stringify(ended && { t: ended.t, reason: ended.r.reason }));
}
{
  const h = P.createPlankHold();
  let r; for (const [t, k] of seq(0, 4000, (t) => straight(t, 0.9))) r = h.update(k, t, { w: 640, h: 480 });
  r = h.stop(4000);
  check("Stop ends the hold", r.ended && r.reason === "stopped" && r.ms > 2000);
}
{
  const stand = () => SY.kpsOf(SY.POSE.stand, { noise: 0 });
  const { ended } = run(seq(0, 4000, (t) => straight(t, 0.9)).concat(seq(4000, 7000, stand), seq(7000, 16000, () => [])));
  check("stand then leave the frame ends after the 8s quit", ended && ended.r.reason === "left_frame" && ended.t - 4000 >= 8000 && ended.t - 4000 <= 8600, JSON.stringify(ended && { t: ended.t, reason: ended.r.reason }));
}
{
  const still = straight(0, 0.9);
  const { r, ended } = run(seq(0, 130000, () => still));
  check("constant still frame for 2 min does not end", !ended && r.phase === "holding" && r.ms > 120000);
}
{
  const h = P.createPlankHold();
  const k = straight(3000, 0.24);
  let r; for (const [t, f] of seq(0, 3000, (t) => straight(t, 0.9))) r = h.update(f, t, { w: 640, h: 480 });
  r = h.update(k, 3033, { w: 640, h: 480 });
  check("debug row has raw scores, the knee angle field, and the rule", r.debug && r.debug.scores.left_knee === 0.24 && "knee" in r.debug && r.debug.rule == null, JSON.stringify(r.debug && { knee: r.debug.knee, rule: r.debug.rule, score: r.debug.scores && r.debug.scores.left_knee }));
}

// The push-up helper is unchanged unless the caller opts into plankSafe.
{
  const hip = { x: 280, y: 270, score: 0.9 }, an = { x: 520, y: 385, score: 0.9 }, sh = { x: 80, y: 220, score: 0.9 }, kn = { x: 400, y: 330, score: 0.22 };
  const bare = { minScore: 0.3, kneeAngle: 140, weakKneeMin: 0.28, floorFrac: 0.12, hipUpFrac: 0.18 };
  check("push-up kneesFallback without plankSafe still treats this hidden knee as knees", SS.kneesFallback(hip, kn, an, sh, 390, 0, bare) === true);
  check("the same call with plankSafe does not", SS.kneesFallback(hip, kn, an, sh, 390, 0, Object.assign({ plankSafe: true }, bare)) === false);
  check("push-up guard object still has hiddenKneeFold", SS.GUARD.hiddenKneeFold === true);
}
{
  const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
  const tick = html.slice(html.indexOf("async function plankTick"), html.indexOf("function newPlankHold"));
  check("page logs a debug row only when plankdebug=1", /function plankDebugOn\(\)/.test(html) && /plankdebug=1/.test(html) && /console\.log\("\[plank\]", r\.debug\)/.test(tick));
}

const failed = R.filter((x) => !x).length;
console.log(`\n${R.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
