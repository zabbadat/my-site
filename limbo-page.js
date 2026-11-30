/* Gyatt Limbo Squat page glue (#limbo, inside #squats). Logic: limbo-squat-session.js. Camera, pose model, face logo (PFP),
 * full screen and wake lock are the SAME ones Gyatt Squats uses (#sqVid / #sqWrap through window.ZabSquatHost), so the
 * face cover and its proof are unchanged: ZabPfp.prepare before the camera request, ZabPfp.input(vid, det) as the model
 * input, ZabPfp.frame(vid, kps, t) on every pose frame, ZabPfp.clear("sqVid") on close.
 * The limbo line is drawn ONLY on its own <canvas id="lbLine"> laid over the video (pointer-events none). It is never drawn
 * into the video or into the frame the model reads, so it cannot change tracking. It is thin and semi-transparent and sits
 * BELOW the PFP cover in the stacking order (same z-index as the shield but later in the DOM, cover is z-index 2), and each
 * frame the line is drawn first and the PFP cover after it, so the face stays fully covered.
 * Flow: tap Limbo hold / Sumo limbo -> camera opens -> "Stand tall, face the camera." with a live (dashed) line on the
 * standing pose -> "Stand tall. One, two, three, Go" (line set from 1-2 s of standing) -> line locks (solid) -> "Squat under
 * the line." -> clock runs only while the head is under the line in a real squat (sumo: ankles >= 1.6x shoulders): "Hold."
 * Head over the line pauses ("Get under the line."), never fails. Ends: hold time ("Done."), End set, or leaving the frame.
 * Practice only for now: day totals on this device, nothing saved to the account, no ZAB.
 */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  if (!$("lbHoldBtn")) return;
  var LB = window.ZabbadatLimbo, GS = window.ZabbadatGetSet;
  // Every spoken / shown limbo prompt comes from the owner's list (LB.PROMPT): Stand tall · Squat under the line · Hold ·
  // Get under the line · Step back, show your hips · Done · Can't see your hips (+ "Feet wider" for Sumo only).
  var P = LB ? LB.PROMPT : {};
  var SAY = {
    setup: [P.lean + ".", P.fit + "."], // first-time setup, before the calibration prompt
    place: P.calibrate + ".",       // "Stand tall, face the camera." (1-2 s standing sets the line)
    start: P.stand + ".",            // countdown line: "Stand tall. One, two, three, Go"
    go: P.squat + ".",
    over: P.over + ".", squat: P.squat + ".", depth: P.squat + ".", wider: P.wider + ".", stepback: P.stepback + ".", hipslow: P.hipslow + ".", setline: P.stand + ".", moved: P.stand + ".",
    hold: P.hold + ".", done: P.done + ".",
    end: { frame: P.stepback + "." }
  };
  var COACH_EVERY_MS = 6000;
  var st = { starting: false, running: false, active: false, seq: 0, loopId: 0, stream: null, set: null, variant: "hold", calibrating: false, countdown: null, startedAt: 0, coachAt: {}, wasCounting: false };
  var host = function () { return window.ZabSquatHost || null; };
  var now = function () { return performance.now(); };
  // Short description of the mode, shown on the camera (one or two lines) during setup.
  var ABOUT = "Gyatt Limbo Squat: stand tall to set the line, squat below it and hold, then pulse under the line.";
  function msg(t) { if ($("lbMsg")) $("lbMsg").textContent = t; if ($("lbCap") && st.active) $("lbCap").textContent = t; }
  function status(t) { if ($("lbStatus")) $("lbStatus").textContent = t; }
  function speak(line) { try { if (GS && GS.plankSpeak) GS.plankSpeak(line); } catch (e) {} }
  function fmt(ms) { return LB ? LB.fmt(ms) : "0:00"; }
  function paint(r) {
    var t = fmt(r.underMs), p = String(r.pulses);
    if ($("lbTime")) $("lbTime").textContent = t; if ($("lbHudTime")) $("lbHudTime").textContent = t;
    if ($("lbPulses")) $("lbPulses").textContent = p; if ($("lbHudPulses")) $("lbHudPulses").textContent = p;
    if ($("lbHudGoal")) $("lbHudGoal").textContent = fmt(Math.max(0, (r.goalMs || 45000) - r.underMs));
    if ($("lbHudPhase")) $("lbHudPhase").textContent = r.counting ? "To go" : "Paused";
  }
  function paintDay() { if (!LB) return; var d = LB.getDay(localStorage); if ($("lbTimeToday")) $("lbTimeToday").textContent = fmt(d.underMs); if ($("lbSetsToday")) $("lbSetsToday").textContent = String(d.sets); }
  function hud(on) { if ($("lbHud")) $("lbHud").hidden = !on; if ($("lbCap")) { $("lbCap").hidden = !on; if (!on) $("lbCap").textContent = ""; } if ($("sqHud")) $("sqHud").hidden = !!on; var c = $("lbLine"); if (c) { c.hidden = !on; if (!on) { var x = c.getContext && c.getContext("2d"); if (x) x.clearRect(0, 0, c.width, c.height); } } }

  // ---- the limbo line overlay (its own canvas, never the model's input) ----
  // Video pixels -> canvas pixels. The video is object-fit: contain in full screen; plain width:100% otherwise.
  // The line is repainted on every screen refresh (like the PFP logo), from the latest pose frame's line state. Where it
  // crosses the face logo it is cut out (ZabPfp.lastHead, the same circle the cover uses, plus a margin), so the PFP cover
  // always reads on top and the line never sits over the face.
  var lineState = null, rafOn = false;
  function setLine(vid, lineY, locked, under) { lineState = { vid: vid, y: lineY, locked: !!locked, under: !!under }; if (!rafOn) { rafOn = true; requestAnimationFrame(paintLine); } }
  function paintLine() {
    if (!st.active || !lineState) { rafOn = false; return; }
    try { drawLine(lineState.vid, lineState.y, lineState.locked, lineState.under); } catch (e) {}
    requestAnimationFrame(paintLine);
  }
  function drawLine(vid, lineY, locked, under) {
    var c = $("lbLine"); if (!c || !vid) return;
    var cw = c.clientWidth || vid.clientWidth, ch = c.clientHeight || vid.clientHeight, vw = vid.videoWidth, vh = vid.videoHeight;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    if (c.width !== Math.round(cw * dpr) || c.height !== Math.round(ch * dpr)) { c.width = Math.round(cw * dpr); c.height = Math.round(ch * dpr); }
    var x = c.getContext("2d"); if (!x) return;
    x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, cw, ch);
    if (lineY == null || !(vw > 0 && vh > 0 && cw > 0 && ch > 0)) { window.__lbLine = null; return; }
    var k = Math.min(cw / vw, ch / vh), ox = (cw - vw * k) / 2, oy = (ch - vh * k) / 2, y = Math.round(oy + lineY * k) + 0.5;
    x.save();
    x.globalAlpha = locked ? 0.6 : 0.4;
    x.strokeStyle = !locked ? "#ffffff" : under ? "#a6ff4d" : "#ffe14d"; // never pure green (the PFP proof's face colour)
    x.lineWidth = locked ? 3 : 2;
    if (!locked) x.setLineDash([10, 8]);
    x.beginPath(); x.moveTo(ox, y); x.lineTo(ox + vw * k, y); x.stroke();
    var head = null; try { head = window.ZabPfp && window.ZabPfp.lastHead ? window.ZabPfp.lastHead("sqVid", performance.now()) : null; } catch (e) {}
    if (head && head.r > 0) { x.globalAlpha = 1; x.globalCompositeOperation = "destination-out"; x.beginPath(); x.arc(ox + head.x * k, oy + head.y * k, head.r * k * 1.15 + 4, 0, Math.PI * 2); x.fill(); }
    x.restore();
    window.__lbLine = { y: lineY, drawnY: y, locked: !!locked, under: !!under, cw: cw, ch: ch, headCut: !!(head && head.r > 0) };
  }
  function nextFrame(vid, fn) { if (vid && typeof vid.requestVideoFrameCallback === "function") vid.requestVideoFrameCallback(function () { fn(); }); else requestAnimationFrame(fn); }
  function hintText(r) { return r.hint && LB.HINT_TEXT[r.hint] ? LB.HINT_TEXT[r.hint] : r.counting ? P.hold : P.squat; }
  function coach(kind) {
    var t = now(); if (st.coachAt[kind] && t - st.coachAt[kind] < COACH_EVERY_MS) return;
    st.coachAt[kind] = t; if (SAY[kind]) speak(SAY[kind]);
  }
  async function tick(id) {
    if (id !== st.loopId) return;
    var vid = $("sqVid"), H = host();
    try {
      var det = await H.ensurePose();
      var t = now();
      var poses = await det.estimatePoses(window.ZabPfp && window.ZabPfp.input ? window.ZabPfp.input(vid, det) : vid, { flipHorizontal: true });
      if (id !== st.loopId) return;
      var p = poses && poses[0], kps = p ? p.keypoints : [], vh = vid.videoHeight;
      var extra = p ? { knee3D: p.knee3D } : null;
      // 1) the line first (own canvas) ...
      if (st.running && st.set) {
        var r = st.set.update(kps, t, vh, extra);
        setLine(vid, r.lineY != null ? r.lineY : (r.line ? r.line.y : null), !!r.line, r.side === "under");
        if (r.ended) { endSet(r); } else {
          paint(r); msg(hintText(r));
          if (r.hint && SAY[r.hint]) coach(r.hint);
          else if (r.counting && !st.wasCounting) coach("hold"); // "Hold." once each time the head gets under the line
          st.wasCounting = !!r.counting;
        }
      } else if (st.set) {
        var ln = st.calibrating ? st.set.calibrate(kps, t, vh) : st.set.line();
        var pv = ln || (LB.previewLine(kps, vh) || null);
        setLine(vid, pv ? LB.lineYFor(pv, vh) : null, !!ln, false);
      }
      // 2) ... then the face cover on top (same keypoints; visual only)
      if (window.ZabPfp) window.ZabPfp.frame(vid, kps, t);
    } catch (e) { status("Pose paused."); }
    if (id === st.loopId && st.active) nextFrame(vid, function () { tick(id); });
  }
  function closeCam() {
    st.loopId += 1; st.active = false; lineState = null;
    try { if (window.ZabPfp && window.ZabPfp.clear) window.ZabPfp.clear("sqVid"); } catch (e) {}
    var H = host();
    if (st.stream) { try { st.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} st.stream = null; }
    if ($("sqVid")) $("sqVid").srcObject = null;
    hud(false);
    if ($("sqWrap")) $("sqWrap").hidden = true;
    if (H) { H.camFs("sqWrap", false); if (H.wake) H.wake.stop().catch(function () {}); }
  }
  function buttons(disabled) { $("lbHoldBtn").disabled = disabled; $("lbSumoBtn").disabled = disabled; }
  function cancelStart(text) {
    st.seq += 1; st.starting = false; st.calibrating = false;
    if (st.countdown && st.countdown.cancel) st.countdown.cancel();
    closeCam(); buttons(false); if (text) status(text);
  }
  function endSet(r) {
    if (!st.running) return;
    st.running = false; st.calibrating = false;
    var done = r.reason === "goal";
    if (done) speak(SAY.done); else if (SAY.end[r.reason]) speak(SAY.end[r.reason]);
    closeCam(); buttons(false);
    var H = host(); if (H && H.sessionTouch) H.sessionTouch();
    paint(r);
    var day = LB.recordSet(localStorage, r.underMs); paintDay();
    msg(done ? P.done : fmt(r.underMs) + " under the line");
    status((done ? P.done + ": " : "Set ended (" + (r.why || "End set") + "): ") + fmt(r.underMs) + " under the line, " + r.pulses + (r.pulses === 1 ? " pulse." : " pulses.") + (r.underMs > 0 ? " Set " + day.sets + " today." : ""));
    window.__lbLast = r;
  }
  function stop() {
    if (st.starting) { cancelStart("Stopped."); return; }
    if (st.running && st.set) endSet(st.set.stop(now()));
  }
  async function start(variant) {
    var H = host();
    if (st.running || st.starting) return;
    if (!H || !LB) { status("Loading… try again in a moment."); return; }
    try { var SP = window.ZabSquatPage, s0 = SP && SP.state ? SP.state() : null; if (s0 && (s0.running || s0.starting)) SP.end(); } catch (e) {}
    if (H.wake) H.wake.start().catch(function () {}); // inside the tap
    if (H.unlockGetSet) H.unlockGetSet(); // iOS: unlock speech inside the tap
    H.stopOtherCams(); // also stops a running limbo set (none here)
    var my = ++st.seq, live = function () { return my === st.seq; };
    st.variant = variant === "sumo" ? "sumo" : "hold";
    st.starting = true; st.active = true; buttons(true);
    try {
      status(P.lean); msg(ABOUT);
      var vid0 = $("sqVid");
      $("sqWrap").hidden = false; hud(true); H.camFs("sqWrap", true);
      try { if (window.ZabPfp && window.ZabPfp.prepare && vid0) window.ZabPfp.prepare(vid0); } catch (e) {}
      var gum = navigator.mediaDevices.getUserMedia(H.CAM_CONSTRAINTS);
      H.ensurePose().catch(function () {});
      var stream = await gum;
      if (!live()) { H.stopCamTracks(stream); return; }
      st.stream = stream;
      var vid = $("sqVid"); await H.attachCam(vid, stream);
      await H.ensurePose();
      if (!live()) return;
      st.set = LB.createLimboSet({ variant: st.variant }); paint(st.set.state()); window.__lbSet = st.set;
      tick(++st.loopId); // pose + live line + face logo from camera open
      if (GS && GS.sayAndWait) for (var si = 0; si < SAY.setup.length; si++) { status(SAY.setup[si].slice(0, -1)); if (!(await GS.sayAndWait(SAY.setup[si], { minMs: 1500, maxMs: 9000, cancelled: function () { return !live(); }, now: now }))) return; }
      status(P.calibrate); msg(P.calibrate); // standing check: the line is placed at mid-neck from these frames
      st.calibrating = true;
      if (GS && GS.sayAndWait) { if (!(await GS.sayAndWait(SAY.place, { minMs: 1500, maxMs: 9000, cancelled: function () { return !live(); }, now: now }))) return; }
      if (!live()) return;
      st.calibrating = true; // line set from the standing frames ("Stand tall, face the camera." then "Stand tall. One, two, three, Go")
      st.countdown = GS && GS.makeNextSetCountdown ? GS.makeNextSetCountdown({ line: SAY.start }) : null;
      var show = function (t) { msg(t); if ($("lbHudPhase")) $("lbHudPhase").textContent = P.stand; };
      var go = st.countdown ? await st.countdown.run(show, function () { return !live(); }) : true;
      if (!go || !live()) return;
      if (H.sessionCommit) H.sessionCommit("squats");
      st.calibrating = false; st.starting = false;
      st.set.start(now()); st.running = true; st.startedAt = Date.now(); st.coachAt = { squat: now() }; st.wasCounting = false;
      status(P.squat); speak(SAY.go);
      buttons(true);
    } catch (e) { if (live()) cancelStart(H.camErrorText ? H.camErrorText(e) : "Camera or pose blocked."); }
  }
  $("lbHoldBtn").addEventListener("click", function () { start("hold"); });
  $("lbSumoBtn").addEventListener("click", function () { start("sumo"); });
  if ($("sqEndBtn")) $("sqEndBtn").addEventListener("click", function () { if (st.active) stop(); });
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") paintDay(); });
  paintDay();
  window.ZabLimboPage = { SAY: SAY, start: start, stop: stop, drawLine: drawLine, state: function () { return { starting: st.starting, running: st.running, active: st.active, variant: st.variant, line: st.set ? st.set.line() : null, last: st.set ? st.set.state() : null }; } };
})();
