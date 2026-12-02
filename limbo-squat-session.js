/* Gyatt Limbo Squat (pure logic, no DOM). Front camera, whole body in view, same MoveNet keypoint stream as the other
 * camera moves (display / mirrored pixels, y grows downward). Owner spec, Nov 30 2026 (voice):
 *  - A "limbo line" goes across the picture between just above the shoulders and below the chin. It is set ONCE from the
 *    standing pose (1-2 s calibration: median shoulder-mid y and head y) and stays fixed for the set. Default height is
 *    mid-neck, halfway between the chin and the shoulder line (LIMBO.chinAt / lineBetween; the owner wants it easy, not too high and not too hard).
 *  - Squat with feet a little wider than shoulder width, hold, and pulse (small bounces) while the head stays UNDER the line.
 *    Head over the line PAUSES the clock and pulses ("Get under the line", LIMBO.overLine = "pause"); it never fails the set.
 *  - Version "hold": timed count-and-hold under tension. Version "sumo": same rule plus a wide-stance check
 *    (ankle width / shoulder width >= sumoMin; knees as a fallback when the ankles are cut off).
 *  - Depth (anti-cheat) REUSES the Gyatt Squats front-view counter (squat-counter.js createCounter, unchanged): drop =
 *    (hip drop from standing, scaled by current / standing shoulder width) / standing thigh; depth at drop >= 0.45 (or hip
 *    y at knee y), the counter's own hysteresis (bottom until drop < 0.40), the 2D knee angle (<= 120 deg) only as its
 *    helper, the iOS knee3D helper gated on drop >= 0.25, and its bend-over (torso shortening) guard. Head drop is never
 *    depth. Knees on the floor: a floor-line y test (knees within kneelFrac of the shin above the standing ankle line).
 *    Front view only (phone at mid-torso to hip height, 6-8 ft back; slight oblique ok). MoveNet only.
 *  - Goal: glutes, bodyweight only. A set completes ("Done") at LIMBO.holdMs under the line (60 s, owner's
 *    decision Nov 30). Otherwise a set ends only on the End set button or a real give-up (walked off / left the frame).
 * The line is stored as a frame-height fraction (frac) plus an offset from the shoulder line scaled by torso length
 * (torsoOff), so it can be drawn at any display size; it is recalibrated only if shoulder width changes by more than
 * recalTol (stepped toward / away from the camera).
 * Head point: the highest of nose / eyes / ears with score >= minScore; else the shoulder midpoint minus neckK x shoulder width.
 * Give-ups reuse push-session.js createGiveUpWatch (read only; unchanged) for leaving the frame.
 * Browser: window.ZabbadatLimbo. Node: require("./limbo-squat-session.js").
 */
