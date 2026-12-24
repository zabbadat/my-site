/* Prove non-AI: Proof of any action. The home "Prove it non-robot" section opens this: a full-screen
 * camera where the visitor does ANY real action (fishing, setting up a camera, cooking, building) with their face covered the whole
 * time by their Brand Profile Picture (or the Zabbadat logo). Any real action, one live stream: no action chips, no recording, no sharing.
 *
 * Privacy model (fail closed):
 * - The raw camera never leaves the device and is never shown. A detached <video> feeds a snapshot canvas; the pose model
 *   runs on THAT snapshot, and the output canvas draws that same snapshot plus the cover placed from its own keypoints.
 *   Only the output canvas (canvas.captureStream) is sent to viewers.
 * - No confident person, an untrusted face point, the tracker loading or failing, a stale frame, or a hidden tab:
 *   the WHOLE frame is replaced by an opaque card (cover picture + "Face hidden").
 * - Single person only: MoveNet Lightning tracks one body.
 *
 * Transport: zabba-live.js (WebRTC mesh, TURN via /.netlify/functions/turn-creds), seat "0" only.
 * Signaling: Firestore proofLive/{code} (+ casters/0, peers/{pid}); rules are in firestore.rules (proofLive block).
 * ?sig=local on localhost uses a BroadcastChannel adapter instead (two tabs of one browser) so nothing leaves the machine.
 * Broadcast mode (Go live): Built-in (Zabbadat watch link, peer to peer) or YouTube (via relay). Both modes send only the covered #proofOut canvas.
 * Relay: WHIP through the youtube-whip Netlify function (lane=prove) to the relay's own MediaMTX path /prove
 * (own credentials, own env; never the washers path). The relay forwards to YouTube only if a key file exists on the droplet (off by default).
 * YouTube mode: unreachable relay at start falls back at once to Built-in; a mid-stream drop reconnects with bounded backoff, then falls back.
 * The camera and the face cover keep running through reconnect and fallback. The YouTube stream credential is never entered, logged, or stored here.
 * Going live happens only when the visitor is signed in and taps Go live (or has gone live before and consent is remembered): opening the camera sends nothing anywhere.
 * Browser: window.ZabProve. Node: require("./prove-stream.js").
 */
