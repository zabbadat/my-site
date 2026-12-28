// Harness: real push flow functions sliced from an index.html version + real modules, synthetic MoveNet frames.
const fs = require("fs"), vm = require("vm"), path = require("path");
const ROOT = path.join(__dirname, "..", "..");
module.exports = function run(htmlPath, { mode = "sets", script, ms = 30000, camAlreadyOn = false, opts = {}, spoken = null, frames = null, native = false, coach = null, setup = null, pace = "standard", slowLevel = "beginner", slowHalfway = false, drive = null }) {
  const html = fs.readFileSync(htmlPath, "utf8");
  const between = (a, b) => { const i = html.indexOf(a); if (i < 0) throw new Error("missing " + a); return html.slice(i, html.indexOf(b, i + a.length) + b.length); };
  const fnSrc = (n) => { const a = "function " + n + "("; const i = html.indexOf(a); if (i < 0) throw new Error("missing " + n); const eol = html.indexOf("\n", i); const l = html.slice(i, eol);
    if (/\}\s*$/.test(l) && (l.match(/\{/g) || []).length === (l.match(/\}/g) || []).length) return l; return html.slice(i, html.indexOf("\n}", i) + 2); };
  let now = 0; const timers = []; const els = {};
  const $ = (id) => (els[id] = els[id] || { id, textContent: "", hidden: true, disabled: false, setAttribute() {}, play: async () => {}, srcObject: null, videoWidth: 640 });
  const ctx = { $, console, Math, Date: { now: () => now }, Promise, JSON, String, Number, Object, isFinite,
    setTimeout: (f, d) => { timers.push({ at: now + (d || 0), f }); return timers.length; }, clearTimeout() {},
    setInterval: (f, d) => { const t = { at: now + d, f, every: d }; timers.push(t); return t; }, clearInterval: (t) => { if (t) t.dead = true; },
    performance: { now: () => now }, requestAnimationFrame: (f) => timers.push({ at: now + 33, f }),
    navigator: { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) } } };
  if (spoken) { ctx.speechSynthesis = { cancel() {}, speak: (u) => { spoken.push({ w: u.text, at: now, vol: u.volume }); if (u.onend) timers.push({ at: now + 1000, f: () => u.onend() }); } }; ctx.SpeechSynthesisUtterance = function (t) { this.text = t; }; }
  if (native) ctx.Capacitor = { isNativePlatform: () => true }; // app-path runs (native: true); browsers get no Capacitor
  ctx.window = ctx; vm.createContext(ctx);
  if (setup) setup(ctx, () => now); // optional extra page modules (e.g. pfp.js) loaded into the same vm
  for (const f of ["push-counter.js", "push-session.js", "push-slow.js", "push-challenge.js", "get-set.js", ...(native ? ["push-coach.js"] : [])]) vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), ctx);
  const has = (name) => { try { return vm.runInContext("typeof " + name + " !== 'undefined'", ctx); } catch { return false; } };
  // script(t) -> { d: depth 0 (top) .. 1 (bottom), sw?: shoulder width / frame width, y?: shoulder height at the top (px) };
  // or pass frames(t) -> keypoints directly.
  const SY = require("./push-synth.js");
  const frame = frames ? frames : (t) => { const w = drive ? { d: drive(t, ctx.api && ctx.api.slow) } : script(t); return SY.frameFor(w.d, Object.assign({}, SY.BASE, w.sw != null ? { sw: w.sw } : {}, w.y != null ? { topY: w.y } : {}), t); };
  const pre = `
const log = [];
function requireSignIn() { return true; }
const pushWake = null, camWake = null; let plankLoop = false; function stopPlankCam() {}
const pushState = { reps: 0, running: false, startedAt: 0, elapsed: 0, tick: null, finished: false, tut: 0 };
let pushMode = ${JSON.stringify(mode)}; let challengeFlags = { standing: 0, knees: 0 };
let pushPace = ${JSON.stringify(pace === "slow" ? "slow" : "standard")}, slowLevel = ${JSON.stringify(slowLevel)}, slowStance = "standard", slowHalfwayOn = ${slowHalfway ? "true" : "false"};
let pushSlow = pushPace === "slow" && window.ZabbadatSlow ? window.ZabbadatSlow.createSlowPace({ level: slowLevel, stance: slowStance, halfway: slowHalfwayOn, reps: window.ZabbadatSlow.levelOf(slowLevel).reps }) : null;
function pushPaceIsSlow() { return pushPace === "slow" && pushMode !== "challenge" && !!pushSlow; }
function paintSlowGuide() {}
function tickSlowPace(pose, tFrame) {
  if (!pushPaceIsSlow() || !pushSlow) return null;
  const kps = pose ? pose.keypoints : [];
  const stC = pushCounter && pushCounter.state ? pushCounter.state() : null;
  const rom = stC && stC.top != null && stC.bottom != null && stC.smooth != null && stC.bottom !== stC.top ? (stC.smooth - stC.top) / (stC.bottom - stC.top) : null;
  const st = pushSlow.tick({ t: tFrame, kps: kps, seen: window.ZabbadatSlow.bodySeen(kps), rom: rom, counter: stC });
  if (pushState.running && !pushState.finished) {
    pushState.tut = st.tutMs;
    if (st.repJustCounted) pushState.reps = st.reps;
    if (st.done) { pushState.running = false; pushState.finished = true; log.push("slowDone:" + pushState.reps + ":" + pushState.tut); }
  }
  return st;
}
const TWO_MIN_MS = 120000; const pushChallenge = window.ZabbadatChallenge.createHoldChallenge ? window.ZabbadatChallenge.createHoldChallenge({ durationMs: TWO_MIN_MS }) : window.ZabbadatChallenge.createChallenge({ durationMs: 180000, topCapMs: 10000 });
const postureGuard = window.ZabbadatSession.createPostureGuard();
${has("failWatch") ? "" : "const failWatch = window.ZabbadatSession.createFailureWatch ? window.ZabbadatSession.createFailureWatch({ startGraceMs: window.ZabbadatSession.START_GRACE_MS }) : null;"}
${has("modeWatch") ? "" : "function modeWatch() { return failWatch; }"}
const pushSetEnd = window.ZabbadatSession.createSetEnd ? window.ZabbadatSession.createSetEnd() : null;
let slowLostSince = null;
function slowHoldLeave(kps, now) {
  if (!pushPaceIsSlow() || !window.ZabbadatSlow) { slowLostSince = null; return false; }
  if (window.ZabbadatSlow.bodySeen(kps)) { slowLostSince = null; return false; }
  if (slowLostSince == null) slowLostSince = now;
  return now - slowLostSince < 10000;
}
${has("failExtra") ? "" : "function failExtra(st, w, pose, more) { return Object.assign({ frameW: w, atTop: false, reps: st && st.reps }, more || {}); }"}
${has("freezePushClock") ? "" : "function freezePushClock() {}"}
${has("discardZeroRepSet") ? "" : "function discardZeroRepSet(why) { pushState.running = false; pushState.finished = true; log.push(\"discard:\" + why); $(\"pushStatus\").textContent = \"Set ended: 0 reps (\" + why + \"). Nothing saved.\"; }"}
${has("finishPushSet") ? "" : "function finishPushSet(why) { pushState.running = false; pushState.finished = true; log.push(\"finish:\" + (why || \"\") + \":\" + pushState.reps); }"}
${has("endPushSetAuto") ? "" : "function endPushSetAuto(kind) { finishPushSet(kind); }"}
${has("voidTutSet") ? "" : "function voidTutSet(reason) { finishPushSet(reason); }"}
let camStream = null, camOn = false, poseDetector = null, poseLoopOn = false, poseLoopId = 0, pushCounter = null; function syncPushStartBtn() {}
async function loadCamLibs() { if (!pushCounter) pushCounter = window.ZabbadatPush.createCounter(pushPace === "slow" && window.ZabbadatSlow ? window.ZabbadatSlow.counterOpts(${JSON.stringify(opts)}) : ${JSON.stringify(opts)}); }
async function ensurePose() { return poseDetector || (poseDetector = { estimatePoses: async () => [{ keypoints: frame(performance.now()) }] }); }
function camNextFrame(vid, fn) { requestAnimationFrame(fn); }
${native && html.includes("function sayPushHint(") ? "let pushCoach = " + (coach ? "window.ZabbadatPushCoach.createCoach(" + coach + ")" : "null") + ", pushHintSaid = { line: '', at: -1e9 };" : ""}
function renderPush() {} function finishChallenge() { log.push("finishChallenge"); } let lastCamStatus = "";
`;
  const src = pre + [between("const GET_SET_MS = ", ";\n"), ...(html.includes("const repVoice = ") ? [between("const repVoice = ", ";\n"), fnSrc("pushTarget"), fnSrc("sayRep")] : []), ...(html.includes("const POSITION_MS") ? [between("const POSITION_MS = ", ";\n"), fnSrc("showPositioning")] : []), between("const getSet = ", ";\n"), ...(html.includes("const holdSet = ") ? [between("const holdSet = ", ";\n")] : []), between("const quickSet = ", ";\n"), between("const sessionTrack = ", ";\n"), between("function sessionPlan", "\n"), between("function sessionCommit", "\n"), between("function sessionTouch", "\n"), fnSrc("getSetCountdown"), fnSrc("cancelGetSet"), fnSrc("unlockGetSet"),
    ...(html.includes("function isNativeApp(") ? [fnSrc("isNativeApp")] : []), ...(native && html.includes("function sayPushHint(") ? [fnSrc("sayPushHint")] : []),
    "let pushStarting = false, pushStartSeq = 0;", ...(html.includes("function showTwoMinIntro(") ? [fnSrc("showTwoMinIntro"), fnSrc("hideTwoMinIntro")] : []), fnSrc("cancelPushStart"), ...(html.includes("function waitCalibrated(") ? [fnSrc("waitCalibrated")] : []), "async " + fnSrc("startPush"), fnSrc("beginPushClock"),
    fnSrc("setCamStatus"), fnSrc("resetPoseBaseline"), "async " + fnSrc("poseTick"), between("const CAM_CONSTRAINTS = ", ";\n"), fnSrc("camErrorText"), fnSrc("stopCamTracks"), fnSrc("attachCam"), "async " + fnSrc("openCam")].join("\n") +
    "\nthis.api = { startPush, openCam, pushState, pushChallenge, get counter() { return pushCounter; }, get slow() { return pushSlow && pushSlow.state ? pushSlow.state() : null; }, log };";
  ctx.frame = frame;
  vm.runInContext(src, ctx);
  return (async () => {
    const flush = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
    if (camAlreadyOn) { await ctx.api.openCam(); }
    ctx.api.startPush(); await flush();
    const trace = [];
    while (now < ms) {
      timers.sort((a, b) => a.at - b.at); const t = timers.find((x) => !x.dead && !x.done); if (!t) break;
      now = Math.max(now, t.at); if (t.every) t.at += t.every; else t.done = true; t.f(); await flush();
      const s = ctx.api.counter && ctx.api.counter.state();
      if (s && (!trace.length || trace[trace.length - 1].st !== s.status || trace[trace.length - 1].run !== ctx.api.pushState.running)) trace.push({ t: now, st: s.status, ph: s.phase, run: ctx.api.pushState.running, reps: ctx.api.pushState.reps });
    }
    return { startedAt: ctx.api.pushState.startedAt, reps: ctx.api.pushState.reps, tut: ctx.api.pushState.tut, finished: !!ctx.api.pushState.finished, running: ctx.api.pushState.running, counterReps: ctx.api.counter && ctx.api.counter.state().reps, slow: ctx.api.slow, trace, status: $("pushStatus").textContent, camNote: $("camNote").textContent, log: ctx.api.log };
  })();
};
