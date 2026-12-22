/* Live Now in the Hive (Dec 21, 2026, local). Public live directory for opted-in Prove streams.
 *
 * Directory: Firestore hiveLive/{code}, one small doc per stream listed on the Hive live wall
 * (the list switch is on by default; the caster can turn it off for link-only).
 * Fields: uid, code, pic (Brand Profile Picture: a site path or a small JPEG data URL thumbnail), viewers, startedAt, updatedAt.
 * The caster writes it when going live (or when ticking the box while live), heartbeats updatedAt every 20 s, and deletes it on
 * End stream / Stop / leaving the page. Readers hide any entry whose heartbeat is older than 90 s (crash, closed tab, lost network).
 * Rules: anyone reads; only the signed-in caster (uid) writes or deletes their own entry (firestore.rules, hiveLive block).
 * The homepage plays one featured inline WebRTC feed. When 2+ streamers are live, that spotlight auto-rotates (45 s default).
 * Watch full still opens /prove.html?watch=CODE, face covered on the caster's device.
 * Browser: window.ZabHiveWall. Node: require("./hive-live-wall.js").
 */
(function (root) {
  "use strict";
  var isNode = typeof module !== "undefined" && module.exports && typeof require === "function";
  var COLL = "hiveLive", STALE_MS = 90000, HEARTBEAT_MS = 20000, MAX_PIC = 60000, THUMB = 128, MAX_CARDS = 24, ROTATE_MS = 45000;
  var CODE_RE = /^[A-HJ-NP-Z2-9]{5}$/;
  var PATH_RE = /^\/[A-Za-z0-9._\/-]+\.(png|webp|jpe?g)$/;
  var DATA_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/=]+$/;
  var FALLBACK_PIC = "/zd-square.png";
  function isValidCode(s) { return typeof s === "string" && CODE_RE.test(s); }
  function okPic(u) { return typeof u === "string" && u.length <= MAX_PIC && (PATH_RE.test(u) || DATA_RE.test(u)); }
  function safePic(u) { return okPic(u) ? u : FALLBACK_PIC; }
  function watchHref(code) { return "/prove.html?watch=" + code; }
  function toMs(v) { if (v == null) return null; if (typeof v === "number") return v; if (typeof v.toMillis === "function") return v.toMillis(); if (v instanceof Date) return v.getTime(); if (typeof v.seconds === "number") return v.seconds * 1000; return null; }
  function clampViewers(n) { n = Math.floor(+n || 0); return n < 0 ? 0 : (n > 100000 ? 100000 : n); }
  // One directory row from a Firestore doc, or null when the doc is not a usable entry.
  function entryFrom(id, d) {
    if (!d || !isValidCode(id)) return null;
    if (d.code != null && d.code !== id) return null;
    return { code: id, pic: safePic(d.pic), viewers: clampViewers(d.viewers), startedAt: toMs(d.startedAt), updatedAt: toMs(d.updatedAt) };
  }
  // Fresh = heartbeat within 90 s. A pending server timestamp (null right after a local write) counts as fresh.
  function isFresh(e, now) { if (!e) return false; if (e.updatedAt == null) return true; return now - e.updatedAt <= STALE_MS; }
  function activeEntries(list, now) {
    return (list || []).filter(function (e) { return e && isFresh(e, now); })
      .sort(function (a, b) { return (b.startedAt || 0) - (a.startedAt || 0); }).slice(0, MAX_CARDS);
  }
  function fmtClock(ms) { var s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, p = function (n) { return (n < 10 ? "0" : "") + n; }; return (h ? h + ":" + p(m) : p(m)) + ":" + p(s % 60); }
  function viewersText(n) { n = clampViewers(n); return n === 1 ? "1 viewer" : n + " viewers"; }
  function nextRotateIndex(i, n, dir) {
    n = Math.floor(+n || 0); if (n <= 0) return 0;
    i = Math.floor(+i || 0); if (i < 0 || i >= n) i = 0;
    dir = dir < 0 ? -1 : 1;
    return (i + dir + n * 8) % n;
  }
  function rotateLabel(i, n, paused) {
    n = Math.floor(+n || 0); if (n < 2) return "";
    i = Math.floor(+i || 0); if (i < 0 || i >= n) i = 0;
    return (i + 1) + " of " + n + " · " + (paused ? "Paused" : "Auto-rotating");
  }

  var api = { COLL: COLL, STALE_MS: STALE_MS, HEARTBEAT_MS: HEARTBEAT_MS, MAX_PIC: MAX_PIC, THUMB: THUMB, ROTATE_MS: ROTATE_MS, isValidCode: isValidCode, okPic: okPic, safePic: safePic,
    watchHref: watchHref, toMs: toMs, entryFrom: entryFrom, isFresh: isFresh, activeEntries: activeEntries, fmtClock: fmtClock, viewersText: viewersText, clampViewers: clampViewers,
    nextRotateIndex: nextRotateIndex, rotateLabel: rotateLabel };
  if (isNode) module.exports = api;

  // ===================================== browser side =====================================
  var doc = root && root.document;
  if (!doc) return;
  root.ZabHiveWall = api;

  // -- home page: the Live Now in the Hive section --
  var rows = [], bound = false, tickT = 0, F = null, feeds = {}, io = null, rotateMs = ROTATE_MS, spotOnScreen = true;
  var rot = { code: "", idx: 0, paused: false, timer: 0, starts: 0, stops: 0 };
  function el(tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function signaling() {
    try { if (F && root.ZabProve && root.ZabProve.firestoreSig && F.where && F.arrayUnion && F.Timestamp) return root.ZabProve.firestoreSig(F); } catch (e) {}
    return null;
  }
  function spotEl() { return doc.getElementById("hlwSpot"); }
  function stopFeed(code) {
    var f = feeds[code]; if (!f) return;
    try { if (f.viewer && f.viewer.stop) f.viewer.stop(); } catch (e) {}
    try { if (f.stream && f.stream.getTracks) f.stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e3) {} }); } catch (e4) {}
    try { if (f.video) { f.video.pause(); f.video.srcObject = null; } } catch (e2) {}
    delete feeds[code];
    rot.stops++;
  }
  function stopAllFeeds() { Object.keys(feeds).forEach(stopFeed); }
  function showFallback(cardEl, on) {
    var img = cardEl && cardEl.querySelector(".hlw-pic img"), vid = cardEl && cardEl.querySelector(".hlw-feed");
    if (img) img.hidden = !on;
    if (vid) vid.hidden = !!on || (cardEl.classList && cardEl.classList.contains("is-min"));
  }
  function startFeed(cardEl, code) {
    if (!cardEl || !code) return;
    if (feeds[code]) return; // already pinned on this streamer: no reconnect
    var video = cardEl.querySelector(".hlw-feed"); if (!video) return;
    video.muted = true; video.autoplay = true; video.playsInline = true; video.setAttribute("playsinline", ""); video.setAttribute("webkit-playsinline", "");
    var sig = signaling(), ZL = root.ZabbaLive;
    if (!sig || !ZL || !root.RTCPeerConnection) { showFallback(cardEl, true); return; }
    var hold = { video: video, stream: null, viewer: null };
    feeds[code] = hold;
    rot.starts++;
    hold.viewer = ZL.viewer(sig, {
      by: F && F.auth && F.auth.currentUser ? F.auth.currentUser.uid : null,
      onStream: function (seat, st) {
        if (seat !== 0) return;
        if (!st) { hold.stream = null; video.srcObject = null; showFallback(cardEl, true); return; }
        var ms = hold.stream || (hold.stream = new root.MediaStream());
        (st.getTracks ? st.getTracks() : []).forEach(function (t) { ms.getTracks().forEach(function (o) { if (o.kind === t.kind && o !== t) ms.removeTrack(o); }); if (ms.getTracks().indexOf(t) < 0) ms.addTrack(t); });
        if (video.srcObject !== ms) video.srcObject = ms;
        showFallback(cardEl, false);
        var p = video.play(); if (p && p.catch) p.catch(function () {});
      },
      onState: function (seat, s) {
        if (seat !== 0) return;
        if (s === "full" || s === "failed" || s === "offline" || s === "connecting") showFallback(cardEl, s !== "live" && !(video.srcObject && video.readyState >= 2));
        if (s === "live") showFallback(cardEl, false);
      }
    });
    hold.viewer.watch(code);
  }
  function clearRotate() { if (rot.timer) { clearTimeout(rot.timer); rot.timer = 0; } }
  function armRotate(n) {
    clearRotate();
    if (n < 2 || rot.paused) return;
    rot.timer = setTimeout(function () { rot.timer = 0; stepRotate(1); }, rotateMs);
  }
  function placeWall(live) {
    var wall = doc.getElementById("hiveLiveWall"), games = doc.querySelector(".home-games");
    if (!wall || !games || !games.parentNode) return;
    if (live) {
      if (wall.nextElementSibling !== games) games.parentNode.insertBefore(wall, games);
    } else if (games.nextElementSibling !== wall) {
      games.parentNode.insertBefore(wall, games.nextSibling);
    }
  }
  function ensureSpot() {
    var plate = doc.querySelector("#hiveLiveWall .hlw-plate"); if (!plate) return null;
    var spot = spotEl();
    if (spot && spot.querySelector(".hlw-feed")) return spot;
    if (!spot) { spot = el("div", "hlw-spot hlw-card"); spot.id = "hlwSpot"; }
    spot.classList.add("hlw-spot", "hlw-card"); spot.hidden = true;
    var stage = el("div", "hlw-stage");
    var pic = el("div", "hlw-pic");
    var img = doc.createElement("img"); img.src = FALLBACK_PIC; img.alt = "Brand Profile Picture of a live member"; img.width = 96; img.height = 96; img.decoding = "async";
    img.onerror = function () { if (img.getAttribute("src") !== FALLBACK_PIC) img.src = FALLBACK_PIC; };
    pic.appendChild(img);
    var video = doc.createElement("video"); video.className = "hlw-feed"; video.muted = true; video.autoplay = true; video.playsInline = true; video.setAttribute("playsinline", ""); video.setAttribute("webkit-playsinline", ""); video.setAttribute("aria-label", "Live face-covered feed");
    video.hidden = true;
    stage.appendChild(pic); stage.appendChild(video);
    var live = el("span", "hlw-live"); live.appendChild(el("span", "hlw-dot")); live.appendChild(doc.createTextNode("LIVE"));
    stage.appendChild(live);
    spot.appendChild(stage);
    var meta = el("div", "hlw-meta");
    var clock = el("div", "hlw-clock");
    clock.appendChild(el("span", "hlw-clock-lbl", "Proof time"));
    var t = el("span", "hlw-clock-num", "00:00"); t.id = "hlwSpotClock";
    clock.appendChild(t);
    meta.appendChild(clock);
    var viewers = el("div", "hlw-viewers", "0 viewers"); viewers.id = "hlwSpotViewers";
    meta.appendChild(viewers);
    var rotBar = el("div", "hlw-rot"); rotBar.id = "hlwRot"; rotBar.hidden = true;
    var ind = el("span", "hlw-rot-lbl", ""); ind.id = "hlwRotLabel";
    var prev = el("button", "hlw-prev", "Prev"); prev.type = "button"; prev.id = "hlwPrev";
    var next = el("button", "hlw-next", "Next"); next.type = "button"; next.id = "hlwNext";
    var pause = el("button", "hlw-pause", "Pause rotation"); pause.type = "button"; pause.id = "hlwPause"; pause.setAttribute("aria-pressed", "false");
    rotBar.appendChild(ind); rotBar.appendChild(prev); rotBar.appendChild(next); rotBar.appendChild(pause);
    meta.appendChild(rotBar);
    var tools = el("div", "hlw-tools");
    var mute = el("button", "hlw-mute", "Unmute"); mute.type = "button"; mute.setAttribute("aria-pressed", "false");
    mute.addEventListener("click", function () { video.muted = !video.muted; mute.textContent = video.muted ? "Unmute" : "Mute"; mute.setAttribute("aria-pressed", video.muted ? "false" : "true"); var p = video.play(); if (p && p.catch) p.catch(function () {}); });
    var fold = el("button", "hlw-fold", "Minimize"); fold.type = "button"; fold.setAttribute("aria-expanded", "true");
    fold.addEventListener("click", function () {
      var min = !spot.classList.contains("is-min");
      spot.classList.toggle("is-min", min);
      fold.textContent = min ? "Expand" : "Minimize";
      fold.setAttribute("aria-expanded", min ? "false" : "true");
      showFallback(spot, min || video.hidden || !video.srcObject);
      if (!min) { var p = video.play(); if (p && p.catch) p.catch(function () {}); }
    });
    var full = el("button", "hlw-full", "Fullscreen"); full.type = "button";
    full.addEventListener("click", function () {
      var node = stage.requestFullscreen || stage.webkitRequestFullscreen;
      if (node) { try { node.call(stage); return; } catch (x) {} }
      var code = spot.getAttribute("data-code");
      try { if (code) root.location.href = watchHref(code); } catch (x2) {}
    });
    var a = el("a", "hlw-watch", "Watch live"); a.id = "hlwSpotWatch"; a.href = "/prove.html"; a.setAttribute("aria-label", "Watch live face-covered stream");
    tools.appendChild(mute); tools.appendChild(fold); tools.appendChild(full); tools.appendChild(a);
    meta.appendChild(tools);
    spot.appendChild(meta);
    prev.addEventListener("click", function () { stepRotate(-1); });
    next.addEventListener("click", function () { stepRotate(1); });
    pause.addEventListener("click", function () {
      rot.paused = !rot.paused;
      pause.textContent = rot.paused ? "Resume rotation" : "Pause rotation";
      pause.setAttribute("aria-pressed", rot.paused ? "true" : "false");
      paintRotChrome(activeEntries(rows, Date.now()).length);
      if (rot.paused) clearRotate(); else armRotate(activeEntries(rows, Date.now()).length);
    });
    if (!spot.parentNode) {
      var list = doc.getElementById("hlwList");
      if (list) plate.insertBefore(spot, list); else plate.appendChild(spot);
    }
    return spot;
  }
  function paintRotChrome(n) {
    var bar = doc.getElementById("hlwRot"), lbl = doc.getElementById("hlwRotLabel"), pause = doc.getElementById("hlwPause");
    if (bar) bar.hidden = n < 2;
    if (lbl) lbl.textContent = rotateLabel(rot.idx, n, rot.paused);
    if (pause) { pause.textContent = rot.paused ? "Resume rotation" : "Pause rotation"; pause.setAttribute("aria-pressed", rot.paused ? "true" : "false"); }
  }
  function paintSpot(e, now) {
    var spot = ensureSpot(); if (!spot || !e) return;
    spot.hidden = false;
    spot.setAttribute("data-code", e.code);
    var img = spot.querySelector(".hlw-pic img");
    if (img && img.getAttribute("src") !== safePic(e.pic) && (!spot.querySelector(".hlw-feed") || spot.querySelector(".hlw-feed").hidden)) img.src = safePic(e.pic);
    var clock = doc.getElementById("hlwSpotClock");
    if (clock) { clock.textContent = e.startedAt ? fmtClock(now - e.startedAt) : "00:00"; clock.setAttribute("data-started", e.startedAt ? String(e.startedAt) : ""); }
    var viewers = doc.getElementById("hlwSpotViewers"); if (viewers) viewers.textContent = viewersText(e.viewers);
    var a = doc.getElementById("hlwSpotWatch"); if (a) { a.href = watchHref(e.code); a.setAttribute("aria-label", "Watch live: face-covered stream " + e.code); }
  }
  function queueCard(e, now, featured) {
    var li = el("li", "hlw-card hlw-q" + (featured ? " is-on" : "")); li.setAttribute("data-code", e.code);
    var btn = el("button", "hlw-pick"); btn.type = "button";
    btn.setAttribute("aria-label", "Show live stream " + e.code + " in the featured player");
    btn.setAttribute("aria-pressed", featured ? "true" : "false");
    var pic = el("span", "hlw-qpic");
    var img = doc.createElement("img"); img.src = safePic(e.pic); img.alt = ""; img.width = 56; img.height = 56; img.decoding = "async";
    img.onerror = function () { if (img.getAttribute("src") !== FALLBACK_PIC) img.src = FALLBACK_PIC; };
    pic.appendChild(img);
    var live = el("span", "hlw-live"); live.appendChild(el("span", "hlw-dot")); live.appendChild(doc.createTextNode("LIVE"));
    pic.appendChild(live);
    btn.appendChild(pic);
    var meta = el("span", "hlw-qmeta");
    var clock = el("span", "hlw-qclock", e.startedAt ? fmtClock(now - e.startedAt) : "00:00"); clock.setAttribute("data-started", e.startedAt ? String(e.startedAt) : "");
    meta.appendChild(clock);
    meta.appendChild(el("span", "hlw-viewers", viewersText(e.viewers)));
    btn.appendChild(meta);
    btn.addEventListener("click", function () { pickCode(e.code); });
    li.appendChild(btn);
    return li;
  }
  function updateQueue(li, e, now, featured) {
    li.classList.toggle("is-on", !!featured);
    var btn = li.querySelector(".hlw-pick"); if (btn) btn.setAttribute("aria-pressed", featured ? "true" : "false");
    var img = li.querySelector(".hlw-qpic img"); if (img && img.getAttribute("src") !== safePic(e.pic)) img.src = safePic(e.pic);
    var clock = li.querySelector(".hlw-qclock"); if (clock) { clock.textContent = e.startedAt ? fmtClock(now - e.startedAt) : "00:00"; clock.setAttribute("data-started", e.startedAt ? String(e.startedAt) : ""); }
    var viewers = li.querySelector(".hlw-viewers"); if (viewers) viewers.textContent = viewersText(e.viewers);
  }
  function feature(code, act, now, reconnect) {
    var n = act.length, i = 0;
    for (; i < n; i++) if (act[i].code === code) break;
    if (i >= n) { i = 0; code = n ? act[0].code : ""; }
    var changed = rot.code !== code;
    rot.idx = i; rot.code = code || "";
    if (!code) { stopAllFeeds(); var gone = spotEl(); if (gone) gone.hidden = true; clearRotate(); return; }
    paintSpot(act[i], now);
    paintRotChrome(n);
    if (reconnect || !feeds[code]) {
      if (reconnect) stopAllFeeds();
      if (spotOnScreen) startFeed(spotEl(), code);
    }
    if (n < 2 || rot.paused) clearRotate();
    else if (changed || reconnect || !rot.timer) armRotate(n);
  }
  function stepRotate(dir) {
    var act = activeEntries(rows, Date.now());
    if (act.length < 2) return;
    var next = nextRotateIndex(rot.idx, act.length, dir);
    feature(act[next].code, act, Date.now(), true);
    paintQueue(act, Date.now());
  }
  function pickCode(code) {
    var act = activeEntries(rows, Date.now());
    if (!act.length) return;
    if (code === rot.code) return; // already featured: stay pinned
    feature(code, act, Date.now(), true);
    paintQueue(act, Date.now());
  }
  function paintQueue(act, now) {
    var list = doc.getElementById("hlwList"); if (!list) return;
    if (act.length < 2) { list.innerHTML = ""; list.hidden = true; return; }
    var keep = {};
    act.forEach(function (e) { keep[e.code] = e; });
    Array.prototype.slice.call(list.querySelectorAll(".hlw-card")).forEach(function (li) {
      var code = li.getAttribute("data-code");
      if (!keep[code]) li.parentNode.removeChild(li);
    });
    act.forEach(function (e) {
      var li = list.querySelector('.hlw-card[data-code="' + e.code + '"]');
      if (!li) list.appendChild(queueCard(e, now, e.code === rot.code));
      else updateQueue(li, e, now, e.code === rot.code);
    });
    list.hidden = act.length < 2;
  }
  function paint() {
    var sec = doc.getElementById("hiveLiveWall"); if (!sec) return;
    var empty = doc.getElementById("hlwEmpty");
    var now = Date.now(), act = activeEntries(rows, now);
    placeWall(act.length > 0);
    if (!act.length) {
      clearRotate(); stopAllFeeds(); rot.code = ""; rot.idx = 0;
      var spot = spotEl(); if (spot) spot.hidden = true;
      var list = doc.getElementById("hlwList"); if (list) { list.innerHTML = ""; list.hidden = true; }
      if (empty) empty.hidden = false;
      sec.setAttribute("data-live-count", "0");
      var cnt0 = doc.getElementById("hlwCount"); if (cnt0) { cnt0.textContent = ""; cnt0.hidden = true; }
      paintRotChrome(0);
      return;
    }
    if (empty) empty.hidden = true;
    var stay = rot.code && act.some(function (e) { return e.code === rot.code; });
    if (stay) feature(rot.code, act, now, false); // pin: heartbeat updates never reconnect
    else feature(act[0].code, act, now, true);
    paintQueue(act, now);
    sec.setAttribute("data-live-count", String(act.length));
    var cnt = doc.getElementById("hlwCount"); if (cnt) { cnt.textContent = act.length === 1 ? "1 live now" : act.length + " live now"; cnt.hidden = false; }
  }
  function tick() {
    var now = Date.now();
    var nums = doc.querySelectorAll("#hiveLiveWall .hlw-clock-num, #hiveLiveWall .hlw-qclock");
    for (var i = 0; i < nums.length; i++) { var s = +nums[i].getAttribute("data-started"); if (s) nums[i].textContent = fmtClock(now - s); }
    if (rows.some(function (e) { return !isFresh(e, now); })) paint(); // a heartbeat went stale: drop that card
  }
  api.render = function (list) { rows = (list || []).map(function (d) { return d && d.code && d.updatedAt !== undefined && d.pic !== undefined && !d.__raw ? d : entryFrom(d && (d.id || d.code), d); }).filter(Boolean); paint(); };
  api.featuredCode = function () { return rot.code; };
  api.feedCount = function () { return Object.keys(feeds).length; };
  api.feedStarts = function () { return rot.starts; };
  api.feedStops = function () { return rot.stops; };
  api.rotatePaused = function () { return !!rot.paused; };
  api.setRotateMs = function (ms) { rotateMs = Math.max(40, +ms || ROTATE_MS); armRotate(activeEntries(rows, Date.now()).length); };
  api.stepRotate = stepRotate;
  api.pickCode = pickCode;
  api.bind = function (fsApi) {
    F = fsApi || F || root.ZabHiveWallFs || root.ZabHiveWallPending; if (bound || !F || !doc.getElementById("hiveLiveWall")) return false; bound = true;
    try {
      var q = F.query ? F.query(F.collection(F.db, COLL), F.limit ? F.limit(60) : undefined) : F.collection(F.db, COLL);
      if (F.query && !F.limit) q = F.query(F.collection(F.db, COLL));
      F.onSnapshot(q, function (snap) {
        var out = []; try { snap.forEach(function (d) { var e = entryFrom(d.id, d.data()); if (e) out.push(e); }); } catch (x) {}
        rows = out; paint();
      }, function () { rows = []; paint(); }); // rules not published yet or offline: calm empty state, never broken
    } catch (e) { rows = []; paint(); }
    clearInterval(tickT); tickT = setInterval(tick, 1000);
    if (!io && root.IntersectionObserver) io = new root.IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        spotOnScreen = !!en.isIntersecting;
        if (spotOnScreen) { if (rot.code) startFeed(spotEl(), rot.code); }
        else stopAllFeeds();
      });
    }, { threshold: 0.15 });
    var wall = doc.getElementById("hiveLiveWall");
    if (io && wall) io.observe(wall);
    else spotOnScreen = true;
    paint();
    return true;
  };
  function wireFirst() {
    var b = doc.getElementById("hlwFirstBtn"); if (!b || b.__hlw) return; b.__hlw = 1;
    b.addEventListener("click", function () {
      var p = doc.getElementById("proveBtn");
      if (p) { try { p.click(); return; } catch (e) {} }
      try { root.location.href = "/prove.html"; } catch (e) {}
    });
  }
  // -- workout-live.js bridge: opt-in publishing to hiveLive/{code} --
  var pubTimers = {};
  function currentPic() {
    try {
      var u = root.ZabPfp && typeof root.ZabPfp.currentUrl === "function" ? root.ZabPfp.currentUrl() : "";
      return safePic(u);
    } catch (e) { return FALLBACK_PIC; }
  }
  async function publishWorkout(info) {
    if (!F || !F.doc || !F.setDoc || !F.serverTimestamp) return false;
    var code = info && info.code, uid = info && info.uid;
    if (!isValidCode(code) || !uid) return false;
    try {
      await F.setDoc(F.doc(F.db, COLL, code), {
        uid: uid, code: code, pic: safePic(info.pic || currentPic()),
        viewers: clampViewers(info.viewers || 0), startedAt: F.serverTimestamp(), updatedAt: F.serverTimestamp()
      });
      clearInterval(pubTimers[code]);
      pubTimers[code] = setInterval(function () {
        if (!F || !F.updateDoc) return;
        try { F.updateDoc(F.doc(F.db, COLL, code), { pic: safePic(currentPic()), updatedAt: F.serverTimestamp() }).catch(function () {}); } catch (e) {}
      }, HEARTBEAT_MS);
      return true;
    } catch (e) { return false; }
  }
  async function unpublishWorkout(info) {
    var code = info && info.code;
    if (code && pubTimers[code]) { clearInterval(pubTimers[code]); delete pubTimers[code]; }
    if (!F || !F.doc || !F.deleteDoc || !isValidCode(code)) return false;
    try { await F.deleteDoc(F.doc(F.db, COLL, code)); return true; } catch (e) { return false; }
  }
  root.ZabHiveLive = { publish: publishWorkout, unpublish: unpublishWorkout };
  root.addEventListener("pagehide", function () {
    Object.keys(pubTimers).forEach(function (c) { unpublishWorkout({ code: c }); });
    clearRotate();
    stopAllFeeds();
  });
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", function () { wireFirst(); paint(); if (!bound && (root.ZabHiveWallPending || root.ZabHiveWallFs)) api.bind(root.ZabHiveWallPending || root.ZabHiveWallFs); });
  else { wireFirst(); paint(); if (!bound && (root.ZabHiveWallPending || root.ZabHiveWallFs)) api.bind(root.ZabHiveWallPending || root.ZabHiveWallFs); }
})(typeof window !== "undefined" ? window : (typeof global !== "undefined" ? global : this));
