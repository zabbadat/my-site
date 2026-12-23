// Prove face cover: smooth tracking, no breath, head-sized disc. Run: node test/prove-cover-motion.test.js
const PS = require("../prove-stream.js");
const R = [];
const check = (n, ok, why) => { console.log((ok ? "PASS" : "FAIL") + "  " + n + (ok || !why ? "" : " :: " + why)); R.push(!!ok); };
const K = (name, x, y, score) => ({ name: name, x: x, y: y, score: score == null ? 0.9 : score });
function body(cx, cy, s) {
  s = s || 1;
  return [K("nose", cx, cy), K("left_eye", cx - 14 * s, cy - 12 * s), K("right_eye", cx + 14 * s, cy - 12 * s),
    K("left_ear", cx - 30 * s, cy - 5 * s), K("right_ear", cx + 30 * s, cy - 5 * s),
    K("left_shoulder", cx - 75 * s, cy + 95 * s), K("right_shoulder", cx + 75 * s, cy + 95 * s)];
}
function faceR(kps) {
  const face = kps.filter((k) => /nose|eye|ear/.test(k.name));
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  face.forEach((k) => { x1 = Math.min(x1, k.x); y1 = Math.min(y1, k.y); x2 = Math.max(x2, k.x); y2 = Math.max(y2, k.y); });
  const c = { x: (x1 + x2) / 2, y: (y1 + y2) / 2 };
  return face.reduce((m, k) => Math.max(m, Math.hypot(k.x - c.x, k.y - c.y)), 0);
}
check("head margin is 1.15, the head is 1.30 times the face-landmark radius, and selfie safety pad is 1.10", PS.P.headMargin === 1.15 && PS.P.headFromFace === 1.30 && PS.P.safetyPad === 1.10);
{
  const kps = body(400, 220, 1), c = PS.coverFor(kps, 1280, 720), fr = faceR(kps), head = fr * 1.30;
  check("cover is 1.15 times the estimated head plus 10% safety pad (1.6445 times the face extent)", c && Math.abs(c.r / head - 1.15 * 1.10) < 0.03 && Math.abs(c.r / fr - 1.495 * 1.10) < 0.04, JSON.stringify({ r: c && c.r, fr: fr, vsFace: c && c.r / fr, vsHead: c && c.r / head }));
  const eyes = kps.filter((k) => /eye|nose|ear/.test(k.name));
  check("that disc still contains the eyes, nose and ears", eyes.every((k) => Math.hypot(k.x - c.x, k.y - c.y) <= c.r + 0.5));
}
check("a still cover does not breathe: radius stays flat over 3.5 s", (() => {
  const m = PS.createCoverMotion(), c = { x: 200, y: 160, r: 70 };
  const rs = [];
  for (let t = 0; t <= 3500; t += 16) rs.push(m.step(c, t).r);
  return Math.max.apply(null, rs) - Math.min.apply(null, rs) < 0.05;
})());
function noisyRun(fps) {
  const m = PS.createCoverMotion();
  let seed = 3;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const dt = 1000 / fps, steps = [];
  let shown = null;
  for (let t = 0; t <= 4000; t += dt) {
    const c = { x: 300 + (rnd() - 0.5) * 10, y: 200 + (rnd() - 0.5) * 10, r: 80 + (rnd() - 0.5) * 8 };
    m.setTarget(c, t);
    for (let u = t; u < t + dt; u += 16) {
      const s = m.sample(u + 16);
      if (shown) steps.push(Math.hypot(s.x - shown.x, s.y - shown.y));
      shown = s;
    }
  }
  return steps;
}
[10, 30].forEach((fps) => {
  const steps = noisyRun(fps);
  const max = Math.max.apply(null, steps);
  check("noisy detections at " + fps + " fps: each 16 ms paint step stays under 12 px (max " + max.toFixed(2) + ")", max < 12);
});
check("a step input does not overshoot or ring", (() => {
  const m = PS.createCoverMotion();
  m.setTarget({ x: 0, y: 0, r: 50 }, 0);
  const xs = [];
  for (let t = 0; t <= 800; t += 16) { m.setTarget({ x: 40, y: 0, r: 50 }, t); xs.push(m.sample(t).x); }
  let mono = true, past = false;
  for (let i = 1; i < xs.length; i++) { if (xs[i] + 0.001 < xs[i - 1]) mono = false; if (xs[i] > 40.05) past = true; }
  return mono && !past && xs[xs.length - 1] > 30;
})());
check("a dropped detection holds the last disc, and a long loss lets it go", (() => {
  const m = PS.createCoverMotion();
  const a = m.step({ x: 10, y: 20, r: 40 }, 0);
  const b = m.step(null, 400);
  const c = m.step(null, 400 + 1200);
  return a && b && Math.hypot(b.x - a.x, b.y - a.y) < 1 && b.r > 39 && c === null;
})());
check("there is no breath multiplier on the motion", !/pulseAmp|1 - Math\.cos\(2 \* Math\.PI/.test(require("fs").readFileSync(require("path").join(__dirname, "..", "prove-stream.js"), "utf8")));

const failed = R.filter((x) => !x).length;
console.log("\n" + (R.length - failed) + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
