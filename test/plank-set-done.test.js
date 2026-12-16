// Plank failure ends say exactly "Set complete" once (own PLANK_SET_DONE_LINE; the TUT modes say "Set complete."); the Stop tap stays silent (there is no 60 s auto-end).
// Run: node test/plank-set-done.test.js
const fs = require("fs"), vm = require("vm"), path = require("path");
const P = require("../plank-session.js"), G = require("../get-set.js");
const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
const R = []; const check = (n, ok) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}`); R.push(!!ok); };
const K = (o, score = 0.9) => Object.entries(o).map(([name, [x, y]]) => ({ name, x, y, score }));
const pose = (hipDy = 0, j = 0) => K({ left_shoulder: [100 + j, 300], left_elbow: [105, 360], left_wrist: [110, 400], left_hip: [300 - j, 310 + hipDy], left_knee: [400, 315 + hipDy / 2], left_ankle: [500 + j, 320] });
const jitter = (t) => pose(0, Math.sin(t / 37) * 1.5 + Math.cos(t / 91));
const sag = pose(60), pike = pose(-70);
const knees = K({ left_shoulder: [100, 300], left_wrist: [110, 400], left_hip: [300, 310], left_knee: [330, 400], left_ankle: [450, 400] });
const stand = K({ left_shoulder: [300, 50], left_hip: [300, 250], left_knee: [302, 350], left_ankle: [304, 450] });
const seq = (from, to, f, dt = 33) => { const a = []; for (let t = from; t < to; t += dt) a.push([t, f(t)]); return a; };
const hold = (frames) => { const h = P.createPlankHold(); let r; for (const [t, k] of frames) r = h.update(k, t); return { h, r }; };

check("plank line is exactly 'Set complete'; TUT lines (SET_DONE_LINE, TUT_FAIL_LINE) are 'Set complete.'", G.PLANK_SET_DONE_LINE === "Set complete" && G.SET_DONE_LINE === "Set complete." && G.TUT_FAIL_LINE === "Set complete.");

// Run the real plankEnded from index.html with stubs.
const m = /function plankEnded\(r\) \{[\s\S]*?\n\}\n/.exec(html);
check("plankEnded found", !!m);
function env() {
  const log = [], store = {}, el = () => ({ textContent: "", hidden: false, value: "" });
  const els = {}; const $ = (id) => els[id] || (els[id] = el());
  const ctx = { log, $, els, plankSaved: false, plankSessionStartedAt: 1, currentUser: null, PLANK_BEST_KEY: "b", ZT: null,
    plankTimeVoice: { end: () => log.push("voiceEnd") }, sessionTouch() {}, formatTut: (ms) => ms + "ms", renderPlankBest() {}, plankBest: () => 0,
    PD: { countsAsSet: (ms) => ms >= 10000, recordHold: () => ({ sets: 1 }), localDateKey: () => "2026-10-25" }, renderPlankDays() {}, paintPlankRows() {}, localPlanks: () => [],
    displayNameOf: () => "x", localStorage: { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = String(v); log.push("save:" + k); } },
    window: { ZabbadatPlank: P, ZabbadatGetSet: { plankSpeak: (w) => log.push("say:" + w), PLANK_SET_DONE_LINE: G.PLANK_SET_DONE_LINE } } };
  vm.createContext(ctx); vm.runInContext(m[0].replace(/^function plankEnded/, "plankEnded = function"), ctx);
  return ctx;
}
const says = (c) => c.log.filter((x) => x.startsWith("say:"));

const warns = [
  ["hips sag", seq(0, 5000, jitter).concat(seq(5000, 20000, () => sag)), "sag"],
  ["hips pike", seq(0, 5000, jitter).concat(seq(5000, 20000, () => pike)), "pike"],
];
for (const [name, frames, frame] of warns) {
  const { r } = hold(frames);
  check(`${name}: warns and does not end the hold`, !r.ended && r.phase === "holding" && r.frame === frame && r.warning);
}
const cases = [
  ["knees down", seq(0, 5000, jitter).concat(seq(5000, 9000, () => knees)), "knees"],
  ["stood up", seq(0, 5000, jitter).concat(seq(5000, 14000, () => stand)), "standing"],
  ["body left the frame", seq(0, 5000, jitter).concat(seq(5000, 14000, () => [])), "left_frame"],
  ["collapsed to the floor", seq(0, 5000, jitter).concat(seq(5000, 11000, () => K({ left_shoulder: [205, 348], left_elbow: [250, 341], left_wrist: [200, 340], left_hip: [345, 335], left_knee: [440, 330], left_ankle: [535, 330] }))), "collapse"],
];
for (const [name, frames, reason] of cases) {
  const { r } = hold(frames); const c = env();
  check(`${name}: hold ends with reason ${reason}`, r.ended && r.reason === reason);
  c.plankEnded(r);
  check(`${name}: says exactly "Set complete" once`, JSON.stringify(says(c)) === JSON.stringify(["say:Set complete"]));
  check(`${name}: time held still saved, on-screen reason kept, not voided`, c.log.includes("save:b") && c.log.includes("save:zabbadat-plank-local") && /Hold ended: /.test(c.els.plankStatus.textContent) && c.els.plankStatus.textContent.includes(P.reasonText(reason)) && /Time \d+ms/.test(c.els.plankStatus.textContent));
  c.plankEnded(r); c.plankEnded(r);
  check(`${name}: a repeated end call does not speak again`, says(c).length === 1);
  check(`${name}: the 15 s voice is ended before the line (failure interrupts, no count after)`, c.log.indexOf("voiceEnd") < c.log.indexOf("say:Set complete"));
}
{ const c = env(); c.plankEnded({ reason: "repeat", ms: 5000 });
  check('if a hold is ended with reason repeat, says "Set complete" once (detector no longer ends a hold this way)', JSON.stringify(says(c)) === JSON.stringify(["say:Set complete"])); }
{ const c = env(); c.plankEnded({ reason: "frozen", ms: 5000 });
  check('if a hold is ended with reason frozen, says "Set complete" once (detector no longer ends a hold this way)', JSON.stringify(says(c)) === JSON.stringify(["say:Set complete"])); }
// Not on success or Stop
{ const { h } = hold(seq(0, 20000, jitter)); const c = env(); c.plankEnded(h.stop(20000));
  check("Stop button (reason stopped): silent, time still saved", says(c).length === 0 && c.log.includes("save:b")); }
{ const { h } = hold(seq(0, 4000, jitter)); const c = env(); c.plankEnded(h.stop(4000));
  check("Stop during hold ready/early: silent", says(c).length === 0); }
{ const h = P.createPlankHold(); let r; for (const [t, k] of seq(0, 1000, jitter)) r = h.update(k, t); const c = env(); c.plankEnded(h.stop(1000));
  check("Stop before the clock started (ready phase): silent", says(c).length === 0 && !c.log.includes("save:b")); }
// no 60 s auto-end any more: Stop is the only silent end (reason "stopped")
check("no fixed-time auto-end in plankTick (PLANK_SET_MS and 'Minute set done' are gone)", !/PLANK_SET_MS|Minute set done/.test(html));
{ const { h } = hold(seq(0, 62000, jitter)); const c = env(); const r = h.stop(62000); c.plankEnded(r);
  check("Stop after 62 s: reason stopped, silent, time credited", r.reason === "stopped" && r.ms > 50000 && says(c).length === 0); }
check("stopPlankCam and the Stop button also end via hold.stop (silent)", /const r = plankHold\.stop\(performance\.now\(\)\); plankEnded\(r\)/.test(html) && /\$\("plankStopBtn"\)\.onclick = \(\) => \{ if \(plankLoop && plankHold && !plankSaved\) plankEnded\(plankHold\.stop\(/.test(html));
// single speaking site for plank failure, no per-failure lines
check("plankEnded is the only plank place that speaks the failure line; guarded by reason !== 'stopped' after plankSaved = true", (html.match(/PLANK_SET_DONE_LINE/g) || []).length === 1 && /plankSaved = true;[\s\S]{0,400}r\.reason !== "stopped"\) \{ const GS = window\.ZabbadatGetSet; if \(GS && GS\.plankSpeak\) GS\.plankSpeak\(GS\.PLANK_SET_DONE_LINE\)/.test(html));
check("no other spoken failure text in plank code ('Set done' never in plank-session.js / plank.html)", !/Set done/.test(fs.readFileSync(path.join(__dirname, "../plank-session.js"), "utf8")) && !/Set done/.test(fs.readFileSync(path.join(__dirname, "../plank.html"), "utf8")));
// The lock-in countdown is unaffected (a failure only happens during a hold, after the cue) and cancelled() stops a late cue
check("no leftover Hold plank cue; begin is cancelled once the hold is saved", !G.COACH.plank.cue && /cancelled = \(\) => hold !== plankHold \|\| !plankLoop \|\| plankSaved/.test(html) && /if \(!hold \|\| cancelled\(\)\) return;/.test(html) && /hold\.begin\(performance\.now\(\)\)/.test(html));
// Plank Battle: no camera-detected failure there
const battleSeg = html.slice(html.indexOf("let battleRoom = null, battleCode = null;"), html.indexOf("$(\"battleLeave\").onclick"));
check("Plank Battle has no camera failure path (hold ends by Drop/Forfeit buttons, never plankEnded/plankHold), so it speaks nothing", !/plankEnded|plankHold|plankTick/.test(battleSeg));
console.log(`\n${R.filter(Boolean).length} passed, ${R.filter((x) => !x).length} failed`); process.exit(R.every(Boolean) ? 0 : 1);
