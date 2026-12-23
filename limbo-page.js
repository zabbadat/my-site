/* Gyatt Limbo Squat page glue (#limbo, inside #squats). Logic: limbo-squat-session.js. Camera, pose model, face logo (PFP),
 * full screen and wake lock are the SAME ones Gyatt Squats uses (#sqVid / #sqWrap through window.ZabSquatHost), so the
 * face cover and its proof are unchanged: ZabPfp.prepare before the camera request, ZabPfp.input(vid, det) as the model
 * input, ZabPfp.frame(vid, kps, t) on every pose frame, ZabPfp.clear("sqVid") on close.
 * The limbo line is drawn ONLY on its own <canvas id="lbLine"> laid over the video (pointer-events none). It is never drawn
 * into the video or into the frame the model reads, so it cannot change tracking. It is thin and semi-transparent and sits
 * BELOW the PFP cover in the stacking order (same z-index as the shield but later in the DOM, cover is z-index 2), and each
 * frame the line is drawn first and the PFP cover after it, so the face stays fully covered.
 * Flow: tap Gyatt limbo squat -> camera opens -> "Stand tall, face the camera." with a live (dashed) line on the
 * standing pose -> "Stand tall. One, two, three, Go" (line set from 1-2 s of standing) -> line locks (solid) -> "Squat under
 * the line." -> clock runs only while the head is under the line in a real squat: "Hold."
 * Head over the line pauses ("Get under the line."), never fails. Ends: hold time ("Done."), End set, or leaving the frame.
 * Day totals stay on this device (localStorage). A signed-in user who reaches the full 60 s earns 1 ZAB for the set through the same
 * server-checked path as the other moves (awardZab("limbo") -> zab-earn); signed out: no award, a note says to sign in.
 */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  if (!$("lbHoldBtn")) return;
  var LB = window.ZabbadatLimbo, GS = window.ZabbadatGetSet;
  // Every spoken / shown limbo prompt comes from the owner's list (LB.PROMPT): Stand tall · Squat under the line · Hold ·
  // Get under the line · Step back, show your hips · Done · Can't see your hips, plus the set-complete cues (complete / earned).
  var P = LB ? LB.PROMPT : {};
  var SAY = {
    setup: [P.lean + ".", P.fit + "."], // first-time setup, before the calibration prompt
    place: P.calibrate + ".",       // "Stand tall, face the camera." (1-2 s standing sets the line)
    start: P.stand + ".",            // countdown line: "Stand tall. One, two, three, Go"
    go: P.squat + ".",
    over: P.over + ".", squat: P.squat + ".", depth: P.squat + ".", stepback: P.stepback + ".", hipslow: P.hipslow + ".", setline: P.stand + ".", reset: P.reset + ".",
    hold: P.hold + ".", done: P.done + ".", complete: P.complete + ".", earned: P.earned + ".", record: P.record + ".",
    end: { frame: P.stepback + "." }
  };
  // Spoken prompts are short and never stacked: plankSpeak replaces anything still speaking, at most one prompt per
  // SAY_GAP_MS, the same prompt at most once per COACH_EVERY_MS ("Get under the line" at most once per OVER_EVERY_MS).
  var RECORD_NOTE = " New record: +1 ZAB bonus."; // beat-your-record bonus (server-paid, zab-earn.js limboPr)
  var COACH_EVERY_MS = 6000, OVER_EVERY_MS = 2500, SAY_GAP_MS = 1800;
  var st = { starting: false, running: false, active: false, seq: 0, loopId: 0, stream: null, set: null, variant: "hold", calibrating: false, countdown: null, startedAt: 0, coachAt: {}, lastSayAt: -1e9, wasCounting: false, mileAnnounced: false };
  var host = function () { return window.ZabSquatHost || null; };
  var now = function () { return performance.now(); };
  // Short description of the mode, shown on the camera (one or two lines) during setup.
  var ABOUT = "Stand tall to set the line, then squat under it.";
  var HUD_COUNTING = "Time held"; // count-up label (this cell used to count down to the goal)
  var PR = window.ZabPr || null;
  function uid() { var H = host(); var u = H && H.user ? H.user() : null; return u && u.uid ? u.uid : ""; }
  // Silent personal record (this device, per signed-in user): zabLimboBestMs.<uid>. Signed out: none.
  function bestMs() { var u = uid(); return u && PR ? PR.get(localStorage, "limbo", u) : 0; }
  function keepBest(ms) { var u = uid(); return u && PR ? PR.update(localStorage, "limbo", u, ms) : null; }
  function msg(t) { if ($("lbMsg")) $("lbMsg").textContent = t; if ($("lbCap") && st.active) $("lbCap").textContent = t; }
  function status(t) { if ($("lbStatus")) $("lbStatus").textContent = t; }
  function speak(line) { try { if (GS && GS.plankSpeak) GS.plankSpeak(line); } catch (e) {} }
  // "New PR hit." cue (owner, Dec 10): shared once-per-set guard (zab-pr.js createHitCue) against the signed-in device record
  // (bestMs, zabLimboBestMs.<uid>). Spoken on the same plankSpeak queue as the other limbo lines (queued, never cancels).
  var prHitCue = null;
  function prHitReset() { try { if (!PR || !PR.createHitCue) return; if (!prHitCue) prHitCue = PR.createHitCue(); prHitCue.reset(bestMs()); } catch (e) {} }
  function prHitCheck(ms) { try { if (prHitCue) prHitCue.check(ms, speak); } catch (e) {} }
  function fmt(ms) { return LB ? LB.fmt(ms) : "0:00"; }
  function paint(r) {
    var t = fmt(r.underMs), p = String(r.pulses);
    if ($("lbTime")) $("lbTime").textContent = t; if ($("lbHudTime")) $("lbHudTime").textContent = t;
    if ($("lbPulses")) $("lbPulses").textContent = p; if ($("lbHudPulses")) $("lbHudPulses").textContent = p;
    // Count-up from 0:00 (time under the line this set); the set is still Done at the 60 s goal.
    if ($("lbHudGoal")) $("lbHudGoal").textContent = t;
    if ($("lbHudPhase")) $("lbHudPhase").textContent = r.counting ? HUD_COUNTING : "Paused";
    var chip = $("lbChip"); if (chip) { if (!chip.textContent) chip.textContent = "paused"; chip.hidden = !(st.running && !r.ended && !r.counting); } // small chip, never a fail
  }
  function paintDay() { if (!LB) return; var d = LB.getDay(localStorage); if ($("lbTimeToday")) $("lbTimeToday").textContent = fmt(d.underMs); if ($("lbSetsToday")) $("lbSetsToday").textContent = String(d.sets); }
  // On-screen personal record for the solo Gyatt Limbo Squat (owner, Dec 3): longest time under the line, signed in, this device.
  // Same wording as the Push Press TUT Set line. Signed out: the placeholder, because nothing is stored signed out.
  function paintRecord() {
    var el = $("lbRecordLine"); if (!el) return;
    var ms = bestMs();
    el.textContent = (PR && PR.yourRecordLine) ? PR.yourRecordLine(ms) : (ms > 0 ? "Your record: " + fmt(ms) : "No record yet — be the first.");
  }
  function hud(on) { if ($("lbHud")) $("lbHud").hidden = !on; if ($("lbCap")) { $("lbCap").hidden = !on; if (!on) $("lbCap").textContent = ""; } if ($("sqHud")) $("sqHud").hidden = !!on; if ($("lbChip") && !on) $("lbChip").hidden = true; var c = $("lbLine"); if (c) { c.hidden = !on; if (!on) { var x = c.getContext && c.getContext("2d"); if (x) x.clearRect(0, 0, c.width, c.height); } } }

  // ---- the limbo line overlay (its own canvas, never the model's input) ----
  // Video pixels -> canvas pixels. The video is object-fit: contain in full screen; plain width:100% otherwise.
  // The line is repainted on every screen refresh (like the PFP logo), from the latest pose frame's line state. Where it
  // crosses the face logo it is cut out (ZabPfp.lastHead, the same circle the cover uses, plus a margin), so the PFP cover
  // always reads on top and the line never sits over the face.
  var lineState = null, rafOn = false;
  function setLine(vid, lineY, locked, under) { lineState = { vid: vid, y: lineY, locked: !!locked, under: !!under }; if (!rafOn) { rafOn = true; requestAnimationFrame(paintLine); } } // under = head under AND real depth (clock running)
  function paintLine() {
    if (!st.active || !lineState) { rafOn = false; return; }
    try { drawLine(lineState.vid, lineState.y, lineState.locked, lineState.under); } catch (e) {}
    requestAnimationFrame(paintLine);
  }
  // The fire line: a glowing, flame-textured limbo bar with cartoon flame tongues licking up from it (the "hot" side you duck under).
  // Playful and obviously fake: flat gradients, rounded tongues, no smoke or sparks. Placing = dim dashed ember bar; locked = warm
  // bar with a lively flame row; clock running (head under AND real depth) = hotter core, taller flames, stronger glow.
  // Visual only: it is drawn on #lbLine from the same line state as before, never read by the pose or count logic. Reduced motion
  // = the same picture frozen (static glow, no flicker). Every pixel inside the face circle is cut out afterwards (see drawLine).
  var rmq = null; try { rmq = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null; } catch (e) {}
  function fireLine(x, x0, x1, y, th, locked, hot, cw) {
    var tt = rmq && rmq.matches ? 0 : performance.now(), w = x1 - x0;
    var fh = th * (!locked ? 0 : hot ? 3.4 : 2.3), n = Math.max(5, Math.round(w / (th * 2.4)));
    if (fh > 0) { // flame tongues (outer orange, inner yellow), one gradient for the whole row
      var g = x.createLinearGradient(0, y, 0, y - fh * 1.15);
      g.addColorStop(0, "rgba(255,92,24,0.95)"); g.addColorStop(0.55, "rgba(255,168,28,0.78)"); g.addColorStop(1, "rgba(255,214,90,0)");
      var g3 = x.createLinearGradient(0, y, 0, y - fh); g3.addColorStop(0, "rgba(214,52,24,0.85)"); g3.addColorStop(1, "rgba(255,120,30,0)");
      var g2 = x.createLinearGradient(0, y, 0, y - fh * 0.7);
      g2.addColorStop(0, "rgba(255,236,150,0.95)"); g2.addColorStop(1, "rgba(255,226,120,0)");
      var pass = function (scale, wScale, fill, off, seed) {
        x.beginPath();
        for (var i = 0; i < n; i++) {
          var cx = x0 + (i + 0.5 + off) * (w / n), fw = (w / n) * 1.5 * wScale;
          var f = 0.5 + 0.5 * Math.abs(Math.sin(i * 2.3 + seed + tt * 0.0035 * (1 + (i % 3) * 0.35)));
          var hh = fh * f * scale, sway = Math.sin(i * 1.1 + seed + tt * 0.004) * fw * 0.4;
          x.moveTo(cx - fw / 2, y);
          x.bezierCurveTo(cx - fw * 0.55, y - hh * 0.4, cx - fw * 0.1 + sway * 0.4, y - hh * 0.62, cx + sway, y - hh);
          x.bezierCurveTo(cx + fw * 0.15 + sway * 0.5, y - hh * 0.55, cx + fw * 0.6, y - hh * 0.4, cx + fw / 2, y);
        }
        x.fillStyle = fill; x.fill();
      };
      x.shadowColor = "rgba(255,120,20,0.9)"; x.shadowBlur = hot ? 12 : 7; x.globalAlpha = hot ? 1 : 0.88;
      pass(0.8, 1.15, g3, 0.5, 2); pass(1, 1, g, 0, 0); x.shadowBlur = 0; pass(0.55, 0.6, g2, 0, 0);
    }
    // the bar: hot gradient across its thickness (deep orange edges, pale-yellow core), soft glow, round ends once locked
    var bg = x.createLinearGradient(0, y - th / 2, 0, y + th / 2);
    bg.addColorStop(0, "#ff8a1f"); bg.addColorStop(0.5, hot ? "#fff3c4" : "#ffd36a"); bg.addColorStop(1, "#e8431a");
    x.shadowColor = "rgba(255,140,30,0.95)"; x.shadowBlur = !locked ? 6 : hot ? 22 : 14;
    x.globalAlpha = !locked ? 0.55 : 0.95; x.strokeStyle = bg; x.lineWidth = th; x.lineCap = locked ? "round" : "butt";
    if (!locked) x.setLineDash([th * 1.6, th * 1.1]);
    x.beginPath(); x.moveTo(x0 + (locked ? th / 2 : 0), y); x.lineTo(x1 - (locked ? th / 2 : 0), y); x.stroke(); x.setLineDash([]);
    if (locked) { // ember flecks along the bar = flame texture (slow drift, frozen under reduced motion)
      x.shadowBlur = 0; x.globalAlpha = hot ? 0.7 : 0.45; x.fillStyle = "#fff6d6";
      for (var j = 0; j < n; j++) { var fx = x0 + ((j + 0.5 + 0.35 * Math.sin(tt * 0.0012 + j)) / n) * w; x.beginPath(); x.ellipse(fx, y - th * 0.12, th * 0.55, th * 0.12, 0, 0, 6.2832); x.fill(); }
    }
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
    x.save(); x.beginPath(); x.rect(ox, 0, vw * k, ch); x.clip(); // flames and glow stay inside the camera picture
    fireLine(x, ox, ox + vw * k, y, Math.max(10, Math.min(18, cw * 0.026)), !!locked, !!(locked && under), cw);
    var head = null; try { head = window.ZabPfp && window.ZabPfp.lastHead ? window.ZabPfp.lastHead("sqVid", performance.now()) : null; } catch (e) {}
    if (head && head.r > 0) { x.shadowBlur = 0; x.globalAlpha = 1; x.globalCompositeOperation = "destination-out"; x.beginPath(); x.arc(ox + head.x * k, oy + head.y * k, head.r * k * 1.15 + 4, 0, Math.PI * 2); x.fill(); }
    x.restore();
    window.__lbLine = { y: lineY, drawnY: y, locked: !!locked, under: !!under, cw: cw, ch: ch, headCut: !!(head && head.r > 0) };
  }
  function nextFrame(vid, fn) { if (vid && typeof vid.requestVideoFrameCallback === "function") vid.requestVideoFrameCallback(function () { fn(); }); else requestAnimationFrame(fn); }
  function hintText(r) { return r.hint && LB.HINT_TEXT[r.hint] ? LB.HINT_TEXT[r.hint] : r.counting || r.arming ? P.hold : P.squat; }
  function coach(kind) {
    var t = now(), every = kind === "over" ? OVER_EVERY_MS : COACH_EVERY_MS;
    if (st.coachAt[kind] && t - st.coachAt[kind] < every) return false;
    if (t - st.lastSayAt < SAY_GAP_MS) return false; // never stack prompts
    st.coachAt[kind] = t; st.lastSayAt = t; if (SAY[kind]) speak(SAY[kind]); return true;
  }
  // Time calls interrupt any coaching line so they land on time (same voice and wording as the plank's time calls).
  function callTime(word) { st.lastSayAt = now(); try { if (GS && GS.interruptSpeak) GS.interruptSpeak(word); else speak(word); } catch (e) {} window.__lbCalls = (window.__lbCalls || []).concat([word]); }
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
        setLine(vid, r.lineY != null ? r.lineY : (r.line ? r.line.y : null), !!r.line, !!r.counting);
        if (r.ended) { endSet(r); } else {
          if (r.mile && !st.mileAnnounced) announceMile(r);
          typeof prHitCheck === "function" && prHitCheck(r.underMs); // "New PR hit." the frame the time under the line passes the record
          paint(r); msg(hintText(r));
          var left = (r.goalMs || LB.LIMBO.holdMs) - r.underMs;
          if (r.call) { callTime(r.call); } // count-up words 15 / 30 / 45 s (marks are 45 / 30 / 15 s left), then Five .. One (LIMBO.timeCalls), plank voice
          else if (left <= LB.LIMBO.countdownFrom * 1000 + 1000) { /* final count: no coaching over it */ }
          else if (r.hint && SAY[r.hint]) coach(r.hint);
          else if (r.counting && !st.wasCounting) coach("hold"); // "Hold." when the clock starts (rate-limited)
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
    try { if (window.ZabWorkoutLive && window.ZabWorkoutLive.stopFor) window.ZabWorkoutLive.stopFor("sqWrap"); } catch (eLive) {}
    if (H) { H.camFs("sqWrap", false); if (H.wake) H.wake.stop().catch(function () {}); }
  }
  function buttons(disabled) { $("lbHoldBtn").disabled = disabled; }
  function cancelStart(text) {
    st.seq += 1; st.starting = false; st.calibrating = false;
    if (st.countdown && st.countdown.cancel) st.countdown.cancel();
    closeCam(); buttons(false); if (text) status(text);
  }
  // Set complete (60 s under the line): "Done." then the set-complete cue, spoken in order (the second waits for the first), same plank
  // voice as every other limbo cue. Signed in: the set is claimed for 1 ZAB (server-checked, once per set id) and the cue is
  // "Gyatt limbo squat complete. 1 ZAB earned." only if the server credited it; otherwise "Gyatt limbo squat complete."
  // Signed out: no award, the status line says to sign in. Returns the promise of the paid flag.
  function claimSet(r) {
    var H = host();
    if (!H || !H.user || !H.user() || !H.awardLimbo) return Promise.resolve({ signedIn: !!(H && H.user && H.user()), paid: false });
    // The set id is the one the SERVER issued when this set began (H.startLimbo, requested during the countdown, before Go). No id
    // (start failed / server unreachable) = nothing to claim = no payout and no "earned" cue. The server refuses anything that is
    // not this user's current set, claims it twice, or arrives under 60 s of server time after the start.
    return Promise.resolve(st.zabStart).then(function (id) { return id ? H.awardLimbo(id, { ms: Math.round(r.underMs) }) : null; })
      .then(function (res) {
        if (res && res.bestMs > 0 && PR && uid()) { PR.sync(localStorage, "limbo", uid(), res.bestMs); paintRecord(); }
        return { signedIn: true, paid: !!(res && res.credited > 0), bonus: !!(res && res.credited > 0 && res.bonus && res.bonus.credited > 0), res: res };
      }, function () { return { signedIn: true, paid: false }; });
  }
  // One-minute milestone: announce the completion line, claim 1 ZAB if the server credits it, and keep the set running.
  function announceMile(r) {
    st.mileAnnounced = true;
    var claimMs = Math.round(r.underMs);
    if (claimMs < 60000) claimMs = 60000;
    if (claimMs > 61000) claimMs = 61000;
    var claim = claimSet({ underMs: claimMs });
    claim.then(function (c) {
      if (!st.running) return;
      speak(c.paid ? SAY.earned : SAY.complete);
      if (c.paid && c.bonus) speak(SAY.record);
    });
  }
  function speakDone(claim) {
    var after = function () { return claim.then(function (c) {
      if (c.paid && c.bonus && GS && GS.sayAndWait) return GS.sayAndWait(SAY.earned, { minMs: 700, maxMs: 4000, now: now }).then(function () { speak(SAY.record); return c; });
      speak(c.paid ? SAY.earned : SAY.complete); return c; }); };
    if (GS && GS.sayAndWait) { try { return GS.sayAndWait(SAY.done, { minMs: 700, maxMs: 2500, now: now }).then(after); } catch (e) {} }
    speak(SAY.done); return after();
  }
  function endSet(r) {
    if (!st.running) return;
    st.running = false; st.calibrating = false;
    var done = r.reason === "goal"; // the session no longer ends at one minute; kept for an explicit goal end
    var claim = done ? claimSet(r) : null;
    if (done) speakDone(claim); else if (SAY.end[r.reason]) speak(SAY.end[r.reason]);
    closeCam(); buttons(false);
    var H = host(); if (H && H.sessionTouch) H.sessionTouch();
    paint(r);
    var day = LB.recordSet(localStorage, r.underMs); paintDay();
    typeof prHitCheck === "function" && prHitCheck(r.underMs); // "New PR hit." on the final time (before the record is updated); once-per-set guard stops a repeat
    keepBest(r.underMs); // PR updates at once (signed in only)
    paintRecord();
    if (!done && H && H.endLimbo && st.zabStart) { // unpaid attempt: let the server-kept record see it (capped by the server clock)
      Promise.resolve(st.zabStart).then(function (id) { return id && r.underMs > 0 ? H.endLimbo(id, Math.round(r.underMs)) : null; }).then(function () { paintRecord(); }).catch(function () {});
    }
    var seq = st.seq;
    msg(done ? P.complete + "." : fmt(r.underMs) + " under the line");
    status((done ? P.done + ": " : "Set ended (" + (r.why || "End set") + "): ") + fmt(r.underMs) + " under the line, " + r.pulses + (r.pulses === 1 ? " pulse." : " pulses.") + (r.underMs > 0 ? " Set " + day.sets + " today." : ""));
    if (done) { // payout result (signed in) or the sign-in note (signed out); skipped if a new set has started meanwhile
      var base = $("lbStatus") ? $("lbStatus").textContent : "";
      claim.then(function (c) {
        if (seq !== st.seq || st.running || st.starting) return;
        if (c.paid) { msg(P.earned + "."); status(base + (H && H.zabNote ? H.zabNote(c.res) : " +1 ZAB.") + (c.bonus ? RECORD_NOTE : "")); try { if (H && H.zabRing) H.zabRing($("lbStatus")); } catch (e) {} }
        else if (!c.signedIn) { status(base + " Sign in to earn 1 ZAB per set."); try { if (H && H.zabRing) H.zabRing($("lbStatus")); } catch (e) {} }
      });
    }
    window.__lbLast = r;
  }
  function stop() {
    if (st.starting) { cancelStart("Stopped."); return; }
    if (st.running && st.set) endSet(st.set.stop(now()));
  }
  async function start() {
    var H = host();
    if (st.running || st.starting) return;
    if (!H || !LB) { status("Loading… try again in a moment."); return; }
    if (!H.user || !H.user()) { if (H.requireSignIn) H.requireSignIn("limbo", null, { camera: true }); return; } // camera hard gate (Dec 14): signed in or no camera
    try { var SP = window.ZabSquatPage, s0 = SP && SP.state ? SP.state() : null; if (s0 && (s0.running || s0.starting)) SP.end(); } catch (e) {}
    if (H.wake) H.wake.start().catch(function () {}); // inside the tap
    if (H.unlockGetSet) H.unlockGetSet(); // iOS: unlock speech inside the tap
    H.stopOtherCams(); // also stops a running limbo set (none here)
    var my = ++st.seq, live = function () { return my === st.seq; };
    st.variant = "hold"; st.zabStart = null;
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
      msg("Loading pose tracker…"); // same as Gyatt Squats (7aee5ee): shown until the shared loader (WebGL -> WASM -> CPU) is ready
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
      // Signed in: ask the server for this set's start (its id and clock). Done before Go so the server start is never later than the
      // hold clock; a failure just means this set cannot be paid. Signed out: no start, no claim.
      st.zabStart = H.user && H.user() && H.startLimbo ? Promise.resolve().then(function () { return H.startLimbo(); }).catch(function () { return null; }) : Promise.resolve(null);
      // Old record, spoken once before the countdown (never over One, two, three, Go). Signed out / no record: nothing.
      var recLine = PR && bestMs() > 0 ? PR.recordLine(bestMs()) : "";
      if (recLine) { status(recLine); if (GS && GS.sayAndWait) { if (!(await GS.sayAndWait(recLine, { minMs: 800, maxMs: 5000, cancelled: function () { return !live(); }, now: now }))) return; } else speak(recLine); }
      if (!live()) return;
      st.countdown = GS && GS.makeNextSetCountdown ? GS.makeNextSetCountdown({ line: SAY.start }) : null;
      var show = function (t) { msg(t); if ($("lbHudPhase")) $("lbHudPhase").textContent = P.stand; };
      var go = st.countdown ? await st.countdown.run(show, function () { return !live(); }) : true;
      if (!go || !live()) return;
      if (H.sessionCommit) H.sessionCommit("squats");
      st.calibrating = false; st.starting = false;
      st.set.start(now()); st.running = true; st.startedAt = Date.now(); st.coachAt = { squat: now() }; st.lastSayAt = now(); st.wasCounting = false; st.mileAnnounced = false;
      typeof prHitReset === "function" && prHitReset(); // "New PR hit." once per set
      status(P.squat); speak(SAY.go);
      buttons(true);
    } catch (e) { if (live()) cancelStart(H.camErrorText ? H.camErrorText(e) : "Camera or pose blocked."); }
  }
  $("lbHoldBtn").addEventListener("click", function () { start(); });
  if ($("sqEndBtn")) $("sqEndBtn").addEventListener("click", function () { if (st.active) stop(); });
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") paintDay(); });
  paintDay();
  paintRecord();
  window.ZabLimboPage = { SAY: SAY, start: start, stop: stop, drawLine: drawLine, paintRecord: paintRecord, state: function () { return { starting: st.starting, running: st.running, active: st.active, variant: st.variant, line: st.set ? st.set.line() : null, last: st.set ? st.set.state() : null }; } };
})();