(function (root) {
  "use strict";
  var NODE = typeof module !== "undefined" && module.exports;
  var ZSS = NODE ? require("./push-session.js") : root.ZabbadatSession;
  var ETD = NODE ? require("./et-day.js") : root.ZabbadatEtDay;
  var SC = NODE ? require("./squat-counter.js") : root.ZabbadatSquat;
  var GS = NODE ? require("./get-set.js") : root.ZabbadatGetSet;
  var LIMBO = {
    minScore: 0.3, lowScore: 0.1,
    // LINE HEIGHT (named constants). Measured from the standing head point (eye line, 0) to the shoulder line (1).
    chinAt: 0.5,          // chin estimate: halfway from the eye line to the shoulder line
    lineBetween: 0.5,     // where the line sits between the chin (0) and the shoulder line (1): 0.5 = mid-neck (owner: easy)
    lineMin: 0.55, lineMax: 0.9, // safety band: never above just-below-the-chin, never below just-above-the-shoulders
    neckK: 0.55,          // head fallback: shoulder mid minus neckK x shoulder width
    calibMs: 1200, calibMaxMs: 2000, calibMinFrames: 6, calibStill: 0.08, // still = head moves < calibStill x shoulder width
    recalTol: 0.2, recalMs: 600,
    hyst: 0.04,           // x head-to-shoulder span: under below line+hyst, over above line-hyst
    underFrames: 3,       // consecutive frames under the line before it counts
    overGraceMs: 250,     // a bounce that pokes over the line for less than this does not pause
    kneelFrac: 0.35,      // knees on the floor: knee y within 35 % of the standing shin length above the standing ankle (floor) line
    okMs: 200,            // the clock runs only once head-under-the-line AND depth have BOTH held this long
    depthKeep: 0.35,      // once at depth (Gyatt Squats bottom), stay "deep" while hip drop >= this (so a pulse top still counts)
    sumoDepth: 0.38,      // SUMO DEPTH (own, lower constant: a wide stance sits shallower in 2D). Needs real-phone tuning.
    sumoKeep: 0.30,       // sumo: stay deep while drop >= this
    pulseHigh: 0.55, pulseLow: 0.40, // one pulse = hip drop rises above pulseHigh, then falls below pulseLow, head under the line throughout
    pulseMinMs: 250,
    stanceHint: 1.0,      // regular version: hint (never blocks) when ankle width < shoulder width
    sumoMin: 1.6, sumoKneeMin: 1.3, // sumo: ankles clearly wider than shoulders (knees fallback)
    holdMs: 60000,        // HOLD TIME (named constant): time under the line that completes a set, both versions.
                          // Owner decision Nov 30 (6:56 PM ET): 60 s.
    // SPOKEN TIME SCHEDULE (named constant, owner 7:00 PM ET): on the hold countdown, by time UNDER the line (a pause
    // holds a call until the clock runs again; no call repeats). Plank wording for 45 / 30 / 15 s left, then
    // "Five, four, three, two, one" over the last 5 s, then "Done" when the hold ends. No other time calls.
    timeCalls: [45, 30, 15], countdownFrom: 5,
    overLine: "pause",    // PAUSE VS FAIL (named constant): head over the line pauses the clock and pulses. Never "fail".
    leaveMs: 3000, neverSeenMs: 10000, maxDtMs: 250
  };
  var VARIANTS = { hold: "Limbo hold", sumo: "Sumo limbo" };
  // A set ends ONLY on: the hold time (done), the End set button, or a real give-up (walked off / left the frame).
  var REASON = { goal: "done", stopped: "End set", frame: "left the frame" };

  function byName(kps) { var o = {}; (kps || []).forEach(function (k) { if (k && k.name) o[k.name] = k; }); return o; }
  function good(k, min) { return !!(k && isFinite(k.x) && isFinite(k.y) && (k.score == null || k.score >= (min == null ? LIMBO.minScore : min))); }
  function mid(a, b) { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
  function median(a) { var s = a.filter(isFinite).slice().sort(function (x, y) { return x - y; }); if (!s.length) return NaN; var m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
  function angle(a, b, c) {
    var v1x = a.x - b.x, v1y = a.y - b.y, v2x = c.x - b.x, v2y = c.y - b.y, n = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
    if (!(n > 0)) return null; return Math.acos(Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / n))) * 180 / Math.PI;
  }
  // Head point: highest confident face point (nose, eyes, ears); fallback: shoulder midpoint plus a neck offset.
  function headPoint(kps, o) {
    o = o || LIMBO; var b = byName(kps), best = null;
    ["nose", "left_eye", "right_eye", "left_ear", "right_ear"].forEach(function (n) { var k = b[n]; if (good(k, o.minScore) && (!best || k.y < best.y)) best = { x: k.x, y: k.y, src: "face" }; });
    if (best) return best;
    var ls = b.left_shoulder, rs = b.right_shoulder;
    if (good(ls, o.minScore) && good(rs, o.minScore)) { var m = mid(ls, rs), sw = Math.hypot(ls.x - rs.x, ls.y - rs.y); return { x: m.x, y: m.y - o.neckK * sw, src: "shoulders" }; }
    return null;
  }
  // One frame's body features. hipsSeen / kneesSeen gate counting; ankles are optional (sumo uses them when present).
  function features(kps, o) {
    o = o || LIMBO; var b = byName(kps), f = { head: headPoint(kps, o) };
    var ls = b.left_shoulder, rs = b.right_shoulder, lh = b.left_hip, rh = b.right_hip, lk = b.left_knee, rk = b.right_knee, la = b.left_ankle, ra = b.right_ankle;
    f.shouldersSeen = good(ls, o.minScore) && good(rs, o.minScore);
    if (f.shouldersSeen) { f.sh = mid(ls, rs); f.sw = Math.hypot(ls.x - rs.x, ls.y - rs.y); }
    var hipsAny = good(lh, o.minScore) || good(rh, o.minScore);
    f.hipsSeen = good(lh, o.minScore) && good(rh, o.minScore);
    f.hipsLow = !f.hipsSeen && (good(lh, o.lowScore) || good(rh, o.lowScore)); // there, but low confidence
    f.hipsMissing = !hipsAny && !f.hipsLow;
    if (f.hipsSeen) f.hip = mid(lh, rh); else if (hipsAny) f.hip = good(lh, o.minScore) ? { x: lh.x, y: lh.y } : { x: rh.x, y: rh.y };
    f.kneesSeen = good(lk, o.minScore) || good(rk, o.minScore);
    if (good(lk, o.minScore) && good(rk, o.minScore)) { f.knee = mid(lk, rk); f.kneeW = Math.abs(lk.x - rk.x); }
    else if (f.kneesSeen) { var k1 = good(lk, o.minScore) ? lk : rk; f.knee = { x: k1.x, y: k1.y }; }
    var angs = [];
    if (good(lh, o.minScore) && good(lk, o.minScore) && good(la, o.minScore)) angs.push(angle(lh, lk, la));
    if (good(rh, o.minScore) && good(rk, o.minScore) && good(ra, o.minScore)) angs.push(angle(rh, rk, ra));
    angs = angs.filter(function (a) { return a != null; });
    f.knee2D = angs.length ? Math.min.apply(null, angs) : null;
    if (good(la, o.minScore) && good(ra, o.minScore)) f.ankleW = Math.abs(la.x - ra.x);
    if (f.shouldersSeen && f.hip) f.torso = Math.max(1, f.hip.y - f.sh.y);
    return f;
  }
  // Line from a standing baseline (medians). lineAt clamped to the chin..shoulders band.
  function lineAtOf(o) { return o.chinAt + o.lineBetween * (1 - o.chinAt); } // mid-neck default: 0.5 + 0.5 x 0.5 = 0.75
  function lineFrom(base, frameH, o) {
    o = o || LIMBO;
    var at = Math.max(o.lineMin, Math.min(o.lineMax, o.lineAt != null ? o.lineAt : lineAtOf(o))), span = base.shY - base.headY;
    if (!(span > 0)) return null;
    var y = base.headY + at * span, torso = base.torso > 0 ? base.torso : span * 2.2;
    return { y: y, frac: frameH > 0 ? y / frameH : null, torsoOff: (y - base.shY) / torso, at: at, span: span, headY: base.headY, shY: base.shY, sw: base.sw, torso: torso, frameH: frameH || null };
  }
  // Line y for a given picture height (stored as a frame-height fraction; torso offset kept for reference / redraw).
  function lineYFor(line, frameH) { if (!line) return null; return line.frac != null && frameH > 0 ? line.frac * frameH : line.y; }
  // Single-frame preview (camera just opened, before the line is set): where the line would go if you stood like this.
  function previewLine(kps, frameH, o) {
    var f = features(kps, o); if (!f.head || !f.shouldersSeen) return null;
    return lineFrom({ headY: f.head.y, shY: f.sh.y, sw: f.sw, torso: f.torso }, frameH, o);
  }
  // Under / over the line with hysteresis.
  function lineSide(headY, line, o) {
    o = o || LIMBO; if (headY == null || !line) return "unknown";
    var h = o.hyst * line.span;
    if (headY >= line.y + h) return "under";
    if (headY <= line.y - h) return "over";
    return "edge";
  }
  // Sumo stance: ankle width / shoulder width >= sumoMin (knees >= sumoKneeMin when the ankles are not in view).
  function stance(f, o) {
    o = o || LIMBO; if (!f || !(f.sw > 0)) return { ratio: null, wide: false, src: null };
    if (f.ankleW > 0) { var r = f.ankleW / f.sw; return { ratio: r, wide: r >= o.sumoMin, hint: r < o.stanceHint, src: "ankles" }; }
    if (f.kneeW > 0) { var k = f.kneeW / f.sw; return { ratio: k, wide: k >= o.sumoKneeMin, hint: false, src: "knees" }; }
    return { ratio: null, wide: false, src: null };
  }
  // Real squat depth from one Gyatt Squats counter frame (squat-counter.js update() result): tracked, not walking / bending
  // over, and at the bottom (drop >= 0.45, held, with the counter's hysteresis) or the hips at knee height. Never the head.
  function depthOk(rc) {
    if (!rc || rc.frame !== "ok" || rc.guard !== "ok") return false;
    return rc.phase === "bottom" || !!rc.hipBelowKnee;
  }
  // The Gyatt Squats counter needs ankles; this move only needs hips + knees in view. When the ankles are cut off, the last
  // seen ankles stand in (or, never seen, one thigh-length below the knees) so the counter keeps measuring hip drop.
  function withAnkles(kps, mem, o) {
    o = o || LIMBO; var b = byName(kps), la = b.left_ankle, ra = b.right_ankle;
    if (good(la, o.minScore) && good(ra, o.minScore)) { mem.l = { x: la.x, y: la.y }; mem.r = { x: ra.x, y: ra.y }; return kps; }
    var lk = b.left_knee, rk = b.right_knee, lh = b.left_hip, rh = b.right_hip;
    if (!(good(lk, o.minScore) && good(rk, o.minScore))) return kps;
    var est = function (k, h, side) { if (mem[side]) return mem[side]; var sh = h && good(h, o.minScore) ? Math.max(10, k.y - h.y) : 60; return { x: k.x, y: k.y + sh }; };
    var L = good(la, o.minScore) ? la : est(lk, lh, "l"), R = good(ra, o.minScore) ? ra : est(rk, rh, "r");
    return (kps || []).filter(function (k) { return k && k.name !== "left_ankle" && k.name !== "right_ankle"; })
      .concat([{ name: "left_ankle", x: L.x, y: L.y, score: 0.5 }, { name: "right_ankle", x: R.x, y: R.y, score: 0.5 }]);
  }
  // Knees on the floor (floor-line y test, not a 2D leg angle).
  function kneesDown(f, base, o) {
    o = o || LIMBO; if (!f || !f.knee || !base || !(base.ankY > base.kneeY)) return false;
    return f.knee.y >= base.ankY - o.kneelFrac * (base.ankY - base.kneeY);
  }
  // Pulse counter on Gyatt Squats hip drop: a pulse is drop rising above pulseHigh, then falling below pulseLow, all while
  // the head stays under the line (the caller resets it whenever the head is not under), so bounces at the top of the
  // hold or above the line never count. reset() drops a half-done pulse and keeps the count; clear() zeroes it.
  function createPulseCounter(o) {
    o = o || LIMBO; var n = 0, armed = false, lastAt = -1e9;
    function update(drop, t) {
      if (!isFinite(drop)) return false;
      if (drop > o.pulseHigh) { armed = true; return false; }
      if (armed && drop < o.pulseLow) { armed = false; if (t - lastAt >= o.pulseMinMs) { n += 1; lastAt = t; return true; } }
      return false;
    }
    return { update: update, reset: function () { armed = false; }, count: function () { return n; }, clear: function () { n = 0; armed = false; lastAt = -1e9; }, armed: function () { return armed; } };
  }
  // Time calls on the countdown. update(underMs) returns the word to say now (or null). Marks are seconds LEFT; each is
  // used once, in order; if a frame jumps past several marks only the latest is said.
  var COUNT_WORDS = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
  function timeWord(sec) { return GS && GS.plankTimeCallout ? GS.plankTimeCallout(sec) : sec + " seconds"; }
  function timeMarks(o) {
    o = o || LIMBO; var hold = o.holdMs / 1000, m = [];
    (o.timeCalls || []).forEach(function (sec) { if (sec < hold && sec > o.countdownFrom) m.push({ sec: sec, word: timeWord(sec) }); });
    for (var k = Math.min(o.countdownFrom, COUNT_WORDS.length - 1); k >= 1; k--) if (k < hold) m.push({ sec: k, word: COUNT_WORDS[k] });
    return m.sort(function (a, b) { return b.sec - a.sec; });
  }
  function createTimeCalls(o) {
    o = o || LIMBO; var marks = timeMarks(o), i = 0;
    return {
      update: function (underMs) { var left = o.holdMs - (Number(underMs) || 0), w = null; while (i < marks.length && left <= marks[i].sec * 1000) { w = marks[i].word; i += 1; } return w; },
      reset: function () { i = 0; }, marks: function () { return marks.slice(); }, next: function () { return marks[i] || null; }
    };
  }
  // Standing calibration: 1-2 s of standing, medians of head y, shoulder-mid y, shoulder width, hips, knees, torso.
  function createCalibrator(o) {
    o = o || LIMBO; var fr = [];
    function reset() { fr = []; }
    function add(kps, t) {
      var f = features(kps, o);
      if (!f.head || !f.shouldersSeen) return null;
      var bb = byName(kps), ankY = good(bb.left_ankle, o.minScore) && good(bb.right_ankle, o.minScore) ? (bb.left_ankle.y + bb.right_ankle.y) / 2 : NaN;
      fr.push({ t: t, headY: f.head.y, shY: f.sh.y, sw: f.sw, hipY: f.hipsSeen ? f.hip.y : NaN, kneeY: f.knee ? f.knee.y : NaN, ankY: ankY, torso: f.torso || NaN, ankleW: f.ankleW || NaN });
      while (fr.length && t - fr[0].t > o.calibMaxMs) fr.shift();
      return ready();
    }
    function ready() {
      if (fr.length < o.calibMinFrames) return null;
      var span = fr[fr.length - 1].t - fr[0].t; if (span < o.calibMs) return null;
      var sw = median(fr.map(function (x) { return x.sw; })), hy = fr.map(function (x) { return x.headY; });
      if (Math.max.apply(null, hy) - Math.min.apply(null, hy) > o.calibStill * sw * 3) return null; // still moving
      return { headY: median(hy), shY: median(fr.map(function (x) { return x.shY; })), sw: sw, hipY: median(fr.map(function (x) { return x.hipY; })), kneeY: median(fr.map(function (x) { return x.kneeY; })), ankY: median(fr.map(function (x) { return x.ankY; })), torso: median(fr.map(function (x) { return x.torso; })), frames: fr.length };
    }
    return { add: add, ready: ready, reset: reset, frames: function () { return fr.length; } };
  }
  // One limbo set. variant "hold" | "sumo". calibrate(kps, t, frameH) before Go (standing); start(t) at Go;
  // update(kps, t, frameH, extra) -> per-frame result; stop(t) for End set.
  function createLimboSet(opts) {
    opts = opts || {};
    var o = Object.assign({}, LIMBO, opts.options || {}), variant = opts.variant === "sumo" ? "sumo" : "hold";
    var cal = createCalibrator(o), pulses = createPulseCounter(o), calls = createTimeCalls(o), base = null, line = null, s, ank = {};
    var counter = SC && SC.createCounter ? SC.createCounter() : null; // Gyatt Squats depth (unchanged), fed every frame
    var giveUp = ZSS && ZSS.createGiveUpWatch ? ZSS.createGiveUpWatch({ leaveMs: o.leaveMs, neverSeenMs: o.neverSeenMs, leaveReason: "frame" }) : null;
    function reset() { s = { started: false, t0: null, lastT: null, underMs: 0, underN: 0, side: "unknown", counting: false, okSince: null, deepLatch: false, resetting: false, overSince: null, standSince: null, swOffSince: null, ended: null, best: 0, lastFrameH: null }; pulses.clear(); calls.reset(); if (giveUp) giveUp.reset(null); }
    reset();
    function setBase(b, frameH) { base = b; line = lineFrom(b, frameH, o); }
    function calibrate(kps, t, frameH) { if (counter) counter.calibrate(withAnkles(kps, ank, o), t); var b = cal.add(kps, t); if (b) { if (!(b.ankY > 0) && b.kneeY > 0 && b.hipY > 0) b.ankY = b.kneeY + (b.kneeY - b.hipY); setBase(b, frameH); } return line; }
    function start(t) { s.started = true; s.t0 = t; s.lastT = t; if (giveUp) giveUp.reset(t); }
    function result(extra) {
      return Object.assign({ variant: variant, ended: !!s.ended, reason: s.ended, why: s.ended ? REASON[s.ended] : null, underMs: s.underMs, pulses: pulses.count(), ms: s.t0 != null && s.lastT != null ? s.lastT - s.t0 : 0, line: line, side: s.side, counting: s.counting, goalMs: o.holdMs }, extra || {});
    }
    function end(reason, t) { if (!s.ended) { s.ended = reason; if (t != null) s.lastT = t; } return result(); }
    function stop(t) { return end("stopped", t); }
    function update(kps, t, frameH, extra) {
      if (s.ended) return result();
      var f = features(kps, o), dt = s.lastT != null ? Math.max(0, Math.min(o.maxDtMs, t - s.lastT)) : 0;
      s.lastT = t;
      var hint = null, counting = false;
      // Not calibrated yet (stood still too briefly before Go): keep calibrating from standing frames.
      if (!line) { calibrate(kps, t, frameH); hint = s.resetting ? "reset" : "setline"; if (line) s.resetting = false; }
      // Stepped toward / away from the camera: the line no longer fits. Pause, then reset the line once standing still.
      if (line && f.shouldersSeen && Math.abs(f.sw - base.sw) / base.sw > o.recalTol) {
        if (s.swOffSince == null) s.swOffSince = t;
        if (t - s.swOffSince >= o.recalMs) { line = null; base = null; cal.reset(); if (counter) counter.reset(false); s.swOffSince = null; s.resetting = true; hint = "reset"; }
        else hint = "reset";
      } else s.swOffSince = null;
      var seen = f.shouldersSeen && (f.hipsSeen || f.hipsLow);
      if (giveUp && s.started) { var g = giveUp.update({ t: t, seen: seen }); if (g) return end("frame", t); }
      var side = line && f.head ? lineSide(f.head.y, line, o) : "unknown";
      if (!line) s.underN = 0; // no line (not set yet / being re-set): never "under"
      // under-the-line state: N consecutive frames to enter, overGraceMs to leave (a bounce poking over is fine)
      if (side === "under") { s.underN += 1; s.overSince = null; }
      else if (side === "over") { if (s.overSince == null) s.overSince = t; if (t - s.overSince >= o.overGraceMs) s.underN = 0; }
      var under = s.underN >= o.underFrames;
      s.side = under ? "under" : side === "unknown" ? "unknown" : "over";
      var rc = counter ? counter.update(withAnkles(kps, ank, o), t, extra) : null;
      var kneel = kneesDown(f, base, o), st = stance(f, o), sumo = variant === "sumo";
      // Depth: Gyatt Squats bottom (drop >= 0.45 held, or hips at knee height), with its chest-down / torso-shortening guard;
      // sumo also enters at its own lower sumoDepth. Once deep, stays deep while drop >= depthKeep (sumoKeep), guard ok.
      var rok = !!(rc && rc.frame === "ok" && rc.guard === "ok"), drop = rc && isFinite(rc.drop) ? rc.drop : NaN;
      var enter = depthOk(rc) || (sumo && rok && drop >= o.sumoDepth), keep = rok && drop >= (sumo ? o.sumoKeep : o.depthKeep);
      s.deepLatch = !kneel && !!(enter || (s.deepLatch && keep));
      var deep = s.deepLatch;
      if (f.hipsMissing) hint = hint || "stepback";
      else if (f.hipsLow) hint = hint || "hipslow";
      else if (!f.kneesSeen) hint = hint || "stepback";
      var bodyOk = f.shouldersSeen && f.hipsSeen && f.kneesSeen;
      var wideOk = variant !== "sumo" || st.wide;
      var arming = false, call = null;
      if (line && bodyOk && !hint) {
        if (!under) hint = s.underMs > 0 ? "over" : "squat"; // before the first hold: the instruction; after it: the pause cue
        else if (!deep) hint = "depth";
        else if (!wideOk) hint = "wider";
        else { if (s.okSince == null) s.okSince = t; if (t - s.okSince >= o.okMs) counting = true; else arming = true; }
      }
      if (!counting && !arming) s.okSince = null;
      s.counting = counting;
      if (s.started) {
        if (counting) { s.underMs += dt; if (s.underMs < o.holdMs) call = calls.update(s.underMs); } // paused time never counts
        if (line && under && side !== "over" && bodyOk) pulses.update(drop, t); else pulses.reset(); // pulses: head strictly under (no grace)
        // Head over the line: o.overLine "pause" (the only shipped behaviour) just stops the clock above.
        if (o.overLine === "fail" && line && s.side === "over" && s.underMs > 0) return end("over", t);
        if (s.underMs >= o.holdMs) return end("goal", t);
      }
      return result({ hint: hint, arming: arming, call: call, head: f.head, stance: st, deep: deep, kneel: kneel, drop: rc ? rc.drop : null, squatPhase: rc ? rc.phase : null, guard: rc ? rc.guard : null, frameH: frameH, lineY: lineYFor(line, frameH) });
    }
    return { calibrate: calibrate, start: start, update: update, stop: stop, line: function () { return line; }, baseline: function () { return base; }, state: function () { return result(); }, options: o, variant: variant };
  }
  // Short coaching text per hint (on screen; the page speaks some of them).
  // The owner's prompt list (Nov 30): Stand tall · Squat under the line · Hold · Get under the line · Step back, show your hips ·
  // Done · Can't see your hips. Sumo adds one stance cue, "Feet wider" (flagged for the owner).
  var PROMPT = { lean: "Lean the phone up in front of you, camera facing you", fit: "Step back until your head, hips and knees fit", calibrate: "Stand tall, face the camera", reset: "Hold still, resetting your line", stand: "Stand tall", squat: "Squat under the line", hold: "Hold", over: "Get under the line",
    stepback: "Step back, show your hips", hipslow: "Can't see your hips", done: "Done", wider: "Feet wider",
    complete: "Gyatt limbo squat, squat set complete" }; // complete: the set-complete cue (owner Dec 1): spoken and shown after "Done" when 60 s under the line is reached; practice only, no ZAB is awarded and nothing is saved beyond the local day totals
  var HINT_TEXT = { setline: PROMPT.stand, reset: PROMPT.reset, stepback: PROMPT.stepback, hipslow: PROMPT.hipslow, over: PROMPT.over, squat: PROMPT.squat, depth: PROMPT.squat, wider: PROMPT.wider };
  // Local day totals (Eastern day): time under the line and sets. Practice only: nothing is saved to the account.
  var DAY_PREFIX = "zabbadat-limbo-day-";
  function dayKey(ms) { return DAY_PREFIX + (ETD ? ETD.key(ms) : new Date(ms == null ? Date.now() : ms).toISOString().slice(0, 10)); }
  function getDay(store, ms) { try { var v = JSON.parse(store.getItem(dayKey(ms)) || "null"); return { underMs: Number(v && v.underMs) || 0, sets: Number(v && v.sets) || 0 }; } catch (e) { return { underMs: 0, sets: 0 }; } }
  function recordSet(store, underMs, ms) { var d = getDay(store, ms); if (!(underMs > 0)) return d; d.underMs += Math.round(underMs); d.sets += 1; try { store.setItem(dayKey(ms), JSON.stringify(d)); } catch (e) {} return d; }
  function fmt(ms) { var t = Math.max(0, Math.floor((Number(ms) || 0) / 1000)), m = Math.floor(t / 60), sec = t % 60; return m + ":" + (sec < 10 ? "0" : "") + sec; }
  var api = { LIMBO: LIMBO, PROMPT: PROMPT, lineAtOf: lineAtOf, withAnkles: withAnkles, kneesDown: kneesDown, VARIANTS: VARIANTS, REASON: REASON, HINT_TEXT: HINT_TEXT, headPoint: headPoint, features: features, lineFrom: lineFrom, lineYFor: lineYFor, previewLine: previewLine, lineSide: lineSide, stance: stance, depthOk: depthOk, createPulseCounter: createPulseCounter, createTimeCalls: createTimeCalls, timeMarks: timeMarks, createCalibrator: createCalibrator, createLimboSet: createLimboSet, getDay: getDay, recordSet: recordSet, dayKey: dayKey, fmt: fmt };
  if (NODE) module.exports = api; else root.ZabbadatLimbo = api;
})(typeof window !== "undefined" ? window : this);
