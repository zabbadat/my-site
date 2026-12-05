// Race: a proper-plank lock-in during preview / the sideways wait (plankLoop still false) must not consume cueSeq,
// or the clock sits at 0:00 until cueMaxMs (20 s). After the loop starts, the same cue begins at once.
const fs = require("fs"), vm = require("vm"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
const R = []; const check = (n, ok, info) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}${!ok && info != null ? "  " + info : ""}`); R.push(!!ok); };
const src = html.slice(html.indexOf("function plankCue(r)"), html.indexOf("function plankRecordLine"));
check("plankCue returns before assigning cueSeq when the loop is not running (or cancelled)",
  /if \(!hold \|\| cancelled\(\)\) return;/.test(src) && src.indexOf("if (!hold || cancelled()) return;") < src.indexOf("plankCueSeq = r.cueSeq") && /!plankLoop/.test(src));
const startFn = html.slice(html.indexOf("async function startPlankCam()"), html.indexOf("let plankStarting = false"));
check("startPlankCam turns the hold loop on right after newPlankHold, before the sideways wait",
  /newPlankHold\(\);\s*if \(!plankLoop\) plankLoop = true;/.test(startFn) && startFn.indexOf("if (!plankLoop) plankLoop = true;") < startFn.indexOf("promptPlankSideways("));
check("begin paints the HUD clock at 0:00, shows Holding inside the wrap, and speaks Clock started.",
  /function showPlankClockStart\(/.test(src) && /plankHudClock/.test(src) && /textContent = "Holding"/.test(src) && /paintArcadeStrip/.test(src) && /speakPlankClockStarted\(\);/.test(src) && /PLANK_CLOCK_STARTED_LINE = "Clock started."/.test(src) && !/textContent = "Go"/.test(src));

function page(loopOn) {
  const log = [];
  let phase = "cue", cueSeq = 1, begun = false;
  const hold = {
    begin(t) { log.push(["begin", t]); begun = true; phase = "holding"; return true; },
    state() { return { phase, cueSeq }; }
  };
  const els = {};
  const $ = (id) => els[id] || (els[id] = { textContent: "", hidden: true });
  const ctx = vm.createContext({
    plankHold: hold, plankLoop: !!loopOn, plankSaved: false, plankCueSeq: 0,
    performance: { now: () => 100 },
    $, formatTut: (ms) => (ms ? "x" : "0:00"),
    paintArcadeStrip: (o) => { log.push(["strip", o && o.plankClock, o && o.live]); },
    plankSideClockStarted: () => log.push(["side"]),
    plankCountShow: (t) => log.push(["countShow", t]),
    window: { ZabbadatGetSet: { plankSpeak: (s) => log.push(["speak", s]) } },
    self: { ZabbadatGetSet: { plankSpeak: (s) => log.push(["speak", s]) } }
  });
  vm.runInContext(src, ctx);
  const cue = (n) => vm.runInContext(`plankCue({ phase: "cue", cueSeq: ${n} })`, ctx);
  return { log, ctx, cue, hold, begun: () => begun, seq: () => vm.runInContext("plankCueSeq", ctx), els, startLoop: () => { ctx.plankLoop = true; } };
}

const preview = page(false);
preview.cue(1);
check("first cue during preview (plankLoop false): begin is not called and cueSeq is not consumed",
  preview.log.length === 0 && preview.seq() === 0 && !preview.begun());
preview.startLoop();
preview.cue(1);
check("once the loop is on, the same cue begins immediately (no 20 s cueMaxMs wait)",
  preview.begun() && preview.log.some((x) => x[0] === "begin") && preview.seq() === 1);
check("at begin: HUD clock is 0:00, Holding is shown on the wrap strip, arcade strip goes live",
  preview.els.plankHudClock && preview.els.plankHudClock.textContent === "0:00" &&
  preview.els.plankHudCount && preview.els.plankHudCount.textContent === "Holding" && preview.els.plankHudCount.hidden === false &&
  preview.els.plankHudCountLbl && preview.els.plankHudCountLbl.hidden === true &&
  preview.els.plankMsg && preview.els.plankMsg.textContent === "Holding" &&
  preview.log.some((x) => x[0] === "strip" && x[1] === "0:00" && x[2] === true));

const live = page(true);
live.cue(1);
live.cue(1);
check("a first start / New hold / landscape (loop already on) still begins once and ignores a repeat of the same cue",
  live.log.filter((x) => x[0] === "begin").length === 1 && live.seq() === 1);

const saved = page(true);
saved.ctx.plankSaved = true;
saved.cue(1);
check("a saved hold does not begin and does not consume the cue", saved.log.length === 0 && saved.seq() === 0);

const bad = R.filter((x) => !x).length;
console.log(`\n${R.length - bad}/${R.length} passed`);
process.exit(bad ? 1 : 0);
