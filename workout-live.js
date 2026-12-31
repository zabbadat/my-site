/* Opt-in Go live for the solo workout cameras (push-ups / TUT sets, plank, Sitkari breathing).
 * Privacy: viewers receive ONLY the Brand Profile Picture face-cover canvas (plus the HUD burned onto a
 * second in-DOM canvas). Raw camera video is never captured, never sent, and never used as a fallback.
 * Reliability: the pose / rep / hold loops stay independent. A stream drop, reconnect, share failure, or
 * teardown error never stops the camera, never drops counting, and never uncovers the face.
 * Transport reuses prove-stream.js helpers (genCode, watchLink, firestoreSig / localSig) and zabba-live.js
 * WebRTC caster, watched at /prove.html?watch=<CODE>.
 * Browser: window.ZabWorkoutLive. Node: require("./workout-live.js").
 */
(function (root) {
  "use strict";
  var isNode = typeof module !== "undefined" && module.exports && typeof require === "function";
  var PS = isNode ? require("./prove-stream.js") : (root && root.ZabProve) || null;
  function prove() { return PS || (root && root.ZabProve) || (isNode ? require("./prove-stream.js") : null); }

  var CAMS = {
    camWrap: { vid: "camVid", kind: "tuts", label: "TUTS / push-ups", feature: "pushups" },
    plankWrap: { vid: "plankVid", kind: "plank", label: "Plank", feature: "plank" },
    coolingWrap: { vid: "coolingVid", kind: "breath", label: "Breathing", feature: "sitkari" },
    zmCamWrap: { vid: "zmCamVid", kind: "zashers", label: "Zashers", feature: "washers" },
    zmLiveSlot: { vid: "zlSelf", kind: "zashers", label: "Zashers", feature: "washers" },
    sqWrap: { vid: "sqVid", kind: "squats", label: "Gyatt Squats", feature: "squats" },
    glbCamWrap: { vid: "glbVid", kind: "limbo", label: "Limbo Battles", feature: "limbo battle" },
    m21Wrap: { vid: "m21Vid", kind: "mirror21", label: "Mirror-21", feature: "mirror-21" }
  };
  var FPS = 24, STOP_CAP_MS = 3000, SHIELD_WAIT_MS = 2200, RECONNECT_MS = [800, 1600, 3200, 5000];

  function camOf(id) { return CAMS[id] || null; }
  function hiveDirectoryAvailable(g) {
    try { var H = (g || root) && (g || root).ZabHiveLive; return !!(H && typeof H.publish === "function"); } catch (e) { return false; }
  }
  function watchLink(code, origin) {
    var P = prove();
    if (P && P.watchLink) return P.watchLink(code, origin);
    return (origin || "https://www.zabbadat.com") + "/prove.html?watch=" + code;
  }
  function genCode(rand) {
    var P = prove();
    if (P && P.genCode) return P.genCode(rand);
    var A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", s = "", r = rand || Math.random;
    for (var i = 0; i < 5; i++) s += A[Math.floor(r() * A.length) % A.length];
    return s;
  }

  // Covered outbound source. PFP shield canvas only. Missing shield -> null (never raw).
  function coveredCanvas(vidId, g) {
    g = g || root;
    try {
      var Pfp = g && g.ZabPfp;
      if (!Pfp || !Pfp.isOn || !Pfp.isOn()) return null;
      if (Pfp.shieldCanvas) return Pfp.shieldCanvas(vidId) || null;
    } catch (e) {}
    return null;
  }
  function captureCovered(cv, fps) {
    if (!cv || typeof cv.captureStream !== "function") return null;
    try { return cv.captureStream(fps == null ? FPS : fps); } catch (e) { return null; }
  }
  function streamHasVideo(st) {
    try { return !!(st && st.getVideoTracks && st.getVideoTracks().some(function (t) { return t && t.readyState !== "ended"; })); } catch (e) { return false; }
  }

  // Share / copy: Web Share when present, else clipboard, else a selectable manual fallback. Never throws.
  async function shareOrCopy(link, env) {
    env = env || {};
    var nav = env.navigator || (root && root.navigator) || null;
    var clip = env.clipboard || (nav && nav.clipboard) || null;
    var doc = env.document || (root && root.document) || null;
    link = String(link || "");
    if (!link) return { ok: false, via: "none" };
    if (nav && typeof nav.share === "function") {
      try {
        var payload = { title: "Zabbadat live", text: "Watch my face-covered live stream on Zabbadat", url: link };
        if (!nav.canShare || nav.canShare(payload)) {
          await nav.share(payload);
          return { ok: true, via: "share" };
        }
      } catch (e) {
        if (e && (e.name === "AbortError" || /cancel/i.test(e.message || ""))) return { ok: false, via: "cancel" };
      }
    }
    if (clip && typeof clip.writeText === "function") {
      try { await clip.writeText(link); return { ok: true, via: "clipboard" }; } catch (e2) {}
    }
    if (doc && doc.createElement) {
      try {
        var ta = doc.createElement("textarea");
        ta.value = link; ta.setAttribute("readonly", "");
        ta.style.position = "fixed"; ta.style.left = "-9999px";
        (doc.body || doc.documentElement).appendChild(ta);
        ta.select(); ta.setSelectionRange && ta.setSelectionRange(0, link.length);
        var copied = false;
        try { copied = !!(doc.execCommand && doc.execCommand("copy")); } catch (e3) {}
        try { ta.parentNode && ta.parentNode.removeChild(ta); } catch (e4) {}
        if (copied) return { ok: true, via: "exec" };
      } catch (e5) {}
    }
    return { ok: false, via: "manual", link: link };
  }

  function capped(p, ms, timers) {
    timers = timers || {};
    var setT = timers.setTimeout || setTimeout, clearT = timers.clearTimeout || clearTimeout;
    return new Promise(function (ok) {
      var done = false, fin = function () { if (!done) { done = true; clearT(t); ok(); } };
      var t = setT(fin, ms);
      Promise.resolve(p).then(fin, fin);
    });
  }

  function hudCells(wrap, doc) {
    var out = [];
    try {
      if (!wrap || !wrap.querySelectorAll) return out;
      wrap.querySelectorAll(".arcade-cell").forEach(function (cell) {
        if (cell.hidden) return;
        var l = cell.querySelector(".arcade-lbl"), lab = l ? String(l.textContent || "").trim() : "";
        if (/step/i.test(lab)) return;
        var n = cell.querySelector(".arcade-num");
        if (n && !n.hidden && String(n.textContent || "").trim()) out.push([String(n.textContent).trim(), lab]);
      });
    } catch (e) {}
    return out.slice(0, 3);
  }

  // Session: one camera wrap. Inject signaling, caster, capture, timers for tests.
  function createSession(opts) {
    opts = opts || {};
    var g = opts.root || root;
    var timers = {
      setTimeout: opts.setTimeout || (g && g.setTimeout ? g.setTimeout.bind(g) : setTimeout),
      clearTimeout: opts.clearTimeout || (g && g.clearTimeout ? g.clearTimeout.bind(g) : clearTimeout),
      setInterval: opts.setInterval || (g && g.setInterval ? g.setInterval.bind(g) : setInterval),
      clearInterval: opts.clearInterval || (g && g.clearInterval ? g.clearInterval.bind(g) : clearInterval)
    };
    var now = opts.now || function () { return Date.now(); };
    var wrapId = opts.wrapId || "camWrap";
    var cam = camOf(wrapId) || CAMS.camWrap;
    var S = {
      gen: 0, want: false, live: false, busy: false, reconnecting: false, retries: 0,
      code: "", viewers: 0, status: "", caster: null, stream: null, listed: false,
      wrapId: wrapId, vidId: cam.vid
    };
    function emit() { try { opts.onChange && opts.onChange(snapshot()); } catch (e) {} }
    function setStatus(t) { S.status = t || ""; emit(); }
    function snapshot() {
      return { wrapId: S.wrapId, live: S.live, want: S.want, busy: S.busy, reconnecting: S.reconnecting,
        code: S.code, viewers: S.viewers, status: S.status, listed: S.listed, retries: S.retries };
    }
    function signedIn() {
      try { if (typeof opts.isSignedIn === "function") return !!opts.isSignedIn(); } catch (e) {}
      try { return !!(opts.user && opts.user.uid); } catch (e2) { return false; }
    }
    function userUid() {
      try { if (opts.user && opts.user.uid) return opts.user.uid; } catch (e) {}
      return "";
    }
    function signaling() {
      if (opts.sig) return opts.sig;
      var P = prove();
      if (opts.local && P && P.localSig) return P.localSig("zab-proof-local");
      if (opts.F && P && P.firestoreSig) return P.firestoreSig(opts.F);
      return null;
    }
    function makeCaster(sig) {
      if (typeof opts.caster === "function") return opts.caster(sig, { onViewers: onViewers, onDrop: onDrop });
      var ZL = (g && g.ZabbaLive) || opts.ZabbaLive;
      if (!ZL || !ZL.caster) return null;
      return ZL.caster(sig, { onViewers: onViewers, onError: function () { onDrop("caster"); } });
    }
    function onViewers(n) { S.viewers = n | 0; emit(); }
    function onDrop(why) {
      if (!S.want) return;
      S.live = false; S.reconnecting = true;
      setStatus("Stream dropped. Reconnecting… workout camera stays on.");
      scheduleReconnect();
    }
    function wrapSig(sig) {
      if (!sig || sig.__wlWrapped) return sig;
      var inner = sig.setCaster;
      sig.setCaster = function () {
        var args = arguments;
        return Promise.resolve().then(function () { return inner.apply(sig, args); }).catch(function (e) {
          if (S.want) onDrop("signal");
          throw e;
        });
      };
      sig.__wlWrapped = true;
      return sig;
    }
    async function waitShield() {
      if (typeof opts.getCovered === "function") return opts.getCovered(cam.vid);
      var t0 = now(), cv = coveredCanvas(cam.vid, g);
      while (!cv && now() - t0 < (opts.shieldWaitMs == null ? SHIELD_WAIT_MS : opts.shieldWaitMs)) {
        await new Promise(function (r) { timers.setTimeout(r, 80); });
        cv = coveredCanvas(cam.vid, g);
      }
      return cv;
    }
    async function buildStream() {
      if (typeof opts.capture === "function") return opts.capture(cam.vid);
      var cv = await waitShield();
      if (!cv) return null;
      var painted = typeof opts.paintHud === "function" ? opts.paintHud(cv, wrapId) : cv;
      return captureCovered(painted || cv, FPS);
    }
    function stopTracks(st) {
      try { st && st.getTracks && st.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); } catch (e2) {}
    }
    async function publishHive(on) {
      if (!hiveDirectoryAvailable(g) || !S.code) return;
      try {
        var H = g.ZabHiveLive;
        if (on && S.listed && H.publish) await H.publish({ code: S.code, kind: cam.kind, uid: userUid(), label: cam.label, pic: undefined });
        if (!on && H.unpublish) await H.unpublish({ code: S.code });
      } catch (e) {}
    }
    async function startCaster(gen) {
      var sig = wrapSig(signaling());
      var ZLcaster = makeCaster(sig);
      if (!sig || !ZLcaster) throw new Error("Live signaling is not ready.");
      var uid = userUid() || "local";
      if (!S.code) {
        var code = genCode(opts.rand), tries = 0;
        while (tries < 4) {
          try {
            await sig.setRoot(code, { uid: uid, action: "any", cover: opts.coverKind || "logo", expireAt: now() + 12 * 3600000 });
            S.code = code; break;
          } catch (e) {
            tries++; if (tries >= 4) throw e;
            code = genCode(opts.rand);
          }
        }
      }
      if (gen !== S.gen) return;
      var st = await buildStream();
      if (gen !== S.gen) { stopTracks(st); return; }
      if (!streamHasVideo(st)) throw new Error("Face-cover canvas is not ready. Keep profile protection on.");
      S.stream = st;
      S.caster = ZLcaster;
      await ZLcaster.start({ code: S.code, seat: 0, uid: uid, stream: st, facing: "user", muted: true });
      try { if (ZLcaster.setMaxBitrate && g.ZabStreamCam) ZLcaster.setMaxBitrate(g.ZabStreamCam.liveBitrate(g.ZabStreamCam.storedQuality())); } catch (eBr) {}
      if (gen !== S.gen) { try { await ZLcaster.stop(); } catch (e) {} return; }
      S.live = true; S.reconnecting = false; S.retries = 0;
      await publishHive(true);
      setStatus(S.listed
        ? "You're live. You're listed on the Hive live wall. Uncheck to stay link-only."
        : "You're live. Anyone with the link can watch. Your face stays covered.");
    }
    var reconT = 0;
    function scheduleReconnect() {
      if (!S.want) return;
      timers.clearTimeout(reconT);
      var wait = RECONNECT_MS[Math.min(S.retries, RECONNECT_MS.length - 1)];
      S.retries += 1;
      reconT = timers.setTimeout(function () { reconnect(); }, wait);
    }
    async function reconnect() {
      if (!S.want) return;
      var gen = S.gen;
      S.busy = true; S.reconnecting = true;
      setStatus("Stream dropped. Reconnecting… workout camera stays on.");
      try {
        var old = S.caster; S.caster = null;
        if (old) await capped((async function () { return old.stop(); })(), STOP_CAP_MS, timers);
        stopTracks(S.stream); S.stream = null;
        if (gen !== S.gen || !S.want) return;
        await startCaster(gen);
      } catch (e) {
        if (gen === S.gen && S.want) {
          S.live = false; S.reconnecting = true;
          setStatus("Still reconnecting… workout camera stays on.");
          scheduleReconnect();
        }
      } finally {
        if (gen === S.gen) S.busy = false;
        emit();
      }
    }
    async function goLive() {
      if (S.busy || S.want) return snapshot();
      if (!signedIn() && !opts.allowLocal) {
        try { opts.requireSignIn && opts.requireSignIn(cam.feature); } catch (e) {}
        setStatus("Sign in to go live.");
        return snapshot();
      }
      S.busy = true; S.want = true; var gen = ++S.gen;
      setStatus("Going live…");
      try {
        await startCaster(gen);
        if (gen !== S.gen) return snapshot();
        if (!S.live) throw new Error(S.status || "Couldn't go live.");
      } catch (e) {
        if (gen === S.gen) {
          S.want = false; S.live = false; S.reconnecting = false;
          stopTracks(S.stream); S.stream = null; S.caster = null;
          setStatus((e && e.message) || "Couldn't go live. Workout camera stays on.");
        }
      } finally {
        if (gen === S.gen) S.busy = false;
        emit();
      }
      return snapshot();
    }
    async function stop() {
      S.want = false; S.live = false; S.reconnecting = false; S.busy = false;
      var gen = ++S.gen;
      timers.clearTimeout(reconT); reconT = 0;
      var c = S.caster; S.caster = null;
      var st = S.stream; S.stream = null;
      // Unpublish from the Hive wall (and stop its heartbeat) BEFORE the code is cleared: publishHive needs S.code.
      setStatus("");
      try { await publishHive(false); } catch (e) {}
      S.code = ""; S.viewers = 0;
      if (c) await capped((async function () { try { return await c.stop(); } catch (e) {} })(), STOP_CAP_MS, timers);
      stopTracks(st);
      if (gen === S.gen) { S.listed = false; emit(); }
      return snapshot();
    }
    function setListed(on) {
      S.listed = !!on;
      if (S.live) {
        publishHive(S.listed);
        S.status = S.listed
          ? "You're listed on the Hive live wall. Uncheck to stay link-only."
          : "You're live. Anyone with the link can watch. Your face stays covered.";
      }
      emit();
    }
    function setUser(u) { opts.user = u && u.uid ? u : null; if (!opts.user && S.want) stop(); }
    function setFirestore(fs) { opts.F = fs || null; }
    function notifyDrop(why) { onDrop(why || "manual"); }
    return {
      goLive: goLive, stop: stop, reconnect: reconnect, notifyDrop: notifyDrop, setListed: setListed, setUser: setUser,
      setFirestore: setFirestore, snapshot: snapshot, state: S, cam: cam
    };
  }

  var api = {
    CAMS: CAMS, FPS: FPS, camOf: camOf, hiveDirectoryAvailable: hiveDirectoryAvailable, watchLink: watchLink, genCode: genCode,
    coveredCanvas: coveredCanvas, captureCovered: captureCovered, streamHasVideo: streamHasVideo, shareOrCopy: shareOrCopy,
    hudCells: hudCells, createSession: createSession, capped: capped
  };
  if (isNode) module.exports = api;

  // ===================================== browser =====================================
  var doc = root && root.document;
  if (!doc) return;
  root.ZabWorkoutLive = api;

  var user = null, F = null, sessions = {}, docks = {}, paint = {}, onlineBound = false;

  function $(id) { return doc.getElementById(id); }
  function origin() {
    try { if (root.location && /^https?:/.test(root.location.protocol)) return root.location.origin; } catch (e) {}
    return "https://www.zabbadat.com";
  }
  function wantLocal() {
    try {
      var host = root.location && root.location.hostname;
      return /[?&]sig=local\b/.test((root.location && root.location.search) || "") && /^(localhost|127\.0\.0\.1)$/.test(host || "");
    } catch (e) { return false; }
  }
  function coverKind() {
    try {
      var P = prove(), src = root.ZabPfp && root.ZabPfp.pictureSrc ? root.ZabPfp.pictureSrc() : "";
      if (P && P.coverChoice) return P.coverChoice(user, src).kind;
    } catch (e) {}
    return "logo";
  }
  function requireGate(feature) {
    try {
      if (typeof root.requireSignIn === "function") return root.requireSignIn(feature || "go live", null, { camera: true });
    } catch (e) {}
    try {
      var SG = root.SignInGate;
      if (SG && SG.createSignInGate) {
        var g = SG.createSignInGate({ document: doc, storage: null, isSignedIn: function () { return !!(user && user.uid); },
          onSignIn: function () { try { root.location.href = "/#play"; } catch (e2) {} } });
        return g.requireSignIn(feature || "go live", null, { camera: true });
      }
    } catch (e3) {}
    return !!(user && user.uid);
  }

  function ensureOut(wrapId) {
    var wrap = $(wrapId); if (!wrap) return null;
    var id = "wlOut-" + wrapId, cv = $(id);
    if (!cv) {
      cv = doc.createElement("canvas"); cv.id = id; cv.className = "wl-out"; cv.setAttribute("aria-hidden", "true");
      cv.width = 640; cv.height = 480; wrap.appendChild(cv);
    }
    return cv;
  }
  function paintLoop(wrapId) {
    if (paint[wrapId] && paint[wrapId].on) return paint[wrapId].cv;
    var cam = camOf(wrapId), cv = ensureOut(wrapId); if (!cam || !cv) return null;
    var state = paint[wrapId] = { on: true, cv: cv, raf: 0 };
    var raf = root.requestAnimationFrame ? root.requestAnimationFrame.bind(root) : function (f) { return timersFallback(f); };
    function timersFallback(f) { return root.setTimeout(f, 42); }
    function tick() {
      if (!state.on) return;
      try {
        var shield = coveredCanvas(cam.vid, root);
        var wrap = $(wrapId);
        var w = (shield && shield.width) || 640, h = (shield && shield.height) || 480;
        if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
        var x = cv.getContext("2d");
        if (x) {
          x.setTransform(1, 0, 0, 1, 0, 0);
          x.fillStyle = "#080612"; x.fillRect(0, 0, w, h);
          if (shield && shield.width && shield.height) {
            try { x.drawImage(shield, 0, 0, w, h); } catch (e) {}
          } else if (root.ZabPfp && root.ZabPfp.drawLogo) {
            try { root.ZabPfp.drawLogo(x, { x: w / 2, y: h * 0.38, r: Math.max(24, Math.min(w, h) * 0.22) }); } catch (e2) {}
          }
          var cells = hudCells(wrap, doc), hh = Math.max(28, Math.round(h * 0.12));
          if (cells.length) {
            x.fillStyle = "rgba(4,6,16,.82)"; x.fillRect(0, 0, w, hh);
            var cw = w / cells.length;
            cells.forEach(function (c, i) {
              x.textAlign = "center"; x.fillStyle = "#7dff7a"; x.font = "700 " + Math.round(hh * 0.42) + "px 'Press Start 2P', monospace";
              x.textBaseline = "alphabetic"; x.fillText(c[0], cw * (i + 0.5), hh * 0.56);
              x.fillStyle = "#ffd84a"; x.font = "700 " + Math.round(hh * 0.18) + "px 'Press Start 2P', monospace";
              x.fillText(String(c[1] || "").toUpperCase(), cw * (i + 0.5), hh * 0.86);
            });
          }
          var live = sessions[wrapId] && sessions[wrapId].snapshot();
          if (live && (live.live || live.reconnecting)) {
            x.fillStyle = live.reconnecting ? "#ffd84a" : "#ff3b30";
            x.fillRect(8, h - 28, 10, 10);
            x.fillStyle = "#fff"; x.font = "700 12px monospace"; x.textAlign = "left"; x.textBaseline = "middle";
            x.fillText(live.reconnecting ? "RECONNECT" : "LIVE", 24, h - 23);
          }
        }
      } catch (e3) {}
      state.raf = raf(tick);
    }
    tick();
    return cv;
  }
  function stopPaint(wrapId) {
    var state = paint[wrapId]; if (!state) return;
    state.on = false;
    try { if (state.raf && root.cancelAnimationFrame) root.cancelAnimationFrame(state.raf); } catch (e) {}
    paint[wrapId] = null;
  }

  function sessionFor(wrapId) {
    if (sessions[wrapId]) return sessions[wrapId];
    var cam = camOf(wrapId);
    var sess = createSession({
      root: root, wrapId: wrapId, user: user, F: F, local: wantLocal(), allowLocal: wantLocal(),
      coverKind: coverKind(),
      isSignedIn: function () { return !!(user && user.uid) || wantLocal(); },
      requireSignIn: function (f) { requireGate(f); },
      getCovered: function (vid) { return coveredCanvas(vid, root); },
      paintHud: function () { return paintLoop(wrapId); },
      capture: async function () {
        if (!(root.ZabPfp && root.ZabPfp.isOn && root.ZabPfp.isOn())) return null;
        var t0 = Date.now();
        while (!coveredCanvas(cam.vid, root) && Date.now() - t0 < SHIELD_WAIT_MS) {
          await new Promise(function (r) { root.setTimeout(r, 80); });
        }
        if (!coveredCanvas(cam.vid, root)) return null;
        var cv = paintLoop(wrapId);
        return captureCovered(cv, FPS);
      },
      onChange: function () { paintDock(wrapId); }
    });
    sessions[wrapId] = sess;
    try {
      var dock = dockOf(wrapId);
      var hiveOn = dock && dock.querySelector("[data-wl-hive-on]");
      if (hiveOn) sess.setListed(!!hiveOn.checked);
    } catch (e) {}
    return sess;
  }

  function dockOf(wrapId) { return docks[wrapId] || (docks[wrapId] = doc.querySelector('[data-wl="' + wrapId + '"]')); }
  function camBarHost(wrapId) {
    try { return doc.querySelector('[data-wl-cam-host="' + wrapId + '"]'); } catch (e) { return null; }
  }
  function camBarShown(wrapId) {
    if (wrapId === "zmCamWrap") {
      var box = $("zmCamBox");
      return !!(box && !box.hidden);
    }
    if (wrapId === "zmLiveSlot") {
      var slot = $("zmLiveSlot");
      return !!(slot && !slot.hidden);
    }
    return wrapOpen(wrapId);
  }
  function placeCamBar(bar, dock, wrapId) {
    var host = camBarHost(wrapId);
    if (host) {
      if (bar.parentNode !== host) host.appendChild(bar);
      return;
    }
    var wrap = $(wrapId);
    if (wrap && wrap.parentNode) {
      if (bar.parentNode !== wrap.parentNode || bar.previousSibling !== wrap) wrap.parentNode.insertBefore(bar, wrap.nextSibling);
      return;
    }
    if (dock && dock.parentNode && bar.parentNode !== dock.parentNode) dock.parentNode.insertBefore(bar, dock);
  }
  function wrapIsFs(wrap) {
    if (!wrap) return false;
    try {
      if (wrap.classList && wrap.classList.contains("cam-fs")) return true;
      var fs = doc.fullscreenElement || doc.webkitFullscreenElement;
      return fs === wrap;
    } catch (e) { return false; }
  }
  function setPickerVar(wrap, name, value) {
    try { if (wrap && wrap.style) wrap.style.setProperty(name, value); } catch (e) {}
    try { if (doc.documentElement && doc.documentElement.style) doc.documentElement.style.setProperty(name, value); } catch (e2) {}
  }
  function clearPickerVar(wrap, name) {
    try { if (wrap && wrap.style) wrap.style.removeProperty(name); } catch (e) {}
    try { if (doc.documentElement && doc.documentElement.style) doc.documentElement.style.removeProperty(name); } catch (e2) {}
  }
  function hostHeight(host) {
    try { return Math.ceil((host.getBoundingClientRect && host.getBoundingClientRect().height) || host.offsetHeight || 0); } catch (e) { return 0; }
  }
  function syncFsPickerClearance(wrapId) {
    var wrap = $(wrapId), host = camBarHost(wrapId);
    if (!wrap || !wrap.style) return;
    if (!host || host.hidden) {
      clearPickerVar(wrap, "--wl-fs-picker");
      clearPickerVar(wrap, "--wl-cam-picker");
      clearPickerVar(wrap, "--wl-plank-status-lift");
      clearPickerVar(wrap, "--wl-plank-msg-lift");
      return;
    }
    var h = Math.max(0, hostHeight(host));
    setPickerVar(wrap, "--wl-cam-picker", h + "px");
    if (!wrapIsFs(wrap)) {
      clearPickerVar(wrap, "--wl-fs-picker");
      clearPickerVar(wrap, "--wl-plank-status-lift");
      clearPickerVar(wrap, "--wl-plank-msg-lift");
      return;
    }
    setPickerVar(wrap, "--wl-fs-picker", h + "px");
    if (wrapId === "plankWrap") layoutPlankFsMessages(wrap, h);
  }
  function layoutPlankFsMessages(wrap, pickerH) {
    var end = $("plankEndBtn"), go = wrap.querySelector("[data-wl-go]");
    var status = $("plankStatus"), msg = $("plankMsg");
    var rowH = 52;
    try {
      if (end && !end.hidden) rowH = Math.max(rowH, Math.ceil(end.getBoundingClientRect().height) || 0);
      if (go && !go.hidden) rowH = Math.max(rowH, Math.ceil(go.getBoundingClientRect().height) || 0);
    } catch (e) {}
    var statusH = 32, msgH = 36;
    try { if (status) statusH = Math.max(statusH, Math.ceil(status.getBoundingClientRect().height) || 0); } catch (e2) {}
    try { if (msg) msgH = Math.max(msgH, Math.ceil(msg.getBoundingClientRect().height) || 0); } catch (e3) {}
    var statusLift = 10 + rowH + 10;
    var msgLift = statusLift + statusH + 8;
    setPickerVar(wrap, "--wl-plank-status-lift", statusLift + "px");
    setPickerVar(wrap, "--wl-plank-msg-lift", msgLift + "px");
  }
  function paintCamDock(dock) {
    if (!dock || !root.ZabStreamCam) return;
    var C = root.ZabStreamCam;
    var wrapId = dock.getAttribute("data-wl");
    var bar = (camBarHost(wrapId) && camBarHost(wrapId).querySelector("[data-wl-cam]"))
      || doc.querySelector('[data-wl-cam="' + wrapId + '"]')
      || dock.querySelector("[data-wl-cam]");
    if (!bar) {
      bar = doc.createElement("div");
      bar.className = "wl-cam-flow";
      bar.setAttribute("data-wl-cam", wrapId || "1");
      bar.innerHTML = '<select data-wl-quality aria-label="Stream quality"><option value="standard">Standard 720p</option><option value="pro">Pro 1080p</option></select><select data-wl-cam-pick aria-label="Camera"></select><p class="small" data-wl-cam-ind></p><p class="small" data-wl-cam-hint></p>';
      var pick = bar.querySelector("[data-wl-cam-pick]"), qual = bar.querySelector("[data-wl-quality]");
      if (pick) pick.addEventListener("change", function () { C.saveDevice(pick.value, null, true); if (typeof root.zabRestartWorkoutCam === "function") root.zabRestartWorkoutCam(wrapId); });
      if (qual) qual.addEventListener("change", function () { C.saveQuality(qual.value); if (typeof root.zabRestartWorkoutCam === "function") root.zabRestartWorkoutCam(wrapId); });
    }
    placeCamBar(bar, dock, wrapId);
    bar.hidden = !camBarShown(wrapId);
    var hostEl = camBarHost(wrapId);
    if (hostEl) hostEl.hidden = !camBarShown(wrapId);
    syncFsPickerClearance(wrapId);
    var pickEl = bar.querySelector("[data-wl-cam-pick]"), qualEl = bar.querySelector("[data-wl-quality]"), ind = bar.querySelector("[data-wl-cam-ind]"), hint = bar.querySelector("[data-wl-cam-hint]");
    if (qualEl) qualEl.value = C.storedQuality();
    if (hint) hint.textContent = C.HINT;
    C.enumerate(root.navigator).then(function (list) {
      if (!pickEl) return;
      var pref = C.pickPreferred(list, C.storedDevice(), true, C.storedExplicit());
      if (C.fillPicker) C.fillPicker(pickEl, list, pref && pref.deviceId, doc);
      else {
        pickEl.innerHTML = "";
        list.forEach(function (d) { var o = doc.createElement("option"); o.value = d.deviceId; o.textContent = d.label; pickEl.appendChild(o); });
        if (pref) pickEl.value = pref.deviceId;
        pickEl.hidden = list.length < 2;
      }
      if (ind) ind.textContent = C.indicatorText({ quality: C.storedQuality(), coverOn: !(root.ZabPfp && root.ZabPfp.isOn) || root.ZabPfp.isOn() });
      syncFsPickerClearance(wrapId);
      if (typeof root.layoutSlowGuide === "function") root.layoutSlowGuide();
    }).catch(function () {});
  }
  function paintDock(wrapId) {
    var dock = dockOf(wrapId); if (!dock) return;
    var sess = sessions[wrapId], snap = sess ? sess.snapshot() : { live: false, want: false, reconnecting: false, code: "", viewers: 0, status: "" };
    var go = dock.querySelector("[data-wl-go]"), stop = dock.querySelector("[data-wl-stop]"), box = dock.querySelector("[data-wl-box]");
    var code = dock.querySelector("[data-wl-code]"), viewers = dock.querySelector("[data-wl-viewers]"), linkEl = dock.querySelector("[data-wl-link]");
    var status = dock.querySelector("[data-wl-status]"), hive = dock.querySelector("[data-wl-hive]");
    var on = !!(snap.want || snap.live || snap.reconnecting);
    if (go) { go.hidden = on; go.disabled = !!snap.busy; }
    if (stop) stop.hidden = !on;
    if (box) box.hidden = !on;
    if (code) code.textContent = snap.code || "-----";
    if (viewers) viewers.textContent = snap.viewers === 1 ? "1 viewer" : (snap.viewers || 0) + " viewers";
    if (linkEl) {
      var link = snap.code ? watchLink(snap.code, origin()) + (wantLocal() ? "&sig=local" : "") : "";
      linkEl.textContent = link; linkEl.setAttribute("data-href", link);
    }
    if (status) status.textContent = snap.status || "";
    paintCamDock(dock);
    if (hive) hive.hidden = !hiveDirectoryAvailable(root);
    dock.classList.toggle("is-live", !!snap.live);
    dock.classList.toggle("is-reconnect", !!snap.reconnecting);
  }

  async function onGo(wrapId) {
    var cam = camOf(wrapId); if (!cam) return;
    if (!(user && user.uid) && !wantLocal()) { requireGate(cam.feature); paintDock(wrapId); return; }
    if (!(root.ZabPfp && root.ZabPfp.isOn && root.ZabPfp.isOn())) {
      var sess0 = sessionFor(wrapId); sess0.state.status = "Turn on profile protection to go live. The stream never sends an uncovered face.";
      paintDock(wrapId); return;
    }
    if (wrapId === "zmLiveSlot" && typeof root.zlGoLive === "function") {
      try { await root.zlGoLive(); } catch (eLive) {}
    }
    paintLoop(wrapId);
    var sess = sessionFor(wrapId);
    sess.setUser(user);
    await sess.goLive();
    paintDock(wrapId);
  }
  async function onStop(wrapId) {
    var sess = sessions[wrapId];
    if (sess) await sess.stop();
    stopPaint(wrapId);
    paintDock(wrapId);
  }
  async function onShare(wrapId) {
    var sess = sessions[wrapId], snap = sess && sess.snapshot();
    if (!snap || !snap.code) return;
    var link = watchLink(snap.code, origin()) + (wantLocal() ? "&sig=local" : "");
    var r = await shareOrCopy(link, { navigator: root.navigator, document: doc });
    var dock = dockOf(wrapId), status = dock && dock.querySelector("[data-wl-status]");
    if (!status) return;
    if (r.via === "share") status.textContent = "Share sheet opened.";
    else if (r.via === "clipboard" || r.via === "exec") status.textContent = "Watch link copied.";
    else if (r.via === "cancel") status.textContent = snap.status || "";
    else status.textContent = "Copy this watch link: " + link;
  }

  function stopFor(wrapId) {
    try {
      var sess = sessions[wrapId];
      if (sess && (sess.snapshot().want || sess.snapshot().live || sess.snapshot().reconnecting)) {
        sess.stop(); // fire-and-forget: camera teardown never waits on the network
      }
      stopPaint(wrapId);
      paintDock(wrapId);
    } catch (e) {}
  }
  function stopAll() { Object.keys(CAMS).forEach(stopFor); }

  function wrapOpen(wrapId) {
    var w = $(wrapId); if (!w) return false;
    if (w.hidden) return false;
    try { if (w.getAttribute && w.getAttribute("hidden") != null) return false; } catch (e) {}
    return true;
  }
  function watchWraps() {
    Object.keys(CAMS).forEach(function (id) {
      var w = $(id); if (!w || w.__wlObs) return;
      w.__wlObs = true;
      try {
        var mo = new MutationObserver(function () { if (!wrapOpen(id)) stopFor(id); else paintDock(id); });
        mo.observe(w, { attributes: true, attributeFilter: ["hidden", "class"] });
      } catch (e) {}
    });
    [["zmCamBox", "zmCamWrap"], ["zmLiveSlot", "zmLiveSlot"]].forEach(function (pair) {
      var el = $(pair[0]); if (!el || el.__wlCamObs) return;
      el.__wlCamObs = true;
      try {
        var moBox = new MutationObserver(function () { paintDock(pair[1]); });
        moBox.observe(el, { attributes: true, attributeFilter: ["hidden", "class"] });
      } catch (eBox) {}
    });
  }

  function wireDock(dock) {
    var wrapId = dock.getAttribute("data-wl"); if (!camOf(wrapId)) return;
    docks[wrapId] = dock;
    var go = dock.querySelector("[data-wl-go]"), stop = dock.querySelector("[data-wl-stop]"), share = dock.querySelector("[data-wl-share]");
    var hiveOn = dock.querySelector("[data-wl-hive-on]");
    if (go) go.addEventListener("click", function () { onGo(wrapId); });
    if (stop) stop.addEventListener("click", function () { onStop(wrapId); });
    if (share) share.addEventListener("click", function () { onShare(wrapId); });
    if (hiveOn) hiveOn.addEventListener("change", function () { var s = sessionFor(wrapId); s.setListed(!!hiveOn.checked); });
    paintDock(wrapId);
  }

  function bindOnline() {
    if (onlineBound) return; onlineBound = true;
    try {
      root.addEventListener("offline", function () {
        Object.keys(sessions).forEach(function (id) { if (sessions[id].snapshot().want) sessions[id].notifyDrop("offline"); });
      });
      root.addEventListener("online", function () {
        Object.keys(sessions).forEach(function (id) { if (sessions[id].snapshot().want && !sessions[id].snapshot().live) sessions[id].reconnect(); });
      });
      root.addEventListener("pagehide", function () { stopAll(); });
    } catch (e) {}
  }

  function wire() {
    try { doc.querySelectorAll("[data-wl]").forEach(wireDock); } catch (e) {}
    watchWraps(); bindOnline();
  }

  api.setUser = function (u) {
    user = u && u.uid ? u : null;
    Object.keys(sessions).forEach(function (id) { sessions[id].setUser(user); });
    if (!user) stopAll();
  };
  api.setFirestore = function (fs) {
    F = fs;
    Object.keys(sessions).forEach(function (id) {
      try { if (sessions[id] && sessions[id].setFirestore) sessions[id].setFirestore(fs); } catch (e) {}
    });
  };
  api.stopFor = stopFor;
  api.stopAll = stopAll;
  api.sessionFor = sessionFor;
  api.paintDock = paintDock;

  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", wire); else wire();
})(typeof window !== "undefined" ? window : (typeof global !== "undefined" ? global : this));
