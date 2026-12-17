/* Zabbadat plank contest: pure logic (no DOM, no camera).
 * Phone propped on the floor off to the side, body seen side-on.
 * - frameGuide: is the whole body (shoulder, hip, knee, ankle) in frame, side-on and roughly level? -> short message.
 *     Framing only delays the READY start; it never ends a running hold.
 *     Ankles missing or on the edge fall back to the shoulder-hip-knee line in any orientation.
 * - classifyPlank: one frame -> "ok" | "sag" | "pike" | "knees" | "standing" | "missing". The side is the one
 *     with the higher summed score of shoulder, elbow, wrist, hip, knee, ankle. The far side never decides form.
 *     Sag and pike are the hip's perpendicular offset from the shoulder-ankle line divided by that line's length.
 * - createPlankHold: ready -> holding -> ended. Sag, pike, a slight knee bend, a weak or missing knee, and a
 *     confidence dip only warn and pause the credited clock. The hold ends only on Stop, or on a blatant give-up
 *     held for its window: knees on the floor (near side, confident, folded), shoulders and hips on the floor,
 *     standing up, or the body gone. There is no time cap (60 s is the ZAB payout mark only).
 * - rankPlanks / bestOf: board ranking and personal best */
(function (root) {
  "use strict";
  var PLANK = {
    minScore: 0.3,      // keypoint confidence gate
    sagStart: 0.08,     // hip below the shoulder-ankle line by more than this x body length = sag (when not already good)
    sagKeep: 0.10,      // ...but an already-good frame only turns sag beyond this (hysteresis)
    pikeStart: 0.10,    // hip above the line by more than this x body length = pike (when not already good)
    pikeKeep: 0.12,     // ...already-good frames only turn pike beyond this
    kneeAngle: 140,     // near-side hip-knee-ankle below this, knee on the floor, all three >= kneeSure, held kneesMs = knees-down END
    kneeWarn: 155,      // near-side bend below this only warns (a wobble). It never ends the hold
    kneeSure: 0.5,      // hip, knee and ankle must each be at least this confident before a kneel can end the hold
    floorFrac: 0.12,    // knee is on the floor when it is within this x body length of the wrist line
    collapseFloorFrac: 0.10, // shoulders AND hips each within this x body length of the wrist line = collapsed
    kneesMs: 2000,      // blatant knees-down must last this long before the hold ends
    collapseMs: 2000,   // blatant collapse must last this long before the hold ends
    quitMs: 8000,       // standing up, or the body gone, must last this long before the hold ends
    presentMin: 0.2,    // any joint at or above this means the body is still in frame (a dip is not "gone")
    weakKneeMin: 0.28,  // legacy pin. Plank never treats a knee below kneeSure as knees-down
    flat: 1.0,          // shoulder->ankle rise must be <= flat * run (else standing/upright)
    readyMs: 1500,      // good plank (and good framing) before the clock starts
    readyGraceMs: 250,  // a bad stretch shorter than this does not reset the ready countdown
    cue: false,         // true: when ready is satisfied the hold goes ready -> "cue" (the page then speaks Three / Two / One / Hold) -> begin(t) starts the clock
    cueMaxMs: 8000,     // safety: the clock starts by itself this long after the cue phase began (speech stuck / never ended)
    badMs: 5000,        // legacy pin. Sag, pike and a knee wobble never end the hold (they warn). Surrender windows are kneesMs, collapseMs, quitMs
    missMs: 4000,       // legacy pin. The body has to be gone for quitMs (8 s) before the hold ends
    gapMs: 1000,        // a dropout shorter than this freezes a kneel/collapse window instead of wiping it (500 -> 1000)
    okGraceMs: 400,     // a break window survives good-looking frames shorter than this (give-up watch; was 150)
    badRatio: 0.8,      // a break window ends the hold only when at least this share of its frames were bad (was 0.75)
    minBadFrames: 6,    // ...and at least this many bad frames were actually seen (sparse frames after a stall are not a verdict)
    chainMs: 2500,      // kneel/stand then leave the frame: the kneel/stand stretch must have lasted this long (give-up watch default 1400 ms)
    chainLeaveMs: 1500, // ...and the leave must last this long (give-up watch default 450 ms)
    stallMs: 800,       // a gap between two frames longer than this (camera/speech/CPU stall) is not evidence: only stallMs of it counts toward any end window
    liveWindowMs: 8000, // liveness window
    frozenTol: 0.0003,  // max per-frame motion (fraction of body length) that counts as "frozen"
    repeatFrac: 0.9,    // share of frames in the window that exactly repeat an earlier frame
    frameScore: 0.35,   // framing guide: every one of shoulder, hip, knee, ankle needs at least this confidence
    edgeFrac: 0.06,     // framing: a joint this close to the frame edge (fraction of the frame) counts as cut off
    minSpan: 0.35,      // framing: shoulder-to-ankle span must be at least this fraction of the frame width (landscape)
    minSpanPortrait: 0.35, // portrait (phone upright): same share of the frame WIDTH (the short side) as landscape
    portraitMinScore: 0.25, // portrait: the body is smaller in a tall frame, so keypoints are accepted a little lower
    portraitFrameScore: 0.25, // portrait framing guide confidence (landscape keeps frameScore)
    kneeFrac: 0.75,     // shoulder->knee is about this share of shoulder->ankle (used when ankles are out of a portrait frame)
    sideSep: 0.5,       // framing: left/right shoulder or hip farther apart than this x body length = seen from the front
    maxTilt: 50,        // framing: shoulder-ankle line steeper than this many degrees from horizontal = not level
    frameShowMs: 500,   // framing message shows after the issue lasts this long ...
    frameClearMs: 250,  // ... and clears after it has been gone this long
    filter: true,       // One Euro on the keypoints for form classification (liveness stays on raw points)
    minCutoff: 1.5,     // One Euro resting cutoff (Hz): a plank is a still pose, so smooth hard at rest
    beta: 4,            // One Euro: cutoff grows with speed (body lengths/s), so a real sag is not delayed
    dCutoff: 1.0,       // One Euro: cutoff for the speed estimate (Hz)
    filterGapMs: 600    // a joint missing this long restarts its filter
  };
  var MSG = {
    whole: "Step back until your whole body fits",
    turn: "Turn so the camera sees your side",
    sideways: "Prop the phone sideways",
    level: "Get level, head to heels",
    closer: "Move a little closer"
  };
  function merge(o) { var r = {}, k; for (k in PLANK) r[k] = PLANK[k]; for (k in (o || {})) r[k] = o[k]; return r; }
  function pt(kps, name, min) {
    for (var i = 0; i < (kps || []).length; i++) {
      var k = kps[i];
      if (k && k.name === name) return (k.score == null || k.score >= min) && isFinite(k.x) && isFinite(k.y) ? k : null;
    }
    return null;
  }
  function angle(a, b, c) {
    var v1x = a.x - b.x, v1y = a.y - b.y, v2x = c.x - b.x, v2y = c.y - b.y;
    var d = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
    return d ? Math.acos(Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / d))) * 180 / Math.PI : null;
  }
  function conf(kps, side) {
    var s = 0; ["shoulder", "elbow", "wrist", "hip", "knee", "ankle"].forEach(function (j) { var p = pt(kps, side + "_" + j, 0); s += p && p.score != null ? p.score : (p ? 1 : 0); });
    return s;
  }
  function pickSide(kps) { return conf(kps, "left") >= conf(kps, "right") ? "left" : "right"; }
  // Signed hip offset from the shoulder-ankle line, as a fraction of that line's length (body length).
  // Positive = hip below the line (sag), negative = above (pike). Perpendicular distance, so it does not depend on
  // where along the body the hip sits or on how big the person is in the frame.
  function hipOffset(sh, hip, an) {
    var ux = an.x - sh.x, uy = an.y - sh.y, L = Math.hypot(ux, uy);
    if (!(L > 0)) return null;
    var cross = (ux * (hip.y - sh.y) - uy * (hip.x - sh.x)) / L; // + = right of the shoulder->ankle direction (image coords)
    return (ux >= 0 ? cross : -cross) / L;
  }
  // Use the side facing the camera (higher confidence).
  // opts.keep = true when the previous frame was already "ok": the looser sagKeep / pikeKeep limits apply.
  // opts.kneeFallback = true (portrait frames): with the ankle out of frame, judge the shoulder-hip-knee line instead;
  // the hip offset is rescaled to full body length (shoulder-knee / kneeFrac) so the same sag/pike limits apply.
  function classifyPlank(kps, opts) {
    var o = merge(opts);
    var side = pickSide(kps);
    var sh = pt(kps, side + "_shoulder", o.minScore), hip = pt(kps, side + "_hip", o.minScore),
        an = pt(kps, side + "_ankle", o.minScore), kn = pt(kps, side + "_knee", o.minScore);
    // Near side only. A weak or missing knee is not "knees": the bend is read only when hip, knee and ankle
    // all clear minScore. Ending on a kneel is a separate check (sureKnees) and needs a higher score plus the floor.
    if (sh && hip && !an && kn && o.kneeFallback) {
      var kr = Math.abs(kn.x - sh.x), kz = Math.abs(kn.y - sh.y);
      if (kz > o.flat * kr) return { frame: "standing", side: side, end: "knee" };
      var d0 = hipOffset(sh, hip, kn);
      return classifyDev(d0 == null ? null : d0 * o.kneeFrac, null, side, o, "knee");
    }
    if (!sh || !hip || !an) return { frame: "missing", side: side };
    var run = Math.abs(an.x - sh.x), rise = Math.abs(an.y - sh.y);
    if (rise > o.flat * run) return { frame: "standing", side: side };
    var knee = kn ? angle(hip, kn, an) : null, dev = hipOffset(sh, hip, an);
    return classifyDev(dev, knee, side, o, "ankle");
  }
  function classifyDev(dev, knee, side, o, endJ) {
    if (knee != null && knee < o.kneeWarn) return { frame: "knees", dev: dev, knee: knee, side: side, end: endJ };
    var sagAt = o.keep ? o.sagKeep : o.sagStart, pikeAt = o.keep ? o.pikeKeep : o.pikeStart;
    if (dev != null && dev > sagAt) return { frame: "sag", dev: dev, knee: knee, side: side, end: endJ };
    if (dev != null && -dev > pikeAt) return { frame: "pike", dev: dev, knee: knee, side: side, end: endJ };
    return { frame: "ok", dev: dev, knee: knee, side: side, end: endJ };
  }
  function bodyPresent(kps, min) {
    for (var i = 0; i < (kps || []).length; i++) {
      var p = kps[i];
      if (p && isFinite(p.x) && isFinite(p.y) && (p.score == null || p.score >= min)) return true;
    }
    return false;
  }
  function wristFloor(kps, min) {
    var lw = pt(kps, "left_wrist", min), rw = pt(kps, "right_wrist", min);
    if (lw && rw) return Math.max(lw.y, rw.y);
    return lw ? lw.y : rw ? rw.y : null;
  }
  // Blatant kneel on the near side only: hip, knee and ankle each >= kneeSure, the leg folded (angle < kneeAngle),
  // and the knee on the wrist floor line. A weak, missing, or far-side knee never qualifies.
  function sureKnees(kps, side, o) {
    var hip = pt(kps, side + "_hip", o.kneeSure), kn = pt(kps, side + "_knee", o.kneeSure), an = pt(kps, side + "_ankle", o.kneeSure);
    if (!(hip && kn && an)) return false;
    var a = angle(hip, kn, an);
    if (!(a != null && a < o.kneeAngle)) return false;
    var fy = wristFloor(kps, o.minScore), L = lenOf(kps, o);
    return fy != null && L > 0 && Math.abs(kn.y - fy) <= o.floorFrac * L;
  }
  // Blatant collapse: the near shoulder AND near hip are both down at the wrist floor line.
  // A far joint counts only when it is itself confident, so an occluded side cannot veto or cause this.
  function sureCollapse(kps, side, o) {
    var sh = pt(kps, side + "_shoulder", o.kneeSure), hip = pt(kps, side + "_hip", o.kneeSure);
    var fy = wristFloor(kps, o.minScore), L = lenOf(kps, o);
    if (!(sh && hip && fy != null && L > 0)) return false;
    var lim = o.collapseFloorFrac * L;
    if (Math.abs(sh.y - fy) > lim || Math.abs(hip.y - fy) > lim) return false;
    var other = side === "left" ? "right" : "left";
    var osh = pt(kps, other + "_shoulder", o.kneeSure), ohip = pt(kps, other + "_hip", o.kneeSure);
    if (osh && Math.abs(osh.y - fy) > lim) return false;
    if (ohip && Math.abs(ohip.y - fy) > lim) return false;
    return true;
  }

  // Live framing guide (side view). dims = { w, h } of the video frame (optional). Returns
  // { ok, issue, msg, span } with issue one of whole | turn | sideways | level | closer | null. Pure; never judges form.
  function frameGuide(kps, dims, opts) {
    var o = merge(opts), side = pickSide(kps), J = {};
    var W = dims && dims.w > 0 ? dims.w : 0, H = dims && dims.h > 0 ? dims.h : 0, portrait = H > W && W > 0;
    var n = portrait ? o.portraitFrameScore : o.frameScore;
    ["shoulder", "hip", "knee", "ankle"].forEach(function (j) { J[j] = pt(kps, side + "_" + j, n); });
    var ex = o.edgeFrac * W, ey = o.edgeFrac * H;
    function cut(p) { return W && H && (p.x < ex || p.x > W - ex || p.y < ey || p.y > H - ey); }
    // Ankles out of frame or on the edge are allowed in any orientation (portrait phones often report landscape
    // video sizes); the shoulder-hip-knee line stands in (scaled by kneeFrac).
    var fb = J.shoulder && J.hip && J.knee && (!J.ankle || cut(J.ankle));
    if (fb) delete J.ankle;
    if (!J.shoulder || !J.hip || !J.knee || (!fb && !J.ankle)) return { ok: false, issue: "whole", msg: MSG.whole, span: null };
    for (var k in J) if (cut(J[k])) return { ok: false, issue: "whole", msg: MSG.whole, span: null };
    var end = fb ? J.knee : J.ankle, sc = fb ? 1 / o.kneeFrac : 1;
    var L = Math.hypot(end.x - J.shoulder.x, end.y - J.shoulder.y) * sc;
    var other = side === "left" ? "right" : "left", sep = 0;
    ["shoulder", "hip"].forEach(function (j) { var q = pt(kps, other + "_" + j, n); if (q && L > 0) sep = Math.max(sep, Math.abs(q.x - J[j].x) / L); });
    if (sep > o.sideSep) return { ok: false, issue: "turn", msg: MSG.turn, span: null };
    var run = Math.abs(end.x - J.shoulder.x) * sc, rise = Math.abs(end.y - J.shoulder.y) * sc;
    // Tilt and span are measured on the body line itself, so a tall (portrait) frame is judged the same way as a wide one.
    var tilt = Math.atan2(rise, run) * 180 / Math.PI, span = W ? run / W : null;
    if (tilt > o.maxTilt) return { ok: false, issue: "level", msg: MSG.level, span: span, portrait: portrait };
    if (span != null && span < (portrait ? o.minSpanPortrait : o.minSpan)) return { ok: false, issue: "closer", msg: MSG.closer, span: span, portrait: portrait };
    return { ok: true, issue: null, msg: "", span: span, portrait: portrait, fallback: !!fb };
  }

  // One Euro filter (push-counter.js) on every confident keypoint, in body-length units so the same settings work at
  // any distance. Used for form classification and framing only. filter(kps, t) -> new keypoint array (inputs untouched).
  function euroFactory() {
    try { if (typeof module !== "undefined" && module.exports && typeof require === "function") return require("./push-counter.js").oneEuro; } catch (e) {}
    return root.ZabbadatPush && root.ZabbadatPush.oneEuro ? root.ZabbadatPush.oneEuro : null;
  }
  // Body length (shoulder->ankle); without ankles, shoulder->knee / kneeFrac.
  function lenOf(kps, o) {
    var best = 0, kb = 0;
    ["left", "right"].forEach(function (s) {
      var a = pt(kps, s + "_shoulder", o.minScore), b = pt(kps, s + "_ankle", o.minScore), k = pt(kps, s + "_knee", o.minScore);
      if (a && b) best = Math.max(best, Math.hypot(a.x - b.x, a.y - b.y));
      if (a && k) kb = Math.max(kb, Math.hypot(a.x - k.x, a.y - k.y) / o.kneeFrac);
    });
    return best || kb;
  }
  function createPlankFilter(opts) {
    var o = merge(opts), mk = o.filter === false ? null : euroFactory(), st = {}, L = null;
    function reset() { st = {}; L = null; }
    function filter(kps, t) {
      if (!mk) return (kps || []).slice();
      var raw = 0;
      raw = lenOf(kps, o);
      if (raw > 0) L = L == null ? raw : L + 0.05 * (raw - L);
      if (!(L > 0)) return (kps || []).slice();
      return (kps || []).map(function (p) {
        if (!p || !isFinite(p.x) || !isFinite(p.y) || (p.score != null && p.score < o.minScore)) return p;
        var e = st[p.name];
        if (!e || t - e.t > o.filterGapMs) e = st[p.name] = { x: mk(o), y: mk(o), t: t, fresh: true };
        var fx, fy;
        if (e.fresh) { e.x.reset(p.x / L, t); e.y.reset(p.y / L, t); fx = p.x / L; fy = p.y / L; e.fresh = false; }
        else { fx = e.x.f(p.x / L, t); fy = e.y.f(p.y / L, t); }
        e.t = t;
        var q = {}; for (var k in p) q[k] = p[k];
        q.x = fx * L; q.y = fy * L;
        return q;
      });
    }
    return { filter: filter, reset: reset };
  }

  var JOINTS = ["shoulder", "hip", "knee", "ankle", "elbow", "wrist"];
  function createLiveness(opts) {
    var o = merge(opts), buf = [];
    function reset() { buf = []; }
    function sig(kps) {
      var pts = [];
      ["left", "right"].forEach(function (s) { JOINTS.forEach(function (j) { var p = pt(kps, s + "_" + j, o.minScore); if (p) pts.push(p); }); });
      return pts;
    }
    // Returns null (fine / not enough data) or "frozen" | "repeat".
    function update(kps, t, bodyLen) {
      var pts = sig(kps);
      if (pts.length < 3 || !(bodyLen > 0)) return null;
      var key = pts.map(function (p) { return p.name + ":" + p.x.toFixed(2) + "," + p.y.toFixed(2); }).join("|");
      var prev = buf.length ? buf[buf.length - 1] : null, motion = null;
      if (prev) {
        var sum = 0, n = 0;
        pts.forEach(function (p) { var q = prev.map[p.name]; if (q) { sum += Math.hypot(p.x - q.x, p.y - q.y); n++; } });
        motion = n ? sum / n / bodyLen : null;
      }
      var map = {}; pts.forEach(function (p) { map[p.name] = { x: p.x, y: p.y }; });
      var seenBefore = false;
      for (var i = 0; i < buf.length - 1; i++) if (buf[i].key === key && t - buf[i].t >= 200) { seenBefore = true; break; }
      buf.push({ t: t, key: key, map: map, motion: motion, repeat: seenBefore });
      while (buf.length && t - buf[0].t > o.liveWindowMs) buf.shift();
      if (t - buf[0].t < o.liveWindowMs * 0.95 || buf.length < 10) return null;
      var frozen = true, reps = 0, m = 0;
      for (var j = 1; j < buf.length; j++) { if (buf[j].motion == null || buf[j].motion > o.frozenTol) frozen = false; m++; if (buf[j].repeat) reps++; }
      if (frozen) return "frozen";
      if (m && reps / m >= o.repeatFrac) return "repeat";
      return null;
    }
    return { update: update, reset: reset };
  }

  // Hold state machine. update(kps, t, dims) -> { phase, ms, frame, warning, countdownMs, reason, ended, framing, debug }
  //   kps  = RAW keypoints (MoveNet enableSmoothing:false). Form reads the filtered points; liveness and the
  //          debug scores read the raw ones. The far side is never asked.
  // Sag, pike and a knee wobble warn and pause the credited clock. They do not end the hold.
  // A blatant kneel, a full collapse, standing up, or the body gone ends it after that rule's window.
  function createPlankHold(opts) {
    var o = merge(opts), live = createLiveness(o), pf = createPlankFilter(o), h;
    function fresh() {
      return { phase: "ready", goodSince: null, readyBadSince: null, startT: null, ms: 0, msAcc: 0, creditT: null, crediting: false,
        reason: null, lastT: null, prevT: null, cueAt: null, cueSeq: 0, cueBadSince: null, wasOk: false, warning: false,
        giveSince: null, giveKind: null, giveOkSince: null, giveBadMs: 0, giveTotMs: 0, giveBadN: 0, quitSince: null, _raw: [], _side: null, _dev: null, _knee: null, _rule: null, _action: "none",
        fr: { ok: false, issue: null, msg: "" }, frIssue: null, frIssueSince: null, frClearSince: null };
    }
    function reset() { live.reset(); pf.reset(); h = fresh(); }
    reset();
    function end(reason) { h.phase = "ended"; h.reason = reason; h.ms = Math.max(0, Math.round(h.msAcc || 0)); h.warning = false; h._action = "end"; h._rule = reason; }
    function bodyLen(kps) { return lenOf(kps, o); }
    function framing(g, t) {
      if (g.ok) {
        h.frIssue = null; h.frIssueSince = null;
        if (h.frClearSince == null) h.frClearSince = t;
        if (t - h.frClearSince >= o.frameClearMs) h.fr = { ok: true, issue: null, msg: "" };
      } else {
        h.frClearSince = null;
        if (h.frIssue !== g.issue) { h.frIssue = g.issue; h.frIssueSince = t; }
        if (t - h.frIssueSince >= o.frameShowMs) h.fr = { ok: false, issue: g.issue, msg: g.msg };
      }
    }
    function begin(t) {
      if (h.phase !== "cue") return false;
      h.phase = "holding"; h.startT = t; h.ms = 0; h.msAcc = 0; h.creditT = t; h.crediting = true; h.warning = false;
      h.giveSince = null; h.giveKind = null; h.giveOkSince = null; h.giveBadMs = 0; h.giveTotMs = 0; h.giveBadN = 0; h.quitSince = null; live.reset();
      return true;
    }
    function arm(since, win, dt) {
      var s = since == null ? h.lastT : since;
      if (since != null && dt > o.stallMs) s += dt - o.stallMs; // a frozen camera is not the user giving up
      return { since: s, fire: h.lastT - s >= win };
    }
    function update(kps, t, dims) {
      var raw = kps || [], fk = pf.filter(raw, t), por = !!(dims && dims.h > dims.w && dims.w > 0);
      var gate = por ? Math.min(o.minScore, o.portraitMinScore) : o.minScore;
      var c = classifyPlank(fk, { keep: h.wasOk, sagStart: o.sagStart, sagKeep: o.sagKeep, pikeStart: o.pikeStart, pikeKeep: o.pikeKeep, minScore: gate, kneeAngle: o.kneeAngle, kneeWarn: o.kneeWarn, flat: o.flat, kneeFallback: true, kneeFrac: o.kneeFrac }), f = c.frame;
      if (f !== "missing") h.wasOk = f === "ok";
      var g = frameGuide(fk, dims, o);
      framing(g, t);
      h.lastT = t; h._raw = raw; h._side = c.side || null; h._dev = c.dev != null ? c.dev : null; h._knee = c.knee != null ? c.knee : null;
      if (h.phase === "ended") return out(f);
      var dt = h.prevT == null ? 0 : t - h.prevT; h.prevT = t;
      var absent = !bodyPresent(raw, o.presentMin);
      var kneel = !absent && c.side && sureKnees(fk, c.side, o);
      var flat = !absent && !kneel && c.side && sureCollapse(fk, c.side, o);
      var standOk = !absent && f === "standing";
      var pause = false, fire = null;
      // Surrender ends a running hold only. Before the clock starts, bad form just refuses to start.
      if (h.phase !== "holding") { h._rule = null; h._action = "none"; h.warning = false; }
      else {
      // One surrender clock for knees-down and collapse together. Switching between those two readings
      // does not restart it. Time only counts while one of them is true, and only while that share of the
      // window stays at badRatio. A clearly good frame clears it after okGraceMs. Sag, pike, a short gap and
      // a missing body freeze it.
      function clearGive() { h.giveSince = null; h.giveKind = null; h.giveOkSince = null; h.giveBadMs = 0; h.giveTotMs = 0; h.giveBadN = 0; }
      function addGive(bad) {
        var add = h.giveSince == null ? 0 : (dt > o.stallMs ? o.stallMs : (dt > 0 ? dt : 0));
        if (h.giveSince == null) h.giveSince = t;
        h.giveTotMs += add;
        if (bad) { h.giveBadMs += add; h.giveBadN += 1; }
      }
      if (absent && dt <= o.gapMs && h.quitSince == null && h.giveSince != null) {
        f = h.giveKind || "collapse";
        pause = true; h._rule = f; h._action = "warn";
      } else if (absent || standOk) {
        h.giveOkSince = null;
        var q = arm(h.quitSince, o.quitMs, dt); h.quitSince = q.since;
        if (q.fire) fire = absent ? "left_frame" : "standing";
        f = absent ? "missing" : "standing";
        pause = true; h._rule = f; h._action = "warn";
      } else if (kneel || flat) {
        h.quitSince = null;
        h.giveOkSince = null;
        var kind = kneel ? "knees" : "collapse";
        h.giveKind = kind;
        addGive(true);
        var win = kind === "collapse" ? o.collapseMs : o.kneesMs;
        if (h.giveBadMs >= win && h.giveBadN >= o.minBadFrames && h.giveTotMs > 0 && h.giveBadMs >= o.badRatio * h.giveTotMs) fire = kind;
        f = kind; pause = true; h._rule = kind; h._action = "warn";
      } else {
        h.quitSince = null;
        if (f === "ok" && h.giveSince != null) {
          if (h.giveOkSince == null) h.giveOkSince = t;
          if (t - h.giveOkSince > o.okGraceMs) clearGive();
          else addGive(false);
        } else if (h.giveSince != null) h.giveOkSince = null;
        if (f === "sag" || f === "pike" || f === "knees") { pause = true; h._rule = f; h._action = "warn"; }
        else if (f === "missing" && h.phase === "holding") { f = "ok"; h._rule = "low_confidence"; h._action = "none"; }
        else if (!pause) { h._rule = null; h._action = "none"; }
      }
      h.warning = pause && !fire;
      }
      if (h.phase === "holding") {
        if (h.creditT != null && h.crediting && t > h.creditT) h.msAcc += t - h.creditT;
        h.creditT = t; h.ms = Math.round(h.msAcc);
      }
      if (fire) { end(fire); return out(f); }
      if (h.phase === "cue") {
        if (f === "ok" && g.ok) h.cueBadSince = null;
        else {
          if (h.cueBadSince == null) h.cueBadSince = t;
          if (t - h.cueBadSince > o.readyGraceMs) { h.phase = "ready"; h.goodSince = null; h.readyBadSince = null; h.crediting = false; return out(f); }
        }
        if (t - h.cueAt >= o.cueMaxMs) begin(t);
        h.crediting = h.phase === "holding" && !pause;
        return out(f);
      }
      if (h.phase === "ready") {
        if (f === "ok" && g.ok) {
          h.readyBadSince = null;
          if (h.goodSince == null) h.goodSince = t;
          if (t - h.goodSince >= o.readyMs) {
            if (o.cue) { h.phase = "cue"; h.cueAt = t; h.cueSeq += 1; h.cueBadSince = null; }
            else { h.phase = "holding"; h.startT = t; h.msAcc = 0; h.ms = 0; h.creditT = t; live.reset(); }
          }
        } else if (h.goodSince != null) {
          if (h.readyBadSince == null) h.readyBadSince = t;
          if (t - h.readyBadSince > o.readyGraceMs) { h.goodSince = null; h.readyBadSince = null; }
        }
        h.crediting = h.phase === "holding" && !pause;
        return out(f);
      }
      // Liveness still runs on RAW points but never ends the hold.
      live.update(raw, t, bodyLen(raw));
      h.crediting = !pause;
      return out(f);
    }
    function out(f) {
      var scores = {};
      (h._raw || []).forEach(function (p) { if (p && p.name) scores[p.name] = p.score == null ? null : p.score; });
      h.debug = { t: h.lastT, phase: h.phase, frame: f, rule: h.phase === "ended" ? h.reason : h._rule, action: h.phase === "ended" ? "end" : h._action,
        side: h._side, hipDev: h._dev, knee: h._knee, scores: scores, warning: !!h.warning, ms: h.ms,
        kneesFor: h.giveKind === "knees" ? h.giveBadMs : 0,
        collapseFor: h.giveKind === "collapse" ? h.giveBadMs : 0,
        quitFor: h.quitSince != null && h.lastT != null ? Math.max(0, h.lastT - h.quitSince) : 0 };
      return { phase: h.phase, ms: h.ms, frame: f, warning: !!h.warning, ended: h.phase === "ended", reason: h.reason, cue: h.phase === "cue", cueSeq: h.cueSeq, framing: { ok: h.fr.ok, issue: h.fr.issue, msg: h.fr.msg }, debug: h.debug,
        countdownMs: h.phase === "ready" && h.goodSince != null && h.lastT != null ? Math.max(0, o.readyMs - (h.lastT - h.goodSince)) : null };
    }
    function stop(t) {
      if (h.phase === "holding") { if (h.crediting && h.creditT != null && t > h.creditT) h.msAcc += t - h.creditT; h.creditT = t; end("stopped"); }
      else if (h.phase === "ready" || h.phase === "cue") { h.phase = "ended"; h.reason = "stopped"; h._action = "end"; h._rule = "stopped"; }
      return out(null);
    }
    return { update: update, begin: begin, stop: stop, reset: reset, state: function () { return h; } };
  }

  var REASONS = { sag: "Hips sagged", pike: "Hips piked up", knees: "Knees down", standing: "Left the plank (stood up)",
    left_frame: "Body left the frame", collapse: "Collapsed to the floor", frozen: "No movement detected (photo?)", repeat: "Repeating motion detected (video?)", stopped: "Stopped" };
  function reasonText(r) { return REASONS[r] || "Ended"; }
  function rankPlanks(rows, n) {
    return (rows || []).filter(function (r) { var m = Number(r && r.ms); return isFinite(m) && m > 0; })
      .map(function (r, i) { return { r: r, i: i }; })
      .sort(function (a, b) { return Number(b.r.ms) - Number(a.r.ms) || a.i - b.i; })
      .slice(0, n || 50).map(function (x) { return x.r; });
  }
  function bestOf(prevMs, ms) { var p = Number(prevMs) || 0, m = Number(ms) || 0; return m > p ? m : p; }

  var api = { PLANK: PLANK, MSG: MSG, classifyPlank: classifyPlank, frameGuide: frameGuide, createPlankFilter: createPlankFilter, hipOffset: hipOffset, createLiveness: createLiveness, createPlankHold: createPlankHold, rankPlanks: rankPlanks, bestOf: bestOf, reasonText: reasonText };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ZabbadatPlank = api;
})(typeof self !== "undefined" ? self : this);
