// A proper still plank must keep running past a stored personal record and must not end as frozen/repeat.
// Run: node test/plank-hold-past-record.test.js
const fs = require("fs"), path = require("path");
const P = require("../plank-session.js");
const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
const R = []; const check = (n, ok, extra) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}${extra ? "  " + extra : ""}`); R.push(!!ok); };
const K = (o, score = 0.9) => Object.entries(o).map(([name, [x, y]]) => ({ name, x, y, score }));
const pose = (t = 0) => {
  const j = Math.sin(t / 800) * 0.15; // tiny live jitter, far below a form break
  return K({ left_shoulder: [90 + j, 240], left_hip: [270 - j, 246], left_knee: [390, 250], left_ankle: [490 + j, 252], left_elbow: [100, 300], left_wrist: [120, 320] });
};
const still = () => K({ left_shoulder: [90, 240], left_hip: [270, 246], left_knee: [390, 250], left_ankle: [490, 252], left_elbow: [100, 300], left_wrist: [120, 320] });
const D = { w: 640, h: 480 };
const recordMs = 20000;

function run(hold, from, to, f, dt = 33) {
  let r;
  for (let t = from; t < to; t += dt) r = hold.update(f(t), t, D);
  return r;
}

{ const h = P.createPlankHold({ cue: true });
  let r = run(h, 0, 1800, pose);
  check("lock-in enters cue after the 1.5 s ready", r.phase === "cue" && r.ms === 0, r && r.phase);
  check("begin() starts the clock", h.begin(1800) === true);
  r = run(h, 1833, recordMs + 45000, pose);
  check("still hold keeps running 45 s past a 20 s personal record", r.phase === "holding" && !r.ended && r.ms > recordMs + 40000, r && `${r.phase} ${r.reason} ${r.ms}`);
  check("that hold did not end as frozen, repeat, or any other reason", !r.ended && !r.reason, r && r.reason);
}

{ const h = P.createPlankHold({ cue: true });
  run(h, 0, 1800, still);
  h.begin(1800);
  const r = run(h, 1833, 1800 + 90000, still);
  check("a perfectly still identical-keypoint plank still runs past 90 s (liveness may flag frozen, the hold does not end)", r.phase === "holding" && !r.ended && r.ms >= 88000, r && `${r.phase} ${r.reason} ${r.ms}`);
}

{ const live = P.createLiveness();
  let flag = null;
  for (let t = 0; t < 10000; t += 33) { const f = live.update(still(), t, 200); if (f) flag = f; }
  check("liveness detector can still flag a frozen photo-like input", flag === "frozen" || flag === "repeat", flag);
}

check("prUpdate('plank') runs only inside plankEnded, never mid-hold",
  /function plankEnded\(r\) \{[\s\S]*?prUpdate\("plank"/.test(html)
  && html.split('prUpdate("plank"').length === 2);
check("plankTick does not end the hold for frozen or repeat reasons",
  /if \(r\.ended && r\.reason !== "frozen" && r\.reason !== "repeat"\) plankEnded\(r\)/.test(html));
check("native frozen/repeat are not treated as form-fail end reasons",
  /const NATIVE_PLANK_REASONS = \["sag", "pike", "knees", "standing", "left_frame", "collapse", "stopped"\]/.test(html)
  && !/NATIVE_PLANK_REASONS = \[[^\]]*frozen/.test(html));

const fails = R.filter((x) => !x).length;
console.log(`\n${R.length - fails}/${R.length} passed`);
process.exit(fails ? 1 : 0);
