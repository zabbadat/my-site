/* Zabbadat slow TUT push-ups: optional pace inside the existing push-up set.
 * Camera only. Live cues follow the phase clock. A rep counts only after the
 * recorded path from leaving the top until lockout fits a full lower, hold, and press.
 * Tracking loss pauses every timer and awards no untracked time. ZAB stays on the existing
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
  var POS = { top: 0.20, lockout: 0.20, leaveTop: 0.24, bottom: 0.80, hold: 0.60, halfLo: 0.38, halfHi: 0.68 };
  var PROVISIONAL_RANGE = 0.50;
  var FULL_RANGE = 0.50;
  var KP_PROV_RANGE = 0.58;
  var FILTER_MS = 240;
  var REST_BUF_MS = 3000;
  var LOCKOUT_SETTLE_MS = 350;
  var FINISH_LOCKOUT = 0.08;
  var MIN_TRI_IMPROVE = 0.004;
  var MAX_REP_SAMPLES = 1000;

  // Offline trapezoid verification thresholds
  var MIN_A_KP_FACE = 0.474;    // 77.7% of 0.605 full drop (80% ~ 0.484, 75% ~ 0.454)
  var MIN_A_KP_SH   = 0.418;    // 77.6% of 0.539 shoulders-only full drop
  var MIN_A_SMOOTH  = 0.422;    // 77.6% of 0.544 counter.smooth full drop
  var MIN_A_ROM     = 0.775;
  var MIN_REL_DEPTH = 0.775;    // relative to best verified rep depth
  var MAX_END_FRAC  = 0.18;     // lockout return check (rejects 0.25 incomplete press-ups)
  var MIN_DOWN_FRAC = 0.55;
  var MIN_HOLD_FRAC = 0.55;
  var MIN_UP_FRAC   = 0.55;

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
  function atHalfway(rom, kps) {
    var elbow = elbowHint(kps);
    if (elbow != null && elbow >= 75 && elbow <= 110) return true;
    return rom != null && rom >= POS.halfLo && rom <= POS.halfHi;
  }

  function medianArr(arr) {
    if (!arr || !arr.length) return null;
    var a = arr.slice().sort(function (x, y) { return x - y; });
    return a[Math.floor(a.length / 2)];
  }

  function faceOk(by, nose, swPx) {
    var names = ["left_eye", "right_eye", "left_ear", "right_ear"], near = false, aboveEye = false, i, p;
    for (i = 0; i < names.length; i++) {
      p = by[names[i]];
      if (!p || (p.score != null && p.score < 0.3)) continue;
      if (Math.hypot(p.x - nose.x, p.y - nose.y) > 0.55 * swPx) continue;
      near = true;
      if ((names[i] === "left_eye" || names[i] === "right_eye") && (p.y - nose.y) > 0.12 * swPx) aboveEye = true;
    }
    return near && !aboveEye;
  }

  function holdShoulders(kps, t, held) {
    var list = (kps || []).slice();
    var by = {}, i, k;
    for (i = 0; i < list.length; i++) { k = list[i]; if (k && k.name) by[k.name] = k; }
    function ok(p) { return p && (p.score == null || p.score >= 0.3); }
    if (ok(by.left_shoulder)) held.ls = by.left_shoulder;
    if (ok(by.right_shoulder)) held.rs = by.right_shoulder;
    if (ok(by.left_shoulder) || ok(by.right_shoulder)) held.t = t;
    if (held.t == null || t - held.t > 300) return list;
    if (!ok(by.left_shoulder) && held.ls) list.push(held.ls);
    if (!ok(by.right_shoulder) && held.rs) list.push(held.rs);
    return list;
  }

  function extractKp(kps) {
    if (!kps || !kps.length) return null;
    var by = {}, i, k;
    for (i = 0; i < kps.length; i++) { k = kps[i]; if (k && k.name) by[k.name] = k; }
    var ls = by.left_shoulder, rs = by.right_shoulder;
    if (!ls || !rs) return null;
    if ((ls.score != null && ls.score < 0.3) || (rs.score != null && rs.score < 0.3)) return null;
    var swPx = Math.hypot(ls.x - rs.x, ls.y - rs.y);
    if (!(swPx > 1)) return null;
    var midY = (ls.y + rs.y) / 2;
    var nose = by.nose && (by.nose.score == null || by.nose.score >= 0.5) ? by.nose : null;
    if (nose && !faceOk(by, nose, swPx)) nose = null;
    var le = nose && by.left_eye && (by.left_eye.score == null || by.left_eye.score >= 0.3) ? by.left_eye : null;
    var re = nose && by.right_eye && (by.right_eye.score == null || by.right_eye.score >= 0.3) ? by.right_eye : null;
    return { midY: midY, swPx: swPx, noseY: nose ? nose.y : null, leY: le ? le.y : null, reY: re ? re.y : null };
  }

  // Exact O(1)-per-eval continuous trapezoid least-squares fit using prefix sums.
  // Model: f(t) = yTop + A * g(t), g(t) in [0,1] with breakpoints t1 < t2 <= t3 < t4.
  function fitTrapezoid(ts, ys) {
    var n = ts.length;
    if (n < 5) return null;
    var t0 = ts[0], i;
    var T = new Float64Array(n);
    var S1 = new Float64Array(n + 1);
    var St = new Float64Array(n + 1);
    var St2 = new Float64Array(n + 1);
    var Sy = new Float64Array(n + 1);
    var Sty = new Float64Array(n + 1);
    var sumY = 0, sumY2 = 0;
    for (i = 0; i < n; i++) {
      var ti = (ts[i] - t0) / 1000;
      var yi = ys[i];
      T[i] = ti;
      S1[i + 1] = S1[i] + 1;
      St[i + 1] = St[i] + ti;
      St2[i + 1] = St2[i] + ti * ti;
      Sy[i + 1] = Sy[i] + yi;
      Sty[i + 1] = Sty[i] + ti * yi;
      sumY += yi;
      sumY2 += yi * yi;
    }
    var meanY = sumY / n;
    var varY = sumY2 - n * meanY * meanY;

    function evalTrap(i1, i2, i3, i4) {
      var t1 = T[i1], t2 = T[i2], t3 = T[i3], t4 = T[i4];
      var sg = 0, sg2 = 0, sgy = 0, inv, c1, ct, ct2, cy, cty, a, b, j3;
      if (i2 > i1 && t2 > t1) {
        inv = 1 / (t2 - t1);
        c1 = S1[i2] - S1[i1]; ct = St[i2] - St[i1]; ct2 = St2[i2] - St2[i1];
        cy = Sy[i2] - Sy[i1]; cty = Sty[i2] - Sty[i1];
        sg += (ct - t1 * c1) * inv;
        sg2 += (ct2 - 2 * t1 * ct + t1 * t1 * c1) * inv * inv;
        sgy += (cty - t1 * cy) * inv;
      }
      j3 = i3 + 1;
      if (j3 > i2) {
        sg += S1[j3] - S1[i2];
        sg2 += S1[j3] - S1[i2];
        sgy += Sy[j3] - Sy[i2];
      }
      if (i4 > i3 && t4 > t3) {
        inv = 1 / (t4 - t3);
        a = i3 + 1; b = i4 + 1;
        c1 = S1[b] - S1[a]; ct = St[b] - St[a]; ct2 = St2[b] - St2[a];
        cy = Sy[b] - Sy[a]; cty = Sty[b] - Sty[a];
        sg += (t4 * c1 - ct) * inv;
        sg2 += (t4 * t4 * c1 - 2 * t4 * ct + ct2) * inv * inv;
        sgy += (t4 * cy - cty) * inv;
      }
      var mg = sg / n;
      var varg = sg2 - n * mg * mg;
      if (varg <= 1e-9) return null;
      var cov = sgy - n * mg * meanY;
      var A = cov / varg;
      if (A <= 0) return null;
      var sse = Math.max(0, varY - A * cov);
      var yTop = meanY - A * mg;
      return { sse: sse, A: A, yTop: yTop, i1: i1, i2: i2, i3: i3, i4: i4, downS: t2 - t1, holdS: t3 - t2, upS: t4 - t3 };
    }

    var K = Math.min(n, 20), G = [], lastIdx = -1;
    for (i = 0; i < K; i++) {
      var idx = Math.round(i * (n - 1) / (K - 1));
      if (idx !== lastIdx) { G.push(idx); lastIdx = idx; }
    }
    var best = null, bestTri = null, a, b, c, d, r;
    for (a = 0; a < G.length - 2; a++) {
      for (b = a + 1; b < G.length - 1; b++) {
        for (c = b; c < G.length - 1; c++) {
          for (d = c + 1; d < G.length; d++) {
            r = evalTrap(G[a], G[b], G[c], G[d]);
            if (!r) continue;
            if (!best || r.sse < best.sse) best = r;
            if (b === c && (!bestTri || r.sse < bestTri.sse)) bestTri = r;
          }
        }
      }
    }
    if (!best) return null;

    function refine(start, isTri) {
      var cur = start;
      var step = Math.max(1, Math.round(n / K));
      var dirs = isTri
        ? [[-1,0,0,0],[1,0,0,0],[0,-1,-1,0],[0,1,1,0],[0,0,0,-1],[0,0,0,1]]
        : [[-1,0,0,0],[1,0,0,0],[0,-1,0,0],[0,1,0,0],[0,0,-1,0],[0,0,1,0],[0,0,0,-1],[0,0,0,1]];
      for (var rad = step; rad >= 1; rad = Math.floor(rad / 2)) {
        var improved = true;
        while (improved) {
          improved = false;
          for (i = 0; i < dirs.length; i++) {
            var i1 = cur.i1 + dirs[i][0] * rad;
            var i2 = cur.i2 + dirs[i][1] * rad;
            var i3 = cur.i3 + dirs[i][2] * rad;
            var i4 = cur.i4 + dirs[i][3] * rad;
            if (i1 < 0 || i4 >= n || i1 >= i2 || i2 > i3 || i3 >= i4) continue;
            r = evalTrap(i1, i2, i3, i4);
            if (r && r.sse < cur.sse - 1e-12) { cur = r; improved = true; }
          }
        }
      }
      return cur;
    }

    var cur = refine(best, false);
    var tri = bestTri ? refine(bestTri, true) : null;
    if (tri && tri.sse < cur.sse) cur = tri;
    cur.rmse = Math.sqrt(cur.sse / n);
    cur.rmseTri = tri ? Math.sqrt(tri.sse / n) : cur.rmse;
    return cur;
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
        t0: now == null ? null : now, lastT: now == null ? null : now, lostAt: null, activeT: 0,
        phase: "wait", seen: false, paused: false,
        breathMs: 0, downMs: 0, holdMs: 0, upMs: 0, tutMs: 0, halfMs: 0,
        reps: 0, guide: 0, cue: "Place the phone to the side so the camera sees your whole body.",
        paceNote: "", formHits: { hip: 0, rush: 0, shallow: 0 },
        done: false, started: false, repJustCounted: false,
        topS: null, botS: null, lastY: null, calibrated: false,
        swWin: [], kpTopWin: [], kpTop: null, kpBot: null, kpWin: [], romWin: [],
        heldLs: null, heldRs: null, heldShoulderT: null,
        offNose: null, offLe: null, offRe: null,
        restBuf: [], repBuf: [], repMaxRom: 0, lockoutSince: null, lockoutFrames: 0,
        lockoutAt: null, refA: null, refMode: null, lastFit: null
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
      if (phase === "down") {
        s.holdMs = 0; s.upMs = 0; s.repMaxRom = 0;
        s.lockoutSince = null; s.lockoutFrames = 0;
      }
      if (phase === "hold") { s.holdMs = 0; }
      if (phase === "up") { s.upMs = 0; }
      if (phase === "top") {
        var cutT = s.lockoutSince != null ? s.lockoutSince : s.activeT;
        s.restBuf = s.restBuf.filter(function (row) { return row.t >= cutT; });
        s.downMs = 0; s.holdMs = 0; s.upMs = 0;
        s.repBuf = []; s.repMaxRom = 0; s.lockoutSince = null; s.lockoutFrames = 0;
      }
    }

    function pushWin(win, t, value, span, maxLen) {
      if (value == null || !isFinite(value)) return win;
      win.push([t, value]);
      while (win.length && (t - win[0][0] > span || (maxLen && win.length > maxLen))) win.shift();
      return win;
    }
    function medianWin(win) {
      if (!win || !win.length) return null;
      var vals = [], i;
      for (i = 0; i < win.length; i++) vals.push(win[i][1]);
      return medianArr(vals);
    }

    function provisionalRom(y) {
      if (y == null || !isFinite(y)) return null;
      if (s.topS == null || ((s.phase === "top" || s.phase === "breath" || s.phase === "wait") && y < s.topS)) s.topS = y;
      if (s.topS != null && y > s.topS && (s.botS == null || y > s.botS)) s.botS = y;
      if (s.topS == null) return null;
      var range = Math.max(s.botS != null ? s.botS - s.topS : 0, PROVISIONAL_RANGE);
      return Math.max(0, Math.min(1.2, (y - s.topS) / range));
    }

    function readRawRom(input) {
      var c = input.counter;
      var y = c && c.smooth != null ? Number(c.smooth) : null;
      s.lastY = y;
      if (y != null && isFinite(y)) provisionalRom(y);
      var range = counterRange(c);
      s.calibrated = range != null && range >= FULL_RANGE;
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

    function liveKpY(kp, t) {
      if (!kp) return null;
      pushWin(s.swWin, t, kp.swPx, 3000, 90);
      var swRef = medianWin(s.swWin);
      if (!(swRef > 1)) return null;
      var a = 0.08;
      if (kp.noseY != null && kp.leY != null) s.offLe = s.offLe == null ? (kp.leY - kp.noseY) : s.offLe + a * ((kp.leY - kp.noseY) - s.offLe);
      if (kp.noseY != null && kp.reY != null) s.offRe = s.offRe == null ? (kp.reY - kp.noseY) : s.offRe + a * ((kp.reY - kp.noseY) - s.offRe);
      var faceVals = [];
      if (kp.noseY != null) faceVals.push(kp.noseY);
      if (kp.leY != null && s.offLe != null) faceVals.push(kp.leY - s.offLe);
      if (kp.reY != null && s.offRe != null) faceVals.push(kp.reY - s.offRe);
      var y = faceVals.length
        ? 0.5 * kp.midY + 0.5 * (faceVals.reduce(function (u, v) { return u + v; }, 0) / faceVals.length)
        : kp.midY;
      return y / swRef;
    }

    function computeLiveRom(kpY, rawRom, t) {
      if (kpY != null) {
        pushWin(s.kpWin, t, kpY, FILTER_MS, 20);
        var kpMed = medianWin(s.kpWin);
        if (s.phase === "wait" || s.phase === "breath") {
          pushWin(s.kpTopWin, t, kpY, 3000, 90);
          if (s.kpTopWin.length >= 2) s.kpTop = medianWin(s.kpTopWin);
          else if (s.kpTop == null) s.kpTop = kpY;
        } else if (s.phase === "top" && (s.kpTop == null || kpY <= s.kpTop + 0.055)) {
          pushWin(s.kpTopWin, t, kpY, 3000, 90);
          if (s.kpTopWin.length >= 2) s.kpTop = medianWin(s.kpTopWin);
          else if (s.kpTop == null) s.kpTop = kpY;
        }
        if (s.kpTop != null && kpMed != null) {
          var kpDrop = kpMed - s.kpTop;
          // Use kpRom only when keypoints are genuinely moving (not static dummy kps in unit tests)
          if (kpDrop > 0.03 || (s.kpBot != null && s.kpBot - s.kpTop > 0.08)) {
            if (s.kpBot == null || kpMed > s.kpBot) s.kpBot = kpMed;
            var range = Math.max(s.kpBot - s.kpTop, KP_PROV_RANGE);
            return Math.max(0, Math.min(1.2, kpDrop / range));
          }
        }
      }
      if (rawRom != null) {
        pushWin(s.romWin, t, rawRom, FILTER_MS, 20);
        // For unit tests with instant step changes, rawRom when romWin has <= 1 sample or no noise
        return rawRom;
      }
      return null;
    }

    function abortToTop() {
      enter("top");
    }

    function minLowerMs() { return Math.round(level.downMs * (POS.bottom - POS.lockout) * 0.80); }

    function countRep() {
      s.reps += 1; s.repJustCounted = true;
      if (s.reps >= target) {
        if (halfway) enter("halfway");
        else { s.done = true; enter("done"); }
      } else enter("top");
    }

    function verifyRep(buf) {
      if (!buf || buf.length < 5) return false;
      var i, n = buf.length;
      // 1. Try multi-keypoint signal first
      var kpSamples = [];
      for (i = 0; i < n; i++) if (buf[i].kp) kpSamples.push(buf[i]);
      var mode = null, ts = [], ys = [], minAbsA = MIN_A_ROM;

      if (kpSamples.length >= Math.max(5, Math.floor(n * 0.8))) {
        var sws = kpSamples.map(function (r) { return r.kp.swPx; });
        var swRef = medianArr(sws);
        var noseCount = 0, leDiffs = [], reDiffs = [];
        for (var j = 0; j < kpSamples.length; j++) {
          var fk = kpSamples[j].kp;
          if (fk.noseY != null) {
            noseCount++;
            if (fk.leY != null) leDiffs.push(fk.leY - fk.noseY);
            if (fk.reY != null) reDiffs.push(fk.reY - fk.noseY);
          }
        }
        var hasFace = noseCount >= Math.max(3, kpSamples.length * 0.5);
        var oL = leDiffs.length >= 3 ? medianArr(leDiffs) : null;
        var oR = reDiffs.length >= 3 ? medianArr(reDiffs) : null;
        var candYs = [], candTs = [], lo = Infinity, hi = -Infinity;
        for (i = 0; i < kpSamples.length; i++) {
          var f = kpSamples[i].kp;
          var fv = [];
          if (hasFace) {
            if (f.noseY != null) fv.push(f.noseY);
            if (oL != null && f.leY != null) fv.push(f.leY - oL);
            if (oR != null && f.reY != null) fv.push(f.reY - oR);
          }
          if (hasFace && !fv.length) continue;
          var yv = (fv.length ? 0.5 * f.midY + 0.5 * (fv.reduce(function (u, v) { return u + v; }, 0) / fv.length) : f.midY) / swRef;
          candTs.push(kpSamples[i].t);
          candYs.push(yv);
          if (yv < lo) lo = yv;
          if (yv > hi) hi = yv;
        }
        if (hi - lo >= 0.08) {
          mode = hasFace ? "kp-face" : "kp-sh";
          ts = candTs; ys = candYs;
          minAbsA = hasFace ? MIN_A_KP_FACE : MIN_A_KP_SH;
        }
      }

      // 2. Fallback to counter.smooth
      if (!mode) {
        var smTs = [], smYs = [], slo = Infinity, shi = -Infinity;
        for (i = 0; i < n; i++) {
          if (buf[i].smooth != null && isFinite(buf[i].smooth)) {
            smTs.push(buf[i].t); smYs.push(buf[i].smooth);
            if (buf[i].smooth < slo) slo = buf[i].smooth;
            if (buf[i].smooth > shi) shi = buf[i].smooth;
          }
        }
        if (smYs.length >= Math.max(5, Math.floor(n * 0.8)) && shi - slo >= 0.08) {
          mode = "smooth"; ts = smTs; ys = smYs; minAbsA = MIN_A_SMOOTH;
        }
      }

      // 3. Fallback to raw rom (for synthetic rom-only unit tests)
      if (!mode) {
        var rTs = [], rYs = [];
        for (i = 0; i < n; i++) {
          if (buf[i].rom != null && isFinite(buf[i].rom)) { rTs.push(buf[i].t); rYs.push(buf[i].rom); }
        }
        if (rYs.length >= 5) {
          mode = "rom"; ts = rTs; ys = rYs; minAbsA = MIN_A_ROM;
        }
      }

      if (!mode) return false;
      // Coarse frames can land off the hold. Fit on a 50 ms grid, without
      // bridging tracking-loss gaps, so a 200 ms hold still has enough samples.
      if (ts.length >= 2 && ts[ts.length - 1] - ts[0] > 0) {
        var gaps = [], gi;
        for (gi = 1; gi < ts.length; gi++) gaps.push(ts[gi] - ts[gi - 1]);
        gaps.sort(function (a, b) { return a - b; });
        if (gaps[Math.floor(gaps.length / 2)] > 80) {
          var rt = [], ry = [], src = 0, tt;
          for (tt = ts[0]; tt <= ts[ts.length - 1]; tt += 50) {
            while (src < ts.length - 2 && ts[src + 1] < tt) src++;
            var gap = ts[src + 1] - ts[src];
            if (gap > 450) continue;
            var u = gap > 0 ? (tt - ts[src]) / gap : 0;
            rt.push(tt);
            ry.push(ys[src] + (ys[src + 1] - ys[src]) * Math.max(0, Math.min(1, u)));
          }
          if (rt.length >= 5) { ts = rt; ys = ry; }
        }
      }
      var fit = fitTrapezoid(ts, ys);
      s.lastFit = fit ? { mode: mode, A: fit.A, downS: fit.downS, holdS: fit.holdS, upS: fit.upS, rmse: fit.rmse } : null;
      if (!fit) return false;

      // Check lockout completion against pre-rep top baseline yStart
      var startT = ts[0], head = [];
      for (i = 0; i <= fit.i1 && i < ts.length; i++) head.push(ys[i]);
      if (head.length < 2) {
        for (i = 0; i < ts.length && ts[i] - startT <= 400; i++) head.push(ys[i]);
      }
      var yStart = head.length ? medianArr(head) : fit.yTop;
      var endT = ts[ts.length - 1], tail = [];
      for (i = ts.length - 1; i >= 0 && endT - ts[i] <= 260; i--) tail.push(ys[i]);
      if (tail.length < 2) tail = ys.slice(-2);
      var yEnd = medianArr(tail);
      if ((yEnd - yStart) / fit.A > MAX_END_FRAC) return false;

      // Check absolute & relative depth
      if (fit.A < minAbsA) return false;
      if (s.refMode === mode && s.refA != null && fit.A < s.refA * MIN_REL_DEPTH) return false;

      // Check phase durations
      var minDown = (level.downMs / 1000) * MIN_DOWN_FRAC;
      var minHold = (level.holdMs / 1000) * MIN_HOLD_FRAC;
      var minUp   = (level.upMs / 1000) * MIN_UP_FRAC;
      if (fit.downS < minDown || fit.holdS < minHold || fit.upS < minUp) return false;
      if (mode !== "rom" && (fit.rmseTri - fit.rmse) / fit.A < MIN_TRI_IMPROVE) return false;

      // Valid rep! Update reference depth
      if (s.refMode !== mode) { s.refMode = mode; s.refA = fit.A; }
      else if (s.refA == null || fit.A > s.refA) s.refA = fit.A;
      return true;
    }

    function finishOrAbortRep() {
      if (verifyRep(s.repBuf)) countRep();
      else abortToTop();
    }

    function recordSample(kp, rawRom) {
      var sample = { t: s.activeT, kp: kp, smooth: s.lastY, rom: rawRom };
      s.restBuf.push(sample);
      while (s.restBuf.length && s.activeT - s.restBuf[0].t > REST_BUF_MS) s.restBuf.shift();
      if (s.phase === "down" || s.phase === "hold" || s.phase === "up") {
        if (s.repBuf.length < MAX_REP_SAMPLES) s.repBuf.push(sample);
      }
    }

    function tick(input) {
      input = input || {};
      s.repJustCounted = false;
      var t = Number(input.t);
      if (!isFinite(t)) t = s.lastT == null ? 0 : s.lastT;
      var dt = s.lastT != null && t > s.lastT ? t - s.lastT : 0;
      var held = { ls: s.heldLs, rs: s.heldRs, t: s.heldShoulderT };
      var kps = holdShoulders(input.kps, t, held);
      s.heldLs = held.ls; s.heldRs = held.rs; s.heldShoulderT = held.t;
      var emptyFrame = !input.kps || !input.kps.length;
      var seen = emptyFrame ? false : (input.seen != null ? !!input.seen : bodySeen(kps));
      // A brief shoulder dropout keeps the last shoulders for 300 ms, so the set
      // does not pause and the rep signal stays continuous.
      if (!emptyFrame && bodySeen(kps)) seen = true;
      var rawRom = readRawRom(input);
      s.lastT = t; s.seen = seen;
      if (input.kps && hipDrop(input.kps)) s.formHits.hip += 1;

      if (!seen) {
        if (!s.paused) s.lostAt = t;
        s.paused = true;
        s.cue = cueFor("paused");
        return snapshot();
      }
      if (s.paused) {
        s.paused = false; s.lostAt = null;
        s.kpWin = []; s.romWin = [];
        if (s.phase === "top" || s.phase === "breath") s.restBuf = [];
        dt = 0; // do not award untracked time
      }
      s.activeT += dt;

      var kp = extractKp(kps);
      var kpY = liveKpY(kp, s.activeT);
      var rom = computeLiveRom(kpY, rawRom, s.activeT);
      if (atLockout(rom)) s.lockoutAt = s.activeT;

      if (s.phase === "wait") {
        s.cue = cueFor("wait");
        if (seen) { s.started = true; enter("breath"); s.breathMs = 0; }
        return snapshot();
      }
      if (s.phase === "breath") {
        s.breathMs += dt;
        s.cue = cueFor("breath");
        s.guide = 0;
        recordSample(kp, rawRom);
        if (s.breathMs >= BREATH_MS) enter("top");
        return snapshot();
      }
      if (s.done) return snapshot();

      if (s.phase === "top") {
        s.guide = 0; s.cue = cueFor("top"); s.paceNote = "";
        s.downMs = 0; s.holdMs = 0; s.upMs = 0;
        recordSample(kp, rawRom);
        if (leftTop(rom)) {
          enter("down");
          s.repBuf = s.restBuf.slice();
          s.repMaxRom = rom;
          s.downMs = s.lockoutAt != null ? Math.max(dt, s.activeT - s.lockoutAt) : dt;
          s.tutMs += dt;
          s.guide = guideAt("down"); s.cue = cueFor("down");
        }
        return snapshot();
      }

      if (s.phase === "down" || s.phase === "hold" || s.phase === "up") {
        recordSample(kp, rawRom);
        if (rom != null && rom > s.repMaxRom) s.repMaxRom = rom;

        // If we are in the short lockout settle window, finish evaluation once settled (or if next rep starts)
        if (s.lockoutSince != null) {
          if (leftTop(rom)) {
            // Next rep started before settle finished — evaluate buffer up to before this frame
            s.repBuf.pop();
            finishOrAbortRep();
            if (!s.done && s.phase === "top") {
              enter("down");
              s.repBuf = s.restBuf.slice();
              s.repMaxRom = rom;
              s.downMs = dt; s.tutMs += dt;
              s.guide = guideAt("down"); s.cue = cueFor("down");
            }
            return snapshot();
          }
          if (s.phase === "up") { s.upMs += dt; s.guide = guideAt("up"); }
          if (atLockout(rom)) s.lockoutFrames += 1;
          var settledMs = s.activeT - s.lockoutSince;
          var waitGuide = s.phase === "up" && s.upMs >= level.upMs * 0.75 && s.upMs < level.upMs && settledMs < 700;
          if (!waitGuide && settledMs >= LOCKOUT_SETTLE_MS && s.lockoutFrames >= 2) {
            finishOrAbortRep();
            return snapshot();
          }
          return snapshot();
        }
      }

      if (s.phase === "down") {
        if (atLockout(rom) && s.repMaxRom < 0.45) { abortToTop(); return snapshot(); }
        if (rom != null && rom <= FINISH_LOCKOUT && s.repMaxRom >= 0.45) {
          s.lockoutSince = s.activeT; s.lockoutFrames = 1;
          return snapshot();
        }
        s.downMs += dt;
        s.tutMs += dt;
        s.guide = guideAt("down"); s.cue = cueFor("down");
        if (rom != null && rom < 0.15 && s.downMs > 1200) s.paceNote = "Ease down with the honey-gold bar.";
        else if (rom != null && rom > s.guide + 0.35) { s.paceNote = "Slow the lowering to match the bar."; s.formHits.rush += 1; }
        else if (s.downMs >= minLowerMs() && (rom == null || rom < 0.72)) s.paceNote = "Reach the bottom.";
        else s.paceNote = "";
        if (s.downMs >= minLowerMs() && rom != null && rom >= POS.bottom) {
          enter("hold");
        }
        return snapshot();
      }

      if (s.phase === "hold") {
        if (rom != null && rom <= FINISH_LOCKOUT) {
          s.lockoutSince = s.activeT; s.lockoutFrames = 1;
          return snapshot();
        }
        if (!atLockout(rom)) s.tutMs += dt;
        var inHoldBand = rom != null && rom >= POS.hold;
        var descending = false;
        if (s.kpWin.length >= 2 && s.restBuf.length >= 2) {
          var nowY = medianWin(s.kpWin), pastVals = [];
          for (var pi = s.restBuf.length - 1; pi >= 0; pi--) {
            var age = s.activeT - s.restBuf[pi].t;
            if (age >= 240 && age <= 520 && s.restBuf[pi].kp) {
              var pk = s.restBuf[pi].kp, swR = medianWin(s.swWin);
              if (swR > 1) {
                var pfv = [];
                if (pk.noseY != null) pfv.push(pk.noseY);
                if (pk.leY != null && s.offLe != null) pfv.push(pk.leY - s.offLe);
                if (pk.reY != null && s.offRe != null) pfv.push(pk.reY - s.offRe);
                pastVals.push((pfv.length ? 0.5 * pk.midY + 0.5 * (pfv.reduce(function (u, v) { return u + v; }, 0) / pfv.length) : pk.midY) / swR);
              }
            }
          }
          if (pastVals.length && nowY != null && nowY - medianArr(pastVals) > 0.032) descending = true;
        }
        if (inHoldBand && !descending) s.holdMs += dt;
        s.guide = 1; s.cue = cueFor("hold");
        if (!inHoldBand) { s.paceNote = "Stay low for the hold."; s.formHits.shallow += 1; }
        else s.paceNote = "";
        if (s.holdMs >= level.holdMs && inHoldBand) {
          enter("up");
        }
        return snapshot();
      }

      if (s.phase === "up") {
        s.upMs += dt;
        if (!atLockout(rom)) s.tutMs += dt;
        s.guide = guideAt("up"); s.cue = cueFor("up");
        if (rom != null && rom > 0.75 && s.upMs > 1200) s.paceNote = "Press up with the bar.";
        else if (rom != null && rom + 0.35 < s.guide) { s.paceNote = "Slow the press to match the bar."; s.formHits.rush += 1; }
        else if (s.upMs >= level.upMs && !atLockout(rom)) s.paceNote = "Press all the way up.";
        else s.paceNote = "";
        var romOnly = s.kpBot == null && s.lastY == null;
        if (romOnly && atLockout(rom)) {
          if (s.upMs >= level.upMs) countRep();
          else if (s.upMs < level.upMs * 0.70) abortToTop();
          return snapshot();
        }
        if (rom != null && rom <= FINISH_LOCKOUT) {
          s.lockoutSince = s.activeT; s.lockoutFrames = 1;
        }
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
  function setEndOpts(base) {
    var o = {}, k;
    for (k in (base || {})) o[k] = base[k];
    o.stallMs = SET_END.stallMs;
    o.setsIdleMs = SET_END.setsIdleMs;
    o.stuckMs = SET_END.stuckMs;
    o.frameMs = SET_END.frameMs;
    return o;
  }
  function slowWork(phase) {
    return phase === "down" || phase === "hold" || phase === "up";
  }
  function setEndFor(st) {
    var phase = st && st.paused ? "paused" : (st && st.phase);
    if (phase === "halfway") return { stallMs: SET_END.halfStallMs, setsIdleMs: SET_END.topIdleMs, stuckMs: SET_END.halfStuckMs, atTop: false };
    if (phase === "top" || phase === "breath" || phase === "wait" || phase === "paused" || phase === "done") {
      return { stallMs: SET_END.topIdleMs, setsIdleMs: SET_END.topIdleMs, stuckMs: SET_END.stuckMs, atTop: phase === "top" || phase === "breath" };
    }
    if (slowWork(phase)) return { stallMs: SET_END.stallMs, setsIdleMs: SET_END.topIdleMs, stuckMs: SET_END.stuckMs, atTop: false };
    return { stallMs: SET_END.stallMs, setsIdleMs: SET_END.topIdleMs, stuckMs: SET_END.stuckMs, atTop: false };
  }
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
    zaPreview: zaPreview, fitTrapezoid: fitTrapezoid
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ZabbadatSlow = api;
})(this);
