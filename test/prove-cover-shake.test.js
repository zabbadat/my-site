// Handheld selfie-range cover: face stays covered under 3 Hz ±70 px shake and missed detections,
// with no rapid radius pulsing. Run: node test/prove-cover-shake.test.js
const fs = require("fs"), path = require("path");
const PS = require("../prove-stream.js");
const R = [];
const check = (n, ok, why) => { console.log((ok ? "PASS" : "FAIL") + "  " + n + (ok || !why ? "" : " :: " + why)); R.push(!!ok); };
const page = fs.readFileSync(path.join(__dirname, "..", "prove.html"), "utf8");

check("pre-live tip on /prove: Prop or mount your phone steady for the tightest face cover.",
  /id="proveSteadyTip"/.test(page) && /Prop or mount your phone steady for the tightest face cover\./.test(page));
check("Live from the hive stays on /prove near Go Live", /id="liveFromHiveProve"/.test(page) && /Live from<br>the hive\./.test(page));

function covered(face, s) {
  if (!s) return false;
  return Math.hypot(face.x - s.x, face.y - s.y) + face.r <= s.r + 0.05;
}

{
  const m = PS.createCoverMotion();
  const base = { x: 360, y: 420, r: 92 };
  m.setTarget(base, 0);
  let worst = 0, uncovered = 0, flips = 0, prevDir = 0, prevR = m.sample(0).r;
  const radii = [];
  let lastFace = base;
  for (let t = 16; t <= 4000; t += 16) {
    const shake = 70 * Math.sin(2 * Math.PI * 3 * (t / 1000));
    const miss = t > 400 && (t % 480) < 48; // brief detector dropouts after the cover has locked
    const face = { x: base.x + shake, y: base.y + shake * 0.35, r: 92 + 6 * Math.sin(2 * Math.PI * 3 * (t / 1000) + 0.7) };
    const s = miss ? m.step(null, t) : m.step(face, t);
    const need = miss ? lastFace : face;
    if (!miss) lastFace = face;
    if (!covered(need, s)) {
      const gap = s ? Math.hypot(need.x - s.x, need.y - s.y) + need.r - s.r : 999;
      worst = Math.max(worst, gap); uncovered++;
    }
    if (s && t >= 800) {
      radii.push(s.r);
      const d = s.r - prevR;
      const dir = d > 1.2 ? 1 : d < -1.2 ? -1 : 0;
      if (dir && prevDir && dir !== prevDir) flips++;
      if (dir) prevDir = dir;
      prevR = s.r;
    } else if (s) prevR = s.r;
  }
  const span = radii.length ? Math.max.apply(null, radii) - Math.min.apply(null, radii) : 999;
  check("handheld 3 Hz ±70 px shake + missed detections: face stays fully covered (worst gap " + worst.toFixed(2) + " px, misses " + uncovered + ")", uncovered === 0 && worst <= 0.05);
  check("handheld shake: no rapid radius pulsing (direction flips " + flips + ", span " + span.toFixed(1) + " px)", flips <= 6 && span < 24);
}

{
  const m = PS.createCoverMotion();
  m.setTarget({ x: 200, y: 200, r: 80 }, 0);
  m.setTarget({ x: 270, y: 200, r: 80 }, 33); // 70 px selfie jump
  const s = m.sample(49);
  const gap = Math.hypot(270 - s.x, 200 - s.y) + 80 - s.r;
  check("fast selfie jump: contain() after setTarget keeps the new circle covered (gap " + gap.toFixed(2) + ")", gap <= 0.05);
}

{
  const m = PS.createCoverMotion();
  m.setTarget({ x: 100, y: 100, r: 70 }, 0);
  m.miss(40);
  const s = m.sample(80);
  const gap = Math.hypot(100 - s.x, 100 - s.y) + 70 - s.r;
  check("missed detection: contain() still runs while lostAt is set (gap " + gap.toFixed(2) + ")", s && gap <= 0.05);
}

const failed = R.filter((x) => !x).length;
console.log("\n" + (R.length - failed) + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
