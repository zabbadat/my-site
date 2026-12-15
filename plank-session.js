/* Zabbadat plank contest: pure logic (no DOM, no camera).
 * Phone propped on the floor off to the side, body seen side-on.
 * - frameGuide: is the whole body (shoulder, hip, knee, ankle) in frame, side-on and roughly level? -> short message.
 *     Framing only delays the READY start; it never ends a running hold.
 *     Ankles missing or on the edge fall back to the shoulder-hip-knee line in any orientation.
 * - classifyPlank: one frame -> "ok" | "sag" | "pike" | "knees" | "standing" | "missing". Sag and pike are the hip's
 *     perpendicular offset from the shoulder-ankle line divided by that line's length (body length), each with a tight
 *     "start" limit and a looser "keep" limit (hysteresis: easier to keep good form than to regain it).
 * - createPlankFilter: One Euro filter (the one in push-counter.js) on the keypoints, scaled by body length.
 *     MoveNet's own smoothing is off for plank; form classification and framing read the FILTERED points.
 * - createLiveness: flags frozen (photo-like) or exactly repeating keypoints. Always reads the RAW points.
 *     Kept as a detector only: a running hold is not ended for frozen/repeat (a still live plank, and Apple
 *     Vision / stable MoveNet integer or sub-pixel-still keypoints, look the same as a photo after ~8 s).
 * - createPlankHold: ready check -> holding -> ended (with reason). A hold runs until a form break, leaving
 *     the frame for missMs, or Stop. There is no time cap (60 s is the ZAB payout mark only).
 * - rankPlanks / bestOf: board ranking and personal best */
