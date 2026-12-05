// Lock-in cue: after a good plank is held 1.5 s the hold enters the cue phase and (Dec 2, owner) the page starts the clock right away:
// no spoken One / two / three / hold count. Run: node test/plank-cue.test.js
const fs = require("fs"), vm = require("vm"), path = require("path");
const P = require("../plank-session.js"), G = require("../get-set.js");
const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
const R = []; const check = (n, ok) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}`); R.push(!!ok); };
const K = (o, score = 0.9) => Object.entries(o).map(([name, [x, y]]) => ({ name, x, y, score }));
const pose = (t) => { const j = Math.sin(t / 37) * 1.5 + Math.cos(t / 91); return K({ left_shoulder: [90 + j, 240], left_hip: [270 - j, 246], left_knee: [390, 250], left_ankle: [490 + j, 252], left_elbow: [100, 300], left_wrist: [120, 320] }); };
const sag = () => K({ left_shoulder: [90, 240], left_hip: [270, 300], left_knee: [390, 270], left_ankle: [490, 252] });
const D = { w: 640, h: 480 };
const seq = (from, to, f, dt = 33) => { const a = []; for (let t = from; t < to; t += dt) a.push([t, f(t)]); return a; };

check("no leftover unspoken Hold plank cue", !G.COACH.plank.cue && !/Hold plank/.test(JSON.stringify(G.COACH.plank)));
// ---- logic order
{ const h = P.createPlankHold({ cue: true }); let r, lock = null;
  for (const [t, k] of seq(0, 4000, pose)) { r = h.update(k, t, D); if (r.phase === "cue" && lock == null) lock = t; }
  check(`lock-in after the 1.5 s ready (at ${lock} ms) enters the cue phase, not holding`, lock != null && lock >= 1500 && lock < 1600 && r.phase === "cue" && r.cue === true && r.cueSeq === 1);
  check("clock does not run during the cue (ms stays 0, no hold yet)", r.ms === 0 && !r.ended);
  const ok = h.begin(4000);
  check("begin() starts the clock only after the cue", ok === true && h.state().phase === "holding" && h.state().startT === 4000);
  for (const [t, k] of seq(4033, 6000, pose)) r = h.update(k, t, D);
  check("count runs from begin(), not from lock-in (about 2 s after begin, not 4.5 s)", r.phase === "holding" && Math.abs(r.ms - 2000) < 80);
  check("begin() outside the cue phase does nothing", h.begin(9999) === false); }
{ const h = P.createPlankHold(); let r; for (const [t, k] of seq(0, 3000, pose)) r = h.update(k, t, D);
  check("default (cue off) is unchanged: ready -> holding at lock-in", r.phase === "holding" && r.cue === false); }
{ const h = P.createPlankHold({ cue: true }); let r; for (const [t, k] of seq(0, 1800, pose)) r = h.update(k, t, D);
  for (const [t, k] of seq(1800, 2400, sag)) r = h.update(k, t, D);
  check("cue phase: form lost for more than 250 ms drops back to ready (no clock, no cue left pending)", r.phase === "ready" && r.ms === 0 && h.begin(2500) === false);
  for (const [t, k] of seq(2400, 6000, pose)) r = h.update(k, t, D);
  check("re-locking later gives a new cue (cueSeq 2)", r.phase === "cue" && r.cueSeq === 2); }
{ const h = P.createPlankHold({ cue: true }); let r; for (const [t, k] of seq(0, 1800, pose)) r = h.update(k, t, D);
  for (const [t, k] of seq(1800, 1860, sag)) r = h.update(k, t, D);
  for (const [t, k] of seq(1860, 2500, pose)) r = h.update(k, t, D);
  check("one noisy frame in the cue phase does not cancel it", r.phase === "cue"); }
{ const h = P.createPlankHold({ cue: true, cueMaxMs: 3000 }); let r; for (const [t, k] of seq(0, 6000, pose)) r = h.update(k, t, D);
  check("safety: if the page never calls begin(), the clock starts by itself after cueMaxMs", r.phase === "holding" && r.ms > 800); }
{ const h = P.createPlankHold({ cue: true }); for (const [t, k] of seq(0, 2000, pose)) h.update(k, t, D); const r = h.stop(2100);
  check("stop during the cue ends with no time (the clock never started)", r.ended && r.reason === "stopped" && r.ms === 0); }

// ---- page: speech order. Run the real plankCue() from index.html against a mock speech engine.
const src = html.slice(html.indexOf("let plankCueSeq = 0"), html.indexOf("function plankOutlineSet"));
const $stub = "const __els = {}; function $(id) { return __els[id] || (__els[id] = { textContent: '', hidden: true }); }\n";
function page(busyMs) {
  const log = [], t0 = Date.now(), now = () => Date.now() - t0;
  const speechSynthesis = { get speaking() { return now() < busyMs; }, pending: false, cancel() { log.push(["cancel", now()]); }, speak(u) { log.push(["speak", u.text, now()]); setTimeout(() => u.onend && u.onend(), 300); } };
  let phase = "cue"; const hold = { begin() { log.push(["begin", now()]); phase = "holding"; return true; }, state() { return { phase, cueSeq: 1 }; } };
  const win = { speechSynthesis, ZabbadatGetSet: G, SpeechSynthesisUtterance: function (t) { this.text = t; } };
  const ctx = vm.createContext({ window: win, plankHold: hold, plankLoop: true, plankSaved: false, performance: { now }, setTimeout, Promise });
  vm.runInContext($stub + src, ctx);
  return { log, win, msg: () => vm.runInContext("$('plankMsg').textContent", ctx), drop: () => { phase = "ready"; }, cue: (n) => vm.runInContext(`plankCue({ phase: "cue", cueSeq: ${n} })`, ctx), stop: () => vm.runInContext("plankLoop = false", ctx) };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
check("page source: no plank count; lock-in starts the clock at once via hold.begin and speaks Clock started. once; new hold uses cue mode", !/PLANK_STEPS/.test(src) && !/plankCount\.run/.test(src) && /hold\.begin\(performance\.now\(\)\)/.test(src) && /r\.cueSeq === plankCueSeq\) return/.test(src) && /createPlankHold\(\{ cue: true, cueMaxMs: 20000 \}\)/.test(html));
check("Clock started. is spoken only through showPlankClockStart / speakPlankClockStarted (plankSpeak queue), not from speakPlankStart", /const PLANK_CLOCK_STARTED_LINE = "Clock started.";/.test(html) && /function speakPlankClockStarted\(\)/.test(html) && /showPlankClockStart\(\)[\s\S]*speakPlankClockStarted\(\);/.test(html) && /function speakPlankStart\(\) \{[\s\S]*?PLANK_START_LINE/.test(html) && !/function speakPlankStart\(\) \{[\s\S]*?PLANK_CLOCK_STARTED_LINE/.test(html));
check("page: no stray 'Hold it… 1.5s' digits and no second (pre-camera) plank countdown", !/Hold it… " \+ Math\.ceil/.test(html) && !/getSetCountdown\([^\n]*plankStatus/.test(html));
check("get-set: PLANK_STEPS still exported for the two-minute challenge (One, two, three, hold at 1.2 s each)", JSON.stringify(G.PLANK_STEPS) === JSON.stringify([[0, "One", "1"], [1200, "two", "2"], [2400, "three", "3"], [3600, "hold", "hold"]]));
(async () => {
  const useWin = (p) => { global.window = p.win; global.self = p.win; };
  { const p = page(0); useWin(p); p.cue(1); await wait(30);
    const bg = p.log.find((x) => x[0] === "begin");
    const said = p.log.filter((x) => x[0] === "speak");
    check("lock-in: the clock starts at once and speaks Clock started. once, with Holding on screen", !!bg && bg[1] < 30 && said.length === 1 && said[0][1] === "Clock started." && p.msg() === "Holding");
    p.cue(1); await wait(30);
    check("the same lock-in never begins or speaks twice", p.log.filter((x) => x[0] === "begin").length === 1 && p.log.filter((x) => x[0] === "speak").length === 1); }
  { const p = page(700); useWin(p); p.cue(1); await wait(30);
    check("earlier line still speaking: the clock still starts on form, and speech is never cancelled", p.log.some((x) => x[0] === "begin") && !p.log.some((x) => x[0] === "cancel"));
    await wait(2000);
    check("Clock started. is queued behind the earlier line and spoken once it can play", p.log.some((x) => x[0] === "speak" && x[1] === "Clock started.") && p.log.filter((x) => x[0] === "speak" && x[1] === "Clock started.").length === 1); }
  { const p = page(0); useWin(p); p.drop(); p.cue(1); await wait(30);
    check("form lost before lock-in completes (not in the cue phase): clock never starts and Clock started. is not spoken", !p.log.some((x) => x[0] === "begin") && !p.log.some((x) => x[0] === "speak")); }
  { const p = page(0); useWin(p); p.stop(); p.cue(1); await wait(30);
    check("camera stopped before the cue: nothing spoken, no begin", p.log.length === 0); }
  delete global.window; delete global.self;
  const fails = R.filter((x) => !x).length; console.log(`\n${R.length - fails}/${R.length} passed`); process.exit(fails ? 1 : 0);
})();
