// Gyatt Limbo Squat face cover: the limbo mode uses the SAME shared pfp.js (no fork, no new cover): ZabPfp.prepare / input /
// frame / clear on #sqVid (production OPEN_IDS), the same tracker (One Euro follow, sizing, low-confidence and lost-head
// holds). Here the shared tracker and cover rules are driven with limbo poses (front view, 640x480 display px, 30 fps pose):
// the face (nose, eyes, ears + a head-top estimate) stays inside the cover standing, at the squat bottom, mid-pulse, and
// when tracking confidence drops. The line is cut out around the same head circle (lastHead) so the cover reads on top.
const PF = require("../pfp.js");
const { pose } = require("./lib/squat-synth.js");
const fs = require("fs"), path = require("path"), pg = fs.readFileSync(path.join(__dirname, "..", "limbo-page.js"), "utf8");
const R = []; const check = (n, ok, why) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || why == null ? "" : " :: " + why}`); R.push(!!ok); };
const W = 640, H = 480, FACE = ["nose", "left_eye", "right_eye", "left_ear", "right_ear"];
// true face points + the top of the head (ear line minus 0.85 x ear-to-ear width), from the TRUE pose (not the one the tracker saw)
function faceMargin(c, kps, noTop) {
  const b = Object.fromEntries(kps.map((k) => [k.name, k]));
  if (noTop) return Math.min(...FACE.map((k) => c.r - Math.hypot(b[k].x - c.x, b[k].y - c.y)));
  const w = Math.abs(b.left_ear.x - b.right_ear.x), top = { x: (b.left_ear.x + b.right_ear.x) / 2, y: (b.left_ear.y + b.right_ear.y) / 2 - 0.85 * w };
  return Math.min(...FACE.map((k) => b[k]).concat([top]).map((p) => c.r - Math.hypot(p.x - c.x, p.y - c.y)));
}
// a set: stand 2 s, squat down over 1.5 s, hold 2 s, pulse (+-0.12, 0.7 s) 6 s; optional low-confidence window
function runSet(o) {
  o = o || {};
  const tr = PF.createTracker(); tr.open(W, H, 0);
  const out = { stand: Infinity, down: Infinity, bottom: Infinity, pulse: Infinity, low: Infinity, lowFrames: 0, frames: 0 };
  for (let t = 0; t < 11500; t += 33) {
    let d = 0, phase = "stand";
    if (t >= 2000 && t < 3500) { d = 0.8 * (t - 2000) / 1500; phase = "down"; }
    else if (t >= 3500 && t < 5500) { d = 0.8; phase = "bottom"; }
    else if (t >= 5500) { d = 0.8 + 0.12 * Math.sin(2 * Math.PI * (t - 5500) / 700); phase = "pulse"; }
    if (o.deep && t >= 3500) d += 0.4; // deep squat: hips well below the knees
    const truth = pose(d, { noise: o.noise || 0 });
    const low = o.low && t >= o.low[0] && t < o.low[1];
    const seen = low ? truth.map((k) => FACE.includes(k.name) ? Object.assign({}, k, { score: 0.1 }) : k) : truth;
    tr.step(seen, t, W, H, t);
    for (const s of [t, t + 8, t + 16, t + 25]) { // screen refreshes between pose frames (the cover is drawn every refresh)
      const c = tr.at(s); if (!c) { out[phase] = -1; continue; }
      const m = faceMargin(c, truth, o.noTop);
      if (t > 400) { out[phase] = Math.min(out[phase], m); if (low) { out.low = Math.min(out.low, m); out.lowFrames++; } out.frames++; }
    }
  }
  return out;
}
const a = runSet();
check(`standing: face + head top inside the shared cover (min margin ${a.stand.toFixed(1)} px)`, a.stand > 0);
check(`going down: inside (min margin ${a.down.toFixed(1)} px)`, a.down > 0);
check(`squat bottom (hold): inside (min margin ${a.bottom.toFixed(1)} px)`, a.bottom > 0);
check(`mid-pulse (bounce +-0.12 thigh every 0.7 s): inside on every screen refresh (min margin ${a.pulse.toFixed(1)} px)`, a.pulse > 0);
const n = runSet({ noise: 2 });
check(`with 2 px landmark jitter: inside everywhere (min margins ${[n.stand, n.down, n.bottom, n.pulse].map((x) => x.toFixed(1)).join(" / ")} px)`, Math.min(n.stand, n.down, n.bottom, n.pulse) > 0);
const dp = runSet({ deep: true });
check(`deep squat (hips well below the knees) + pulses: inside (min margin ${Math.min(dp.bottom, dp.pulse).toFixed(1)} px)`, Math.min(dp.bottom, dp.pulse) > 0);
const lo = runSet({ low: [4000, 5000], noTop: true }), lp = runSet({ low: [7000, 8500], noTop: true });
const loT = runSet({ low: [4000, 5000] });
console.log(`INFO  low confidence, head-top estimate margin (shoulder fallback, same in every mode): ${loT.low.toFixed(1)} px`);
check(`face confidence drops to 0.1 for 1 s at the bottom: the cover stays on and covers every face point (min margin ${lo.low.toFixed(1)} px over ${lo.lowFrames} refreshes)`, lo.low > 0 && lo.lowFrames > 50);
check(`face confidence drops for 1.5 s mid-pulse: stays on and covers every face point (min margin ${lp.low.toFixed(1)} px)`, lp.low > 0);
{ const tr = PF.createTracker(); tr.open(W, H, 0); let t = 0; for (; t < 3000; t += 33) tr.step(pose(0.8), t, W, H, t); const before = tr.at(t);
  for (; t < 8000; t += 33) tr.step([], t, W, H, t); const c = tr.at(t);
  check(`tracking lost for 5 s at the bottom: the cover holds the last spot, face still inside (margin ${faceMargin(c, pose(0.8)).toFixed(1)} px)`, c && faceMargin(c, pose(0.8)) > 0 && Math.abs(c.x - before.x) < 2); }
check("coverFromPose (the shield's per-frame lock rule) locks on every limbo pose: standing, bottom, mid-pulse, deep", [0, 0.8, 0.92, 1.2].every((d) => { const c = PF.coverFromPose(pose(d), W, H); return c && faceMargin(c, pose(d)) > 0; }));
check("limbo page uses the shared pfp.js only: prepare / input / frame / clear on #sqVid; no own cover, no fork", /window\.ZabPfp\.prepare\(vid0\)/.test(pg) && /window\.ZabPfp\.input\(vid, det\)/.test(pg) && /window\.ZabPfp\.frame\(vid, kps, t\)/.test(pg) && /window\.ZabPfp\.clear\("sqVid"\)/.test(pg) && !/createTracker|coverFromPose|headCircle|drawLogo|pfp-cover/.test(pg));
check("the fire line is cut out around the cover's own head circle (ZabPfp.lastHead) so the PFP draws over the line", /ZabPfp\.lastHead\("sqVid", performance\.now\(\)\)/.test(pg) && /destination-out/.test(pg));
const nf = R.filter((x) => !x).length; console.log(`\n${R.length - nf}/${R.length} passed`); process.exit(nf ? 1 : 0);
