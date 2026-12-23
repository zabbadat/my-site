/* Zabbadat /prove clip tools: one-tap last-30-seconds clip while live, and a post-stream start/end trim.
 * Pure helpers run in Node tests. Browser: window.ZabProveClip.
 * Records only the covered output canvas (never the raw camera). Export is compressed MP4 when the
 * browser can write it (iPhone / Safari), otherwise WebM. Video 1.8 Mbps, audio 96 kbps. */
(function (root) {
  "use strict";
  var isNode = typeof module !== "undefined" && module.exports && typeof require === "function";

  var CLIP_WINDOW_MS = 30000;
  var CLIP_VIDEO_BPS = 1800000;
  var CLIP_AUDIO_BPS = 96000;
  var CLIP_TIMESLICE_MS = 1000;
  var CLIP_STAGGER_MS = 15000;
  var CLIP_FPS = 30;
  var TRIM_MIN_MS = 1000;
  var SHARE_TEXT = "Watch my face-covered live stream on Zabbadat";

  function recorderOptions(mimeType) {
    var o = { videoBitsPerSecond: CLIP_VIDEO_BPS, audioBitsPerSecond: CLIP_AUDIO_BPS };
    if (mimeType) o.mimeType = mimeType;
    return o;
  }
  function pickClipType(MR) {
    var c = ["video/mp4;codecs=avc1,mp4a.40.2", "video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
    for (var i = 0; i < c.length; i++) try { if (MR && MR.isTypeSupported && MR.isTypeSupported(c[i])) return c[i]; } catch (e) {}
    return "";
  }
  function clipFileName(type, now, tag) {
    var d = now || new Date();
    var stem = "zabbadat-clip-" + (tag ? tag + "-" : "") + d.toISOString().slice(0, 19).replace(/[:T]/g, "-");
    return stem + (/mp4/i.test(type || "") ? ".mp4" : ".webm");
  }
  function fmtMs(ms) {
    ms = Math.max(0, Math.round(+ms || 0));
    var s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    var mm = (m < 10 && h ? "0" : "") + m, ss = (sec < 10 ? "0" : "") + sec;
    return h ? h + ":" + (m < 10 ? "0" : "") + m + ":" + ss : (m < 10 ? "0" : "") + m + ":" + ss;
  }
  function clamp(n, a, b) { n = +n; if (!isFinite(n)) n = a; return Math.min(b, Math.max(a, n)); }

  // Rolling 30 s window of timestamped chunks. The first chunk is the init segment and is kept
  // so a later slice can still name the codec; media chunks older than the window drop off.
  function createRollingBuffer(opts) {
    var o = opts || {}, windowMs = o.windowMs > 0 ? o.windowMs : CLIP_WINDOW_MS;
    var chunks = [], startedAt = 0, init = null;
    function prune(now) {
      now = +now || 0;
      var from = now - windowMs;
      chunks = chunks.filter(function (c) { return c.t >= from; });
    }
    return {
      windowMs: windowMs,
      start: function (now) { chunks = []; init = null; startedAt = +now || 0; },
      push: function (chunk, now) {
        now = +now || 0;
        if (!startedAt) startedAt = now;
        var rec = { t: now, size: chunk && chunk.size ? chunk.size : 0, data: chunk, init: !init };
        if (!init) init = rec;
        chunks.push(rec);
        prune(now);
        return rec;
      },
      prune: prune,
      snapshot: function (now) {
        now = +now || 0;
        prune(now);
        var elapsed = Math.max(0, now - startedAt);
        var media = chunks.slice();
        var parts = [];
        if (init && media.indexOf(init) < 0) parts.push(init);
        for (var i = 0; i < media.length; i++) parts.push(media[i]);
        var durationMs = parts.length ? Math.min(windowMs, elapsed) : 0;
        return {
          startedAt: startedAt,
          now: now,
          fromMs: Math.max(startedAt, now - windowMs),
          durationMs: durationMs,
          ready: durationMs > 0 && parts.length > 0,
          chunks: parts,
          mediaCount: media.length
        };
      },
      availableMs: function (now) { return this.snapshot(now).durationMs; }
    };
  }

  // Overlapping 30 s recorders staggered by 15 s. At any live time past 30 s there is a complete
  // (or nearly complete) recent segment that can be saved without stopping the stream.
  function segmentSlots(now, liveAt, windowMs, staggerMs) {
    windowMs = windowMs > 0 ? windowMs : CLIP_WINDOW_MS;
    staggerMs = staggerMs > 0 ? staggerMs : CLIP_STAGGER_MS;
    now = +now || 0; liveAt = +liveAt || 0;
    var elapsed = Math.max(0, now - liveAt), slots = [];
    var n = Math.floor(elapsed / staggerMs) + 1;
    for (var i = Math.max(0, n - 3); i < n; i++) {
      var start = liveAt + i * staggerMs;
      var end = Math.min(now, start + windowMs);
      slots.push({ i: i, start: start, end: end, durationMs: Math.max(0, end - start), complete: now >= start + windowMs, ageMs: Math.max(0, now - end) });
    }
    return slots;
  }
  function pickSegment(segments, now, windowMs) {
    windowMs = windowMs > 0 ? windowMs : CLIP_WINDOW_MS;
    now = +now || 0;
    var list = (segments || []).filter(Boolean);
    if (!list.length) return null;
    var complete = list.filter(function (s) { return s.complete && s.durationMs >= Math.min(windowMs, 1000); });
    complete.sort(function (a, b) { return (now - (a.end || 0)) - (now - (b.end || 0)) || b.durationMs - a.durationMs; });
    if (complete.length && (now - (complete[0].end || 0)) <= CLIP_STAGGER_MS) return complete[0];
    var live = list.slice().sort(function (a, b) { return b.durationMs - a.durationMs || (now - (b.end || 0)) - (now - (a.end || 0)); });
    return live[0] || complete[0] || null;
  }

  function clampTrim(startMs, endMs, durationMs, minMs) {
    durationMs = Math.max(0, +durationMs || 0);
    minMs = minMs > 0 ? minMs : TRIM_MIN_MS;
    if (durationMs <= 0) return { startMs: 0, endMs: 0, durationMs: 0, ok: false };
    if (durationMs < minMs) minMs = durationMs;
    var a = clamp(startMs, 0, durationMs), b = clamp(endMs, 0, durationMs);
    if (b < a) { var t = a; a = b; b = t; }
    if (b - a < minMs) {
      if (a + minMs <= durationMs) b = a + minMs;
      else { b = durationMs; a = Math.max(0, b - minMs); }
    }
    a = clamp(a, 0, durationMs); b = clamp(b, 0, durationMs);
    return { startMs: a, endMs: b, durationMs: b - a, ok: b > a };
  }
  function trimFromRatio(ratio, durationMs) {
    return clamp((+ratio || 0) * Math.max(0, +durationMs || 0), 0, Math.max(0, +durationMs || 0));
  }
  function trimFromPointer(clientX, rect, durationMs, which, current, minMs) {
    var left = rect && isFinite(rect.left) ? rect.left : 0, width = rect && rect.width > 0 ? rect.width : 1;
    var t = trimFromRatio((clientX - left) / width, durationMs);
    var cur = current || { startMs: 0, endMs: durationMs };
    if (which === "start") return clampTrim(t, cur.endMs, durationMs, minMs);
    return clampTrim(cur.startMs, t, durationMs, minMs);
  }
  function exportPlan(startMs, endMs, durationMs, minMs) {
    var t = clampTrim(startMs, endMs, durationMs, minMs);
    return {
      startMs: t.startMs, endMs: t.endMs, durationMs: t.durationMs, ok: t.ok,
      startLabel: fmtMs(t.startMs), endLabel: fmtMs(t.endMs), clipLabel: fmtMs(t.durationMs),
      videoBitsPerSecond: CLIP_VIDEO_BPS, audioBitsPerSecond: CLIP_AUDIO_BPS
    };
  }
  function lastWindowPlan(elapsedMs, windowMs) {
    windowMs = windowMs > 0 ? windowMs : CLIP_WINDOW_MS;
    elapsedMs = Math.max(0, +elapsedMs || 0);
    var durationMs = Math.min(windowMs, elapsedMs);
    var endMs = elapsedMs, startMs = Math.max(0, endMs - durationMs);
    return { startMs: startMs, endMs: endMs, durationMs: durationMs, ready: durationMs > 0 };
  }

  var api = {
    CLIP_WINDOW_MS: CLIP_WINDOW_MS, CLIP_VIDEO_BPS: CLIP_VIDEO_BPS, CLIP_AUDIO_BPS: CLIP_AUDIO_BPS,
    CLIP_TIMESLICE_MS: CLIP_TIMESLICE_MS, CLIP_STAGGER_MS: CLIP_STAGGER_MS, CLIP_FPS: CLIP_FPS, TRIM_MIN_MS: TRIM_MIN_MS,
    recorderOptions: recorderOptions, pickClipType: pickClipType, clipFileName: clipFileName, fmtMs: fmtMs,
    createRollingBuffer: createRollingBuffer, segmentSlots: segmentSlots, pickSegment: pickSegment,
    clampTrim: clampTrim, trimFromRatio: trimFromRatio, trimFromPointer: trimFromPointer, exportPlan: exportPlan,
    lastWindowPlan: lastWindowPlan
  };
  if (isNode) module.exports = api;

  var doc = root && root.document;
  if (!doc) return;
  root.ZabProveClip = api;

  function $(id) { return doc.getElementById(id); }
  function note(id, t) { var el = $(id); if (el) el.textContent = t || ""; }

  function makeRecorder(tracks, MR) {
    var type = pickClipType(MR), rec = { chunks: [], type: type || "video/webm", startedAt: Date.now(), mr: null };
    var ms = new root.MediaStream(tracks);
    rec.mr = type ? new MR(ms, recorderOptions(type)) : new MR(ms, recorderOptions(""));
    rec.mr.ondataavailable = function (e) { if (e.data && e.data.size) rec.chunks.push(e.data); };
    rec.mr.start(CLIP_TIMESLICE_MS);
    rec.type = rec.mr.mimeType || rec.type;
    return rec;
  }
  function stopRecorder(rec) {
    return new Promise(function (ok) {
      if (!rec || !rec.mr) { ok(null); return; }
      var done = function () {
        var blob = new Blob(rec.chunks, { type: (rec.type || "video/webm").split(";")[0] });
        ok(blob.size ? blob : null);
      };
      rec.mr.onstop = done;
      try { if (rec.mr.state !== "inactive") rec.mr.stop(); else done(); } catch (e) { done(); }
    });
  }
  function captureCovered(canvas, rawStream, muted) {
    var cs = canvas.captureStream(CLIP_FPS);
    var v = cs.getVideoTracks ? cs.getVideoTracks() : [];
    var a = !muted && rawStream && rawStream.getAudioTracks ? rawStream.getAudioTracks() : [];
    return { cs: cs, tracks: v.slice(0, 1).concat(a) };
  }
  function stopTracks(cs) { try { cs && cs.getTracks && cs.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} }

  function createLiveClipper(hooks) {
    hooks = hooks || {};
    var liveAt = 0, slots = [], session = null, busy = false, timer = 0;
    function canvas() { return hooks.canvas ? hooks.canvas() : $("proofOut"); }
    function raw() { return hooks.raw ? hooks.raw() : null; }
    function muted() { return hooks.muted ? !!hooks.muted() : false; }
    function supported() {
      try { return typeof root.MediaRecorder === "function" && canvas() && canvas().captureStream; } catch (e) { return false; }
    }
    function startSlot() {
      if (!supported()) return null;
      var cap;
      try { cap = captureCovered(canvas(), raw(), muted()); } catch (e) { return null; }
      var rec;
      try { rec = makeRecorder(cap.tracks, root.MediaRecorder); } catch (e) { stopTracks(cap.cs); return null; }
      rec.cs = cap.cs; rec.slotStart = Date.now(); rec.complete = false; rec.blob = null;
      rec.roll = createRollingBuffer(); rec.roll.start(rec.slotStart);
      rec.mr.ondataavailable = function (e) { if (e.data && e.data.size) { rec.chunks.push(e.data); rec.roll.push(e.data, Date.now()); } };
      slots.push(rec);
      return rec;
    }
    function finishSlot(rec) {
      if (!rec || rec.complete) return Promise.resolve(rec && rec.blob);
      rec.complete = true;
      return stopRecorder(rec).then(function (blob) {
        rec.blob = blob; rec.endedAt = Date.now(); rec.durationMs = rec.endedAt - rec.slotStart;
        stopTracks(rec.cs); rec.cs = null; return blob;
      });
    }
    function rotate() {
      if (!liveAt) return;
      var now = Date.now();
      slots.forEach(function (rec) { if (!rec.complete && now - rec.slotStart >= CLIP_WINDOW_MS) finishSlot(rec); });
      var active = slots.filter(function (r) { return !r.complete; });
      if (!active.length || now - active[active.length - 1].slotStart >= CLIP_STAGGER_MS) startSlot();
      slots = slots.filter(function (r) { return !r.complete || (now - (r.endedAt || r.slotStart) < CLIP_WINDOW_MS + CLIP_STAGGER_MS); });
    }
    function startSession() {
      if (session || !supported()) return;
      var cap;
      try { cap = captureCovered(canvas(), raw(), muted()); } catch (e) { return; }
      try {
        var rec = makeRecorder(cap.tracks, root.MediaRecorder); rec.cs = cap.cs; rec.roll = createRollingBuffer(); rec.roll.start(Date.now());
        rec.mr.ondataavailable = function (e) { if (e.data && e.data.size) { rec.chunks.push(e.data); rec.roll.push(e.data, Date.now()); } };
        session = rec;
      } catch (e) { stopTracks(cap.cs); session = null; }
    }
    function stopSession() {
      var rec = session; session = null;
      if (!rec) return Promise.resolve(null);
      return stopRecorder(rec).then(function (blob) { stopTracks(rec.cs); return blob; });
    }
    return {
      startLive: function () {
        if (liveAt) return;
        liveAt = Date.now();
        startSlot();
        clearInterval(timer); timer = setInterval(rotate, 1000);
      },
      stopLive: function () {
        liveAt = 0; clearInterval(timer); timer = 0;
        var pending = slots.slice(); slots = [];
        pending.forEach(function (r) { if (!r.complete) finishSlot(r); else stopTracks(r.cs); });
        return stopSession();
      },
      abort: function () {
        liveAt = 0; clearInterval(timer); timer = 0;
        slots.forEach(function (r) { try { if (r.mr && r.mr.state !== "inactive") r.mr.stop(); } catch (e) {} stopTracks(r.cs); });
        slots = [];
        if (session) { try { if (session.mr && session.mr.state !== "inactive") session.mr.stop(); } catch (e) {} stopTracks(session.cs); session = null; }
      },
      live: function () { return !!liveAt; },
      clipLast30: function () {
        if (busy) return Promise.resolve(null);
        if (!liveAt) { note("clipNote", "Go live to clip the last 30 seconds."); return Promise.resolve(null); }
        if (!supported()) { note("clipNote", "This browser can't save clips. Try the latest Safari, Chrome or Edge."); return Promise.resolve(null); }
        busy = true;
        note("clipNote", "Saving the last 30 seconds\u2026 the live stream stays on.");
        rotate();
        var now = Date.now();
        var view = slots.map(function (r) {
          var end = r.complete ? (r.endedAt || now) : now;
          return { rec: r, start: r.slotStart, end: end, durationMs: end - r.slotStart, complete: !!r.complete, blob: r.blob };
        });
        var pick = pickSegment(view, now, CLIP_WINDOW_MS);
        var rec = pick && pick.rec;
        var done = rec ? (rec.complete ? Promise.resolve(rec.blob) : finishSlot(rec).then(function (b) { startSlot(); return b; })) : Promise.resolve(null);
        return done.then(function (blob) {
          busy = false;
          if (!blob || !blob.size) { note("clipNote", "The 30 second clip was empty. Try again."); return null; }
          var dur = rec ? Math.min(CLIP_WINDOW_MS, rec.durationMs || (Date.now() - rec.slotStart)) : CLIP_WINDOW_MS;
          return { blob: blob, durationMs: dur, kind: "last30" };
        }, function () { busy = false; note("clipNote", "Couldn't save the 30 second clip. Try again."); return null; });
      }
    };
  }

  function makeDetachedVideo(blob) {
    var url = root.URL.createObjectURL(blob);
    var video = doc.createElement("video");
    video.playsInline = true; video.preload = "auto"; video.src = url;
    video.setAttribute("playsinline", ""); video.muted = true;
    video.style.cssText = "position:fixed;left:-9999px;width:1px;height:1px;opacity:0;pointer-events:none";
    try { doc.body.appendChild(video); } catch (e) {}
    return { video: video, url: url };
  }
  function mediaDurationMs(video) {
    return new Promise(function (ok) {
      var finish = function () {
        var d = video.duration;
        if (isFinite(d) && d > 0 && d !== Infinity) { ok(Math.round(d * 1000)); return; }
        var onSeek = function () { video.removeEventListener("seeked", onSeek); var t = video.currentTime; try { video.currentTime = 0; } catch (e) {} ok(Math.round((isFinite(t) ? t : 0) * 1000)); };
        video.addEventListener("seeked", onSeek);
        try { video.currentTime = 1e9; } catch (e) { ok(0); }
      };
      if (video.readyState >= 1) finish();
      else video.addEventListener("loadedmetadata", finish, { once: true });
    });
  }
  function paintPreview(canvas, video) {
    if (!canvas || !video) return;
    var w = video.videoWidth || canvas.width || 320, h = video.videoHeight || canvas.height || 180;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    try { canvas.getContext("2d").drawImage(video, 0, 0, w, h); } catch (e) {}
  }

  function exportTrimmedClip(blob, startMs, endMs, hooks) {
    hooks = hooks || {};
    return new Promise(function (ok, bad) {
      if (!blob || !blob.size) { bad(new Error("empty")); return; }
      var hold = makeDetachedVideo(blob), video = hold.video, url = hold.url;
      video.muted = false;
      var cleaned = false;
      function cleanup() { if (cleaned) return; cleaned = true; try { video.pause(); } catch (e) {} try { if (video.parentNode) video.parentNode.removeChild(video); } catch (e) {} try { root.URL.revokeObjectURL(url); } catch (e) {} }
      mediaDurationMs(video).then(function (dur) {
        var plan = exportPlan(startMs, endMs, dur);
        if (!plan.ok) { cleanup(); bad(new Error("trim")); return; }
        var w = video.videoWidth || 720, h = video.videoHeight || 1280;
        var cv = doc.createElement("canvas"); cv.width = w; cv.height = h;
        var ctx = cv.getContext("2d");
        var cs = cv.captureStream(CLIP_FPS);
        var audioTracks = [];
        try {
          var cap = video.captureStream || video.mozCaptureStream;
          if (cap) audioTracks = cap.call(video).getAudioTracks();
        } catch (e) { audioTracks = []; }
        var tracks = cs.getVideoTracks().concat(audioTracks);
        var rec;
        try { rec = makeRecorder(tracks, root.MediaRecorder); } catch (e) { cleanup(); stopTracks(cs); bad(e); return; }
        var raf = root.requestAnimationFrame ? root.requestAnimationFrame.bind(root) : function (f) { return setTimeout(f, 33); };
        var stopped = false;
        function paint() {
          if (stopped) return;
          try { ctx.drawImage(video, 0, 0, w, h); } catch (e) {}
          if (video.currentTime * 1000 >= plan.endMs - 20 || video.ended) { stop(); return; }
          raf(paint);
        }
        function stop() {
          if (stopped) return; stopped = true;
          try { video.pause(); } catch (e) {}
          stopRecorder(rec).then(function (out) {
            stopTracks(cs); cleanup();
            if (!out) bad(new Error("empty trim")); else ok({ blob: out, plan: plan });
          });
        }
        var seeked = function () {
          video.removeEventListener("seeked", seeked);
          var p = video.play();
          if (p && p.then) p.then(function () { raf(paint); }, function () { stop(); });
          else raf(paint);
        };
        video.addEventListener("seeked", seeked);
        try { video.currentTime = plan.startMs / 1000; } catch (e) { cleanup(); bad(e); }
        setTimeout(function () { if (!stopped) stop(); }, plan.durationMs + 4000);
      }, function (e) { cleanup(); bad(e); });
    });
  }

  function bindTrimUi(getBlob, onExported) {
    var bar = $("clipTrimBar"), h0 = $("clipTrimH0"), h1 = $("clipTrimH1"), preview = $("clipTrimVid");
    var state = { durationMs: 0, startMs: 0, endMs: 0, drag: "", video: null, url: "" };
    function dropVideo() {
      if (state.video) { try { state.video.pause(); } catch (e) {} try { if (state.video.parentNode) state.video.parentNode.removeChild(state.video); } catch (e) {} state.video = null; }
      if (state.url) { try { root.URL.revokeObjectURL(state.url); } catch (e) {} state.url = ""; }
    }
    function seekPreview(ms) {
      var vid = state.video; if (!vid) return;
      var draw = function () { paintPreview(preview, vid); };
      var onSeek = function () { vid.removeEventListener("seeked", onSeek); draw(); };
      vid.addEventListener("seeked", onSeek);
      try { vid.currentTime = Math.max(0, (+ms || 0) / 1000); } catch (e) { draw(); }
    }
    function paint() {
      var plan = exportPlan(state.startMs, state.endMs, state.durationMs);
      state.startMs = plan.startMs; state.endMs = plan.endMs;
      var a = $("clipTrimStart"), b = $("clipTrimEnd"), d = $("clipTrimDur");
      if (a) a.textContent = plan.startLabel;
      if (b) b.textContent = plan.endLabel;
      if (d) d.textContent = plan.clipLabel;
      if (bar && state.durationMs > 0) {
        var sel = $("clipTrimSel");
        var l = (plan.startMs / state.durationMs) * 100, r = (plan.endMs / state.durationMs) * 100;
        if (sel) { sel.style.left = l + "%"; sel.style.width = Math.max(0, r - l) + "%"; }
        if (h0) h0.style.left = l + "%";
        if (h1) h1.style.left = r + "%";
      }
      if (h0) { h0.setAttribute("aria-valuemin", "0"); h0.setAttribute("aria-valuemax", String(Math.round(state.durationMs / 1000))); h0.setAttribute("aria-valuenow", String(Math.round(plan.startMs / 1000))); h0.setAttribute("aria-valuetext", plan.startLabel); }
      if (h1) { h1.setAttribute("aria-valuemin", "0"); h1.setAttribute("aria-valuemax", String(Math.round(state.durationMs / 1000))); h1.setAttribute("aria-valuenow", String(Math.round(plan.endMs / 1000))); h1.setAttribute("aria-valuetext", plan.endLabel); }
    }
    function setFromPointer(which, clientX) {
      if (!bar || !(state.durationMs > 0)) return;
      var next = trimFromPointer(clientX, bar.getBoundingClientRect(), state.durationMs, which, state);
      state.startMs = next.startMs; state.endMs = next.endMs; paint();
      seekPreview(which === "end" ? state.endMs : state.startMs);
    }
    function onMove(e) {
      if (!state.drag) return;
      var x = e.touches && e.touches[0] ? e.touches[0].clientX : e.clientX;
      setFromPointer(state.drag, x);
      if (e.cancelable) e.preventDefault();
    }
    function onUp() { state.drag = ""; }
    function arm(which, el) {
      if (!el) return;
      el.addEventListener("pointerdown", function (e) { state.drag = which; try { el.setPointerCapture(e.pointerId); } catch (x) {} setFromPointer(which, e.clientX); });
      el.addEventListener("pointermove", onMove);
      el.addEventListener("pointerup", onUp);
      el.addEventListener("pointercancel", onUp);
    }
    arm("start", h0); arm("end", h1);
    if (bar) bar.addEventListener("pointerdown", function (e) {
      if (e.target === h0 || e.target === h1) return;
      var rect = bar.getBoundingClientRect();
      var t = trimFromRatio((e.clientX - rect.left) / (rect.width || 1), state.durationMs);
      var which = Math.abs(t - state.startMs) <= Math.abs(t - state.endMs) ? "start" : "end";
      state.drag = which; setFromPointer(which, e.clientX);
    });
    doc.addEventListener("pointermove", onMove);
    doc.addEventListener("pointerup", onUp);
    var exp = $("clipTrimExport");
    if (exp) exp.addEventListener("click", function () {
      var blob = getBlob && getBlob(); if (!blob) return;
      exp.disabled = true; note("clipNote", "Exporting trim\u2026");
      exportTrimmedClip(blob, state.startMs, state.endMs).then(function (r) {
        exp.disabled = false;
        if (onExported) onExported(r);
      }, function () { exp.disabled = false; note("clipNote", "Couldn't export that trim. Try again."); });
    });
    return {
      show: function (blob) {
        var box = $("clipTrim"); if (box) box.hidden = !blob;
        dropVideo();
        if (!blob) return Promise.resolve(0);
        var hold = makeDetachedVideo(blob); state.video = hold.video; state.url = hold.url;
        return mediaDurationMs(state.video).then(function (dur) {
          state.durationMs = dur; state.startMs = 0; state.endMs = dur; paint(); seekPreview(0); return dur;
        });
      },
      hide: function () { var box = $("clipTrim"); if (box) box.hidden = true; state.durationMs = 0; dropVideo(); },
      state: state, paint: paint
    };
  }

  api.createLiveClipper = createLiveClipper;
  api.exportTrimmedClip = exportTrimmedClip;
  api.bindTrimUi = bindTrimUi;
  api.mediaDurationMs = mediaDurationMs;
  api.SHARE_TEXT = SHARE_TEXT;
})(typeof window !== "undefined" ? window : (typeof global !== "undefined" ? global : this));
