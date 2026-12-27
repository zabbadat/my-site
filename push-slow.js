/* Zabbadat slow TUT push-ups: optional pace inside the existing push-up set.
 * Camera only. The existing counter still counts each full rep. This module sets the honey-gold
 * pace, checks each phase from the same pose, pauses when the camera loses the body, and reports
 * tracked time under tension. ZA stays on the existing push-up and TUT rates (same balance).
 * Default push-ups never load a different counter unless this pace is selected. */
(function (root) {
  "use strict";
  var LEVELS = {
    beginner: { id: "beginner", label: "Beginner", reps: 3, downMs: 3000, holdMs: 1000, upMs: 3000 },
    standard: { id: "standard", label: "Standard", reps: 5, downMs: 5000, holdMs: 3000, upMs: 5000 },
    advanced: { id: "advanced", label: "Advanced", reps: 8, downMs: 5000, holdMs: 3000, upMs: 5000 }
  };
  var STANCES = { standard: "Standard", knees: "Knees", raised: "Hands on a raised surface" };
  var BREATH_MS = 4000;
  var HALF_HOLD_MAX_MS = 60000;
  var COUNTER = { maxRepMs: 22000, topWinMs: 24000 };
  var SET_END = { stallMs: 28000, setsIdleMs: 90000, stuckMs: 9000 };
  var FORM_TIP = "Keep the hips from dropping.";
  var GOLD = "#D4A017";

  function levelOf(id) { return LEVELS[id] || LEVELS.standard; }
  function stanceOf(id) { return STANCES[id] ? id : "standard"; }
  function clampReps(n, level) {
    var L = levelOf(level), v = Math.floor(Number(n));
    if (!(v >= 3 && v <= 8)) v = L.reps;
    return v;
  }
  function bodySeen(kps) {
    for (var i = 0; i < (kps || []).length; i++) {
      var k = kps[i];
      if (k && /shoulder$/.test(k.name) && (k.score == null || k.score >= 0.3)) return true;
    }
    return false;
  }
  function romOf(counter) {
    if (!counter) return null;
    if (counter.rom != null && isFinite(counter.rom)) return Math.max(0, Math.min(1.2, Number(counter.rom)));
    if (counter.top != null && counter.bottom != null && counter.smooth != null && counter.bottom !== counter.top) {
      return (counter.smooth - counter.top) / (counter.bottom - counter.top);
    }
    return null;
  }
  function elbowHint(kps) {
    var by = {}, i, k;
    for (i = 0; i < (kps || []).length; i++) { k = kps[i]; if (k && k.name) by[k.name] = k; }
    function ang(a, b, c) {
      if (!a || !b || !c) return null;
      if ((a.score != null && a.score < 0.3) || (b.score != null && b.score < 0.3) || (c.score != null && c.score < 0.3)) return null;
      var v1x = a.x - b.x, v1y = a.y - b.y, v2x = c.x - b.x, v2y = c.y - b.y;
      var d = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
      return d ? Math.acos(Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / d))) * 180 / Math.PI : null;
    }
    var L = ang(by.left_shoulder, by.left_elbow, by.left_wrist), R = ang(by.right_shoulder, by.right_elbow, by.right_wrist);
    if (L != null && R != null) return (L + R) / 2;
    return L != null ? L : R;
  }
  function hipDrop(kps) {
    var by = {}, i, k;
    for (i = 0; i < (kps || []).length; i++) { k = kps[i]; if (k && k.name) by[k.name] = k; }
    var ls = by.left_shoulder, rs = by.right_shoulder, lh = by.left_hip, rh = by.right_hip;
    var sh = [ls, rs].filter(function (p) { return p && (p.score == null || p.score >= 0.3); });
    var hp = [lh, rh].filter(function (p) { return p && (p.score == null || p.score >= 0.3); });
    if (!sh.length || !hp.length) return false;
    var shy = sh.reduce(function (s, p) { return s + p.y; }, 0) / sh.length;
    var hpy = hp.reduce(function (s, p) { return s + p.y; }, 0) / hp.length;
    var sw = sh.length === 2 ? Math.hypot(ls.x - rs.x, ls.y - rs.y) : 80;
    return hpy - shy > sw * 1.15;
  }

  function createSlowPace(opts) {
    var o = opts || {};
    var level = levelOf(o.level);
    var stance = stanceOf(o.stance);
    var target = clampReps(o.reps, level.id);
    var halfway = !!o.halfway;
    var s;

    function reset(now) {
      s = {
        t0: now == null ? null : now, lastT: now == null ? null : now,
        phase: "wait", phaseT: now == null ? 0 : now, seen: false, paused: false,
        breathMs: 0, tutMs: 0, reps: 0, guide: 0, cue: "Place the phone to the side so the camera sees your whole body.",
        paceNote: "", formHits: { hip: 0, rush: 0, shallow: 0 }, halfMs: 0, done: false, started: false
      };
    }
    reset(null);

    function setLevel(id) { level = levelOf(id); target = clampReps(target, level.id); }
    function setStance(id) { stance = stanceOf(id); }
    function setTarget(n) { target = clampReps(n, level.id); }
    function setHalfway(v) { halfway = !!v; }

    function cueFor(phase) {
      if (phase === "wait") return "Get into position. The camera needs to see you.";
      if (phase === "breath") return "Take one calm breath.";
      if (phase === "top") return "Rest and breathe at the top.";
      if (phase === "down") return "Inhale while lowering.";
      if (phase === "hold") return "Hold at the bottom.";
      if (phase === "up") return "Exhale while pushing up.";
      if (phase === "halfway") return "Hold halfway, elbows near 90 degrees.";
      if (phase === "paused") return "Camera lost you. Paused until you are back in view.";
      if (phase === "done") return "Slow set complete.";
      return "";
    }

    function guideAt(phase, elapsed) {
      if (phase === "down") return Math.max(0, Math.min(1, elapsed / level.downMs));
      if (phase === "hold") return 1;
      if (phase === "up") return Math.max(0, Math.min(1, 1 - elapsed / level.upMs));
      if (phase === "halfway") return 0.5;
      return 0;
    }

    function enter(phase, t) {
      s.phase = phase; s.phaseT = t; s.cue = cueFor(phase); s.guide = guideAt(phase, 0);
    }

    function tick(input) {
      input = input || {};
      var t = Number(input.t);
      if (!isFinite(t)) t = s.lastT == null ? 0 : s.lastT;
      var dt = s.lastT != null && t > s.lastT ? t - s.lastT : 0;
      var seen = input.seen != null ? !!input.seen : bodySeen(input.kps);
      var rom = input.rom != null ? Number(input.rom) : romOf(input.counter);
      var counted = !!input.counted;
      s.lastT = t; s.seen = seen;
      if (counted) s.reps += 1;
      if (input.kps && hipDrop(input.kps)) s.formHits.hip += 1;

      if (!seen) {
        s.paused = true;
        s.cue = cueFor("paused");
        return snapshot();
      }
      if (s.paused) { s.paused = false; s.phaseT += dt; }

      if (s.phase === "wait") {
        s.cue = cueFor("wait");
        if (seen) { s.started = true; enter("breath", t); s.breathMs = 0; }
        return snapshot();
      }
      if (s.phase === "breath") {
        s.breathMs += dt;
        s.cue = cueFor("breath");
        s.guide = 0;
        if (s.breathMs >= BREATH_MS) enter("top", t);
        return snapshot();
      }
      if (s.done) return snapshot();

      var elapsed = t - s.phaseT;
      var under = s.phase === "down" || s.phase === "hold" || s.phase === "up" || s.phase === "halfway";
      if (under) s.tutMs += dt;

      if (s.phase === "top") {
        s.guide = 0; s.cue = cueFor("top");
        if (rom != null && rom > 0.22) enter("down", t);
        return snapshot();
      }
      if (s.phase === "down") {
        s.guide = guideAt("down", elapsed); s.cue = cueFor("down");
        if (rom != null && rom < 0.15 && elapsed > 1200) s.paceNote = "Ease down with the honey-gold bar.";
        else if (rom != null && rom > s.guide + 0.35) { s.paceNote = "Slow the lowering to match the bar."; s.formHits.rush += 1; }
        else s.paceNote = "";
        if (elapsed >= level.downMs || (rom != null && rom >= 0.7 && elapsed >= level.downMs * 0.7)) enter("hold", t);
        return snapshot();
      }
      if (s.phase === "hold") {
        s.guide = 1; s.cue = cueFor("hold");
        if (rom != null && rom < 0.55) { s.paceNote = "Stay low for the hold."; s.formHits.shallow += 1; }
        else s.paceNote = "";
        if (elapsed >= level.holdMs) enter("up", t);
        return snapshot();
      }
      if (s.phase === "up") {
        s.guide = guideAt("up", elapsed); s.cue = cueFor("up");
        if (rom != null && rom > 0.75 && elapsed > 1200) s.paceNote = "Press up with the bar.";
        else if (rom != null && rom + 0.35 < s.guide) { s.paceNote = "Slow the press to match the bar."; s.formHits.rush += 1; }
        else s.paceNote = "";
        if (elapsed >= level.upMs || (rom != null && rom <= 0.28 && elapsed >= level.upMs * 0.7)) {
          if (s.reps >= target) {
            if (halfway) enter("halfway", t);
            else { s.done = true; enter("done", t); }
          } else enter("top", t);
        }
        return snapshot();
      }
      if (s.phase === "halfway") {
        s.halfMs += dt; s.guide = 0.5; s.cue = cueFor("halfway");
        var elbow = elbowHint(input.kps);
        if (elbow != null && (elbow < 70 || elbow > 115)) s.paceNote = "Bend the elbows near 90 degrees.";
        else if (rom != null && (rom < 0.35 || rom > 0.7)) s.paceNote = "Hold halfway down.";
        else s.paceNote = "";
        if (s.halfMs >= HALF_HOLD_MAX_MS) { s.done = true; enter("done", t); }
        return snapshot();
      }
      return snapshot();
    }

    function formTip() {
      if (s.formHits.hip >= 8) return FORM_TIP;
      if (s.formHits.rush >= 6) return "Move with the honey-gold bar.";
      if (s.formHits.shallow >= 6) return "Reach a full hold at the bottom.";
      return FORM_TIP;
    }
    function snapshot() {
      return {
        phase: s.paused ? "paused" : s.phase, cue: s.cue, paceNote: s.paceNote, guide: s.guide,
        tutMs: Math.round(s.tutMs), reps: s.reps, target: target, paused: s.paused, seen: s.seen,
        done: s.done, started: s.started, breathMs: s.breathMs, halfMs: s.halfMs, halfway: halfway,
        level: level.id, stance: stance, formTip: formTip(), gold: GOLD
      };
    }
    function finish() { s.done = true; s.phase = "done"; s.cue = cueFor("done"); return snapshot(); }

    return {
      reset: reset, tick: tick, state: snapshot, finish: finish,
      setLevel: setLevel, setStance: setStance, setTarget: setTarget, setHalfway: setHalfway,
      level: function () { return level; }, target: function () { return target; }, stance: function () { return stance; }
    };
  }

  function counterOpts(base) {
    var o = {}, k;
    for (k in (base || {})) o[k] = base[k];
    o.maxRepMs = COUNTER.maxRepMs;
    o.topWinMs = COUNTER.topWinMs;
    return o;
  }
  function setEndOpts() { return { stallMs: SET_END.stallMs, setsIdleMs: SET_END.setsIdleMs, stuckMs: SET_END.stuckMs }; }
  function allowKnees(stance) { return stanceOf(stance) === "knees"; }

  // Same ZA as every other push-up set: existing rep rate plus existing TUT rate. No new source.
  function zaPreview(reps, tutMs, rates) {
    var r = rates || {};
    var push = typeof r.pushups === "function" ? r.pushups(reps) : Math.floor(Math.max(0, Number(reps) || 0)) * 0.1;
    var tut = typeof r.tut === "function" ? r.tut(tutMs) : Math.floor(Math.max(0, Number(tutMs) || 0) / 60000);
    var round = typeof r.round === "function" ? r.round : function (x) { return Math.round(Number(x) * 10) / 10; };
    return { pushups: round(push), tut: round(tut), credited: round(push + tut) };
  }

  var api = {
    LEVELS: LEVELS, STANCES: STANCES, BREATH_MS: BREATH_MS, HALF_HOLD_MAX_MS: HALF_HOLD_MAX_MS,
    COUNTER: COUNTER, SET_END: SET_END, FORM_TIP: FORM_TIP, GOLD: GOLD,
    createSlowPace: createSlowPace, levelOf: levelOf, stanceOf: stanceOf, clampReps: clampReps,
    bodySeen: bodySeen, romOf: romOf, counterOpts: counterOpts, setEndOpts: setEndOpts,
    allowKnees: allowKnees, zaPreview: zaPreview
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ZabbadatSlow = api;
})(this);