(function (root) {
  "use strict";
  var PLANK = {
    minScore: 0.3,      // keypoint confidence gate
    sagStart: 0.08,     // hip below the shoulder-ankle line by more than this x body length = sag (when not already good)
    sagKeep: 0.10,      // ...but an already-good frame only turns sag beyond this (hysteresis)
    pikeStart: 0.10,    // hip above the line by more than this x body length = pike (when not already good)
    pikeKeep: 0.12,     // ...already-good frames only turn pike beyond this
    kneeAngle: 140,     // hip-knee-ankle below this = resting on the knees
    weakKneeMin: 0.28,  // occluded-knee fallback: a weaker knee is trusted only with a confident hip and floor corroboration
    flat: 1.0,          // shoulder->ankle rise must be <= flat * run (else standing/upright)
    readyMs: 1500,      // good plank (and good framing) before the clock starts
    readyGraceMs: 250,  // a bad stretch shorter than this does not reset the ready countdown
    cue: false,         // true: when ready is satisfied the hold goes ready -> "cue" (the page then speaks Three / Two / One / Hold) -> begin(t) starts the clock
    cueMaxMs: 8000,     // safety: the clock starts by itself this long after the cue phase began (speech stuck / never ended)
    badMs: 5000,        // bad form longer than this ends the hold (Dec 14 false ends at ~30 s and ~60 s: 2500 -> 5000)
    missMs: 4000,       // body missing longer than this ends the hold (2000 -> 4000)
    gapMs: 1000,        // a dropout shorter than this does not restart the bad-form window (noisy tracking cannot hide a real break) (500 -> 1000)
    okGraceMs: 400,     // a break window survives good-looking frames shorter than this (give-up watch; was 150)
    badRatio: 0.8,      // a break window ends the hold only when at least this share of its frames were bad (was 0.75)
    minBadFrames: 6,    // ...and at least this many bad frames were actually seen (sparse frames after a stall are not a verdict)
    chainMs: 2500,      // kneel/stand then leave the frame: the kneel/stand stretch must have lasted this long (give-up watch default 1400 ms)
    chainLeaveMs: 1500, // ...and the leave must last this long (give-up watch default 450 ms)
    stallMs: 800,       // a gap between two frames longer than this (camera/speech/CPU stall) is not evidence: only stallMs of it counts toward any end window
    collapseFrac: 0.04, // holding only: shoulder at or below elbow height (gap < this x body length, elbow confidently seen) = collapsed to the floor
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
    var s = 0; ["shoulder", "hip", "knee", "ankle"].forEach(function (j) { var p = pt(kps, side + "_" + j, 0); s += p && p.score != null ? p.score : (p ? 1 : 0); });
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
  function sessionFns() {
    try { if (typeof module !== "undefined" && module.exports && typeof require === "function") return require("./push-session.js"); } catch (e) {}
    return root.ZabbadatSession || null;
  }
  function sideIsKnees(kps, side, o, S, sw, fy) {
    var sh = pt(kps, side + "_shoulder", o.minScore), hip = pt(kps, side + "_hip", o.minScore),
        an = pt(kps, side + "_ankle", o.minScore), kn = pt(kps, side + "_knee", o.minScore);
    if (hip && kn && an) { var a = angle(hip, kn, an); if (a != null && a < o.kneeAngle) return true; }
    if (S && S.kneesFallback && hip) {
      var kf = { minScore: o.minScore, kneeMin: o.minScore, kneeAngle: o.kneeAngle, weakKneeMin: o.weakKneeMin, floorFrac: o.floorFrac, hipUpFrac: o.hipUpFrac, frontHipFrac: 0, frontSwFrac: 0 }; // plank is side-view: never end a hold for a front-facing hip drop
      if (S.kneesFallback(hip, S.rawPt(kps, side + "_knee"), an, sh, fy, sw, kf)) return true;
    }
    return false;
  }
  function classifyPlank(kps, opts) {
    var o = merge(opts);
    var side = pickSide(kps);
    var sh = pt(kps, side + "_shoulder", o.minScore), hip = pt(kps, side + "_hip", o.minScore),
        an = pt(kps, side + "_ankle", o.minScore), kn = pt(kps, side + "_knee", o.minScore);
    // Either leg down counts as knees (partial-knee rest). Occluded / low-visibility knees use the same
    // floor-line and front hip-drop fallbacks as push-ups. Start-gate sag/pike limits are unchanged.
    var S = sessionFns();
    var ls = pt(kps, "left_shoulder", o.minScore), rs = pt(kps, "right_shoulder", o.minScore);
    var sw = ls && rs ? Math.hypot(ls.x - rs.x, ls.y - rs.y) : null;
    var fy = S && S.floorY ? S.floorY(kps, o.minScore) : null;
    if (sideIsKnees(kps, "left", o, S, sw, fy) || sideIsKnees(kps, "right", o, S, sw, fy)) return { frame: "knees", side: side, end: an ? "ankle" : "knee" };
    if (sh && hip && !an && kn && o.kneeFallback) {
      var kr = Math.abs(kn.x - sh.x), kz = Math.abs(kn.y - sh.y);
      if (kz > o.flat * kr) return { frame: "standing", side: side, end: "knee" };
      if (fy != null) {
        var pLen = Math.hypot(kn.x - sh.x, kn.y - sh.y) / o.kneeFrac;
        if (pLen > 0 && Math.abs(kn.y - fy) <= (o.floorFrac || 0.12) * pLen && kn.y - hip.y > 0.15 * pLen && fy - hip.y > 0.08 * pLen) {
          return { frame: "knees", side: side, end: "knee" };
        }
      }
      var d0 = hipOffset(sh, hip, kn);
      return classifyDev(d0 == null ? null : d0 * o.kneeFrac, null, side, o, "knee");
    }
    if (!sh || !hip || !an) return { frame: "missing" };
    var run = Math.abs(an.x - sh.x), rise = Math.abs(an.y - sh.y);
    if (rise > o.flat * run) return { frame: "standing", side: side };
    var knee = kn ? angle(hip, kn, an) : null, dev = hipOffset(sh, hip, an);
    return classifyDev(dev, knee, side, o, "ankle");
  }
  function classifyDev(dev, knee, side, o, endJ) {
    if (knee != null && knee < o.kneeAngle) return { frame: "knees", dev: dev, knee: knee, side: side, end: endJ };
    var sagAt = o.keep ? o.sagKeep : o.sagStart, pikeAt = o.keep ? o.pikeKeep : o.pikeStart;
    if (dev != null && dev > sagAt) return { frame: "sag", dev: dev, knee: knee, side: side, end: endJ };
    if (dev != null && -dev > pikeAt) return { frame: "pike", dev: dev, knee: knee, side: side, end: endJ };
    return { frame: "ok", dev: dev, knee: knee, side: side, end: endJ };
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

  // Hold state machine. update(kps, t, dims) -> { phase, ms, frame, countdownMs, reason, ended, framing }
  //   kps  = RAW keypoints from the model (MoveNet enableSmoothing:false). They are filtered here for form + framing;
  //          the liveness check gets the raw ones.
  //   dims = { w, h } of the video frame (optional; enables the edge / portrait framing checks).
  //   framing = { ok, issue, msg } (message debounced for display). Framing only gates the READY start; once the clock
  //   runs it is information only and can never end the hold.
  function createPlankHold(opts) {
    var o = merge(opts), live = createLiveness(o), pf = createPlankFilter(o), S = sessionFns(), h;
    var giveUp = S && S.createGiveUpWatch ? S.createGiveUpWatch({ kneelMs: o.badMs, leaveMs: o.missMs, neverSeenMs: o.missMs, chainMs: o.chainMs, chainLeaveMs: o.chainLeaveMs, minFrames: o.minBadFrames, badRatio: o.badRatio, gapMs: o.gapMs, okGraceMs: o.okGraceMs, leaveReason: "left_frame" }) : null;
    function reset() {
      live.reset(); pf.reset(); if (giveUp) giveUp.reset();
      h = { phase: "ready", goodSince: null, readyBadSince: null, startT: null, badSince: null, badType: null, missSince: null, ms: 0, reason: null, lastT: null,
            cueAt: null, cueSeq: 0, cueBadSince: null, wasOk: false, skew: 0, skews: [], prevHoldT: null, badN: 0, fr: { ok: false, issue: null, msg: "" }, frIssue: null, frIssueSince: null, frClearSince: null };
    }
    reset();
    function end(t, reason, creditT) { h.phase = "ended"; h.reason = reason; h.ms = Math.max(0, Math.round((creditT != null ? creditT : t) - h.startT)); }
    function bodyLen(kps) {
      return lenOf(kps, o);
    }
    // Debounced framing message: shows after frameShowMs of the same issue, clears after frameClearMs of none.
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
    // The clock starts here (cue mode): called by the page right after the lock-in countdown has been spoken.
    function begin(t) {
      if (h.phase !== "cue") return false;
      h.phase = "holding"; h.startT = t; h.ms = 0; h.badSince = null; h.missSince = null; h.skew = 0; h.skews = []; h.prevHoldT = null; h.badN = 0; live.reset(); if (giveUp) giveUp.reset(t);
      return true;
    }
    function update(kps, t, dims) {
      var raw = kps || [], fk = pf.filter(raw, t), por = !!(dims && dims.h > dims.w && dims.w > 0);
      var c = classifyPlank(fk, { keep: h.wasOk, sagStart: o.sagStart, sagKeep: o.sagKeep, pikeStart: o.pikeStart, pikeKeep: o.pikeKeep, minScore: por ? Math.min(o.minScore, o.portraitMinScore) : o.minScore, kneeAngle: o.kneeAngle, flat: o.flat, kneeFallback: true, kneeFrac: o.kneeFrac }), f = c.frame;
      if (f !== "missing") h.wasOk = f === "ok";
      var g = frameGuide(fk, dims, o);
      framing(g, t);
      h.lastT = t;
      if (h.phase === "ended") return out(f);
      if (h.phase === "cue") {
        // Waiting for the cue to be spoken. Still in alignment -> stay; a bad stretch longer than readyGraceMs drops back to ready.
        if (f === "ok" && g.ok) h.cueBadSince = null;
        else {
          if (h.cueBadSince == null) h.cueBadSince = t;
          if (t - h.cueBadSince > o.readyGraceMs) { h.phase = "ready"; h.goodSince = null; h.readyBadSince = null; return out(f); }
        }
        if (t - h.cueAt >= o.cueMaxMs) begin(t);
        return out(f);
      }
      if (h.phase === "ready") {
        if (f === "ok" && g.ok) {
          h.readyBadSince = null;
          if (h.goodSince == null) h.goodSince = t;
          if (t - h.goodSince >= o.readyMs) {
            if (o.cue) { h.phase = "cue"; h.cueAt = t; h.cueSeq += 1; h.cueBadSince = null; } // lock-in: cue first, count after begin()
            else { h.phase = "holding"; h.startT = t; h.skew = 0; h.skews = []; h.prevHoldT = null; h.badN = 0; live.reset(); if (giveUp) giveUp.reset(t); }
          }
        } else if (h.goodSince != null) {
          // one noisy frame must not throw away the countdown: only a bad stretch longer than readyGraceMs does
          if (h.readyBadSince == null) h.readyBadSince = t;
          if (t - h.readyBadSince > o.readyGraceMs) { h.goodSince = null; h.readyBadSince = null; }
        }
        return out(f);
      }
      // holding (framing is never consulted here)
      // Collapse (holding only, so the start gate is unchanged): the shoulder has dropped to elbow height, i.e. lying on the floor.
      if (f === "ok" && c.side) { var cs = pt(fk, c.side + "_shoulder", o.minScore), ce = pt(fk, c.side + "_elbow", o.minScore), cl = bodyLen(fk); if (cs && ce && cl > 0 && ce.y - cs.y < o.collapseFrac * cl) f = "collapse"; }
      // Stall guard: every end window below runs on tv, "evidence time". A gap between two frames longer than stallMs (the
      // camera froze, speech/CPU hogged the page, the tab was throttled) is not evidence of anything: only stallMs of it counts,
      // so two frames either side of a stall can never end a hold. h.ms (credited time) stays on the real clock.
      var dtH = h.prevHoldT != null ? t - h.prevHoldT : 0; h.prevHoldT = t;
      if (dtH > o.stallMs) { h.skew += dtH - o.stallMs; h.skews.push({ tv: t - h.skew, skew: h.skew }); }
      var tv = t - h.skew;
      function real(v) { var sk = 0; for (var i = 0; i < h.skews.length; i++) if (h.skews[i].tv <= v) sk = h.skews[i].skew; return v + sk; }
      if (giveUp) {
        var gu = giveUp.update({ t: tv, seen: f !== "missing", kneel: f === "knees", stand: f === "standing" });
        if (gu) { var gat = giveUp.failedAt(); end(t, gu, gat != null ? Math.min(t, real(gat)) : null); return out(f); }
      }
      if (f === "missing") {
        if (h.missSince == null) h.missSince = tv;
        if (tv - h.missSince >= o.gapMs) { h.badSince = null; h.badN = 0; } // only a real gap restarts the bad-form window
        if (!giveUp && tv - h.missSince >= o.missMs) { end(t, "left_frame", Math.min(t, real(h.missSince))); return out(f); }
      } else {
        h.missSince = null;
        if (f === "ok") { h.badSince = null; h.badType = null; h.badN = 0; }
        else {
          if (h.badSince == null) { h.badSince = tv; h.badN = 0; }
          h.badType = f; h.badN += 1;
          if (tv - h.badSince >= o.badMs && h.badN >= o.minBadFrames) { end(t, f, Math.min(t, real(h.badSince))); return out(f); }
        }
        // Liveness still runs on RAW points (for the detector / tests) but never ends the hold: a real still
        // plank is nearly motionless, so after liveWindowMs (~8 s) it used to end as "frozen" or "repeat".
        // Crossing a stored personal record also never ends the hold. Only form failure or a manual Stop does.
        live.update(raw, t, bodyLen(raw));
      }
      h.ms = Math.round(t - h.startT);
      return out(f);
    }
    function out(f) {
      return { phase: h.phase, ms: h.ms, frame: f, ended: h.phase === "ended", reason: h.reason, cue: h.phase === "cue", cueSeq: h.cueSeq, framing: { ok: h.fr.ok, issue: h.fr.issue, msg: h.fr.msg },
        countdownMs: h.phase === "ready" && h.goodSince != null && h.lastT != null ? Math.max(0, o.readyMs - (h.lastT - h.goodSince)) : null };
    }
    // Manual stop (button) ends the hold with credit up to now.
    function stop(t) { if (h.phase === "holding") end(t, "stopped"); else if (h.phase === "ready" || h.phase === "cue") { h.phase = "ended"; h.reason = "stopped"; } return out(null); }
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
