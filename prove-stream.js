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
 * Relay: the same covered canvas is also published over WHIP through the youtube-whip Netlify function (lane=prove) to the relay's own MediaMTX path /prove
 * (own credentials, own env; never the washers path). The relay forwards to YouTube only if a key file exists on the droplet (off by default).
 * Going live happens only when the visitor is signed in and taps Go live (or has gone live before and consent is remembered): opening the camera sends nothing anywhere.
 * Browser: window.ZabProve. Node: require("./prove-stream.js").
 */
(function (root) {
  "use strict";
  var isNode = typeof module !== "undefined" && module.exports && typeof require === "function";
  var PF = isNode ? require("./pfp.js") : (root && root.ZabPfp);
  function lib() { return PF || (root && root.ZabPfp) || null; }
  var P = { pad: 1.15, faceScore: 0.15, faceK: 0.95, lockFrames: 2, shrinkK: 0.04, staleMs: 700, fps: 24, maxW: 1280, logo: "/zd-square.png", fitScore: 0.3, headFromFace: 1.30, headMargin: 1.15 };
  var CODE_LEN = 5, ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  var ACTIONS = [{ id: "any", label: "Any real action" }];
  var COVERS = ["bpp", "logo"]; // Brand Profile Picture pick, else the built-in Zabbadat logo (never the Google/X photo)
  var FACE = /^(nose|left_eye|right_eye|left_ear|right_ear)$/;
  function actionLabel() { return "Any real action"; }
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
    if (fit) return { x: fit.x, y: fit.y, r: fit.r, src: c.src || "head" };
    return { x: x0, y: y0, r: r, src: c.src || "" };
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
    var o = Object.assign({ tauMs: 110, tauRMs: 180, hystPx: 1.5, hystR: 0.04, maxV: 720, maxVr: 220, lostMs: 1200, sliceMs: 16 }, opts || {});
    var st = null;
    function aim(c) {
      if (!st.have) { st.tx = c.x; st.ty = c.y; st.tr = c.r; st.x = c.x; st.y = c.y; st.r = c.r; st.have = true; st.src = c.src || ""; return; }
      if (Math.hypot(c.x - st.tx, c.y - st.ty) >= o.hystPx) { st.tx = c.x; st.ty = c.y; }
      if (Math.abs(c.r - st.tr) >= Math.max(1.25, st.tr * o.hystR)) st.tr = c.r;
      if (c.src) st.src = c.src;
    }
    function integrate(now) {
      if (!st) return;
      var left = now - st.t;
      if (!(left > 0)) { st.t = now; return; }
      if (left > 250) left = 250; // a stall is not a teleport
      while (left > 0.01) {
        var step = Math.min(o.sliceMs, left), dt = step / 1000, dist, cap, dx, dy, dr, rcap;
        dx = (st.tx - st.x) * (1 - Math.exp(-step / o.tauMs));
        dy = (st.ty - st.y) * (1 - Math.exp(-step / o.tauMs));
        dist = Math.hypot(dx, dy); cap = o.maxV * dt;
        if (dist > cap && dist > 0) { dx *= cap / dist; dy *= cap / dist; }
        st.x += dx; st.y += dy;
        dr = (st.tr - st.r) * (1 - Math.exp(-step / o.tauRMs));
        rcap = o.maxVr * dt;
        if (Math.abs(dr) > rcap) dr = (dr < 0 ? -1 : 1) * rcap;
        st.r += dr;
        left -= step; st.t += step;
      }
      st.t = now;
    }
    return {
      reset: function () { st = null; },
      setTarget: function (c, now) {
        now = +now || 0;
        if (!c || !(c.r > 0)) return;
        if (!st || now < (st.t || 0)) st = { x: c.x, y: c.y, r: c.r, tx: c.x, ty: c.y, tr: c.r, t: now, seen: now, lostAt: 0, have: true, src: c.src || "" };
        else { integrate(now); st.lostAt = 0; st.seen = now; aim(c); }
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
  var SHARE_TEXT = "Watch my face-covered live stream on Zabbadat";
  var WALL_COLL = "hiveLive", WALL_HEARTBEAT_MS = 20000, CLIP_FPS = 30;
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
    SHARE_TEXT: SHARE_TEXT, WALL_COLL: WALL_COLL, WALL_HEARTBEAT_MS: WALL_HEARTBEAT_MS, CLIP_FPS: CLIP_FPS, sharePlan: sharePlan, sharePayload: sharePayload, clipSupported: clipSupported,
    pickClipType: pickClipType, clipFileName: clipFileName, clipTracks: clipTracks, canShareClipFile: canShareClipFile, isShareCancel: isShareCancel, wallPicFrom: wallPicFrom, platformShareUrl: platformShareUrl };
  if (isNode) module.exports = api;

  // ===================================== browser side =====================================
  var doc = root && root.document;
  if (!doc) return;
  root.ZabProve = api;
  var $ = function (id) { return doc.getElementById(id); };
  var S = { user: null, F: null, sig: null, action: "move", prompt: "", coverImg: null, coverKind: "logo", coverOk: false,
    raw: null, vid: null, snap: null, out: null, outStream: null, running: false, gate: createGate(), det: null, detP: null, detErr: "",
    lastPoseT: 0, mode: "blanket", frames: { cover: 0, blanket: 0 }, caster: null, code: "", liveAt: 0, viewers: 0, viewer: null, muted: false, gen: 0, authKnown: false, wantCam: false, authT: 0, signGate: null };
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
  function drawBar(x, w, h) {
    var fs = Math.max(12, Math.round(Math.min(h, w * 0.5625) * 0.03)), bh = fs * 2.2, y = h - bh; // type size follows the narrow side, so an upright frame is not oversized
    x.fillStyle = "rgba(11,13,26,.78)"; x.fillRect(0, y, w, bh);
    x.textBaseline = "middle"; x.font = "700 " + fs + "px Outfit, system-ui, sans-serif"; x.textAlign = "left";
    var lx = fs * 0.8;
    if (S.startAt) { if (S.liveAt) { x.fillStyle = "#ff3b30"; x.beginPath(); x.arc(lx + fs * 0.35, y + bh / 2, fs * 0.35, 0, Math.PI * 2); x.fill(); lx += fs; }
      var ct = (S.liveAt ? "LIVE " : "") + fmtClock(Date.now() - S.startAt); x.fillStyle = "#7dff7d"; x.fillText(ct, lx, y + bh / 2); lx += x.measureText(ct).width + fs; }
    x.fillStyle = "#c6ff00"; x.fillText("proof human non-AI", lx, y + bh / 2); lx += x.measureText("proof human non-AI").width + fs * 0.6;
    var right = "zabbadat.com", rw = x.measureText(right).width, lab = "\u00B7 PROOF OF ANY ACTION", room = w - fs * 0.8 - rw - fs * 1.2 - lx;
    x.fillStyle = "#fff"; x.fillText(fitText(x, lab, room), lx, y + bh / 2);
    x.textAlign = "right"; x.fillStyle = "rgba(255,255,255,.85)"; x.fillText(right, w - fs * 0.8, y + bh / 2);
  }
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
    drawBar(x, w, h); if (S.startAt) drawStamp(x, w, h); S.mode = mode; S.frames[mode === "cover" ? "cover" : "blanket"] += 1;
    var st = $("proofTrack"); if (st) st.textContent = mode === "cover" ? "Face covered and tracking" : (why ? why : "Face hidden: finding you");
    if (root.__proofFrameHook) try { root.__proofFrameHook(mode, c); } catch (e) {}
  }
  function sizeTo(vw, vh) { var k = vw > P.maxW ? P.maxW / vw : 1, w = Math.round(vw * k), h = Math.round(vh * k); [S.snap, S.out, S.grab].forEach(function (cv) { if (cv && (cv.width !== w || cv.height !== h)) { cv.width = w; cv.height = h; } }); return k; }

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
    var OW = root.innerHeight > root.innerWidth ? 720 : 1280, OH = OW === 720 ? 1280 : 720; // upright phone: an upright frame
    S.out = $("proofOut"); S.out.width = OW; S.out.height = OH; S.muted = false; setFs(true);
    compose("blanket", null, "Opening your camera\u2026 your face stays hidden until it locks.");
    try {
      var portrait = !!(root.innerHeight > root.innerWidth); // upright phone: ask for an upright picture so the stream fills the screen instead of a small landscape band in the middle
      var vc = portrait ? { width: { ideal: 720 }, height: { ideal: 1280 }, facingMode: "user" } : { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" };
      try { S.raw = await root.navigator.mediaDevices.getUserMedia({ video: vc, audio: true }); }
      catch (e0) { if (e0 && /NotAllowed|Permission|NotFound|Overconstrained/i.test(e0.name || "")) S.raw = await root.navigator.mediaDevices.getUserMedia({ video: vc, audio: false }); else throw e0; } // mic denied or missing: video-only
    } catch (e) { if (gen !== S.gen) return; S.starting = false; setFs(false); try { var o0 = S.out; o0.getContext("2d").clearRect(0, 0, o0.width, o0.height); } catch (x) {} note("camNote", "Camera blocked or unavailable. Allow camera access and try again."); return; }
    if (gen !== S.gen) { try { S.raw && S.raw.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} S.raw = null; return; } // left while the camera was still opening
    var v = doc.createElement("video"); v.muted = true; v.playsInline = true; v.setAttribute("playsinline", ""); v.srcObject = new root.MediaStream(S.raw.getVideoTracks()); // detached: the raw picture is never put on the page
    S.vid = v; try { await v.play(); } catch (e) {}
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
    S.gen++; S.starting = false; S.liveBusy = false; S.running = false;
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
  // relay publish (WHIP via the youtube-whip function, lane=prove; the function never returns a user, password or key)
  var WHIP_FN = "/.netlify/functions/youtube-whip?lane=prove";
  function whipProbe() { var ac = root.AbortController ? new root.AbortController() : null; if (ac) setTimeout(function () { try { ac.abort(); } catch (e) {} }, 8000); return root.fetch(WHIP_FN, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", signal: ac ? ac.signal : undefined }).then(function (r) { return r.ok ? r.json() : { configured: false }; }).catch(function () { return { configured: false }; }); }
  function waitIce(pc) { if (pc.iceGatheringState === "complete") return Promise.resolve(); return new Promise(function (ok) { var to = setTimeout(ok, 2500); pc.onicegatheringstatechange = function () { if (pc.iceGatheringState === "complete") { clearTimeout(to); ok(); } }; }); }
  async function startWhip(stream, whipUrl) {
    var pc = new root.RTCPeerConnection({ iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }, { urls: "stun:stun.l.google.com:19302" }] });
    stream.getTracks().forEach(function (t) { pc.addTransceiver(t, { direction: "sendonly", streams: [stream] }); });
    try {
      var offer = await pc.createOffer(); await pc.setLocalDescription(offer); await waitIce(pc);
      var ac = root.AbortController ? new root.AbortController() : null, to = ac ? setTimeout(function () { try { ac.abort(); } catch (e) {} }, 12000) : 0;
      var r = await root.fetch(whipUrl, { method: "POST", headers: { "Content-Type": "application/sdp" }, body: (pc.localDescription && pc.localDescription.sdp) || offer.sdp, signal: ac ? ac.signal : undefined }); clearTimeout(to);
      if (!r.ok) throw new Error("Relay returned " + r.status);
      var ans = await r.text(); if (!/^v=0/.test(ans)) throw new Error("The relay isn't connected yet.");
      await pc.setRemoteDescription({ type: "answer", sdp: ans });
      return { pc: pc, session: r.headers.get("Location") || "" };
    } catch (e) { try { pc.close(); } catch (x) {} throw e; }
  }
  async function goRelay(gen) {
    if (S.whip || !S.outStream || !root.RTCPeerConnection) return false;
    var cfg = await whipProbe(); if (!cfg || !cfg.configured) { S.relayNote = "relay not set up"; return false; }
    try { var w = await startWhip(S.outStream, cfg.whipUrl || WHIP_FN); if (gen !== S.gen) { try { w.pc.close(); } catch (x) {} if (w.session) { try { root.fetch(w.session, { method: "DELETE", keepalive: true }).catch(function () {}); } catch (x) {} } return false; } S.whip = w; S.relayNote = "relay on"; return true; } catch (e) { S.whip = null; S.relayNote = (e && e.message) || "relay failed"; return false; }
  }
  async function stopRelay() {
    var y = S.whip; S.whip = null; if (!y) return;
    try { y.pc.close(); } catch (e) {}
    if (y.session) { try { root.fetch(y.session, { method: "DELETE", keepalive: true }).catch(function () {}); } catch (e) {} } // not awaited: leaving never waits on the relay
  }
  async function goLive() {
    if (!S.running || S.liveBusy || S.caster || S.whip) return;
    var sig = signalingFor(), ZL = root.ZabbaLive;
    if (!(S.user && S.user.uid) && !(sig && sig.local)) { note("liveNote", "Sign in on the home page to go live."); return; }
    S.liveBusy = true; var gen = S.gen; giveConsent(); // starting guard: a double tap can't open two streams
    var uid = (S.user && S.user.uid) || "local", code = genCode(), p2p = false;
    note("liveNote", "Going live\u2026");
    try {
      if (sig && ZL && root.RTCPeerConnection) {
        try {
          await sig.setRoot(code, { uid: uid, action: "any", cover: S.coverKind, expireAt: Date.now() + 12 * 3600000 });
          if (gen !== S.gen) return; // left while signaling was opening
          var cst = ZL.caster(sig, { onViewers: function (n) { S.viewers = n; paintLive(); } }); S.caster = cst;
          await cst.start({ code: code, seat: 0, uid: uid, stream: S.outStream, facing: "user", muted: S.muted });
          if (gen !== S.gen) { capped((async function () { return cst.stop(); })(), 3000); if (S.caster === cst) S.caster = null; return; }
          S.code = code; p2p = true;
        } catch (e) { S.caster = null; S.code = ""; S.p2pErr = (e && e.code === "permission-denied") ? "permission" : ((e && e.message) || "failed"); }
      }
      var relay = await goRelay(gen); if (gen !== S.gen) return;
      if (p2p || relay) { S.liveAt = Date.now(); paintLive(); }
      if (p2p && S.code) wallSync();
      else note("liveNote", "Couldn't go live: " + (S.p2pErr === "permission" ? "permission was denied for the watch link" : (S.p2pErr || S.relayNote || "try again")) + ".");
    } finally { if (gen === S.gen) S.liveBusy = false; paintButtons(); paintConsent(); }
  }
  async function goOffline() { wallRemove(); var c = S.caster; S.caster = null; S.liveAt = 0; S.code = ""; S.viewers = 0; if (c) await capped((async function () { return c.stop(); })(), 3000); await stopRelay(); paintLive(); paintButtons(); paintConsent(); }
  function maybeAutoLive() { if (S.running && !S.autoTried && S.user && S.user.uid && hasConsent()) { S.autoTried = true; goLive(); } }
  function paintLive() {
    var box = $("proofLiveBox"); if (!box) return;
    box.hidden = !S.code;
    if (!S.code && S.whip) { note("liveNote", "You're live. Your face stays covered."); return; }
    if (S.code) {
      var origin = (root.location && /^https?:/.test(root.location.protocol)) ? root.location.origin : "https://www.zabbadat.com";
      var link = origin + "/prove.html" + "?watch=" + S.code + (S.sig && S.sig.local ? "&sig=local" : "");
      $("proofCode").textContent = S.code; var a = $("proofLink"); a.href = link; a.textContent = link;
      $("proofViewers").textContent = S.viewers === 1 ? "1 viewer" : S.viewers + " viewers";
      if (S.wallCode === S.code) wallBeat();
      note("liveNote", "You're live. Anyone with the link can watch. Your face stays covered.");
    } else note("liveNote", "");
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
    var cb = $("proveClipBtn"); if (cb) { cb.hidden = !S.running; var cl = cb.querySelector(".pv-ic-lbl"); if (cl) cl.textContent = S.clip ? "Stop & save clip" : "Save clip"; else cb.textContent = S.clip ? "Stop & save clip" : "Save clip"; cb.setAttribute("aria-pressed", S.clip ? "true" : "false"); }
    var opt = $("hiveWallOptRow"); if (opt) opt.hidden = !S.running;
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
    return wallPicFrom(src, thumb);
  }
  function wallPublish() {
    var F = wallFs(); if (!F || !S.code || !(S.user && S.user.uid) || !wallOptedIn()) return;
    var code = S.code;
    if (S.wallCode === code) { wallBeat(); return; }
    S.wallCode = code;
    Promise.resolve().then(function () { return F.setDoc(F.doc(F.db, WALL_COLL, code), { uid: S.user.uid, code: code, pic: wallPic(), viewers: Math.max(0, Math.floor(S.viewers || 0)), startedAt: F.serverTimestamp(), updatedAt: F.serverTimestamp() }); })
      .then(function () { if (S.wallCode !== code) { wallDelete(code); return; } clearInterval(S.wallT); S.wallT = setInterval(wallBeat, WALL_HEARTBEAT_MS); },
        function () { if (S.wallCode === code) S.wallCode = ""; note("liveNote", "You're live. Anyone with the link can watch. Your face stays covered. (The Hive live wall listing isn't available right now.)"); });
  }
  function wallBeat() {
    var F = wallFs(); if (!F || !S.wallCode || !F.updateDoc) return;
    var code = S.wallCode;
    Promise.resolve().then(function () { return F.updateDoc(F.doc(F.db, WALL_COLL, code), { pic: wallPic(), viewers: Math.max(0, Math.floor(S.viewers || 0)), updatedAt: F.serverTimestamp() }); }).catch(function () {});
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
  function startClip() {
    if (S.clip || !S.running) return;
    if (!clipSupported(root)) { clipNote("This browser can't save clips. Try the latest Safari, Chrome or Edge."); return; }
    var out = $("proofOut"); if (!out || !out.captureStream) { clipNote("This browser can't save clips."); return; }
    var cs;
    try { cs = out.captureStream(CLIP_FPS); } catch (e) { clipNote("This browser can't save clips."); return; } // the covered canvas viewers see, never the raw camera
    var tracks = clipTracks(cs, S.raw, S.muted);
    var type = pickClipType(root.MediaRecorder), mr;
    try { var ms = new root.MediaStream(tracks); mr = type ? new root.MediaRecorder(ms, { mimeType: type, videoBitsPerSecond: 2500000 }) : new root.MediaRecorder(ms); }
    catch (e) { try { cs.getVideoTracks().forEach(function (t) { t.stop(); }); } catch (x) {} clipNote("This browser can't save clips."); return; }
    var rec = { mr: mr, chunks: [], cs: cs, type: type || mr.mimeType || "video/webm" };
    mr.ondataavailable = function (e) { if (e.data && e.data.size) rec.chunks.push(e.data); };
    mr.onstop = function () { try { rec.cs.getVideoTracks().forEach(function (t) { t.stop(); }); } catch (e) {} if (S.clip === rec) S.clip = null; finishClip(rec); paintButtons(); };
    try { mr.start(1000); } catch (e) { clipNote("Couldn't start the clip. Try again."); return; }
    S.clip = rec; hideClipBox(); clipNote("Recording clip\u2026 your covered picture is what gets saved."); paintButtons();
  }
  function stopClip() { var rec = S.clip; if (!rec) return; try { if (rec.mr.state !== "inactive") rec.mr.stop(); } catch (e) {} }
  function finishClip(rec) {
    var blob = new Blob(rec.chunks, { type: (rec.type || "video/webm").split(";")[0] });
    if (!blob.size) { clipNote("The clip was empty. Try again."); return; }
    var name = clipFileName(blob.type), file = null;
    try { file = new root.File([blob], name, { type: blob.type }); } catch (e) { file = blob; }
    if (S.clipUrl) { try { root.URL.revokeObjectURL(S.clipUrl); } catch (e) {} }
    S.clipUrl = root.URL.createObjectURL(blob); S.clipFile = file; S.clipName = name;
    var box = $("clipBox"), sv = $("clipSaveLink"), sh = $("clipShareBtn");
    if (sv) { sv.href = S.clipUrl; sv.download = name; }
    var canFiles = canShareClipFile(root.navigator, file);
    if (sh) sh.hidden = !canFiles;
    if (box) box.hidden = false;
    clipNote("");
    var webm = !/mp4/i.test(blob.type || "") ? " Saved as WebM. Some apps need MP4." : "";
    if (!canFiles && sv) { try { sv.click(); clipNote("Clip saved to your downloads. Your face stays covered." + webm); } catch (e) {} }
    else clipNote("Clip ready. Share it or save it. Your face stays covered." + webm);
  }
  function hideClipBox() { var box = $("clipBox"); if (box) box.hidden = true; }
  // Share tap: open the system sheet directly (no await first) so iOS keeps the user gesture, same as rec.js.
  function shareClipFile() {
    var file = S.clipFile; if (!file) return;
    if (canShareClipFile(root.navigator, file)) {
      try { var p = root.navigator.share({ files: [file], title: "Zabbadat", text: SHARE_TEXT }); if (p && p.catch) p.catch(function (e) { if (!isShareCancel(e)) { var sv = $("clipSaveLink"); if (sv) sv.click(); } }); return; } catch (e) {}
    }
    var sv2 = $("clipSaveLink"); if (sv2) sv2.click();
  }

  // -- viewer --
  function startViewer(code) {
    var sig = signalingFor(), ZL = root.ZabbaLive, v = $("proofWatchVid");
    $("proofWatchCode").textContent = code;
    if (!sig || !ZL || !root.RTCPeerConnection) { note("watchNote", "Live video isn't available in this browser."); return; }
    S.viewer = ZL.viewer(sig, { by: S.user ? S.user.uid : null,
      // zabba-live hands over one MediaStream per track (video and voice arrive separately): merge them into one stream
      onStream: function (seat, st) { if (seat !== 0) return;
        if (!st) { v.srcObject = null; S.watchStream = null; return; }
        var ms = S.watchStream || (S.watchStream = new root.MediaStream());
        (st.getTracks ? st.getTracks() : []).forEach(function (t) { ms.getTracks().forEach(function (o) { if (o.kind === t.kind && o !== t) ms.removeTrack(o); }); if (ms.getTracks().indexOf(t) < 0) ms.addTrack(t); });
        if (v.srcObject !== ms) v.srcObject = ms; var p = v.play(); if (p && p.catch) p.catch(function () {}); },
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
  api.setFirestore = function (F) { S.F = F; };
  api.startCamera = startCamera; api.stopAll = stopAll; api.goLive = goLive; api.goOffline = goOffline; api.ensureDetector = ensureDetector;
  function wire() {
    var code = watchCodeFromUrl(root.location && root.location.search);
    var host = $("proofHost"), watch = $("proofWatch");
    if (code) { if (host) host.hidden = true; if (watch) watch.hidden = false; setTimeout(function () { startViewer(code); }, 0); return; }
    applyCover();
    var mu = $("proveMuteBtn"); if (mu) mu.addEventListener("click", function () { setMuted(!S.muted); });
    try { var L0 = lib(); if (L0 && L0.onPicture) L0.onPicture(function () { applyCover(); }); } catch (e) {}
    var cam = $("proofCamBtn"); if (cam) cam.addEventListener("click", function () { if (S.running) stopAll(); else startCamera(); });
    var sb = $("proveStopBtn"); if (sb) sb.addEventListener("click", function () { stopAll(); });
    var xb = $("proveExitX"); if (xb) xb.addEventListener("click", function () { stopAll(); }); // always-visible exit: stops the camera and the stream and restores the page
    doc.addEventListener("keydown", function (e) { if (e.key === "Escape" && S.fs) stopAll(); });
    doc.addEventListener("visibilitychange", function () { if (!doc.hidden && S.running) wake(true); });
    var live = $("proofLiveBtn"); if (live) live.addEventListener("click", function () { if (S.caster || S.whip) goOffline(); else goLive(); });
    var cp = $("proofCopy"); if (cp) cp.addEventListener("click", function () { var t = $("proofLink").href; try { root.navigator.clipboard.writeText(t); note("liveNote", "Link copied."); } catch (e) {} });
    var shb = $("proofShare"); if (shb) shb.addEventListener("click", shareLink);
    Array.prototype.forEach.call(doc.querySelectorAll("[data-share-platform]"), function (b) { b.addEventListener("click", function () { platformTap(b.getAttribute("data-share-platform")); }); });
    var opt = $("hiveWallOptRow"); if (opt) { opt.setAttribute("aria-checked", "false"); opt.addEventListener("click", function () { var on = opt.getAttribute("aria-checked") !== "true"; opt.setAttribute("aria-checked", on ? "true" : "false"); wallSync(); if (S.code) note("liveNote", on ? "You're live and listed on the Hive live wall." : "You're live. Anyone with the link can watch. Your face stays covered."); }); }
    var clb = $("proveClipBtn"); if (clb) clb.addEventListener("click", function () { if (S.clip) stopClip(); else startClip(); });
    var csb = $("clipShareBtn"); if (csb) csb.addEventListener("click", shareClipFile);
    var cdb = $("clipDoneBtn"); if (cdb) cdb.addEventListener("click", hideClipBox);
    root.addEventListener("pagehide", function () { try { S.raw && S.raw.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} if (S.caster) S.caster.stop(); if (S.whip) { try { S.whip.pc.close(); } catch (e) {} if (S.whip.session) { try { root.fetch(S.whip.session, { method: "DELETE", keepalive: true }); } catch (e) {} } } wallRemove(); });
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
