// Gyatt Limbo Squat logic (limbo-squat-session.js): line placement from the standing pose, under / over the line,
// pulse counting, sumo stance check, depth anti-cheat, pauses vs give-ups, goal, front and back camera (mirroring).
const L = require("../limbo-squat-session.js");
const { pose } = require("./lib/squat-synth.js");
let pass = 0, fail = 0;
const check = (n, ok, why) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || why == null ? "" : " :: " + why}`); ok ? pass++ : fail++; };
const H = 480, DT = 33;
const flip = (kps) => kps.map((k) => Object.assign({}, k, { x: 640 - k.x, name: k.name.replace(/^left_/, "L_").replace(/^right_/, "left_").replace(/^L_/, "right_") }));
// standing synth: eyes y 68 (highest face point), shoulders y 120, hips 240, knees 330, ankles 420 (640x480)
function calibrated(variant, o) { const s = L.createLimboSet({ variant }); for (let t = 0; t <= 1500; t += DT) s.calibrate(pose(0, o), t, H); s.start(1600); return s; }
function run(s, t0, ms, dAt, o) { let r, t = t0; for (let dt = 0; dt < ms; dt += DT) { t = t0 + dt; r = s.update(pose(dAt(dt), o), t, H); if (r.ended) break; } return { r, t }; }

// ---- line placement ----
{ const s = L.createLimboSet(); let line = null; for (let t = 0; t <= 1500; t += DT) line = s.calibrate(pose(0), t, H) || line;
  check("line is set after ~1.2-2 s of standing (median), not on the first frame", line && L.createLimboSet().calibrate(pose(0), 0, H) === null);
  check("head point = highest face point (eyes, y 68); shoulder mid y 120", Math.abs(L.headPoint(pose(0)).y - 68) < 0.01 && L.headPoint(pose(0)).src === "face");
  check("default line is mid-neck: halfway between the chin (68 + 0.5 x 52 = 94) and the shoulder line (120) = y 107", Math.abs(line.y - 107) < 0.01 && line.at === 0.75 && L.lineAtOf(L.LIMBO) === 0.75 && L.LIMBO.chinAt === 0.5 && L.LIMBO.lineBetween === 0.5, line && line.y);
  check("line height is a named constant: lineBetween 0.3 moves the line up toward the chin (easier)", Math.abs(L.lineFrom({ headY: 68, shY: 120, sw: 60, torso: 120 }, H, Object.assign({}, L.LIMBO, { lineBetween: 0.3 })).y - (68 + 0.65 * 52)) < 0.01);
  check("line sits below the chin estimate and above the shoulder line", line.y > 68 + 0.5 * 52 && line.y < 120);
  check("stored as a frame-height fraction (107/480) plus a torso-scaled offset from the shoulders", Math.abs(line.frac - 107 / 480) < 1e-6 && Math.abs(line.torsoOff - (107 - 120) / 120) < 1e-6);
  check("lineYFor scales with the drawn picture height (fraction x height)", Math.abs(L.lineYFor(line, 960) - 214) < 0.01);
  const hi = L.lineFrom({ headY: 68, shY: 120, sw: 60, torso: 120 }, H, Object.assign({}, L.LIMBO, { lineAt: 0.1 })), lo = L.lineFrom({ headY: 68, shY: 120, sw: 60, torso: 120 }, H, Object.assign({}, L.LIMBO, { lineAt: 1.4 }));
  check("lineAt is clamped to the chin..shoulders band (never above the chin, never below the shoulders)", Math.abs(hi.y - (68 + 0.55 * 52)) < 0.01 && Math.abs(lo.y - (68 + 0.9 * 52)) < 0.01);
  const noFace = pose(0, { drop: ["nose", "left_eye", "right_eye", "left_ear", "right_ear"] });
  check("head fallback: no confident face points -> shoulder midpoint minus 0.55 x shoulder width", L.headPoint(noFace).src === "shoulders" && Math.abs(L.headPoint(noFace).y - (120 - 0.55 * 60)) < 0.01);
  const lowFace = pose(0).map((k) => /eye|ear|nose/.test(k.name) ? Object.assign({}, k, { score: 0.2 }) : k);
  check("face points under 0.3 confidence are ignored for the head point", L.headPoint(lowFace).src === "shoulders");
  const moving = L.createCalibrator(); let b = null; for (let t = 0; t <= 2000; t += DT) b = moving.add(pose((t / 100) % 2 ? 0.6 : 0), t);
  check("calibration waits while the person is bobbing (not standing still)", b === null);
  check("previewLine gives a live line from one frame (drawn before Go)", Math.abs(L.previewLine(pose(0), H).y - 107) < 0.01);
}
// ---- under / over ----
{ const line = L.lineFrom({ headY: 68, shY: 120, sw: 60, torso: 120 }, H);
  check("lineSide: head well below = under, well above = over, inside the hysteresis band = edge", L.lineSide(115, line) === "under" && L.lineSide(90, line) === "over" && L.lineSide(107.5, line) === "edge");
  const s = calibrated("hold"); let r = s.update(pose(0), 1700, H);
  check("standing tall after Go: head over the line, nothing counts, prompt 'Squat under the line'", r.side === "over" && !r.counting && r.hint === "squat" && L.HINT_TEXT[r.hint] === "Squat under the line" && r.underMs === 0, JSON.stringify([r.side, r.hint]));
  ({ r } = run(s, 1733, 3000, () => 0.8));
  check("squat d=0.8: head under the line, counting, ~3 s under", r.side === "under" && r.counting && r.underMs > 2700 && r.underMs <= 3000, JSON.stringify([r.side, r.underMs, r.hint]));
  const before = r.underMs; ({ r } = run(s, 5000, 3000, () => 0));
  check("head back over the line PAUSES the clock with 'Get under the line' (no fail, no time beyond the 250 ms grace)", !r.ended && r.underMs - before <= 300 && !r.counting && L.HINT_TEXT[r.hint] === "Get under the line" && L.LIMBO.overLine === "pause", JSON.stringify([r.ended, r.underMs - before, r.hint]));
  // head pokes over the line for 150 ms while the hips stay down (the top of a bounce): the clock keeps running
  const headUp = (d, dy) => pose(d).map((k) => /nose|eye|ear/.test(k.name) ? Object.assign({}, k, { y: k.y - dy }) : k);
  const s2 = calibrated("hold"); run(s2, 1700, 2000, () => 0.8); const u0 = s2.state().underMs;
  let rr; for (let t = 3700; t < 3850; t += DT) rr = s2.update(headUp(0.8, 130), t, H);
  check("a bounce poking over the line for < 250 ms keeps the under-the-line state and the clock", rr.side === "under" && rr.counting && rr.underMs - u0 >= 120, JSON.stringify([rr.side, rr.counting, rr.underMs - u0]));
  for (let t = 3850; t < 4300; t += DT) rr = s2.update(headUp(0.8, 130), t, H);
  check("... but over the line for longer than 250 ms pauses", rr.side === "over" && !rr.counting && L.HINT_TEXT[rr.hint] === "Get under the line", JSON.stringify([rr.side, rr.hint]));
  const s3 = calibrated("hold"); for (let t = 1700; t < 3700; t += DT) s3.update(headUp(0.8, 130), t, H);
  const c1 = s3.update(pose(0.8), 3733, H), c2 = s3.update(pose(0.8), 3766, H), c3 = s3.update(pose(0.8), 3799, H);
  check("at depth, head back under the line: needs 3 consecutive frames before it counts", !c1.counting && !c2.counting && c3.counting, JSON.stringify([c1.counting, c2.counting, c3.counting]));
}
// ---- depth anti-cheat ----
{ const s = calibrated("hold"); let r;
  // ducking: head lowered under the line (shoulders shrug down, legs straight, hips at standing height)
  const duck = () => pose(0, {}).map((k) => /nose|eye|ear/.test(k.name) ? Object.assign({}, k, { y: k.y + 60 }) : k);
  for (let t = 1700; t < 4700; t += DT) r = s.update(duck(), t, H);
  check("ducking the head under the line with straight legs does not count (prompt: Squat under the line)", !r.counting && r.underMs === 0 && r.hint === "depth" && L.HINT_TEXT.depth === "Squat under the line", JSON.stringify([r.side, r.hint, r.underMs]));
  const s2 = calibrated("hold"); ({ r } = run(s2, 1700, 3000, () => 0, { bend: 0.9 }));
  check("leaning / bending over (hips stay high: counter bend-over guard) does not count", !r.counting && r.underMs === 0 && !r.deep, JSON.stringify([r.side, r.hint, r.underMs, r.guard]));
  const depthAt = (d, o, extra) => { const x = L.createLimboSet(); for (let t = 0; t <= 1500; t += DT) x.calibrate(pose(0), t, H); x.start(1600); let r; for (let t = 1700; t < 4700; t += DT) r = x.update(pose(d, o), t, H, extra); return r; };
  const r40 = depthAt(0.40), r50 = depthAt(0.50);
  check("depth is the Gyatt Squats counter's: drop 0.40 is not deep, drop 0.50 is (threshold 0.45, squat-counter.js T.depth)", !r40.deep && r50.deep && r50.counting && Math.abs(r50.drop - 0.5) < 0.05 && r50.squatPhase === "bottom", JSON.stringify([r40.deep, r40.drop, r50.deep, r50.drop]));
  check("squat-counter.js thresholds reused unchanged (depth 0.45, riseAt 0.40, bent2D 120, depth3DDrop 0.25)", require("../squat-counter.js").T.depth === 0.45 && require("../squat-counter.js").T.riseAt === 0.40 && require("../squat-counter.js").T.bent2D === 120 && require("../squat-counter.js").T.depth3DDrop === 0.25);
  const k3a = depthAt(0.2, {}, { knee3D: 90 }), k3b = depthAt(0.3, {}, { knee3D: 90 });
  check("iOS knee3D helper gated on drop >= 0.25 (knee3D 90 at drop 0.2: no; at 0.3: yes)", !k3a.deep && k3b.deep, JSON.stringify([k3a.drop, k3a.deep, k3b.drop, k3b.deep]));
  const sc = L.createLimboSet(); for (let t = 0; t <= 1500; t += DT) sc.calibrate(pose(0), t, H); sc.start(1600); let rs; for (let t = 1700; t < 3700; t += DT) rs = sc.update(pose(0.8), t, H);
  for (let t = 3700; t < 4500; t += DT) rs = sc.update(pose(0.6), t, H);
  check("hysteresis: once at the bottom, a pulse up to drop 0.6 (> 0.40) stays deep", rs.deep && rs.counting, JSON.stringify([rs.drop, rs.squatPhase]));
  const noAnk = depthAt(0.8, { drop: ["left_ankle", "right_ankle"] });
  check("ankles out of view: depth still measured (last seen ankles stand in), hips + knees are enough", noAnk.deep && noAnk.counting, JSON.stringify([noAnk.drop, noAnk.squatPhase, noAnk.hint]));
  const kneel = (() => { const x = L.createLimboSet(); for (let t = 0; t <= 1500; t += DT) x.calibrate(pose(0), t, H); x.start(1600); let r; for (let t = 1700; t < 4700; t += DT) r = x.update(pose(1.0).map((k) => /knee/.test(k.name) ? Object.assign({}, k, { y: 410 }) : k), t, H); return r; })();
  check("knees on the floor (floor-line y test) never counts", kneel.kneel && !kneel.counting && L.kneesDown({ knee: { y: 410 } }, { ankY: 420, kneeY: 330 }) && !L.kneesDown({ knee: { y: 330 } }, { ankY: 420, kneeY: 330 }), JSON.stringify([kneel.kneel, kneel.counting]));
}
// ---- pulses ----
{ const s = calibrated("hold"); let r;
  // hold at d=0.8 and bounce +-0.12 (about 11 px of hip travel, 3 s period 0.6 s): 5 pulses in 3 s
  ({ r } = run(s, 1700, 1000, () => 0.8));
  ({ r } = run(s, 2700, 3000, (dt) => 0.8 + 0.12 * Math.sin(2 * Math.PI * dt / 600)));
  check("bouncing under the line counts pulses (5 bounces in 3 s -> 4-5 pulses)", r.pulses >= 4 && r.pulses <= 5, r.pulses);
  const s2 = calibrated("hold"); ({ r } = run(s2, 1700, 4000, () => 0.8, { noise: 1.5 }));
  check("a still hold with tracking jitter (+-1.5 px) counts no pulses", r.pulses === 0, r.pulses);
  const s3 = calibrated("hold"); ({ r } = run(s3, 1700, 3000, (dt) => 0.15 + 0.12 * Math.sin(2 * Math.PI * dt / 600)));
  check("bouncing OVER the line (too shallow) counts no pulses and no time", r.pulses === 0 && r.underMs === 0, JSON.stringify([r.pulses, r.underMs]));
  const pc = L.createPulseCounter(); let n = 0; for (let t = 0; t < 2000; t += 33) n += pc.update(300 + 8 * Math.sin(2 * Math.PI * t / 100), 6, t) ? 1 : 0;
  check("pulses are debounced (>= 250 ms apart): a 10 Hz shake cannot rack up pulses", n <= 8, n);
}
// ---- sumo stance ----
{ check("stance ratio = ankle width / shoulder width (44/60 narrow, sumo 1.6+)", Math.abs(L.stance(L.features(pose(0))).ratio - 44 / 60) < 1e-6 && !L.stance(L.features(pose(0))).wide);
  check("ankles 1.7x shoulders = wide (sumo ok)", L.stance(L.features(pose(0, { ankOut: 29 }))).wide);
  check("ankles 1.4x shoulders = not wide enough for sumo", !L.stance(L.features(pose(0, { ankOut: 20 }))).wide);
  const noAnk = L.features(pose(0.8, { kneeOut: 60, drop: ["left_ankle", "right_ankle"] }));
  check("ankles cut off: knee width / shoulder width >= 1.3 is the fallback", L.stance(noAnk).src === "knees" && L.stance(noAnk).wide);
  const s = calibrated("sumo"); let { r } = run(s, 1700, 2000, () => 0.8);
  check("sumo with a narrow stance: under the line but NOT counting, hint 'wider'", !r.counting && r.underMs === 0 && r.hint === "wider", JSON.stringify([r.hint, r.underMs]));
  const s2 = calibrated("sumo", { ankOut: 29 }); ({ r } = run(s2, 1700, 2000, () => 0.8, { ankOut: 29 }));
  check("sumo with ankles clearly wider than the shoulders: counts", r.counting && r.underMs > 1500, JSON.stringify([r.hint, r.underMs]));
  const s3 = calibrated("hold"); ({ r } = run(s3, 1700, 2000, () => 0.8));
  check("hold version never blocks on stance (feet hint only when not counting)", r.counting);
}
// ---- visibility: hips / knees gate; prompts not fails ----
{ const s = calibrated("hold"); let r;
  ({ r } = run(s, 1700, 2000, () => 0.8, { drop: ["left_hip", "right_hip"] }));
  check("hips missing: 'Step back, show your hips', nothing counts, set NOT ended (2 s)", r.hint === "stepback" && L.HINT_TEXT.stepback === "Step back, show your hips" && !r.counting && !r.ended, JSON.stringify([r.hint, r.ended]));
  ({ r } = run(s, 3700, 2000, () => 0.8, { score: 0.9 }));
  const low = pose(0.8).map((k) => /hip/.test(k.name) ? Object.assign({}, k, { score: 0.2 }) : k);
  r = s.update(low, 5800, H);
  check("hips at low confidence: 'Can't see your hips' instead of a fail", r.hint === "hipslow" && !r.counting && !r.ended && L.HINT_TEXT.hipslow === "Can't see your hips");
  ({ r } = run(s, 5833, 2000, () => 0.8, { drop: ["left_ankle", "right_ankle"] }));
  check("ankles out of frame do not stop the hold version (hips + knees are enough)", r.counting, r.hint);
}
// ---- give-ups / ends ----
{ const s = calibrated("hold"); run(s, 1700, 2000, () => 0.8);
  let r; for (let t = 3700; t < 9000; t += DT) { r = s.update([], t, H); if (r.ended) break; }
  check("left the frame for 3 s = give-up ('frame', via push-session createGiveUpWatch)", r.ended && r.reason === "frame", JSON.stringify([r.reason]));
  const s2 = calibrated("hold"); run(s2, 1700, 2000, () => 0.8); ({ r } = run(s2, 3700, 120000, () => 0));
  check("standing tall (over the line) for 2 minutes never ends the set: pause only", !r.ended && r.hint === "over", JSON.stringify([r.reason, r.hint]));
  const s3 = calibrated("hold"); ({ r } = run(s3, 1700, 70000, (dt) => 0.8 + 0.1 * Math.sin(2 * Math.PI * dt / 700)));
  check("45 s under the line completes the set ('goal' = Done; LIMBO.holdMs 45000, pending owner's pick)", r.ended && r.reason === "goal" && r.why === "done" && r.underMs >= 45000 && r.underMs < 45300 && L.LIMBO.holdMs === 45000 && r.pulses > 40, JSON.stringify([r.reason, r.underMs, r.pulses]));
  const s5 = calibrated("hold", undefined); const s6 = L.createLimboSet({ options: { holdMs: 30000 } }); for (let t = 0; t <= 1500; t += DT) s6.calibrate(pose(0), t, H); s6.start(1600); ({ r } = run(s6, 1700, 40000, () => 0.8));
  check("hold time is a named constant (holdMs 30000 -> done at 30 s)", r.ended && r.reason === "goal" && r.underMs >= 30000 && r.underMs < 30300, r.underMs);
  check("ends are only Done, End set, or leaving the frame", JSON.stringify(Object.keys(L.REASON).sort()) === JSON.stringify(["frame", "goal", "stopped"]));
  check("setup prompts first: 'Lean the phone up in front of you, camera facing you', 'Step back until your head, hips and knees fit'", L.PROMPT.lean === "Lean the phone up in front of you, camera facing you" && L.PROMPT.fit === "Step back until your head, hips and knees fit");
  check("prompt list (owner): Stand tall, Squat under the line, Hold, Get under the line, Step back, show your hips, Done, Can't see your hips", ["Stand tall", "Squat under the line", "Hold", "Get under the line", "Step back, show your hips", "Done", "Can't see your hips"].every((x) => Object.values(L.PROMPT).includes(x)) && L.PROMPT.calibrate === "Stand tall, face the camera");
  const s4 = calibrated("hold"); run(s4, 1700, 1000, () => 0.8); r = s4.stop(2800);
  check("End set -> 'stopped', time kept", r.ended && r.reason === "stopped" && r.underMs > 500);
}
// ---- step toward the camera: recalibrate ----
{ const s = calibrated("hold"); let r; ({ r } = run(s, 1700, 400, () => 0, { scale: 1.3 }));
  check("shoulder width +30 %: 'Stay on your spot' first", r.hint === "moved", r.hint);
  ({ r } = run(s, 2100, 3000, () => 0, { scale: 1.3 }));
  const ln = s.line();
  check("... then the line is reset and re-set from the new standing pose", ln && Math.abs(ln.sw - 78) < 1, ln && ln.sw);
}
// ---- front and back camera ----
{ const a = L.createLimboSet(), b = L.createLimboSet(); let la, lb;
  for (let t = 0; t <= 1500; t += DT) { la = a.calibrate(pose(0), t, H) || la; lb = b.calibrate(flip(pose(0)), t, H) || lb; }
  check("front (mirrored) and back (unmirrored) camera give the same line (the line is horizontal, y only)", Math.abs(la.y - lb.y) < 1e-9);
  a.start(1600); b.start(1600); let ra, rb;
  for (let t = 1700; t < 4700; t += DT) { const d = 0.8 + 0.12 * Math.sin(2 * Math.PI * (t - 1700) / 600); ra = a.update(pose(d), t, H); rb = b.update(flip(pose(d)), t, H); }
  check("front and back camera: same time under the line and same pulses", ra.underMs === rb.underMs && ra.pulses === rb.pulses && ra.pulses > 0, JSON.stringify([ra.underMs, rb.underMs, ra.pulses, rb.pulses]));
}
// ---- day totals ----
{ const m = new Map(), store = { getItem: (k) => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)) }, now = Date.parse("2026-11-30T20:00:00Z");
  L.recordSet(store, 42000, now); const d = L.recordSet(store, 18000, now);
  check("day totals (Eastern day): time under the line and sets", d.underMs === 60000 && d.sets === 2 && L.dayKey(now) === "zabbadat-limbo-day-2026-11-30");
  check("a 0 s set is not recorded", L.recordSet(store, 0, now).sets === 2);
  check("fmt", L.fmt(65000) === "1:05" && L.fmt(0) === "0:00"); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
