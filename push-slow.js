/* Zabbadat slow TUT push-ups: optional pace inside the existing push-up set.
 * Camera only. Each phase needs both its full duration and a camera-verified position.
 * A slow rep counts only after lowering, the bottom hold, and the press-up all complete.
 * Tracking loss pauses every timer and awards no untracked time. ZA stays on the existing
 * push-up and TUT rates (same balance). Default push-ups never load a different counter
 * unless this pace is selected. */
(function (root) {
  "use strict";
  var LEVELS = {
    beginner: { id: "beginner", label: "Beginner", reps: 3, downMs: 3000, holdMs: 1000, upMs: 3000 },
    standard: { id: "standard", label: "Regular", reps: 5, downMs: 5000, holdMs: 3000, upMs: 5000 },
    advanced: { id: "advanced", label: "Advanced", reps: 8, downMs: 5000, holdMs: 3000, upMs: 5000 }
  };
  var STANCES = { standard: "Standard", raised: "Hands on a raised surface" };
  var BREATH_MS = 4000;
  var HALF_HOLD_MAX_MS = 60000;
  var COUNTER = { maxRepMs: 22000, topWinMs: 24000 };
  var SET_END = { stallMs: 28000, setsIdleMs: 45000, stuckMs: 5000, halfStuckMs: 65000, halfStallMs: 65000, frameMs: 10000, topIdleMs: 45000 };
  var FORM_TIP = "Keep the hips from dropping.";
  var GOLD = "#D4A017";
  // One set of bands for every phase. Lockout finishes a press and is the rest position.
  // Leaving the top band starts a lower. Full depth starts the hold. A press must return
  // close to the top (lockout) before the rep counts.
  var POS = { top: 0.20, lockout: 0.20, leaveTop: 0.24, bottom: 0.80, hold: 0.60, halfLo: 0.38, halfHi: 0.68 };
  // First-rep range before the counter locks top/bottom. A partial dip must not read as full depth:
  // the running max is never treated as 100% until it reaches a full push-up drop.
  // Counter calibration from a shallow dip is ignored until the locked range is a full drop.
  var PROVISIONAL_RANGE = 0.50;
  var FULL_RANGE = 0.50;
  var HOLD_STABLE = 0.22;
  var HOLD_ARRIVE = 0.80;
  var DROP_ARRIVE = 0.42;
  var RUSH_FRAC = 0.70;
  // Hold timing uses the filtered signal. Enter the bottom at full depth and leave
  // only after the hold band, then count time there while the windowed trend is flat.
  var FILTER_MS = 280;
  var TREND_MS = 420;
  var TREND_SETTLED = 0.045;
  var TREND_PRESS = 0.08;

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
  function counterRange(counter) {
    if (!counter || counter.top == null || counter.bottom == null) return null;
    var range = Number(counter.bottom) - Number(counter.top);
    return isFinite(range) ? range : null;
  }
  function romOf(counter) {
    if (!counter) return null;
    var range = counterRange(counter);
    if (range != null && range >= FULL_RANGE && counter.smooth != null) {
      return (counter.smooth - counter.top) / range;
    }
    if (counter.rom != null && isFinite(counter.rom) && range != null && range >= FULL_RANGE) {
      return Math.max(0, Math.min(1.2, Number(counter.rom)));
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
  function atLockout(rom) { return rom != null && rom <= POS.lockout; }
  function leftTop(rom) { return rom != null && rom > POS.leaveTop; }
  function atBottom(rom) { return rom != null && rom >= POS.bottom; }
  function holdingBottom(rom) { return rom != null && rom >= POS.hold; }
  function atHalfway(rom, kps) {
    var elbow = elbowHint(kps);
    if (elbow != null && elbow >= 75 && elbow <= 110) return true;
    return rom != null && rom >= POS.halfLo && rom <= POS.halfHi;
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
        t0: now == null ? null : now, lastT: now == null ? null : now, lostAt: null,
        phase: "wait", seen: false, paused: false,
        breathMs: 0, downMs: 0, holdMs: 0, upMs: 0, tutMs: 0, halfMs: 0,
        reps: 0, guide: 0, cue: "Place the phone to the side so the camera sees your whole body.",
        paceNote: "", formHits: { hip: 0, rush: 0, shallow: 0 },
        done: false, started: false, repJustCounted: false,
        topS: null, botS: null, lastY: null, calibrated: false, romF: null, holdPeak: null, lastRom: null, downPeak: 0,
        lockoutAt: null, rushedLower: false, firstBottomMs: null, holdWin: [], downWin: [], dropWin: [], sigWin: [], yWin: [], peakAt: null, arriveAt: null, repDropPeak: 0, repDropAt: null, fallSince: null,
        inBottom: false, bottomEnterAt: null, bottomLeaveAt: null, holdOk: false, pressSince: null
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

    function guideAt(phase) {
      if (phase === "down") return Math.max(0, Math.min(1, s.downMs / level.downMs));
      if (phase === "hold") return 1;
      if (phase === "up") return Math.max(0, Math.min(1, 1 - s.upMs / level.upMs));
      if (phase === "halfway") return 0.5;
      return 0;
    }

    function enter(phase) {
      s.phase = phase; s.cue = cueFor(phase); s.paceNote = ""; s.guide = guideAt(phase);
      if (phase === "down") { s.downPeak = 0; s.holdMs = 0; s.upMs = 0; s.rushedLower = false; s.firstBottomMs = null; s.downWin = []; s.dropWin = []; s.peakAt = null; s.arriveAt = null; s.repDropPeak = 0; s.repDropAt = null; s.repRomPeak = 0; s.repRomAt = null; s.inBottom = false; s.bottomEnterAt = null; s.bottomLeaveAt = null; s.holdOk = false; s.pressTrendAt = null; s.pressSince = null; }
      if (phase === "hold") { s.holdPeak = null; s.holdYPeak = null; s.holdStartY = null; s.holdNearMs = 0; s.holdWin = []; s.nearWin = []; s.nearPeak = null; s.fallSince = null; s.nearPeakMs = 0; s.deepHoldMs = 0; s.holdOk = false; s.pressSince = null; }
      if (phase === "up") s.upMs = 0;
      if (phase === "top") { s.holdPeak = null; s.downPeak = 0; s.rushedLower = false; s.firstBottomMs = null; s.downMs = 0; s.holdMs = 0; s.upMs = 0; s.inBottom = false; s.bottomEnterAt = null; s.bottomLeaveAt = null; s.holdOk = false; }
    }

    function provisionalRom(y) {
      if (y == null || !isFinite(y)) return null;
      if (s.topS == null || ((s.phase === "top" || s.phase === "breath" || s.phase === "wait") && y < s.topS)) s.topS = y;
      if (s.topS != null && y > s.topS && (s.botS == null || y > s.botS)) s.botS = y;
      if (s.topS == null) return null;
      var range = Math.max(s.botS != null ? s.botS - s.topS : 0, PROVISIONAL_RANGE);
      return Math.max(0, Math.min(1.2, (y - s.topS) / range));
    }

    function readRom(input) {
      var c = input.counter;
      var y = c && c.smooth != null ? Number(c.smooth) : null;
      s.lastY = y;
      // Always keep the provisional top/bottom so a later full dip can replace a shallow lock.
      if (y != null && isFinite(y)) provisionalRom(y);
      var range = counterRange(c);
      s.calibrated = range != null && range >= FULL_RANGE;
      // Trust calibrated ROM only after a full-depth lock. A 45% first dip must not
      // turn later 45% dips into "full depth".
      if (range != null && range >= FULL_RANGE && y != null && isFinite(y) && c.bottom !== c.top) {
        return Math.max(0, Math.min(1.2, (y - c.top) / range));
      }
      if (y != null && isFinite(y) && s.topS != null) return provisionalRom(y);
      if (input.rom != null && isFinite(input.rom) && (range == null || range >= FULL_RANGE)) {
        return Math.max(0, Math.min(1.2, Number(input.rom)));
      }
      var fromC = romOf(c);
      if (fromC != null) return Math.max(0, Math.min(1.2, fromC));
      return null;
    }

    function abortToTop() {
      s.downMs = 0; s.holdMs = 0; s.upMs = 0; s.holdPeak = null; s.downPeak = 0;
      s.rushedLower = false; s.firstBottomMs = null;
      enter("top");
    }
    // The lower clock starts at lockout, and full depth is ROM 0.68, so a steady
    // tempo reaches the bottom well before the advertised lower time ends.
    function minLowerMs() { return Math.round(level.downMs * (POS.bottom - POS.lockout) * 0.80); }
    function pushWin(win, t, value, span) {
      if (value == null || !isFinite(value)) return win;
      win.push([t, value]);
      while (win.length && t - win[0][0] > span) win.shift();
      return win;
    }
    function medianWin(win) {
      if (!win || !win.length) return null;
      var vals = win.map(function (row) { return row[1]; }).sort(function (a, b) { return a - b; });
      return vals[Math.floor(vals.length / 2)];
    }
    function recentWin(win, span) {
      if (!win || !win.length) return win;
      var end = win[win.length - 1][0];
      return win.filter(function (row) { return end - row[0] <= span; });
    }
    function winMax(win) {
      var hi = null, i;
      for (i = 0; i < (win || []).length; i++) if (hi == null || win[i][1] > hi) hi = win[i][1];
      return hi;
    }
    function fullDepthNow(rom) {
      var need = s.calibrated ? HOLD_ARRIVE : 0.92;
      if (rom == null || rom < need) return false;
      // A nearly full rep is about 85% of travel. 45% and 70% stay below this drop.
      if (s.topS != null && s.lastY != null && isFinite(s.lastY)) {
        var drop = medianWin(s.dropWin);
        if (drop == null) drop = s.lastY - s.topS;
        if (!(drop >= DROP_ARRIVE)) return false;
      }
      return true;
    }
    function filteredAt(win, span) {
      return medianWin(recentWin(win, span));
    }
    function trendAt(win, span) {
      if (!win || win.length < 2) return 0;
      var end = win[win.length - 1][0], now = [], past = [], i, target = end - span;
      for (i = 0; i < win.length; i++) {
        if (end - win[i][0] <= FILTER_MS) now.push(win[i][1]);
        if (Math.abs(win[i][0] - target) <= FILTER_MS) past.push(win[i][1]);
      }
      if (!now.length || !past.length) return 0;
      now.sort(function (a, b) { return a - b; });
      past.sort(function (a, b) { return a - b; });
      return now[Math.floor(now.length / 2)] - past[Math.floor(past.length / 2)];
    }
    function noteSignal(t, rom) {
      if (!s.sigWin) s.sigWin = [];
      if (!s.yWin) s.yWin = [];
      pushWin(s.sigWin, t, rom, TREND_MS + FILTER_MS + 80);
      // Shoulder height keeps moving after provisional ROM saturates at the
      // running bottom, so the hold trend uses shoulder height when the camera has it.
      if (s.lastY != null && isFinite(s.lastY)) pushWin(s.yWin, t, s.lastY, TREND_MS + FILTER_MS + 80);
      if (s.lastY != null && s.topS != null) {
        if (!s.dropWin) s.dropWin = [];
        pushWin(s.dropWin, t, s.lastY - s.topS, TREND_MS + FILTER_MS + 80);
      }
    }
    function trendWin() {
      return (s.yWin && s.yWin.length >= 2) ? s.yWin : s.sigWin;
    }
    function shoulderTrendMs() {
      return (s.yWin && s.yWin.length >= 2) ? TREND_MS : 360;
    }
    function depthReady(rom) {
      // A short counter lock is ignored. Full depth is the 85% shoulder drop,
      // and the filtered ROM still has to reach the bottom band.
      if (s.topS != null && s.lastY != null && isFinite(s.lastY)) {
        var drop = filteredAt(s.dropWin, FILTER_MS);
        if (drop == null) drop = s.lastY - s.topS;
        if (!(drop >= DROP_ARRIVE)) return false;
        if (rom != null && rom < POS.hold) return false;
        return true;
      }
      var need = s.calibrated ? HOLD_ARRIVE : 0.92;
      return rom != null && rom >= need;
    }
    function updateBottom(rom) {
      if (!s.inBottom && depthReady(rom)) {
        s.inBottom = true;
        if (s.bottomEnterAt == null) s.bottomEnterAt = s.lastT;
      } else if (s.inBottom && (rom == null || rom < POS.hold)) {
        s.inBottom = false;
        s.bottomLeaveAt = s.lastT;
      }
    }

    function countRep() {
      s.reps += 1; s.repJustCounted = true;
      if (s.reps >= target) {
        if (halfway) enter("halfway");
        else { s.done = true; enter("done"); }
      } else enter("top");
    }

    function tick(input) {
      input = input || {};
      s.repJustCounted = false;
      var t = Number(input.t);
      if (!isFinite(t)) t = s.lastT == null ? 0 : s.lastT;
      var dt = s.lastT != null && t > s.lastT ? t - s.lastT : 0;
      var seen = input.seen != null ? !!input.seen : bodySeen(input.kps);
      var rom = readRom(input);
      s.lastT = t; s.seen = seen;
      if (input.kps && hipDrop(input.kps)) s.formHits.hip += 1;
      if (atLockout(rom)) s.lockoutAt = t;

      if (!seen) {
        if (!s.paused) s.lostAt = t;
        s.paused = true;
        s.cue = cueFor("paused");
        return snapshot();
      }
      if (s.paused) { s.paused = false; s.lostAt = null; s.holdWin = []; s.downWin = []; s.dropWin = []; s.sigWin = []; s.yWin = []; s.arriveAt = null; }

      if (s.phase === "wait") {
        s.cue = cueFor("wait");
        if (seen) { s.started = true; enter("breath"); s.breathMs = 0; }
        return snapshot();
      }
      if (s.phase === "breath") {
        s.breathMs += dt;
        s.cue = cueFor("breath");
        s.guide = 0;
        if (s.breathMs >= BREATH_MS) enter("top");
        return snapshot();
      }
      if (s.done) return snapshot();

      if (s.phase === "top") {
        s.guide = 0; s.cue = cueFor("top"); s.paceNote = "";
        s.downMs = 0; s.holdMs = 0; s.upMs = 0;
        // Resting in the top band never starts a lower and never adds time under tension.
        if (leftTop(rom)) {
          enter("down");
          s.downPeak = rom;
          s.peakAt = t;
          // Include the time already spent leaving lockout so a steady 3 s or 5 s
          // lower still reaches the hold window on arrival at the bottom.
          s.downMs = s.lockoutAt != null ? Math.max(dt, t - s.lockoutAt) : dt;
          s.tutMs += dt;
          s.guide = guideAt("down"); s.cue = cueFor("down");
        }
        s.lastRom = rom;
        return snapshot();
      }

      if (s.phase === "down") {
        if (rom != null && rom > s.downPeak + 0.03 && rom < 0.98) { s.downPeak = rom; s.peakAt = t; }
        else if (rom != null && rom > s.downPeak) s.downPeak = rom;
        noteSignal(t, rom);
        var abortRom = filteredAt(s.sigWin, FILTER_MS);
        if (abortRom == null) abortRom = rom;
        // Any return into the top band after leaving the top restores the rest state.
        if (abortRom != null && abortRom <= POS.leaveTop && s.downPeak > POS.leaveTop) { abortToTop(); s.lastRom = rom; return snapshot(); }
        s.downMs += dt;
        s.tutMs += dt;
        s.guide = guideAt("down"); s.cue = cueFor("down");
        var medRom = abortRom;
        updateBottom(medRom);
        if (s.inBottom && s.firstBottomMs == null) s.firstBottomMs = s.downMs;
        // A brief noisy dip is not a rushed lower. Only a bottom that is left
        // before the lower time, and not regained, stays unfinished.
        if (!s.inBottom) s.firstBottomMs = null;
        if (rom != null && rom < 0.15 && s.downMs > 1200) s.paceNote = "Ease down with the honey-gold bar.";
        else if (rom != null && rom > s.guide + 0.35) { s.paceNote = "Slow the lowering to match the bar."; s.formHits.rush += 1; }
        else if (s.rushedLower || (s.downMs >= minLowerMs() && !s.inBottom)) s.paceNote = "Reach the bottom.";
        else s.paceNote = "";
        if (!s.rushedLower && s.downMs >= minLowerMs() && s.inBottom) {
          enter("hold");
          s.holdMs = 0;
        }
        s.lastRom = rom;
        return snapshot();
      }

      if (s.phase === "hold") {
        noteSignal(t, rom);
        var holdRom = filteredAt(s.sigWin, FILTER_MS);
        if (holdRom == null) holdRom = rom;
        if (atLockout(holdRom)) { abortToTop(); s.lastRom = rom; return snapshot(); }
        updateBottom(holdRom);
        var trend = trendAt(trendWin(), TREND_MS);
        var shortTrend = trendAt(trendWin(), 180);
        var shoulderTrend = s.yWin && s.yWin.length >= 2;
        var settledLimit = shoulderTrend ? 0.038 : TREND_SETTLED;
        var pressLimit = shoulderTrend ? 0.034 : TREND_PRESS;
        // Count the hold only after the descent trend has settled, and stop when
        // the windowed trend shows a press. A no-hold turnaround never stays settled.
        var settled = shoulderTrend
          ? trend <= settledLimit
          : (shortTrend <= TREND_SETTLED || trend <= TREND_SETTLED);
        if (trend < -pressLimit) { if (s.pressSince == null) s.pressSince = t; }
        else if (trend > -pressLimit * 0.5) s.pressSince = null;
        var pressing = s.pressSince != null && t - s.pressSince >= 450;
        var stable = s.inBottom && settled && !pressing;
        if (!atLockout(holdRom)) s.tutMs += dt;
        if (stable) s.holdMs += dt;
        s.guide = 1; s.cue = cueFor("hold");
        if (!s.inBottom) { s.paceNote = "Stay low for the hold."; s.formHits.shallow += 1; }
        else s.paceNote = "";
        if (s.lastY != null && (s.holdYPeak == null || s.lastY > s.holdYPeak)) s.holdYPeak = s.lastY;
        if (s.pressTrendAt == null && s.holdYPeak != null && s.lastY != null && s.holdYPeak - s.lastY >= 0.035) s.pressTrendAt = t;
        if (pressing && s.pressTrendAt == null) s.pressTrendAt = s.pressSince;
        if (s.holdMs >= level.holdMs && s.inBottom && trend >= -0.020) {
          s.holdOk = true;
          enter("up");
          // The hold clock can finish after the press has already started. Credit
          // that press time so a steady tempo still reaches lockout on time.
          if (s.pressTrendAt != null) s.upMs = Math.max(0, t - s.pressTrendAt);
        }
        s.lastRom = rom;
        return snapshot();
      }

      if (s.phase === "up") {
        s.upMs += dt;
        if (!s.upWin) s.upWin = [];
        pushWin(s.upWin, t, rom, 280);
        var upRom = medianWin(recentWin(s.upWin, 280));
        if (upRom == null) upRom = rom;
        // Time under tension stops at lockout. The press clock keeps running so a
        // steady tempo that reaches the top band near the end can still finish.
        if (!atLockout(upRom)) s.tutMs += dt;
        s.guide = guideAt("up"); s.cue = cueFor("up");
        if (atLockout(upRom) && s.upMs < level.upMs * RUSH_FRAC) { abortToTop(); s.lastRom = rom; return snapshot(); }
        if (rom != null && rom > 0.75 && s.upMs > 1200) s.paceNote = "Press up with the bar.";
        else if (rom != null && rom + 0.35 < s.guide) { s.paceNote = "Slow the press to match the bar."; s.formHits.rush += 1; }
        else if (s.upMs >= level.upMs && !atLockout(upRom)) s.paceNote = "Press all the way up.";
        else s.paceNote = "";
        if (s.holdOk && s.upMs >= level.upMs && atLockout(upRom)) countRep();
        s.lastRom = rom;
        return snapshot();
      }

      if (s.phase === "halfway") {
        s.guide = 0.5; s.cue = cueFor("halfway");
        if (atHalfway(rom, input.kps)) {
          s.halfMs += dt;
          s.tutMs += dt;
          s.paceNote = "";
        } else {
          var elbow = elbowHint(input.kps);
          s.paceNote = elbow != null && (elbow < 75 || elbow > 110) ? "Bend the elbows near 90 degrees." : "Hold halfway down.";
        }
        if (s.halfMs >= HALF_HOLD_MAX_MS) { s.done = true; enter("done"); }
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
      var lostMs = s.paused && s.lostAt != null && s.lastT != null ? Math.max(0, s.lastT - s.lostAt) : 0;
      return {
        phase: s.paused ? "paused" : s.phase, cue: s.cue, paceNote: s.paceNote, guide: s.guide,
        tutMs: Math.round(s.tutMs), reps: s.reps, target: target, paused: s.paused, seen: s.seen,
        lostMs: lostMs, done: s.done, started: s.started, breathMs: s.breathMs, halfMs: s.halfMs, halfway: halfway,
        downMs: s.downMs, holdMs: s.holdMs, upMs: s.upMs, repJustCounted: !!s.repJustCounted,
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
  function slowWork(phase) {
    return phase === "down" || phase === "hold" || phase === "up" || phase === "halfway" || phase === "breath" || phase === "wait";
  }
  // Timeouts that allow the intended slow lower, 3 s bottom hold, and optional 60 s halfway hold.
  // Top rests use the same Sets idle as standard OG push-ups, not the shorter off-top stall.
  function setEndFor(st) {
    var phase = st && st.paused ? "paused" : (st && st.phase);
    if (phase === "halfway") return { stallMs: SET_END.halfStallMs, setsIdleMs: SET_END.topIdleMs, stuckMs: SET_END.halfStuckMs, atTop: false };
    if (phase === "top" || phase === "breath" || phase === "wait" || phase === "paused" || phase === "done") {
      return { stallMs: SET_END.topIdleMs, setsIdleMs: SET_END.topIdleMs, stuckMs: SET_END.stuckMs, atTop: phase === "top" || phase === "breath" };
    }
    if (slowWork(phase)) return { stallMs: SET_END.stallMs, setsIdleMs: SET_END.topIdleMs, stuckMs: SET_END.stuckMs, atTop: false };
    return { stallMs: SET_END.stallMs, setsIdleMs: SET_END.topIdleMs, stuckMs: SET_END.stuckMs, atTop: false };
  }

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
    COUNTER: COUNTER, SET_END: SET_END, FORM_TIP: FORM_TIP, GOLD: GOLD, POS: POS,
    createSlowPace: createSlowPace, levelOf: levelOf, stanceOf: stanceOf, clampReps: clampReps,
    bodySeen: bodySeen, romOf: romOf, counterOpts: counterOpts, setEndOpts: setEndOpts, setEndFor: setEndFor,
    zaPreview: zaPreview
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ZabbadatSlow = api;
})(this);