(function (root) {
  "use strict";
  var isNode = typeof module !== "undefined" && module.exports && typeof require === "function";
  var PF = isNode ? require("./pfp.js") : (root && root.ZabPfp);
  var SC = isNode ? require("./stream-cam.js") : (root && root.ZabStreamCam);
  function lib() { return PF || (root && root.ZabPfp) || null; }
  function cams() { return SC || (root && root.ZabStreamCam) || null; }
  var P = { pad: 1.15, faceScore: 0.15, faceK: 0.95, lockFrames: 2, shrinkK: 0.04, staleMs: 700, fps: 24, maxW: 1280, logo: "/zd-square.png", fitScore: 0.3, headFromFace: 1.30, headMargin: 1.15, safetyPad: 1.10 };
  var CODE_LEN = 5, ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  var ACTIONS = [{ id: "any", label: "Any real action" }];
  var COVERS = ["bpp", "logo"]; // Brand Profile Picture pick, else the built-in Zabbadat logo (never the Google/X photo)
  var FACE = /^(nose|left_eye|right_eye|left_ear|right_ear)$/;
  function actionLabel() { return "Any real action"; }
  function wallLabel() {
    var a = actionLabel();
    if (typeof a === "string") {
      a = a.replace(/[<>]/g, "").trim();
      if (a && a !== "Any real action" && a.length <= 40) return a.slice(0, 40);
    }
    return "Proof";
  }
  function wallKind() { return "prove"; }
  function genCode(rand) { var s = "", r = rand || Math.random; for (var i = 0; i < CODE_LEN; i++) s += ALPHABET[Math.floor(r() * ALPHABET.length) % ALPHABET.length]; return s; }
  function isValidCode(s) { if (typeof s !== "string" || s.length !== CODE_LEN) return false; for (var i = 0; i < s.length; i++) if (ALPHABET.indexOf(s[i]) < 0) return false; return true; }
  function watchCodeFromUrl(search) { var m = /[?&]watch=([A-Za-z0-9]+)/.exec(search || ""); var c = m ? m[1].toUpperCase() : ""; return isValidCode(c) ? c : ""; }
  function watchLink(code, origin) { return (origin || "https://www.zabbadat.com") + "/prove.html?watch=" + code; }

  // Cover circle (video px, unmirrored) for one pose, or null = blanket the frame.
  function coverFor(kps, w, h) {
    var L = lib(); if (!L || !L.coverFromPose || !kps || !kps.length) return null;
    var c = null; try { c = L.coverFromPose(kps, w, h); } catch (e) { c = null; }
    if (!c || !(c.r > 0) || !isFinite(c.x) || !isFinite(c.y)) return null;
    var r = c.r * P.pad, x0 = c.x, y0 = c.y;
    var face = []; for (var i = 0; i < kps.length; i++) { var k = kps[i]; if (k && FACE.test(k.name || "") && isFinite(k.x) && isFinite(k.y) && (k.score == null || k.score >= P.faceScore)) face.push(k); }
    if (face.length) {
      var by = {}; face.forEach(function (k) { by[k.name] = k; });
      var d = function (a, b) { return Math.hypot(a.x - b.x, a.y - b.y); };
      var headW = 0;
      if (by.left_ear && by.right_ear) headW = d(by.left_ear, by.right_ear);
      if (by.left_eye && by.right_eye) headW = Math.max(headW, d(by.left_eye, by.right_eye) * 2.6);
      var cx = 0, cy = 0; face.forEach(function (k) { cx += k.x; cy += k.y; }); cx /= face.length; cy /= face.length;
      var spread = 0; face.forEach(function (k) { spread = Math.max(spread, d(k, { x: cx, y: cy })); });
      headW = Math.max(headW, spread * 2.4, 0.06 * Math.min(w, h));
      // a face disc of radius faceK x head width around the face centre (forehead, chin, hair) must sit inside the cover
      r = Math.max(r, d({ x: cx, y: cy }, c) + headW * P.faceK);
      face.forEach(function (k) { r = Math.max(r, d(k, c) + headW * 0.5); });
    }
    // Confident eyes: the drawn disc is the head, not the shoulder-width circle from pfp.js.
    // Head extent = face-landmark radius x headFromFace (1.30). That factor reaches the skull above the ears
    // and the chin below the nose, which the eye/nose/ear box does not include. The cover is headMargin (1.15) times that head.
    var fit = faceFit(kps, w, h);
    if (fit) return padCover({ x: fit.x, y: fit.y, r: fit.r, src: c.src || "head" });
    // Dec 21 (owner): when an eye drops under the confident score the old path fell back to the pfp.js
    // shoulder-width circle (portrait selfie radius ~540-650 px, most of the frame) and stayed big while the
    // eyes flickered. If the face is still located (a confident nose, or one confident eye), size the disc to
    // the head from the face points instead, never smaller than what covers every confident face point.
    var loose = faceFitLoose(kps, w, h);
    if (loose) {
      var lr = loose.r;
      // every confident face point stays inside, except an ear the loose fit judged to be off the head
      face.forEach(function (k) { if (/ear$/.test(k.name || "") && !loose.kept[k.name]) return; if (d0(k, loose) + loose.unit * 0.25 > lr) lr = d0(k, loose) + loose.unit * 0.25; });
      lr = Math.max(lr, loose.r); // never shrink below the head-sized cover the loose fit needs
      if (r > 0 && r >= loose.r) lr = Math.min(lr, r); // still cap a runaway disc at the older cover when that cover is at least head-sized
      return padCover({ x: loose.x, y: loose.y, r: lr, src: c.src || "head" });
    }
    return padCover({ x: x0, y: y0, r: r, src: c.src || "" });
  }
  function padCover(c) {
    if (!c || !(c.r > 0)) return c;
    return { x: c.x, y: c.y, r: c.r * (P.safetyPad || 1), src: c.src || "" };
  }
  // Head-sized cover. Null when the eyes are not both confident, so the older sizing stays for those frames.
  // Face extent is the radius of the eye/nose/ear box (a far ear is dropped). Head extent is that radius times
  // headFromFace (1.30): the landmarks stop at the ears, eyes and nose, and 1.30 reaches the hair and the chin.
  // The disc is headMargin (1.15) times the head, centred on the same box.
  function faceFit(kps, w, h) {
    var by = {}; for (var i = 0; i < kps.length; i++) if (kps[i] && kps[i].name) by[kps[i].name] = kps[i];
    var good = function (k) { return k && isFinite(k.x) && isFinite(k.y) && (k.score == null || k.score >= P.fitScore); };
    var le = by.left_eye, re = by.right_eye; if (!good(le) || !good(re)) return null;
    var d = function (a, b) { return Math.hypot(a.x - b.x, a.y - b.y); };
    var ex = (le.x + re.x) / 2, ey = (le.y + re.y) / 2, nose = good(by.nose) ? by.nose : null;
    var unit = d(le, re), nd = nose ? d(nose, { x: ex, y: ey }) : 0;
    if (nose && unit < nd * 1.2) unit = nd * 1.5; // profile
    if (!(unit > 2)) return null;
    var E = { x: ex, y: ey }, pts = [le, re]; if (nose) pts.push(nose);
    // A real ear is within about two and a half eye-spans of the eyes. Farther than that is off the head.
    [by.left_ear, by.right_ear].forEach(function (e) { if (good(e) && d(e, E) <= unit * 2.6) pts.push(e); });
    var x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    pts.forEach(function (k) { x1 = Math.min(x1, k.x); y1 = Math.min(y1, k.y); x2 = Math.max(x2, k.x); y2 = Math.max(y2, k.y); });
    var cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, C = { x: cx, y: cy }, faceR = 0;
    pts.forEach(function (k) { faceR = Math.max(faceR, d(k, C)); });
    if (!(faceR > 1)) return null;
    var r = faceR * P.headFromFace * P.headMargin;
    r = Math.max(r, Math.min(w, h) * 0.04);
    return { x: cx, y: cy, r: r, faceR: faceR, headR: faceR * P.headFromFace };
  }
  function d0(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
  // Head-sized cover when the strict both-eyes fit is unavailable but the face is still located.
  // Core = usable eyes + nose (score >= faceScore 0.15). Scale = eye span when both eyes are usable, else
  // nose-to-eye distance x 1.5 (profile rule). An ear joins only if it lies within 2.6 eye-spans of the core
  // centre (same rule as faceFit), so a far / mislabelled ear never inflates the disc.
  // Null unless the nose or at least one eye is usable (>= faceScore 0.15), so a shoulders-only / back-of-head pose
  // keeps the older, larger cover.
  function faceFitLoose(kps, w, h) {
    var by = {}; for (var i = 0; i < kps.length; i++) if (kps[i] && kps[i].name) by[kps[i].name] = kps[i];
    var ok = function (k, min) { return k && isFinite(k.x) && isFinite(k.y) && (k.score == null || k.score >= min); };
    var sure = function (n) { return ok(by[n], P.faceScore); };
    if (!(sure("nose") || sure("left_eye") || sure("right_eye"))) return null;
    var le = ok(by.left_eye, P.faceScore) ? by.left_eye : null, re = ok(by.right_eye, P.faceScore) ? by.right_eye : null;
    var nose = ok(by.nose, P.faceScore) ? by.nose : null;
    var core = [le, re, nose].filter(Boolean);
    if (core.length < 2) return null;
    var unit = 0;
    if (le && re) unit = d0(le, re);
    if (nose && (le || re)) { var E0 = le && re ? { x: (le.x + re.x) / 2, y: (le.y + re.y) / 2 } : (le || re); var nd = d0(nose, E0); if (!unit || unit < nd * 1.2) unit = Math.max(unit, nd * 1.5); }
    if (!(unit > 2)) return null;
    var box = function (pts) {
      var x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
      pts.forEach(function (k) { x1 = Math.min(x1, k.x); y1 = Math.min(y1, k.y); x2 = Math.max(x2, k.x); y2 = Math.max(y2, k.y); });
      return { x: (x1 + x2) / 2, y: (y1 + y2) / 2 };
    };
    var cc = box(core), pts = core.slice(), kept = {};
    [by.left_ear, by.right_ear].forEach(function (e) { if (ok(e, P.faceScore) && d0(e, cc) <= unit * 2.6) { pts.push(e); kept[e.name] = true; } });
    var C = box(pts), faceR = 0;
    pts.forEach(function (k) { faceR = Math.max(faceR, d0(k, C)); });
    if (!(faceR > 1)) return null;
    var r = Math.max(faceR * P.headFromFace * P.headMargin, Math.min(w, h) * 0.04);
    return { x: C.x, y: C.y, r: r, unit: unit, kept: kept, faceR: faceR };
  }
  // Lock gate: null -> blanket at once; a fresh lock must hold lockFrames frames; radius grows now, shrinks slowly.
  function createGate(opts) {
    var o = Object.assign({}, P, opts || {}), good = 0, cur = null;
    return {
      step: function (c) {
        if (!c) { good = 0; cur = null; return { mode: "blanket" }; }
        good += 1;
        if (good < o.lockFrames) return { mode: "blanket", confirming: true };
        var r = cur ? Math.max(c.r, cur.r * (1 - o.shrinkK)) : c.r;
        cur = { x: c.x, y: c.y, r: r, src: c.src };
        return { mode: "cover", c: cur };
      },
      reset: function () { good = 0; cur = null; }
    };
  }
  // Cover motion. No breath and no dead-zone snap. The drawn disc eases toward the latest detection on a
  // clock (exponential, no overshoot), in short slices so a slow detector cannot jump the picture.
  // A move smaller than the hysteresis band does not move the target. A missed detection holds the last
  // disc; after lostMs the sample is null and the frame can go to the blanket.
  function createCoverMotion(opts) {
    // Dec 23 (owner live phone test): selfie-range handheld motion lagged and the cover radius pulsed.
    // Position easing is velocity-adaptive (follow fast when the head jumps, keep 150 ms easing when still).
    // Radius holds an expanded size for holdShrinkMs before a slow shrink, so shake does not chatter.
    // Fail closed: contain() runs on every integrate, including missed detections, and again right after
    // setTarget stores the new cover circle. The drawn disc never leaves the latest needed cover uncovered.
    var o = Object.assign({ tauMs: 150, tauFastMs: 42, fastPx: 16, tauRMs: 180, tauRShrinkMs: 280, hystPx: 1.5, hystR: 0.04, maxV: 720, maxVFast: 1800, maxVr: 220, maxVrShrink: 160, holdShrinkMs: 300, lostMs: 1200, sliceMs: 16 }, opts || {});
    var st = null;
    function aim(c, now) {
      if (!st.have) { st.tx = c.x; st.ty = c.y; st.tr = c.r; st.x = c.x; st.y = c.y; st.r = c.r; st.have = true; st.src = c.src || ""; st.heldR = c.r; st.holdUntil = now + o.holdShrinkMs; return; }
      if (Math.hypot(c.x - st.tx, c.y - st.ty) >= o.hystPx) { st.tx = c.x; st.ty = c.y; }
      if (c.r >= st.tr - 0.01) {
        st.tr = Math.max(st.tr, c.r); st.heldR = Math.max(st.heldR || 0, st.tr); st.holdUntil = now + o.holdShrinkMs;
      } else if (now < (st.holdUntil || 0)) {
        st.tr = Math.max(st.tr, st.heldR || st.r);
      } else if (Math.abs(c.r - st.tr) >= Math.max(1.25, st.tr * o.hystR)) {
        st.tr = c.r;
      }
      if (c.src) st.src = c.src;
      st.need = { x: c.x, y: c.y, r: c.r };
    }
    function integrate(now) {
      if (!st) return;
      var left = now - st.t;
      if (!(left > 0)) { st.t = now; contain(); return; }
      if (left > 250) left = 250; // a stall is not a teleport
      while (left > 0.01) {
        var step = Math.min(o.sliceMs, left), dt = step / 1000, dist, cap, dx, dy, dr, rcap;
        var jump = Math.hypot(st.tx - st.x, st.ty - st.y);
        var fast = jump >= o.fastPx;
        var tau = fast ? o.tauFastMs : o.tauMs;
        dx = (st.tx - st.x) * (1 - Math.exp(-step / tau));
        dy = (st.ty - st.y) * (1 - Math.exp(-step / tau));
        dist = Math.hypot(dx, dy); cap = (fast ? o.maxVFast : o.maxV) * dt;
        if (dist > cap && dist > 0) { dx *= cap / dist; dy *= cap / dist; }
        st.x += dx; st.y += dy;
        var caughtUp = Math.hypot(st.tx - st.x, st.ty - st.y) < 6;
        var holding = (!caughtUp) || (now < (st.holdUntil || 0) && st.r >= (st.heldR || 0) - 0.5);
        var shrinking = !holding && st.tr < st.r;
        if (holding && st.tr < st.r) { dr = 0; }
        else {
          dr = (st.tr - st.r) * (1 - Math.exp(-step / (shrinking ? o.tauRShrinkMs : o.tauRMs)));
          rcap = (shrinking ? o.maxVrShrink : o.maxVr) * dt;
          if (Math.abs(dr) > rcap) dr = (dr < 0 ? -1 : 1) * rcap;
        }
        st.r += dr;
        left -= step; st.t += step;
      }
      st.t = now;
      contain();
    }
    // Fail closed while easing: the drawn disc must contain the latest detected cover circle, so a lagging
    // position or a shrink can never show an edge of the face. Grows the drawn radius only.
    // Runs during missed detections too (lostAt set): the last needed circle stays covered until lostMs.
    function contain() {
      if (!st || !st.need) return;
      var need = Math.hypot(st.need.x - st.x, st.need.y - st.y) + st.need.r;
      if (st.r < need) { st.r = need; st.heldR = Math.max(st.heldR || 0, need); st.holdUntil = Math.max(st.holdUntil || 0, (st.t || 0) + 300); }
    }
    return {
      reset: function () { st = null; },
      setTarget: function (c, now) {
        now = +now || 0;
        if (!c || !(c.r > 0)) return;
        if (!st || now < (st.t || 0)) { st = { x: c.x, y: c.y, r: c.r, tx: c.x, ty: c.y, tr: c.r, t: now, seen: now, lostAt: 0, have: true, src: c.src || "", need: { x: c.x, y: c.y, r: c.r }, heldR: c.r, holdUntil: now + o.holdShrinkMs }; contain(); }
        else { integrate(now); st.lostAt = 0; st.seen = now; aim(c, now); contain(); }
      },
      miss: function (now) { now = +now || 0; if (!st) return; if (!st.lostAt) st.lostAt = now; integrate(now); },
      holding: function (now) { return !!(st && st.have && (!st.lostAt || ( +now || 0) - st.seen < o.lostMs)); },
      lost: function (now) { return !!(st && st.lostAt && (+now || 0) - st.seen >= o.lostMs); },
      sample: function (now) {
        now = +now || 0;
        if (!st || !st.have) return null;
        integrate(now);
        if (st.lostAt && now - st.seen >= o.lostMs) return null;
        return { x: st.x, y: st.y, r: st.r, src: st.src || "" };
      },
      step: function (c, now) {
        if (!c) { this.miss(now); return this.sample(now); }
        this.setTarget(c, now);
        return this.sample(now);
      }
    };
  }
  // Cover source = the same one every other Zabbadat camera uses: pfp.js pictureSrc() (the member's Brand Profile Picture
  // pick, set by bpp.js through ZabPfp.setPicture) and, when there is no pick or the pick fails, the built-in Zabbadat
  // logo. The Google/X account photo is never used. Never a bare face.
  function okPic(u) { return typeof u === "string" && (/^\/[A-Za-z0-9._\/-]+\.(png|webp|jpe?g)$/.test(u) || /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/=]+$/.test(u)); }
  // Signed out: only the built-in pictures (bpp.js PRESETS, kept on this device by prove-cover.js) can cover; an upload or any other source needs a signed-in member.
  var GUEST_PICS = ["/zd-v2-icon-512.png", "/za-honey-tile.png"];
  function coverChoice(user, picSrc) {
    if ((user || GUEST_PICS.indexOf(picSrc) >= 0) && okPic(picSrc) && picSrc !== P.logo) return { kind: "bpp", url: picSrc };
    return { kind: "logo", url: P.logo };
  }
  function fmtClock(ms) { var s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, p = function (n) { return (n < 10 ? "0" : "") + n; }; return (h ? h + ":" + p(m) : p(m)) + ":" + p(s % 60); }

  // Broadcast mode + WHIP reconnect policy. Pure helpers so Node tests can drive offline / drop / fallback without a camera.
  var BCAST = { builtin: "builtin", youtube: "youtube" };
  var WHIP_FN = "/.netlify/functions/youtube-whip?lane=prove";
  var WHIP_RETRY = { maxAttempts: 5, baseMs: 500, maxMs: 8000, graceMs: 1500 };
  function normalizeBcastMode(m) { return m === "youtube" ? "youtube" : "builtin"; }
  // Dec 21 (owner): multi-select platform badges. Built-in is the Zabbadat watch link; YouTube, Twitch, Kick and TikTok all go
  // through the same prove WHIP relay lane, with the chosen external destinations passed as &dest=youtube,twitch,...
  var PLATS = ["builtin", "youtube", "twitch", "kick", "tiktok"];
  var EXT_PLATS = ["youtube", "twitch", "kick", "tiktok"];
  function normalizePlats(p) {
    var out = { builtin: true, youtube: false, twitch: false, kick: false, tiktok: false };
    if (typeof p === "string") p = p.split(",");
    if (Array.isArray(p)) p.forEach(function (k) { k = String(k).trim().toLowerCase(); if (PLATS.indexOf(k) >= 0) out[k] = true; });
    else if (p && typeof p === "object") PLATS.forEach(function (k) { if (k !== "builtin") out[k] = !!p[k]; });
    out.builtin = true; // native Zabbadat streaming stays on; other platforms are optional simulcast
    return out;
  }
  function togglePlat(p, k) {
    var out = normalizePlats(p); k = String(k || "").toLowerCase();
    if (PLATS.indexOf(k) < 0) return out;
    if (k === "builtin") return out; // ZD / Zabbadat native badge stays active
    out[k] = !out[k];
    out.builtin = true;
    return out;
  }
  function externalDests(p) { var q = normalizePlats(p); return EXT_PLATS.filter(function (k) { return q[k]; }); }
  function relayUrlFor(p) { var d = externalDests(p); return d.length ? WHIP_FN + "&dest=" + d.join(",") : WHIP_FN; }
  function platsMode(p) { return externalDests(p).length ? "youtube" : "builtin"; }
  function backoffMs(attempt, opts) {
    var o = Object.assign({}, WHIP_RETRY, opts || {}), n = Math.max(0, attempt | 0);
    return Math.min(o.maxMs, o.baseMs * Math.pow(2, n));
  }
  function isProveWhipUrl(u) {
    var s = String(u || "");
    return s === WHIP_FN || /^\/\.netlify\/functions\/youtube-whip\?lane=prove(?:&|$)/.test(s);
  }
  function whipHealthLabel(h, extra) {
    var x = extra || {};
    if (h === "reconnecting") return "Reconnecting" + (x.attempt ? " (" + x.attempt + "/" + (x.max || WHIP_RETRY.maxAttempts) + ")" : "") + "\u2026";
    return ({ idle: "Idle", checking: "Checking relay\u2026", ready: "Relay ready", connecting: "Connecting\u2026", live: "YouTube relay live",
      reconnecting: "Reconnecting\u2026", offline: "Relay unreachable", fallback: "Switched to Built-in", unset: "Relay not set up" })[h] || "Idle";
  }
  function createWhipSupervisor(io) {
    var o = io || {}, retry = Object.assign({}, WHIP_RETRY, o.retry || {});
    var stopped = false, attempt = 0, health = "idle", session = null, gen = 0, dropBusy = false;
    function wait(ms) { return o.wait ? o.wait(ms) : new Promise(function (r) { setTimeout(r, ms); }); }
    function setHealth(h, extra) { health = h; if (o.onHealth) try { o.onHealth(h, extra || {}); } catch (e) {} }
    async function teardown() {
      var s = session; session = null;
      if (s && o.disconnect) try { await o.disconnect(s); } catch (e) {}
    }
    async function connectOnce() {
      var cfg = null;
      try { cfg = o.probe ? await o.probe() : { configured: true, whipUrl: WHIP_FN }; } catch (e) { cfg = { configured: false, unreachable: true }; }
      if (stopped) return { ok: false, reason: "stopped" };
      if (!cfg || cfg.configured === false || cfg.unreachable) {
        var unreachable = !cfg || !!cfg.unreachable || cfg.configured === true;
        setHealth(unreachable ? "offline" : "unset");
        return { ok: false, reason: unreachable ? "offline" : "unset", instantFallback: attempt === 0 };
      }
      if (cfg.whipUrl && !isProveWhipUrl(cfg.whipUrl) && String(cfg.whipUrl).indexOf("lane=prove") < 0) {
        setHealth("offline");
        return { ok: false, reason: "bad-lane", instantFallback: attempt === 0 };
      }
      setHealth(attempt ? "reconnecting" : "connecting", { attempt: attempt, max: retry.maxAttempts });
      try {
        var s = await o.connect(cfg);
        if (stopped) { if (o.disconnect) try { await o.disconnect(s); } catch (e) {} return { ok: false, reason: "stopped" }; }
        session = s; attempt = 0; setHealth("live");
        return { ok: true, session: s };
      } catch (e) {
        return { ok: false, reason: "connect", error: e, instantFallback: attempt === 0 };
      }
    }
    async function start() {
      stopped = false; attempt = 0; dropBusy = false; gen++;
      var my = gen;
      setHealth("checking");
      var r = await connectOnce();
      if (stopped || my !== gen) return r;
      if (r.ok) return r;
      setHealth("fallback");
      if (o.fallbackOnStart !== false && o.fallback) try { await o.fallback(r); } catch (e) {}
      return { ok: false, fallback: true, reason: r.reason };
    }
    async function dropped() {
      if (stopped || dropBusy) return { ok: false, reason: stopped ? "stopped" : "busy" };
      dropBusy = true;
      var my = ++gen;
      await teardown();
      try {
        while (!stopped && my === gen && attempt < retry.maxAttempts) {
          var delay = backoffMs(attempt, retry);
          attempt += 1;
          setHealth("reconnecting", { attempt: attempt, max: retry.maxAttempts, delay: delay });
          await wait(delay);
          if (stopped || my !== gen) return { ok: false, reason: "stopped" };
          var r = await connectOnce();
          if (r.ok) return r;
          if (r.reason === "stopped") return r;
          if (r.reason === "unset") break; // env will not appear mid-show; do not burn the rest of the backoff
        }
        if (stopped || my !== gen) return { ok: false, reason: "stopped" };
        setHealth("fallback");
        if (o.fallback) try { await o.fallback({ reason: "exhausted" }); } catch (e) {}
        return { ok: false, fallback: true, reason: "exhausted" };
      } finally { dropBusy = false; }
    }
    function stop() {
      stopped = true; gen++; dropBusy = false;
      return teardown();
    }
    return { start: start, dropped: dropped, stop: stop, health: function () { return health; }, session: function () { return session; }, attempts: function () { return attempt; } };
  }

  // ---- signaling adapters (zabba-live.js caster / viewer interface) ----
  function firestoreSig(F) { // F: { db, auth, doc, collection, query, where, setDoc, updateDoc, onSnapshot, serverTimestamp, arrayUnion, Timestamp }
    var toMs = function (v) { return v && typeof v.toMillis === "function" ? v.toMillis() : (typeof v === "number" ? v : null); };
    return {
      ts: function () { return F.serverTimestamp(); }, append: function (x) { return F.arrayUnion(x); }, toMs: toMs,
      setRoot: function (code, d) { return F.setDoc(F.doc(F.db, "proofLive", code), Object.assign({}, d, { createdAt: F.serverTimestamp(), expireAt: F.Timestamp.fromMillis(d.expireAt) })); },
      setCaster: function (code, seat, d) { return F.setDoc(F.doc(F.db, "proofLive", code, "casters", seat), d); },
      watchCaster: function (code, seat, cb) { return F.onSnapshot(F.doc(F.db, "proofLive", code, "casters", seat), function (d) { cb(d.exists() ? d.data() : null); }, function () { cb(null); }); },
      watchPeers: function (code, seat, sid, cb) { return F.onSnapshot(F.query(F.collection(F.db, "proofLive", code, "peers"), F.where("seat", "==", seat), F.where("sid", "==", sid)), function (qs) { cb(qs.docs.map(function (d) { return { id: d.id, data: d.data() }; })); }, function () {}); },
      createPeer: function (code, pid, d) { return F.setDoc(F.doc(F.db, "proofLive", code, "peers", pid), Object.assign({}, d, { by: F.auth && F.auth.currentUser ? F.auth.currentUser.uid : null, expireAt: F.Timestamp.fromMillis(d.expireAt) })); },
      watchPeer: function (code, pid, cb) { return F.onSnapshot(F.doc(F.db, "proofLive", code, "peers", pid), function (d) { cb(d.exists() ? d.data() : null); }, function () {}); },
      updatePeer: function (code, pid, p) { return F.updateDoc(F.doc(F.db, "proofLive", code, "peers", pid), p); }
      // no deletePeer (site rule: no client-side deletes); peers expire via a TTL policy on expireAt
    };
  }
  // Same-browser signaling over BroadcastChannel (local testing only: two tabs of one browser). Same doc model.
  function localSig(name, BC) {
    var Ch = BC || (root && root.BroadcastChannel); if (!Ch) throw new Error("No BroadcastChannel");
    var bc = new Ch(name || "zab-proof-local"), docs = {}, subs = [];
    var TS = { __ts: 1 };
    function notify(path) { subs.slice().forEach(function (s) { if (s.test(path)) setTimeout(function () { if (!s.dead) s.fire(); }, 0); }); }
    function apply(op) {
      var d = op.kind === "set" ? {} : Object.assign({}, docs[op.path] || {});
      Object.keys(op.data).forEach(function (k) { var v = op.data[k];
        if (v && typeof v === "object" && v.__app !== undefined) { var a = (d[k] || []).slice(); if (a.indexOf(v.__app) < 0) a.push(v.__app); v = a; }
        d[k] = v; });
      docs[op.path] = d; notify(op.path);
    }
    function resolve(data) { var o = {}; Object.keys(data).forEach(function (k) { o[k] = data[k] === TS ? Date.now() : data[k]; }); return o; }
    function write(kind, path, data) { var op = { kind: kind, path: path, data: resolve(data) }; apply(op); bc.postMessage(op); return Promise.resolve(); }
    bc.onmessage = function (e) { var m = e.data || {};
      if (m.hello) { bc.postMessage({ dump: docs }); return; }
      if (m.dump) { Object.keys(m.dump).forEach(function (p) { if (!(p in docs)) { docs[p] = m.dump[p]; notify(p); } }); return; }
      if (m.kind) apply(m); };
    bc.postMessage({ hello: 1 });
    function sub(test, fire) { var s = { test: test, fire: fire, dead: false }; subs.push(s); setTimeout(function () { if (!s.dead) fire(); }, 0); return function () { s.dead = true; subs = subs.filter(function (x) { return x !== s; }); }; }
    var cp = function (code, seat) { return "proofLive/" + code + "/casters/" + seat; }, pp = function (code, pid) { return "proofLive/" + code + "/peers/" + pid; };
    return {
      local: true, _docs: docs,
      ts: function () { return TS; }, append: function (x) { return { __app: x }; }, toMs: function (v) { return typeof v === "number" ? v : null; },
      setRoot: function (code, d) { return write("set", "proofLive/" + code, Object.assign({}, d, { createdAt: TS })); },
      setCaster: function (code, seat, d) { return write("set", cp(code, seat), d); },
      watchCaster: function (code, seat, cb) { var p = cp(code, seat); return sub(function (x) { return x === p; }, function () { cb(docs[p] || null); }); },
      watchPeers: function (code, seat, sid, cb) { var pre = "proofLive/" + code + "/peers/"; return sub(function (x) { return x.indexOf(pre) === 0; }, function () {
        cb(Object.keys(docs).filter(function (k) { return k.indexOf(pre) === 0 && docs[k].seat === seat && docs[k].sid === sid; }).map(function (k) { return { id: k.slice(pre.length), data: docs[k] }; })); }); },
      createPeer: function (code, pid, d) { return write("set", pp(code, pid), d); },
      watchPeer: function (code, pid, cb) { var p = pp(code, pid); return sub(function (x) { return x === p; }, function () { cb(docs[p] || null); }); },
      updatePeer: function (code, pid, patch) { return write("update", pp(code, pid), patch); },
      close: function () { try { bc.close(); } catch (e) {} }
    };
  }


  // ---- Dec 21 (local): Share link, Save clip, Hive live wall helpers (pure; unit-tested) ----
  var SHARE_TEXT = "Watch my face-covered live stream on Zabbadat. Brand up, face down.";
  var WALL_COLL = "hiveLive", WALL_HEARTBEAT_MS = 20000, CLIP_FPS = 30, CLIP_VIDEO_BPS = 1800000, CLIP_AUDIO_BPS = 96000, CLIP_MAX_BYTES = 150 * 1024 * 1024; // Dec 21 (owner): social-clip compression (~14 MB/min) and a 150 MB on-device memory cap
  // Share the watch link: native share sheet when the browser has navigator.share, else copy the link.
  function sharePlan(nav) { return nav && typeof nav.share === "function" ? "share" : "copy"; }
  function sharePayload(url) { return { title: "Zabbadat", text: SHARE_TEXT, url: url }; }
  function clipSupported(win) { try { return typeof win.MediaRecorder === "function" && !!(win.HTMLCanvasElement && win.HTMLCanvasElement.prototype && win.HTMLCanvasElement.prototype.captureStream); } catch (e) { return false; } }
  function pickClipType(MR) {
    var c = ["video/mp4;codecs=avc1,mp4a.40.2", "video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
    for (var i = 0; i < c.length; i++) try { if (MR && MR.isTypeSupported && MR.isTypeSupported(c[i])) return c[i]; } catch (e) {}
    return "";
  }
  function clipFileName(type, now) { var d = now || new Date(); return "zabbadat-clip-" + d.toISOString().slice(0, 19).replace(/[:T]/g, "-") + (/mp4/i.test(type || "") ? ".mp4" : ".webm"); }
  // The clip records ONLY the covered output canvas (#proofOut) video, plus the mic track when the mic is on.
  // The raw camera video track is never part of it.
  function clipTracks(canvasStream, rawStream, muted) {
    var v = canvasStream && canvasStream.getVideoTracks ? canvasStream.getVideoTracks() : [];
    var a = !muted && rawStream && rawStream.getAudioTracks ? rawStream.getAudioTracks() : [];
    return v.slice(0, 1).concat(a);
  }
  function canShareClipFile(nav, file) { try { return !!(file && nav && typeof nav.canShare === "function" && typeof nav.share === "function" && nav.canShare({ files: [file] })); } catch (e) { return false; } }
  function isShareCancel(err) { if (!err) return true; return err.name === "AbortError" || /cancel/i.test(String(err.message || err)); }
  // Directory picture: a site path as is; anything else (an uploaded picture is a data URL) becomes a small JPEG thumbnail.
  function wallPicFrom(src, thumbDataUrl) {
    if (typeof src === "string" && /^\/[A-Za-z0-9._\/-]+\.(png|webp|jpe?g)$/.test(src)) return src;
    if (typeof thumbDataUrl === "string" && /^data:image\/jpeg;base64,/.test(thumbDataUrl) && thumbDataUrl.length <= 60000) return thumbDataUrl;
    return "/zd-square.png";
  }
  // Platform share links for the watch link (desktop / fallback row). X has a prefilled post intent; the others have no
  // web share intent for a link, so they copy the link and open the platform.
  function platformShareUrl(platform, url) {
    if (platform === "x") return "https://x.com/intent/tweet?text=" + encodeURIComponent(SHARE_TEXT) + "&url=" + encodeURIComponent(url);
    return { tiktok: "https://www.tiktok.com/", instagram: "https://www.instagram.com/", youtube: "https://www.youtube.com/" }[platform] || "";
  }
  var api = { P: P, ACTIONS: ACTIONS, COVERS: COVERS, CODE_LEN: CODE_LEN, actionLabel: actionLabel, genCode: genCode, isValidCode: isValidCode,
    watchCodeFromUrl: watchCodeFromUrl, watchLink: watchLink, coverFor: coverFor, createGate: createGate, createCoverMotion: createCoverMotion, coverChoice: coverChoice, okPic: okPic, fmtClock: fmtClock,
    firestoreSig: firestoreSig, localSig: localSig, etStamp: etStamp,
    SHARE_TEXT: SHARE_TEXT, WALL_COLL: WALL_COLL, WALL_HEARTBEAT_MS: WALL_HEARTBEAT_MS, CLIP_FPS: CLIP_FPS, CLIP_VIDEO_BPS: CLIP_VIDEO_BPS, CLIP_AUDIO_BPS: CLIP_AUDIO_BPS, CLIP_MAX_BYTES: CLIP_MAX_BYTES, sharePlan: sharePlan, sharePayload: sharePayload, clipSupported: clipSupported,
    pickClipType: pickClipType, clipFileName: clipFileName, clipTracks: clipTracks, canShareClipFile: canShareClipFile, isShareCancel: isShareCancel, wallPicFrom: wallPicFrom, wallLabel: wallLabel, wallKind: wallKind, platformShareUrl: platformShareUrl,
    BCAST: BCAST, WHIP_FN: WHIP_FN, WHIP_RETRY: WHIP_RETRY,
    normalizeBcastMode: normalizeBcastMode, PLATS: PLATS, normalizePlats: normalizePlats, togglePlat: togglePlat, externalDests: externalDests, relayUrlFor: relayUrlFor, platsMode: platsMode, backoffMs: backoffMs, isProveWhipUrl: isProveWhipUrl, whipHealthLabel: whipHealthLabel, createWhipSupervisor: createWhipSupervisor };
  if (isNode) module.exports = api;

  // ===================================== browser side =====================================
  var doc = root && root.document;
  if (!doc) return;
  root.ZabProve = api;
  var $ = function (id) { return doc.getElementById(id); };
  var S = { user: null, F: null, sig: null, action: "move", prompt: "", coverImg: null, coverKind: "logo", coverOk: false,
    raw: null, vid: null, snap: null, out: null, outStream: null, running: false, gate: createGate(), det: null, detP: null, detErr: "",
    lastPoseT: 0, mode: "blanket", frames: { cover: 0, blanket: 0 }, caster: null, code: "", liveAt: 0, viewers: 0, viewer: null, muted: false, gen: 0, authKnown: false, wantCam: false, authT: 0, signGate: null,
    bcast: "builtin", plats: { builtin: true, youtube: false, twitch: false, kick: false, tiktok: false }, relayHealth: "idle", whipSup: null, whipGrace: 0, whipWaitT: 0, fallbackBusy: false,
    quality: "standard", deviceId: "", facing: "user", camList: [], switching: false };
  api._state = S;

  // -- pose engine: same libraries and self-hosted MoveNet Lightning v4 as index.html (WebGL, then WASM, then CPU) --
  var CAM_SCRIPTS = [
    "https://cdn.jsdelivr.net/npm/@tensorflow/tfjs-core@4.22.0/dist/tf-core.min.js",
    "https://cdn.jsdelivr.net/npm/@tensorflow/tfjs-converter@4.22.0/dist/tf-converter.min.js",
    "https://cdn.jsdelivr.net/npm/@tensorflow/tfjs-backend-webgl@4.22.0/dist/tf-backend-webgl.min.js",
    "https://cdn.jsdelivr.net/npm/@tensorflow-models/pose-detection@2.1.3/dist/pose-detection.min.js"
  ];
  var WASM_DIR = "https://cdn.jsdelivr.net/npm/@tensorflow/tfjs-backend-wasm@4.22.0/dist/", CPU_SRC = "https://cdn.jsdelivr.net/npm/@tensorflow/tfjs-backend-cpu@4.22.0/dist/tf-backend-cpu.min.js";
  function loadScript(src) { return new Promise(function (ok, bad) { var el = doc.createElement("script"); el.src = src; el.async = false; el.onload = ok; el.onerror = function () { bad(new Error("Failed to load " + src)); }; doc.head.appendChild(el); }); }
  async function pickBackend() {
    var tf = root.tf;
    try { if ((await tf.setBackend("webgl")) && tf.getBackend() === "webgl") { await tf.ready(); return; } } catch (e) {}
    try { if (!(tf.findBackendFactory && tf.findBackendFactory("wasm"))) await loadScript(WASM_DIR + "tf-backend-wasm.min.js"); if (tf.wasm && tf.wasm.setWasmPaths) tf.wasm.setWasmPaths(WASM_DIR);
      if ((await tf.setBackend("wasm")) && tf.getBackend() === "wasm") { await tf.ready(); return; } } catch (e) {}
    try { if (!(tf.findBackendFactory && tf.findBackendFactory("cpu"))) await loadScript(CPU_SRC); if ((await tf.setBackend("cpu")) && tf.getBackend() === "cpu") { await tf.ready(); return; } } catch (e) {}
    throw new Error("Face tracking can't run in this browser (no WebGL or WebAssembly). Try Chrome or Safari.");
  }
  function ensureDetector() {
    if (S.det) return Promise.resolve(S.det);
    if (!S.detP) S.detP = (async function () {
      for (var i = 0; i < CAM_SCRIPTS.length; i++) if (!(i === 3 ? root.poseDetection : i === 0 ? root.tf : null)) await loadScript(CAM_SCRIPTS[i]);
      await pickBackend();
      var pd = root.poseDetection, o = function (url) { return Object.assign({ modelType: pd.movenet.modelType.SINGLEPOSE_LIGHTNING, enableSmoothing: false }, url ? { modelUrl: url } : {}); };
      var det; try { det = await pd.createDetector(pd.SupportedModels.MoveNet, o("/models/movenet-lightning-4/model.json")); } catch (e) { det = await pd.createDetector(pd.SupportedModels.MoveNet, o(null)); }
      var L = lib(); if (L && L.warmDetector) await L.warmDetector(det);
      S.det = det; return det;
    })().catch(function (e) { S.detP = null; S.detErr = (e && e.message) || "Face tracker failed to load."; throw e; });
    return S.detP;
  }

  // -- cover picture --
  function setCoverImage(url, kind) {
    S.coverOk = false; S.coverKind = kind;
    var im = new Image(); if (!/^data:|^blob:|^\//.test(url)) im.crossOrigin = "anonymous"; // a remote PFP must be CORS-clean or the canvas can't be streamed
    im.decoding = "async";
    im.onload = function () { if (S.coverImg !== im) return; S.coverOk = true; paintCoverNote(); };
    im.onerror = function () { if (S.coverImg !== im) return; if (kind !== "logo") { note("coverNote", "Couldn't load that picture for the stream, so the Zabbadat logo covers your face instead."); setCoverImage(P.logo, "logo"); } };
    S.coverImg = im; im.src = url;
  }
  // Eastern time stamp for the burned-in start label, e.g. "Dec 14, 2026, 4:51:09 PM ET".
  function etStamp(ms, withSec) {
    try { return new Date(ms).toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", second: withSec ? "2-digit" : undefined }) + " ET"; }
    catch (e) { return new Date(ms).toISOString().replace("T", " ").slice(0, 16) + " UTC"; }
  }
  function pictureNow() { var L = lib(); try { return L && L.pictureSrc ? L.pictureSrc() : ""; } catch (e) { return ""; } }
  function applyCover() { var c = coverChoice(S.user, pictureNow()); setCoverImage(c.url, c.kind); paintCoverNote(); }
  function paintCoverNote() {
    var t = S.coverKind === "bpp" ? "Your Brand Profile Picture covers your face." : (S.user ? "The Zabbadat logo covers your face until you pick a Brand Profile Picture." : "The Zabbadat logo covers your face. Sign in to use your Brand Profile Picture.");
    note("coverNote", t);
  }

  // -- drawing --
  function drawCoverDisc(x, c, img, ok, kind) {
    x.save(); x.beginPath(); x.arc(c.x, c.y, c.r, 0, Math.PI * 2); x.closePath(); x.clip();
    x.fillStyle = "#0b0d1a"; x.fillRect(c.x - c.r - 2, c.y - c.r - 2, 2 * c.r + 4, 2 * c.r + 4); // opaque backing: nothing under the cover shows through
    if (img && ok) { var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, s = (2 * c.r) / Math.min(iw, ih); x.drawImage(img, c.x - iw * s / 2, c.y - ih * s / 2, iw * s, ih * s); }
    else { var g = x.createLinearGradient(c.x - c.r, c.y - c.r, c.x + c.r, c.y + c.r); g.addColorStop(0, "#c6ff00"); g.addColorStop(1, "#ff8a00"); x.fillStyle = g; x.fillRect(c.x - c.r, c.y - c.r, 2 * c.r, 2 * c.r); }
    x.restore();
    x.beginPath(); x.arc(c.x, c.y, c.r, 0, Math.PI * 2); x.lineWidth = Math.max(2, c.r * 0.04); x.strokeStyle = "rgba(255,255,255,.9)"; x.stroke();
  }
  function fitText(x, t, room) { if (x.measureText(t).width <= room) return t; while (t.length > 1 && x.measureText(t + "\u2026").width > room) t = t.slice(0, -1); return t + "\u2026"; }
  function drawStamp(x, w, h) {
    var fs = Math.max(11, Math.round(Math.min(h, w * 0.5625) * 0.024)), t = "Started " + S.startStamp, pad = fs * 0.5;
    x.font = "600 " + fs + "px Outfit, system-ui, sans-serif"; var tw = x.measureText(t).width;
    x.fillStyle = "rgba(11,13,26,.72)"; x.fillRect(w - tw - pad * 3, pad, tw + pad * 2, fs * 1.6);
    x.fillStyle = "#fff"; x.textAlign = "right"; x.textBaseline = "middle"; x.fillText(t, w - pad * 2, pad + fs * 0.8);
  }
  function drawBlanket(x, w, h, why) {
    var g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, "#0b0d1a"); g.addColorStop(1, "#12261b"); x.fillStyle = g; x.fillRect(0, 0, w, h);
    var r = Math.min(w, h) * 0.1; drawCoverDisc(x, { x: w / 2, y: h * 0.42, r: r }, S.coverImg, S.coverOk, S.coverKind);
    var fs = Math.max(14, Math.round(Math.min(h, w * 0.5625) * 0.04)); x.textAlign = "center"; x.textBaseline = "middle"; x.fillStyle = "#fff"; x.font = "700 " + fs + "px Outfit, system-ui, sans-serif";
    x.fillText("Face hidden", w / 2, h * 0.42 + r + fs * 1.3);
    x.font = "400 " + Math.round(fs * 0.62) + "px Outfit, system-ui, sans-serif"; x.fillStyle = "rgba(255,255,255,.8)";
    x.fillText(fitText(x, why || "Breathe in, step back into frame. The picture returns once your face is covered.", w * 0.92), w / 2, h * 0.42 + r + fs * 2.5);
  }
  function compose(mode, c, why) {
    var o = S.out, x = o.getContext("2d"), w = o.width, h = o.height;
    if (mode === "cover" && c) { x.drawImage(S.snap, 0, 0, w, h); drawCoverDisc(x, c, S.coverImg, S.coverOk, S.coverKind); }
    else drawBlanket(x, w, h, why);
    // Dec 21 (owner): no bottom lower-third bar on the canvas; the full camera frame stays clear. The green pixel clock (#proveStrip) stays on top.
    if (S.startAt) drawStamp(x, w, h); S.mode = mode; S.frames[mode === "cover" ? "cover" : "blanket"] += 1;
    var st = $("proofTrack"); if (st) st.textContent = mode === "cover" ? "Face covered and tracking" : (why ? why : "Face hidden: finding you");
    if (root.__proofFrameHook) try { root.__proofFrameHook(mode, c); } catch (e) {}
  }
  function sizeTo(vw, vh) {
    var C = cams(), sized = C ? C.canvasSize(vw, vh, S.quality) : null;
    var k = sized ? sized.k : (vw > P.maxW ? P.maxW / vw : 1);
    var w = sized ? sized.w : Math.round(vw * k), h = sized ? sized.h : Math.round(vh * k);
    [S.snap, S.out, S.grab].forEach(function (cv) { if (cv && (cv.width !== w || cv.height !== h)) { cv.width = w; cv.height = h; } });
    paintCamInd();
    return k;
  }
  function coverOn() { try { var Z = lib(); return !Z || !Z.isOn || Z.isOn(); } catch (e) { return true; } }
  function paintCamInd() {
    var C = cams(), el = $("proveCamInd"); if (!el) return;
    var w = S.vid && S.vid.videoWidth, h = S.vid && S.vid.videoHeight;
    el.hidden = !S.running;
    el.textContent = C ? C.indicatorText({ quality: S.quality, width: w, height: h, coverOn: coverOn() }) : ((S.quality === "pro" ? "1080p" : "720p") + " · Face cover active");
  }
  function fillCamSelect(sel, list, selected) {
    var C = cams();
    if (C && C.fillPicker) return C.fillPicker(sel, list, selected, doc);
    if (!sel) return;
    sel.hidden = !(list && list.length > 1);
  }
  async function refreshCamList(preferNew) {
    var C = cams(); if (!C) return [];
    var prev = S.camList || [];
    var list = await C.enumerate(root.navigator);
    S.camList = list;
    var added = C.newlyAdded(prev, list);
    var extNew = C.pickExternal(added);
    if (preferNew && extNew) { S.deviceId = extNew.deviceId; C.saveDevice(S.deviceId); }
    else if (S.deviceId && !list.some(function (d) { return d.deviceId === S.deviceId; })) {
      var fallback = C.pickPreferred(list, "", true, false);
      S.deviceId = fallback ? fallback.deviceId : "";
      C.saveDevice(S.deviceId);
    } else {
      var pref = C.pickPreferred(list, C.storedDevice() || S.deviceId, true, C.storedExplicit());
      if (pref) { S.deviceId = pref.deviceId; if (!C.storedExplicit()) C.saveDevice(S.deviceId); }
    }
    fillCamSelect($("proveCamPick"), list, S.deviceId);
    fillCamSelect($("proveCamPickPage"), list, S.deviceId);
    ["proveQuality", "proveQualityPage"].forEach(function (id) { var q = $(id); if (q) q.value = S.quality; });
    return list;
  }
  function proveVideoConstraints() {
    var C = cams();
    var portrait = !!(root.innerHeight > root.innerWidth);
    if (C) return C.videoConstraints({ quality: S.quality, deviceId: S.deviceId || "", facing: S.facing || "user", portrait: portrait });
    return portrait ? { width: { ideal: 720 }, height: { ideal: 1280 }, facingMode: "user" } : { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" };
  }
  async function openProveStream() {
    var vc = proveVideoConstraints();
    try { return await root.navigator.mediaDevices.getUserMedia({ video: vc, audio: true }); }
    catch (e0) {
      if (e0 && /NotAllowed|Permission|NotFound|Overconstrained/i.test(e0.name || "")) {
        try { return await root.navigator.mediaDevices.getUserMedia({ video: vc, audio: false }); }
        catch (e1) {
          var C = cams();
          if (S.deviceId && C) {
            S.deviceId = ""; C.saveDevice("");
            var fb = C.fallbackConstraints({ quality: S.quality, portrait: !!(root.innerHeight > root.innerWidth), facing: S.facing || "user", audio: false });
            return await root.navigator.mediaDevices.getUserMedia(fb);
          }
          throw e1;
        }
      }
      throw e0;
    }
  }
  async function attachProveVideo(stream) {
    var v = doc.createElement("video"); v.muted = true; v.playsInline = true; v.setAttribute("playsinline", ""); v.srcObject = new root.MediaStream(stream.getVideoTracks());
    S.vid = v; try { await v.play(); } catch (e) {}
    return v;
  }
  async function rebuildOutStream() {
    if (!S.out || !S.out.captureStream) return;
    var vt = S.out.captureStream(P.fps).getVideoTracks()[0];
    var audio = S.raw && S.raw.getAudioTracks ? S.raw.getAudioTracks() : [];
    S.outStream = new root.MediaStream([vt].concat(audio));
    try { if (S.caster && S.caster.setTrack) await S.caster.setTrack(vt, S.facing || "user"); } catch (e) {}
    applyProveBitrate();
  }
  function applyProveBitrate() {
    var C = cams(); if (!C) return;
    var bps = C.liveBitrate(S.quality);
    try {
      if (S.caster && S.caster.setMaxBitrate) S.caster.setMaxBitrate(bps);
      if (S.whip && S.whip.pc) C.applyStreamBitrate(S.whip.pc, bps);
    } catch (e) {}
  }
  async function restartProveCamera() {
    if (!S.running || S.switching) return;
    S.switching = true;
    var gen = S.gen;
    compose("blanket", null, "Switching camera… your face stays hidden until it locks.");
    try {
      var next = await openProveStream();
      if (gen !== S.gen) { try { next.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} return; }
      try { S.raw && S.raw.getTracks().forEach(function (t) { t.stop(); }); } catch (e2) {}
      S.raw = next;
      await attachProveVideo(next);
      if (S.gate) S.gate.reset(); if (S.motion) S.motion.reset();
      await rebuildOutStream();
      await refreshCamList(false);
      paintCamInd();
    } catch (e3) {
      note("camNote", "Couldn't switch that camera. The previous camera stays on, and your face stays covered.");
    }
    S.switching = false;
  }

  // -- the loop: detect on a grab canvas; paint every frame toward the latest face --
  async function loop() {
    var raf = root.requestAnimationFrame ? root.requestAnimationFrame.bind(root) : function (f) { return setTimeout(f, 33); };
    var painting = true;
    function nowMs() { return root.performance && root.performance.now ? root.performance.now() : Date.now(); }
    function paint(now) {
      if (!painting || !S.running) return;
      raf(paint);
      if (doc.hidden || !S.motion) return;
      var shown = S.motion.sample(now);
      if (shown && S.snap && S.snap.width) compose("cover", shown, "");
      else if (S.motion.lost(now) && S.out && S.out.width) compose("blanket", null, "Breathe in, step back into frame. The picture returns once your face is covered.");
    }
    raf(paint);
    while (S.running) {
      var v = S.vid;
      if (doc.hidden) { S.gate.reset(); if (S.motion) S.motion.reset(); if (S.out.width) compose("blanket", null, "Paused while this tab is in the background."); await new Promise(function (r) { setTimeout(r, 250); }); continue; }
      if (!(v && v.readyState >= 2 && v.videoWidth > 0)) { if (S.out.width) compose("blanket", null, "Starting camera\u2026"); await new Promise(raf); continue; }
      if (!S.motion) S.motion = createCoverMotion();
      var k = sizeTo(v.videoWidth, v.videoHeight), w = S.grab.width, h = S.grab.height;
      S.grab.getContext("2d").drawImage(v, 0, 0, w, h);
      var det = S.det, kps = null, t0 = Date.now(), why = "";
      if (!det) { ensureDetector().catch(function () {}); why = S.detErr || "Loading face tracking\u2026 your face stays hidden until it locks."; }
      else { try { var poses = await det.estimatePoses(S.grab, { flipHorizontal: false }); kps = poses && poses[0] && poses[0].keypoints; } catch (e) { kps = null; why = "Face tracking hiccup: face hidden."; } }
      if (!S.running) break;
      var stale = Date.now() - t0 > P.staleMs; // the model took too long: this pose may not match what is about to show
      var c = kps && !stale ? coverFor(kps, w, h) : null;
      var st = S.gate.step(c), tNow = nowMs();
      if (st.mode === "cover" && c) { S.snap.getContext("2d").drawImage(S.grab, 0, 0); S.motion.setTarget(c, tNow); }
      else {
        S.motion.miss(tNow);
        if (!S.motion.holding(tNow) && S.out.width) compose("blanket", null, why);
      }
      S.lastPoseT = Date.now();
      await new Promise(raf);
    }
    painting = false;
  }

  // -- Prove session view: full screen (.cam-fs, the site's fixed full-screen pattern), arcade count-up clock, wake lock --
  function setFs(on) {
    var w = $("proveWrap"); if (!w) return; S.fs = !!on;
    w.classList.toggle("cam-fs", S.fs); doc.documentElement.classList.toggle("prove-fs", S.fs);
    var x = $("proveExitX"); if (x) x.hidden = !S.fs;
    hideNetlifyBadge(S.fs);
  }
  function hideNetlifyBadge(on) {
    var sel = "[data-netlify-deploy-id],iframe[src*='netlify'],iframe[title*='Netlify'],#nl-badge,.netlify-badge,[class*='netlify-badge'],[id*='netlify-badge']";
    try {
      Array.prototype.forEach.call(doc.querySelectorAll(sel), function (el) {
        if (on) { el.setAttribute("data-prove-hidden", "1"); el.style.setProperty("display", "none", "important"); el.style.setProperty("pointer-events", "none", "important"); }
        else if (el.getAttribute("data-prove-hidden") === "1") { el.removeAttribute("data-prove-hidden"); el.style.removeProperty("display"); el.style.removeProperty("pointer-events"); }
      });
    } catch (e) {}
  }
  // Leaving never waits on the network: every await that can stall is capped, and the screen is restored before any of them.
  function capped(p, ms) { return new Promise(function (ok) { var done = false, fin = function () { if (!done) { done = true; clearTimeout(t); ok(); } }, t = setTimeout(fin, ms); Promise.resolve(p).then(fin, fin); }); }
  function tickClock() { var el = $("proveClock"); if (el && S.startAt) { var t = fmtClock(Date.now() - S.startAt); if (el.dataset.arcadeText !== t && el.textContent !== t) el.textContent = t; } }
  function wake(on) {
    try { if (on && root.navigator.wakeLock && !S.wl) root.navigator.wakeLock.request("screen").then(function (l) { S.wl = l; }, function () {});
      if (!on && S.wl) { S.wl.release(); S.wl = null; } } catch (e) {}
  }
  // -- camera hard gate (owner Dec 14): signing in (Google or email) is the minimum to be on camera, not only to go live. No Practice, no preview. --
  var GATE_NOTE = "Sign in on the home page to use the camera.";
  function signedIn() { return !!(S.user && S.user.uid); }
  function showGate() { // the shared "Please sign in" dialog (signin-gate.js, no Practice for a camera feature) when it is loaded, plus the plain note
    note("camNote", GATE_NOTE);
    try {
      var SG = root.SignInGate;
      if (SG && doc && doc.body) {
        if (!S.signGate) S.signGate = SG.createSignInGate({ document: doc, storage: null, isSignedIn: signedIn, providers: ["google", "apple"], onProvider: function (name) { try { root.location.href = "/?zab_signin=" + encodeURIComponent(name) + "#play"; } catch (e) {} }, onSignIn: function () { try { root.location.href = "/#play"; } catch (e) {} } });
        S.signGate.requireSignIn("prove", null, { camera: true });
      }
    } catch (e) {}
  }
  async function startCamera() {
    if (S.running || S.starting) return false;
    if (!S.authKnown) { // the sign-in state is still loading (a signed-in visitor on a direct ?start=1 link): wait for it, never open the camera on a guess
      S.wantCam = true; note("camNote", "Checking sign-in\u2026"); clearTimeout(S.authT);
      S.authT = setTimeout(function () { if (S.wantCam && !S.authKnown) { S.wantCam = false; showGate(); } }, 8000);
      return false;
    }
    if (!signedIn()) { showGate(); return false; }
    S.starting = true; var gen = ++S.gen; // starting guard: a double tap can't open two cameras or streams
    note("camNote", "Opening your camera\u2026");
    // Same as the other camera sessions: full screen in the tap, with the cover (the whole frame masked, the Brand Profile
    // Picture large in the middle) on screen from the first frame, before any camera picture exists.
    var C0 = cams(); if (C0) { S.quality = C0.storedQuality(); S.deviceId = C0.storedDevice(); }
    var portrait0 = !!(root.innerHeight > root.innerWidth);
    var OW = portrait0 ? (S.quality === "pro" ? 1080 : 720) : (S.quality === "pro" ? 1920 : 1280), OH = portrait0 ? (S.quality === "pro" ? 1920 : 1280) : (S.quality === "pro" ? 1080 : 720); // upright phone: an upright frame
    S.out = $("proofOut"); S.out.width = OW; S.out.height = OH; S.muted = false; setFs(true);
    compose("blanket", null, "Opening your camera\u2026 your face stays hidden until it locks.");
    try {
      var portrait = !!(root.innerHeight > root.innerWidth); // upright phone: ask for an upright picture so the stream fills the screen instead of a small landscape band in the middle
      var vc = portrait ? { width: { ideal: 720 }, height: { ideal: 1280 }, facingMode: "user" } : { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" };
      if (S.quality === "pro") vc = portrait ? { width: { ideal: 1080 }, height: { ideal: 1920 }, frameRate: { ideal: 30, max: 30 } } : { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30, max: 30 } };
      if (S.deviceId) vc.deviceId = { exact: S.deviceId };
      S.vc = vc;
      try { S.raw = await root.navigator.mediaDevices.getUserMedia({ video: vc, audio: true }); }
      catch (e0) { if (e0 && /NotAllowed|Permission|NotFound|Overconstrained/i.test(e0.name || "")) S.raw = await root.navigator.mediaDevices.getUserMedia({ video: vc, audio: false }); else throw e0; } // mic denied or missing: video-only
      if (!S.raw) S.raw = await openProveStream();
    } catch (e) { if (gen !== S.gen) return; S.starting = false; setFs(false); try { var o0 = S.out; o0.getContext("2d").clearRect(0, 0, o0.width, o0.height); } catch (x) {} note("camNote", "Camera blocked or unavailable. Allow camera access and try again."); return; }
    if (gen !== S.gen) { try { S.raw && S.raw.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} S.raw = null; return; } // left while the camera was still opening
    await attachProveVideo(S.raw);
    try { await refreshCamList(true); } catch (eCam) {}
    if (S.deviceId) {
      var openedId = "";
      try { var opened = S.raw && S.raw.getVideoTracks && S.raw.getVideoTracks()[0]; openedId = (opened && opened.getSettings && opened.getSettings().deviceId) || ""; } catch (eSet) {}
      if (openedId && openedId !== S.deviceId) {
        try {
          var switched = await openProveStream();
          try { S.raw.getTracks().forEach(function (t) { t.stop(); }); } catch (eStop) {}
          S.raw = switched;
          await attachProveVideo(switched);
        } catch (eSwitch) {}
      }
    }
    if (gen !== S.gen) { try { S.raw && S.raw.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} S.raw = null; S.vid = null; return; }
    S.snap = doc.createElement("canvas"); S.grab = doc.createElement("canvas");
    S.out.width = OW; S.out.height = OH; S.gate.reset(); if (S.motion) S.motion.reset(); S.running = true;
    compose("blanket", null, "Loading face tracking\u2026 your face stays hidden until it locks.");
    var vt = S.out.captureStream(P.fps).getVideoTracks()[0];
    S.outStream = new root.MediaStream([vt].concat(S.raw.getAudioTracks()));
    ensureDetector().catch(function () {});
    loop();
    S.startAt = Date.now(); S.startStamp = etStamp(S.startAt, true); var strip = $("proveStrip"); if (strip) strip.hidden = false; tickClock(); clearInterval(S.clockT); S.clockT = setInterval(tickClock, 250);
    wake(true); setFs(true);
    note("camNote", "Camera on. This preview is exactly what viewers see.");
    S.starting = false; S.autoTried = false; paintButtons(); paintConsent(); maybeAutoLive();
  }
  // Instant exit: the screen, the camera and the clock are put back first (nothing awaited), then the stream is ended with capped waits.
  async function stopAll() {
    if (S.clip) stopClip(); wallRemove();
    try { if (S.clipper) S.clipper.abort(); } catch (eClip) {} S.clipper = null;
    S.gen++; S.starting = false; S.liveBusy = false; S.running = false;
    clearTimeout(S.whipGrace); S.whipGrace = 0; clearTimeout(S.whipWaitT); S.whipWaitT = 0;
    try { S.raw && S.raw.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    try { S.outStream && S.outStream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    S.raw = S.outStream = null; S.vid = null;
    clearInterval(S.clockT); S.startAt = 0; var el = $("proveClock"); if (el) el.textContent = "00:00"; var strip = $("proveStrip"); if (strip) strip.hidden = true;
    wake(false); setFs(false);
    var o = S.out; if (o) { try { var x = o.getContext("2d"); x.clearRect(0, 0, o.width, o.height); } catch (e) {} }
    note("camNote", "Camera off."); paintButtons();
    await goOffline();
    leaveToHome(); // owner Dec 15: leaving the camera goes home, not back to the bare /prove.html?start=1 page
  }
  // Where leaving the prove camera lands: home. Back in history when this page was opened from the same site (the home button),
  // otherwise replace this page with "/". Never on the viewer (?watch=) page. Any failure falls back to location.href = "/".
  function leaveToHome() {
    try {
      if (watchCodeFromUrl(root.location.search)) return false;
      // Dec 16 (owner): always a fresh same-origin load of home; going back in history could land outside the app's allowed pages.
      root.location.replace("/"); return true;
    } catch (e) { try { root.location.href = "/"; } catch (e2) {} return true; }
  }
  // -- going live --
  function signalingFor() {
    if (S.sig) return S.sig;
    var host = root.location && root.location.hostname, wantLocal = /[?&]sig=local\b/.test((root.location && root.location.search) || "") && /^(localhost|127\.0\.0\.1)$/.test(host || "");
    if (wantLocal) S.sig = localSig("zab-proof-local");
    else if (S.F) S.sig = firestoreSig(S.F);
    return S.sig;
  }
  // consent: one line above Go live; tapping Go live confirms it, remembered per account on this device so the next press goes live at once
  function consentKey() { return "zd-prove-consent-" + ((S.user && S.user.uid) || "local"); }
  function hasConsent() { try { return root.localStorage.getItem(consentKey()) === "1"; } catch (e) { return false; } }
  function giveConsent() { try { root.localStorage.setItem(consentKey(), "1"); } catch (e) {} paintConsent(); }
  function paintConsent() { var l = $("proveConsentLine"); if (l) l.hidden = !!(hasConsent() || S.caster || S.whip); }
  function liveNow() { return !!(S.caster || S.whip || S.liveBusy || (S.whipSup && (S.relayHealth === "connecting" || S.relayHealth === "reconnecting" || S.relayHealth === "checking"))); }
  function paintBcast() {
    var locked = liveNow() && !!(S.caster || S.whip), q = normalizePlats(S.plats);
    S.plats = q;
    ["Page", ""].forEach(function (suf) {
      PLATS.forEach(function (k) {
        var el = $(platId(k) + suf); if (!el) return;
        el.classList.toggle("is-on", q[k]); el.setAttribute("aria-pressed", q[k] ? "true" : "false"); el.disabled = locked;
      });
    });
    paintRelay();
  }
  function platId(k) { return "proveMode" + k.charAt(0).toUpperCase() + k.slice(1); }
  function paintRelay(extra) {
    var show = S.bcast === "youtube" || (S.relayHealth && S.relayHealth !== "idle");
    var label = whipHealthLabel(S.relayHealth, extra);
    ["proveRelayBoxPage", "proveRelayBox"].forEach(function (id) { var box = $(id); if (box) box.hidden = !show; });
    ["proveRelayHealthPage", "proveRelayHealth"].forEach(function (id) { var el = $(id); if (el) el.textContent = label; });
  }
  function setPlat(k) {
    if (S.caster || S.whip) return normalizePlats(S.plats); // locked while a broadcast is up; End stream first
    S.plats = togglePlat(S.plats, k);
    var m = platsMode(S.plats);
    if (m !== S.bcast) S.relayHealth = m === "youtube" ? "checking" : "idle";
    S.bcast = m;
    paintBcast();
    if (m === "youtube") refreshRelayStatus();
    return S.plats;
  }
  function setBcastMode(mode) {
    if (S.caster || S.whip) return S.bcast; // locked while a broadcast is up; End stream first
    S.bcast = normalizeBcastMode(mode);
    S.plats = S.bcast === "youtube" ? { builtin: true, youtube: true, twitch: false, kick: false, tiktok: false } : { builtin: true, youtube: false, twitch: false, kick: false, tiktok: false };
    S.relayHealth = S.bcast === "youtube" ? "checking" : "idle";
    paintBcast();
    if (S.bcast === "youtube") refreshRelayStatus();
    return S.bcast;
  }
  function refreshRelayStatus() {
    if (S.bcast !== "youtube") return Promise.resolve(null);
    S.relayHealth = "checking"; paintRelay();
    return whipProbe().then(function (cfg) {
      if (S.bcast !== "youtube") return cfg;
      if (cfg && cfg.configured && !cfg.unreachable && isProveWhipUrl(cfg.whipUrl || WHIP_FN)) S.relayHealth = "ready";
      else S.relayHealth = (cfg && (cfg.unreachable || cfg.configured)) ? "offline" : "unset";
      paintRelay(); return cfg;
    });
  }
  // relay publish (WHIP via the youtube-whip function, lane=prove; the function never returns a user, password or key)
  function whipProbe() {
    if (!root.fetch) return Promise.resolve({ configured: false, unreachable: true });
    var ac = root.AbortController ? new root.AbortController() : null; if (ac) setTimeout(function () { try { ac.abort(); } catch (e) {} }, 8000);
    return root.fetch(relayUrlFor(S.plats), { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", signal: ac ? ac.signal : undefined }).then(function (r) { return r.ok ? r.json() : { configured: false, unreachable: true }; }).catch(function () { return { configured: false, unreachable: true }; });
  }
  function waitIce(pc) { if (pc.iceGatheringState === "complete") return Promise.resolve(); return new Promise(function (ok) { var to = setTimeout(ok, 2500); pc.onicegatheringstatechange = function () { if (pc.iceGatheringState === "complete") { clearTimeout(to); ok(); } }; }); }
  async function startWhip(stream, whipUrl) {
    if (!stream || !isProveWhipUrl(whipUrl || WHIP_FN)) throw new Error("YouTube mode only publishes to the prove relay lane.");
    var pc = new root.RTCPeerConnection({ iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }, { urls: "stun:stun.l.google.com:19302" }] });
    stream.getTracks().forEach(function (t) { pc.addTransceiver(t, { direction: "sendonly", streams: [stream] }); });
    try {
      var offer = await pc.createOffer(); await pc.setLocalDescription(offer); await waitIce(pc);
      var ac = root.AbortController ? new root.AbortController() : null, to = ac ? setTimeout(function () { try { ac.abort(); } catch (e) {} }, 12000) : 0;
      var r = await root.fetch(whipUrl || WHIP_FN, { method: "POST", headers: { "Content-Type": "application/sdp" }, body: (pc.localDescription && pc.localDescription.sdp) || offer.sdp, signal: ac ? ac.signal : undefined }); clearTimeout(to);
      if (!r.ok) throw new Error("Relay returned " + r.status);
      var ans = await r.text(); if (!/^v=0/.test(ans)) throw new Error("The relay isn't connected yet.");
      await pc.setRemoteDescription({ type: "answer", sdp: ans });
      return { pc: pc, session: r.headers.get("Location") || "" };
    } catch (e) { try { pc.close(); } catch (x) {} throw e; }
  }
  function watchWhip(w, gen) {
    if (!w || !w.pc) return;
    w.pc.onconnectionstatechange = function () {
      if (gen !== S.gen || !S.whip || S.whip.pc !== w.pc) return;
      var st = w.pc.connectionState;
      if (st === "connected") { clearTimeout(S.whipGrace); S.whipGrace = 0; S.relayHealth = "live"; paintRelay(); return; }
      if (st === "failed") { clearTimeout(S.whipGrace); S.whipGrace = 0; onWhipDrop(gen); return; }
      if (st === "disconnected") {
        clearTimeout(S.whipGrace);
        S.whipGrace = setTimeout(function () {
          S.whipGrace = 0;
          if (gen !== S.gen || !S.whip || S.whip.pc !== w.pc) return;
          if (w.pc.connectionState !== "connected" && w.pc.connectionState !== "completed") onWhipDrop(gen);
        }, WHIP_RETRY.graceMs);
      }
    };
  }
  function onWhipDrop(gen) {
    if (gen !== S.gen || !S.whipSup || S.bcast !== "youtube") return;
    S.relayHealth = "reconnecting"; paintRelay(); note("liveNote", "YouTube relay dropped. Reconnecting\u2026 your face stays covered.");
    S.whipSup.dropped().then(function (r) {
      if (gen !== S.gen) return;
      if (r && r.ok) { S.liveAt = S.liveAt || Date.now(); paintLive(); paintButtons(); paintConsent(); paintBcast(); }
    }).catch(function () {});
  }
  async function goRelay(gen) {
    if (S.whip || !S.outStream || !root.RTCPeerConnection) return false;
    if (S.whipSup) try { await S.whipSup.stop(); } catch (e) {}
    var sup = createWhipSupervisor({
      retry: WHIP_RETRY,
      fallbackOnStart: false, // start failure is handled by goLive: instant Built-in fallback, camera stays up
      probe: whipProbe,
      connect: async function (cfg) {
        var base = (cfg && isProveWhipUrl(cfg.whipUrl) ? cfg.whipUrl : WHIP_FN);
        var dd = externalDests(S.plats);
        var w = await startWhip(S.outStream, dd.length && !/[?&]dest=/.test(base) ? base + (base.indexOf("?") >= 0 ? "&" : "?") + "dest=" + dd.join(",") : base);
        if (gen !== S.gen) { try { w.pc.close(); } catch (x) {} if (w.session) { try { root.fetch(w.session, { method: "DELETE", keepalive: true }).catch(function () {}); } catch (x) {} } throw new Error("left"); }
        watchWhip(w, gen); S.whip = w; return w;
      },
      disconnect: async function (w) {
        if (!w) return;
        if (S.whip === w) S.whip = null;
        try { w.pc.onconnectionstatechange = null; } catch (e) {}
        try { w.pc.close(); } catch (e) {}
        if (w.session) { try { root.fetch(w.session, { method: "DELETE", keepalive: true }).catch(function () {}); } catch (e) {} }
      },
      fallback: async function () { if (gen === S.gen) await fallbackToBuiltin(gen, "YouTube relay stayed offline. Switched to the Built-in Zabbadat link. Your face stays covered."); },
      onHealth: function (h, extra) { S.relayHealth = h; S.relayNote = whipHealthLabel(h, extra); paintRelay(extra); },
      wait: function (ms) { return new Promise(function (ok) { clearTimeout(S.whipWaitT); S.whipWaitT = setTimeout(ok, ms); }); }
    });
    S.whipSup = sup;
    var started = await sup.start();
    if (gen !== S.gen) { try { await sup.stop(); } catch (e) {} S.whip = null; return false; }
    if (started && started.ok) { S.relayNote = "relay on"; return true; }
    S.whip = null; S.relayNote = S.relayHealth === "unset" ? "relay not set up" : (S.relayNote || "relay unreachable");
    return false;
  }
  async function stopRelay() {
    clearTimeout(S.whipGrace); S.whipGrace = 0; clearTimeout(S.whipWaitT); S.whipWaitT = 0;
    var sup = S.whipSup; S.whipSup = null;
    if (sup) try { await sup.stop(); } catch (e) {}
    var y = S.whip; S.whip = null; if (!y) { S.relayHealth = S.bcast === "youtube" ? S.relayHealth : "idle"; return; }
    try { y.pc.onconnectionstatechange = null; } catch (e) {}
    try { y.pc.close(); } catch (e) {}
    if (y.session) { try { root.fetch(y.session, { method: "DELETE", keepalive: true }).catch(function () {}); } catch (e) {} } // not awaited: leaving never waits on the relay
  }
  async function startBuiltin(gen) {
    var sig = signalingFor(), ZL = root.ZabbaLive;
    var uid = (S.user && S.user.uid) || "local", code = genCode();
    if (!(sig && ZL && root.RTCPeerConnection)) { S.p2pErr = S.p2pErr || "failed"; return false; }
    try {
      await sig.setRoot(code, { uid: uid, action: "any", cover: S.coverKind, expireAt: Date.now() + 12 * 3600000 });
      if (gen !== S.gen) return false; // left while signaling was opening
      var cst = ZL.caster(sig, { onViewers: function (n) { S.viewers = n; paintLive(); } }); S.caster = cst;
      await cst.start({ code: code, seat: 0, uid: uid, stream: S.outStream, facing: S.facing || "user", muted: S.muted });
      applyProveBitrate();
      if (gen !== S.gen) { capped((async function () { return cst.stop(); })(), 3000); if (S.caster === cst) S.caster = null; return false; }
      S.code = code; return true;
    } catch (e) { S.caster = null; S.code = ""; S.p2pErr = (e && e.code === "permission-denied") ? "permission" : ((e && e.message) || "failed"); return false; }
  }
  async function fallbackToBuiltin(gen, why) {
    if (gen !== S.gen || S.fallbackBusy) return false;
    S.fallbackBusy = true;
    try {
      await stopRelay();
      if (gen !== S.gen) return false;
      S.bcast = "builtin"; S.relayHealth = "fallback"; paintBcast();
      var ok = S.caster ? true : await startBuiltin(gen);
      if (gen !== S.gen) return false;
      if (ok) { S.liveAt = S.liveAt || Date.now(); paintLive(); if (S.code) wallSync(); note("liveNote", why || "YouTube relay unreachable. Switched to the Built-in Zabbadat link. Your face stays covered."); }
      else note("liveNote", "YouTube relay unreachable, and the Built-in link could not start. The camera stays on and your face stays covered.");
      paintButtons(); paintConsent();
      return ok;
    } finally { if (gen === S.gen) S.fallbackBusy = false; }
  }
  async function goLive() {
    if (!S.running || S.liveBusy || S.caster || S.whip) return;
    var sig = signalingFor();
    if (!(S.user && S.user.uid) && !(sig && sig.local)) { note("liveNote", "Sign in on the home page to go live."); return; }
    S.liveBusy = true; var gen = S.gen; giveConsent(); // starting guard: a double tap can't open two streams
    var p2p = false;
    note("liveNote", "Going live\u2026");
    try {
      if (S.bcast === "youtube") {
        var relay = await goRelay(gen); if (gen !== S.gen) return;
        if (relay) {
          // Native Zabbadat streaming stays on: always start the watch link / Hive listing alongside any simulcast.
          var alsoP2p = await startBuiltin(gen); if (gen !== S.gen) return; if (alsoP2p && S.code) wallSync();
          S.liveAt = Date.now(); if (S.clip) { S.clip.live = true; S.clip.source = "youtube"; } paintLive();
        }
        else {
          var fell = await fallbackToBuiltin(gen, "YouTube relay unreachable. Switched to the Built-in Zabbadat link. Your face stays covered.");
          if (gen !== S.gen) return;
          if (!fell) note("liveNote", "Couldn't go live: " + (S.p2pErr === "permission" ? "permission was denied for the watch link" : (S.relayNote || S.p2pErr || "try again")) + ". The camera stays on and your face stays covered.");
        }
      } else {
        p2p = await startBuiltin(gen); if (gen !== S.gen) return;
        if (p2p) { S.liveAt = Date.now(); if (S.clip) { S.clip.live = true; S.clip.source = "hive"; } paintLive(); }
        if (p2p && S.code) wallSync();
        else note("liveNote", "Couldn't go live: " + (S.p2pErr === "permission" ? "permission was denied for the watch link" : (S.p2pErr || "try again")) + ".");
      }
      if (gen === S.gen && (S.caster || S.whip)) autoStartLiveClip();
    } finally { if (gen === S.gen) S.liveBusy = false; paintButtons(); paintConsent(); paintBcast(); }
    if (gen === S.gen && (S.caster || S.whip)) startLiveClipper();
  }
  async function goOffline() { finishLiveClip(); wallRemove(); var c = S.caster; S.caster = null; S.liveAt = 0; S.code = ""; S.viewers = 0;
    try { if (S.clipper) S.clipper.abort(); } catch (eClip) {}
    S.clipper = null;
    if (c) await capped((async function () { return c.stop(); })(), 3000); await stopRelay(); S.relayHealth = S.bcast === "youtube" ? "ready" : "idle"; paintLive(); paintButtons(); paintConsent(); paintBcast();
  }
  function maybeAutoLive() { if (S.running && !S.autoTried && S.user && S.user.uid && hasConsent()) { S.autoTried = true; goLive(); } }
  function wireLiveBoxExpand() { var box = $("proofLiveBox"); if (!box || box.__expand) return; box.__expand = true; box.addEventListener("click", function (e) { if (e.target && e.target.closest && e.target.closest("a,button")) return; box.classList.toggle("expanded"); }); }
  function paintLive() {
    var box = $("proofLiveBox"); if (!box) return;
    box.hidden = !S.code;
    paintRelay();
    if (!S.code && S.whip) { note("liveNote", "You're live on YouTube via the relay. Your face stays covered."); return; }
    if (S.code) {
      var origin = (root.location && /^https?:/.test(root.location.protocol)) ? root.location.origin : "https://www.zabbadat.com";
      var link = origin + "/prove.html" + "?watch=" + S.code + (S.sig && S.sig.local ? "&sig=local" : "");
      $("proofCode").textContent = S.code; var a = $("proofLink"); a.href = link; a.textContent = link;
      $("proofViewers").textContent = S.viewers === 1 ? "1 viewer" : S.viewers + " viewers";
      if (S.wallCode === S.code) wallBeat();
      note("liveNote", S.relayHealth === "fallback" ? "You're live on the Built-in Zabbadat link. Your face stays covered." : "You're live. Anyone with the link can watch. Your face stays covered.");
    } else if (!S.whip) note("liveNote", "");
  }
  function setMuted(m) {
    S.muted = !!m;
    try { if (S.raw) S.raw.getAudioTracks().forEach(function (t) { t.enabled = !S.muted; }); } catch (e) {}
    try { if (S.caster && S.caster.setMuted) S.caster.setMuted(S.muted); } catch (e) {}
    paintButtons();
  }
  function paintButtons() {
    var cam = $("proofCamBtn"), live = $("proofLiveBtn");
    if (cam) cam.textContent = S.running ? "Stop camera" : "Prove it non-robot";
    if (live) { live.disabled = !S.running; live.textContent = (S.caster || S.whip) ? "End stream" : "Go live"; }
    var mu = $("proveMuteBtn"); if (mu) { mu.hidden = !S.running; mu.textContent = S.muted ? "Unmute" : "Mute"; mu.setAttribute("aria-pressed", S.muted ? "true" : "false"); }
    var stop = $("proveStopBtn"); if (stop) stop.hidden = !S.running;
    var cb = $("proveClipBtn"); if (cb) { cb.hidden = !S.running; var liveB = !!(S.caster || S.whip), lbl = liveB ? (S.clip ? "Stop & save clip" : "Save clip") : (S.clip ? "Stop recording" : "Record");
    var cl = cb.querySelector(".pv-ic-lbl"); if (cl) cl.textContent = lbl; else cb.textContent = lbl; cb.setAttribute("aria-pressed", S.clip ? "true" : "false"); }
    var c30 = $("proveClip30Btn"); if (c30) { var liveNow = !!(S.caster || S.whip); c30.hidden = !liveNow; c30.disabled = !liveNow; }
    var opt = $("hiveWallOptRow"); if (opt) opt.hidden = !S.running;
    var wrap = $("proveWrap"); if (wrap) wrap.classList.toggle("is-live", !!(S.caster || S.whip));
    if (wrap) wrap.classList.toggle("is-rec", !!(S.clip && !(S.caster || S.whip))); // Record-only mode: same clear-out, no broadcast // full clear-out of setup controls while live
    paintBcast();
  }
  function note(id, t) { var el = $(id); if (el) el.textContent = t || ""; }


  // ===================================== Dec 21 (local): Hive live wall listing, Share, Save clip =====================================
  // -- Live Now in the Hive directory (opt-in) --
  function wallOptedIn() { var b = $("hiveWallOptRow"); return !!(b && b.getAttribute("aria-checked") === "true"); }
  function wallFs() { var F = S.F; return F && F.db && F.doc && F.setDoc ? F : null; }
  function wallPic() {
    var src = ""; try { src = S.coverImg && S.coverOk ? (S.coverImg.getAttribute("src") || "") : ""; } catch (e) {}
    try { if (/^https?:/.test(src)) { var u = new root.URL(src); if (u.origin === root.location.origin) src = u.pathname; } } catch (e) {}
    var thumb = "";
    if (!/^\//.test(src) && S.coverImg && S.coverOk) {
      try {
        var c = doc.createElement("canvas"); c.width = c.height = 128; var x = c.getContext("2d");
        var iw = S.coverImg.naturalWidth || 128, ih = S.coverImg.naturalHeight || 128, k = Math.max(128 / iw, 128 / ih);
        x.fillStyle = "#0b0d1a"; x.fillRect(0, 0, 128, 128); x.drawImage(S.coverImg, (128 - iw * k) / 2, (128 - ih * k) / 2, iw * k, ih * k);
        thumb = c.toDataURL("image/jpeg", 0.75);
      } catch (e) { thumb = ""; }
    }
    var pic = wallPicFrom(src, thumb);
    return /^\/[A-Za-z0-9._\/-]+\.(png|webp|jpe?g)$/.test(pic) || (/^data:image\/(png|jpeg|webp);base64,/.test(pic) && pic.length <= 60000) ? pic : "/zd-square.png";
  }
  function wallUid() { return (S.user && S.user.uid) || (S.F && S.F.auth && S.F.auth.currentUser && S.F.auth.currentUser.uid) || ""; }
  function wallPublish() {
    var F = wallFs(); if (!S.code || !wallOptedIn()) return;
    if (!F || !F.serverTimestamp) { note("liveNote", "You're live. Anyone with the link can watch. Your face stays covered. (The Hive live wall listing isn't available right now.)"); return; }
    var uid = wallUid(); if (!uid) { note("liveNote", "You're live. Sign in to list this stream on the Hive live wall."); return; }
    var code = S.code;
    if (S.wallCode === code) { wallBeat(); return; }
    S.wallCode = code;
    Promise.resolve().then(function () { return F.setDoc(F.doc(F.db, WALL_COLL, code), { uid: uid, code: code, pic: wallPic(), viewers: Math.max(0, Math.floor(S.viewers || 0)), startedAt: F.serverTimestamp(), updatedAt: F.serverTimestamp(), label: wallLabel(), kind: wallKind() }); })
      .then(function () { if (S.wallCode !== code) { wallDelete(code); return; } clearInterval(S.wallT); S.wallT = setInterval(wallBeat, WALL_HEARTBEAT_MS); },
        function (err) { if (S.wallCode === code) S.wallCode = ""; note("liveNote", "You're live. Anyone with the link can watch. Your face stays covered. (Hive live wall listing failed: " + ((err && err.message) || "write rejected") + ")"); });
  }
  function wallBeat() {
    var F = wallFs(); if (!F || !S.wallCode || !F.updateDoc) return;
    var code = S.wallCode;
    Promise.resolve().then(function () { return F.updateDoc(F.doc(F.db, WALL_COLL, code), { pic: wallPic(), viewers: Math.max(0, Math.floor(S.viewers || 0)), updatedAt: F.serverTimestamp() }); }).catch(function (err) { note("liveNote", "Hive live wall heartbeat failed: " + ((err && err.message) || "update rejected")); });
  }
  function wallDelete(code) {
    var F = wallFs(); if (!F || !code || !F.deleteDoc) return;
    try { Promise.resolve(F.deleteDoc(F.doc(F.db, WALL_COLL, code))).catch(function () {}); } catch (e) {}
  }
  function wallRemove() { clearInterval(S.wallT); S.wallT = 0; var c = S.wallCode; S.wallCode = ""; if (c) wallDelete(c); }
  function wallSync() { if (S.code && wallOptedIn()) wallPublish(); else wallRemove(); }

  // -- Share the watch link --
  function copyLink(t, msg) {
    var done = function () { note("liveNote", msg || "Link copied."); };
    try { var cb = root.navigator.clipboard; if (cb && typeof cb.writeText === "function") { var p = cb.writeText(t); if (p && p.then) p.then(done, function () { fallbackCopy(t); done(); }); else done(); return; } } catch (e) {}
    fallbackCopy(t); done();
  }
  function fallbackCopy(t) { try { var ta = doc.createElement("textarea"); ta.value = t; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0"; doc.body.appendChild(ta); ta.select(); doc.execCommand("copy"); doc.body.removeChild(ta); } catch (e) {} }
  function shareLink() {
    var t = $("proofLink") ? $("proofLink").href : ""; if (!t) return;
    if (sharePlan(root.navigator) === "share") {
      try { var p = root.navigator.share(sharePayload(t)); if (p && p.catch) p.catch(function (e) { if (!isShareCancel(e)) copyLink(t); }); return; } catch (e) {}
    }
    copyLink(t);
  }
  function platformTap(platform) {
    var t = $("proofLink") ? $("proofLink").href : ""; if (!t) return;
    if (platform !== "x") copyLink(t, "Link copied. Paste it into your " + ({ tiktok: "TikTok", instagram: "Instagram", youtube: "YouTube" }[platform] || "post") + ".");
    var u = platformShareUrl(platform, t); if (u) { try { root.open(u, "_blank", "noopener"); } catch (e) {} }
  }

  // -- Save clip: MediaRecorder on the covered output canvas only --
  function clipNote(t) { note("clipNote", t); }
  function startClip(opts) {
    if (S.clip || !S.running) return;
    if (!clipSupported(root)) { clipNote("This browser can't save clips. Try the latest Safari, Chrome or Edge."); return; }
    var out = $("proofOut"); if (!out || !out.captureStream) { clipNote("This browser can't save clips."); return; }
    var cs;
    try { cs = out.captureStream(CLIP_FPS); } catch (e) { clipNote("This browser can't save clips."); return; } // the covered canvas viewers see, never the raw camera
    var tracks = clipTracks(cs, S.raw, S.muted);
    var type = pickClipType(root.MediaRecorder), mr;
    try { var clipBps = (cams() && S.quality === "pro") ? cams().clipBitrate("pro") : CLIP_VIDEO_BPS; var ms = new root.MediaStream(tracks); mr = type ? new root.MediaRecorder(ms, { mimeType: type, videoBitsPerSecond: clipBps, audioBitsPerSecond: CLIP_AUDIO_BPS }) : new root.MediaRecorder(ms, { videoBitsPerSecond: clipBps, audioBitsPerSecond: CLIP_AUDIO_BPS }); }
    catch (e) { try { cs.getVideoTracks().forEach(function (t) { t.stop(); }); } catch (x) {} clipNote("This browser can't save clips."); return; }
    var rec = { mr: mr, chunks: [], bytes: 0, capped: false, auto: !!(opts && opts.auto), cs: cs, type: type || mr.mimeType || "video/webm",
      startedAt: Date.now(), cover0: S.frames.cover, blanket0: S.frames.blanket,
      live: !!(S.caster || S.whip), source: S.whip ? "youtube" : (S.caster ? "hive" : "record") };
    mr.ondataavailable = function (e) {
      if (e.data && e.data.size) { rec.chunks.push(e.data); rec.bytes += e.data.size; }
      if (!rec.capped && rec.bytes >= CLIP_MAX_BYTES) { rec.capped = true; try { if (mr.state !== "inactive") mr.stop(); } catch (x) {} } // memory cap: finalize cleanly, keep what was recorded
    };
    mr.onstop = function () { try { rec.cs.getVideoTracks().forEach(function (t) { t.stop(); }); } catch (e) {} if (S.clip === rec) S.clip = null; finishClip(rec); paintButtons(); };
    try { mr.start(1000); } catch (e) { clipNote("Couldn't start the clip. Try again."); return; }
    S.clip = rec; hideClipBox(); clipNote(rec.auto ? "Recording your live stream\u2026 it saves when you tap End stream. Your covered picture is what gets saved." : "Recording\u2026 your covered picture is what gets saved."); paintButtons();
  }
  function stopClip() { var rec = S.clip; if (!rec) return; clipNote("Saving clip\u2026"); try { if (rec.mr.state !== "inactive") rec.mr.stop(); } catch (e) {} }
  function finishClip(rec) {
    var blob = new Blob(rec.chunks, { type: (rec.type || "video/webm").split(";")[0] });
    if (!blob.size) { clipNote("The clip was empty. Try again."); return; }
    var name = clipFileName(blob.type), file = null;
    try { file = new root.File([blob], name, { type: blob.type }); } catch (e) { file = blob; }
    if (S.clipUrl) { try { root.URL.revokeObjectURL(S.clipUrl); } catch (e) {} }
    S.clipUrl = root.URL.createObjectURL(blob); S.clipFile = file; S.clipName = name;
    var box = $("clipBox"), sv = $("clipSaveLink"), sh = $("clipShareBtn"), tx = $("clipBoxText");
    if (sv) { sv.href = S.clipUrl; sv.download = name; }
    var canFiles = canShareClipFile(root.navigator, file);
    if (sh) sh.hidden = !canFiles;
    if (box) box.hidden = false;
    if (tx) tx.textContent = rec.auto ? "Stream recording ready. Trim start and end." : "Clip ready. Your face stays covered.";
    try {
      if (root.ZabProveZa && root.ZabProveZa.onClipReady) {
        var liveNow = !!(S.caster || S.whip);
        root.ZabProveZa.onClipReady({
          id: root.ZabProveZa.newClipId ? root.ZabProveZa.newClipId() : String(Date.now()),
          ms: Math.max(0, Date.now() - (rec.startedAt || Date.now())),
          coverFrames: Math.max(0, (S.frames.cover || 0) - (rec.cover0 || 0)),
          blanketFrames: Math.max(0, (S.frames.blanket || 0) - (rec.blanket0 || 0)),
          live: rec.live || liveNow,
          source: liveNow ? (S.whip ? "youtube" : "hive") : (rec.source || "record")
        });
      }
    } catch (eZa) {}
    S.clipBlob = blob;
    showTrimForBlob(blob);
    clipNote("");
    var webm = !/mp4/i.test(blob.type || "") ? " Saved as WebM. Some apps need MP4." : "";
    var ready = (rec.capped ? "Clip reached the 150 MB on-device limit and was saved up to that point. " : "") + (rec.auto ? "Stream ended. Drag start and end to trim, then tap Save clip. " : "") + (canFiles ? "Clip ready. Tap Save clip or Share clip. Your face stays covered." : "Clip ready. Tap Save clip to download. Your face stays covered.") + webm;
    clipNote(ready);
  }
  // Dec 21 (owner): Go live -> End stream is recorded automatically on this device (covered canvas + mic when unmuted), never uploaded.
  function autoStartLiveClip() {
    if (S.clip || !S.running || !(S.caster || S.whip)) return false;
    if (!clipSupported(root)) return false;
    startClip({ auto: true });
    return !!(S.clip && S.clip.auto);
  }
  function finishLiveClip() {
    if (!S.clip) return false;
    clipNote("Saving your stream recording\u2026");
    stopClip(); // onstop -> finishClip shows the Share / Save clip box
    return true;
  }
  function hideClipBox() { var box = $("clipBox"); if (box) box.hidden = true; try { if (root.ZabProveZa && root.ZabProveZa.hidePill) root.ZabProveZa.hidePill(); } catch (e) {} try { if (S.trimUi) S.trimUi.hide(); } catch (e2) {} }
  function clipApi() { return root.ZabProveClip || null; }
  function startLiveClipper() {
    var C = clipApi(); if (!C || !C.createLiveClipper) return;
    try { if (S.clipper) S.clipper.abort(); } catch (e) {}
    S.clipper = C.createLiveClipper({ canvas: function () { return $("proofOut"); }, raw: function () { return S.raw; }, muted: function () { return S.muted; } });
    S.clipper.startLive();
  }
  function presentClipBlob(blob, tag) {
    if (!blob || !blob.size) { clipNote("The clip was empty. Try again."); return; }
    var name = (clipApi() && clipApi().clipFileName) ? clipApi().clipFileName(blob.type, new Date(), tag === "last30" ? "30s" : (tag === "trim" ? "trim" : "")) : clipFileName(blob.type);
    var file = null; try { file = new root.File([blob], name, { type: blob.type }); } catch (e) { file = blob; }
    if (S.clipUrl) { try { root.URL.revokeObjectURL(S.clipUrl); } catch (e) {} }
    S.clipUrl = root.URL.createObjectURL(blob); S.clipFile = file; S.clipName = name; S.clipBlob = blob;
    var box = $("clipBox"), sv = $("clipSaveLink"), sh = $("clipShareBtn"), tx = $("clipBoxText");
    if (sv) { sv.href = S.clipUrl; sv.download = name; }
    var canFiles = canShareClipFile(root.navigator, file);
    if (sh) sh.hidden = !canFiles;
    if (box) box.hidden = false;
    if (tx) tx.textContent = tag === "last30" ? "Last 30 seconds ready. Share or download." : (tag === "trim" ? "Trim ready. Share or download." : "Clip ready. Your face stays covered.");
    showTrimForBlob(blob);
    var webm = !/mp4/i.test(blob.type || "") ? " Saved as WebM. Some apps need MP4." : "";
    if (tag === "last30") clipNote("Last 30 seconds ready. Tap Save clip or Share clip." + webm);
    else if (tag === "trim") clipNote("Trim ready. Tap Save clip or Share clip." + webm);
    else clipNote("Clip ready. Tap Save clip or Share clip. Your face stays covered." + webm);
  }
  function showTrimForBlob(blob) {
    var C = clipApi(); if (!C || !C.bindTrimUi) return;
    S.clipBlob = blob;
    if (!S.trimUi) S.trimUi = C.bindTrimUi(function () { return S.clipBlob; }, function (r) { if (r && r.blob) presentClipBlob(r.blob, "trim"); });
    S.trimUi.show(blob);
  }
  function clipLast30() {
    if (!(S.caster || S.whip)) { clipNote("Go live to clip the last 30 seconds."); return; }
    clipNote("Saving the last 30 seconds\u2026 the live stream stays on.");
    if (!S.clipper) startLiveClipper();
    if (!S.clipper) { clipNote("This browser can't save clips. Try the latest Safari, Chrome or Edge."); return; }
    S.clipper.clipLast30().then(function (r) { if (!(S.caster || S.whip)) return; if (r && r.blob) presentClipBlob(r.blob, "last30"); });
  }
  function appleMobile() {
    try { return /iP(hone|ad|od)/.test(root.navigator.userAgent || "") || (root.navigator.platform === "MacIntel" && root.navigator.maxTouchPoints > 1); } catch (e) { return false; }
  }
  function downloadClipFile() {
    var sv = $("clipSaveLink"), file = S.clipFile;
    if (!file || !sv || !sv.href) { clipNote("Couldn't save the clip. Try Share clip."); return; }
    clipNote("Saving clip to your downloads\u2026");
    var a = doc.createElement("a");
    a.href = sv.href; a.download = sv.getAttribute("download") || S.clipName || "zabbadat-clip";
    a.rel = "noopener"; doc.body.appendChild(a); a.click(); a.remove();
  }
  function saveClipTap(e) {
    var file = S.clipFile; if (!file) { clipNote("No clip to save yet."); return; }
    clipNote("Saving clip\u2026");
    if (canShareClipFile(root.navigator, file) && (appleMobile() || !(e && e.currentTarget && e.currentTarget.download))) {
      if (e && e.preventDefault) e.preventDefault();
      shareClipFile();
      return;
    }
    downloadClipFile();
  }
  // Share tap: open the system sheet directly (no await first) so iOS keeps the user gesture, same as rec.js.
  // A non-cancel share failure downloads once. It must not click Save clip, or Apple Save would re-enter share.
  function shareClipFile() {
    var file = S.clipFile; if (!file) return;
    if (canShareClipFile(root.navigator, file)) {
      try {
        var p = root.navigator.share({ files: [file], title: "Zabbadat", text: SHARE_TEXT });
        if (p && p.catch) p.catch(function (e) { if (!isShareCancel(e)) downloadClipFile(); });
        return;
      } catch (e) { if (!isShareCancel(e)) downloadClipFile(); return; }
    }
    downloadClipFile();
  }

  // -- viewer --
  function startViewer(code) {
    var sig = signalingFor(), ZL = root.ZabbaLive, v = $("proofWatchVid");
    $("proofWatchCode").textContent = code;
    if (v) { v.muted = true; v.autoplay = true; v.playsInline = true; v.setAttribute("playsinline", ""); v.setAttribute("webkit-playsinline", ""); }
    if (!sig || !ZL || !root.RTCPeerConnection) {
      S.watchWait = code; note("watchNote", S.F ? "Live video isn't available in this browser." : "Connecting\u2026");
      return;
    }
    S.watchWait = "";
    S.viewer = ZL.viewer(sig, { by: S.user ? S.user.uid : null,
      // zabba-live hands over one MediaStream per track (video and voice arrive separately): merge them into one stream
      onStream: function (seat, st) { if (seat !== 0) return;
        if (!st) { v.srcObject = null; S.watchStream = null; return; }
        var ms = S.watchStream || (S.watchStream = new root.MediaStream());
        (st.getTracks ? st.getTracks() : []).forEach(function (t) { ms.getTracks().forEach(function (o) { if (o.kind === t.kind && o !== t) ms.removeTrack(o); }); if (ms.getTracks().indexOf(t) < 0) ms.addTrack(t); });
        if (v.srcObject !== ms) v.srcObject = ms; var p = v.play(); if (p && p.catch) p.catch(function () { note("watchNote", "Tap Turn sound on to start the live feed."); }); },
      onState: function (seat, s) { if (seat !== 0) return; note("watchNote", { offline: "Not live right now. This page connects when the stream starts.", connecting: "Connecting\u2026", live: "Live", full: "This stream is full right now.", failed: "Couldn't connect. Retrying\u2026" }[s] || s); } });
    S.viewer.watch(code);
    var repEl = $("proofReport"); if (repEl) repEl.href = "mailto:zabbadat@gmail.com?subject=" + encodeURIComponent("Report prove stream " + code);
  }

  // -- wiring --
  api.setUser = function (u) {
    var was = signedIn(); S.user = u && u.uid ? u : null; S.authKnown = true; applyCover(); paintConsent();
    if (S.wantCam) { S.wantCam = false; clearTimeout(S.authT); if (signedIn()) startCamera(); else showGate(); } // a direct ?start=1 link waited for this
    else if (was && !signedIn() && (S.running || S.starting)) stopAll(); // signed out while on camera: the camera and the stream stop
    maybeAutoLive();
  };
  api.setFirestore = function (F) { S.F = F; if (S.watchWait) startViewer(S.watchWait); };
  api.startCamera = startCamera; api.stopAll = stopAll; api.goLive = goLive; api.goOffline = goOffline; api.ensureDetector = ensureDetector;
  api.setPlat = setPlat; api.plats = function () { return normalizePlats(S.plats); }; api.setBcastMode = setBcastMode; api.bcastMode = function () { return S.bcast; }; api.refreshRelayStatus = refreshRelayStatus;
  function wire() {
    var code = watchCodeFromUrl(root.location && root.location.search);
    var host = $("proofHost"), watch = $("proofWatch");
    if (code) { if (host) host.hidden = true; if (watch) watch.hidden = false; setTimeout(function () { startViewer(code); }, 0); return; }
    applyCover();
    wireLiveBoxExpand();
    var mu = $("proveMuteBtn"); if (mu) mu.addEventListener("click", function () { setMuted(!S.muted); });
    try { var L0 = lib(); if (L0 && L0.onPicture) L0.onPicture(function () { applyCover(); }); } catch (e) {}
    var cam = $("proofCamBtn"); if (cam) cam.addEventListener("click", function () { if (S.running) stopAll(); else startCamera(); });
    var sb = $("proveStopBtn"); if (sb) sb.addEventListener("click", function () { stopAll(); });
    var xb = $("proveExitX"); if (xb) xb.addEventListener("click", function () { stopAll(); }); // always-visible exit: stops the camera and the stream and restores the page
    doc.addEventListener("keydown", function (e) { if (e.key === "Escape" && S.fs) stopAll(); });
    doc.addEventListener("visibilitychange", function () { if (!doc.hidden && S.running) wake(true); });
    var live = $("proofLiveBtn"); if (live) live.addEventListener("click", function () { if (S.caster || S.whip) goOffline(); else goLive(); });
    function bindCamUi(pickId, flipId, qualId) {
      var pick = $(pickId), flip = $(flipId), qual = $(qualId);
      if (pick) pick.addEventListener("change", function () { S.deviceId = pick.value || ""; if (cams()) cams().saveDevice(S.deviceId, null, true); if (S.running) restartProveCamera(); });
      if (flip) flip.addEventListener("click", function () { S.facing = S.facing === "environment" ? "user" : "environment"; S.deviceId = ""; if (cams()) cams().saveDevice(""); if (S.running) restartProveCamera(); });
      if (qual) qual.addEventListener("change", function () { S.quality = qual.value === "pro" ? "pro" : "standard"; if (cams()) cams().saveQuality(S.quality); if (S.running) restartProveCamera(); else { ["proveQuality", "proveQualityPage"].forEach(function (id) { var q = $(id); if (q) q.value = S.quality; }); } });
    }
    bindCamUi("proveCamPick", "proveCamFlip", "proveQuality");
    bindCamUi("proveCamPickPage", "proveCamFlipPage", "proveQualityPage");
    try { if (cams()) { S.quality = cams().storedQuality(); S.deviceId = cams().storedDevice(); } refreshCamList(false); } catch (eList) {}
    try { if (root.navigator.mediaDevices && root.navigator.mediaDevices.addEventListener) root.navigator.mediaDevices.addEventListener("devicechange", function () { refreshCamList(true).then(function () { if (S.running) restartProveCamera(); }); }); } catch (eDev) {}
    ["Page", ""].forEach(function (suf) {
      PLATS.forEach(function (k) { var el = $(platId(k) + suf); if (el) el.addEventListener("click", function () { setPlat(k); }); });
    });
    var cp = $("proofCopy"); if (cp) cp.addEventListener("click", function () { var t = $("proofLink").href; try { root.navigator.clipboard.writeText(t); note("liveNote", "Link copied."); } catch (e) {} });
    var shb = $("proofShare"); if (shb) shb.addEventListener("click", shareLink);
    Array.prototype.forEach.call(doc.querySelectorAll("[data-share-platform]"), function (b) { b.addEventListener("click", function () { platformTap(b.getAttribute("data-share-platform")); }); });
    var opt = $("hiveWallOptRow"); if (opt) { opt.setAttribute("aria-checked", "true"); opt.addEventListener("click", function () { var on = opt.getAttribute("aria-checked") !== "true"; opt.setAttribute("aria-checked", on ? "true" : "false"); wallSync(); if (S.code) note("liveNote", on ? "You're live and listed on the Hive live wall." : "You're live. Anyone with the link can watch. Your face stays covered."); }); }
    var clb = $("proveClipBtn"); if (clb) clb.addEventListener("click", function () { if (S.clip) stopClip(); else startClip(); });
    var c30 = $("proveClip30Btn"); if (c30) c30.addEventListener("click", clipLast30);
    var csv = $("clipSaveLink"); if (csv) csv.addEventListener("click", saveClipTap);
    var csb = $("clipShareBtn"); if (csb) csb.addEventListener("click", function () { clipNote("Opening share\u2026"); shareClipFile(); });
    var cdb = $("clipDoneBtn"); if (cdb) cdb.addEventListener("click", hideClipBox);
    root.addEventListener("pagehide", function () { try { S.raw && S.raw.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} if (S.caster) S.caster.stop(); clearTimeout(S.whipGrace); clearTimeout(S.whipWaitT); if (S.whipSup) try { S.whipSup.stop(); } catch (e) {} if (S.whip) { try { S.whip.pc.close(); } catch (e) {} if (S.whip.session) { try { root.fetch(S.whip.session, { method: "DELETE", keepalive: true }); } catch (e) {} } } wallRemove(); });
    paintButtons();
  }
  // Home page loads this file for the shared helpers (workout Go live). Only the prove page wires the camera UI.
  function provePage() {
    try { if (doc.querySelector && (doc.querySelector("#proofHost") || doc.querySelector("#proofWatch"))) return true; } catch (e) {}
    try {
      var path = String((root.location && (root.location.pathname || root.location.href)) || "");
      if (/prove(\.html)?([?#]|$)/i.test(path) || /\/prove(\.html)?$/i.test(path.split("?")[0])) return true;
    } catch (e2) {}
    return false;
  }
  if (provePage()) { if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", wire); else wire(); }
})(typeof window !== "undefined" ? window : (typeof global !== "undefined" ? global : this));
