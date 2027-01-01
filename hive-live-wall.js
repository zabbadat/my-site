/* Live Now in the Hive (Dec 21, 2026, local). Public live directory for opted-in Prove streams.
 *
 * Directory: Firestore hiveLive/{code}, one small doc per stream listed on the Hive live wall
 * (the list switch is on by default; the caster can turn it off for link-only).
 * Fields: uid, code, pic (Brand Profile Picture: a site path or a small JPEG data URL thumbnail), viewers, startedAt, updatedAt.
 * The caster writes it when going live (or when ticking the box while live), heartbeats updatedAt every 20 s, and deletes it on
 * End stream / Stop / leaving the page. Readers hide any entry whose heartbeat is older than 90 s (crash, closed tab, lost network).
 * Rules: anyone reads; only the signed-in caster (uid) writes or deletes their own entry (firestore.rules, hiveLive block).
 * The homepage plays one featured inline WebRTC feed on both the modern top stage and the retro arcade wall.
 * Both stages share that single viewer connection and MediaStream. When 2+ streamers are live, that spotlight auto-rotates (45 s default).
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
    var label = typeof d.label === "string" ? d.label.replace(/[<>]/g, "").slice(0, 40) : "";
    var kind = typeof d.kind === "string" ? d.kind.replace(/[^a-z0-9_-]/gi, "").slice(0, 24) : "";
    return { code: id, pic: safePic(d.pic), viewers: clampViewers(d.viewers), startedAt: toMs(d.startedAt), updatedAt: toMs(d.updatedAt), label: label, kind: kind };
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

  // Giant homepage hero reel: looping Zabbadat promo clip, then five advertising slides, then back.
  var PROMO_VIDEO_SRC = "/promo/zabbadat-hero-promo.mp4";
  var PROMO_VIDEO_SRC_PORTRAIT = "/promo/zabbadat-hero-promo-portrait.mp4";
  function wantsPortraitPromo(win) {
    win = win || root;
    try {
      if (win.matchMedia && win.matchMedia("(max-width: 767px) and (orientation: portrait)").matches) return true;
    } catch (e) {}
    var w = Math.floor(+(win.innerWidth || 0)), h = Math.floor(+(win.innerHeight || 0));
    return w > 0 && w <= 767 && h >= w;
  }
  function promoVideoSrc(win) { return wantsPortraitPromo(win) ? PROMO_VIDEO_SRC_PORTRAIT : PROMO_VIDEO_SRC; }
  var PROMO_PLAYLIST = [
    { type: "spot", id: "live-hive", kicker: "Live from the Hive", title: "Live from the Hive", line: "Brand up, face down. Go live, get seen without being seen, and grow your hive.", href: "/prove.html", cta: "Go live", pic: "/zd-square.png" },
    { type: "spot", id: "steps", kicker: "Health equity", title: "Move. Breathe. Walk 10,000 Steps.", line: "Health equity you can train, wellness you can score. Earn ZAB and rank up.", href: "#playEarn10k", cta: "Walk 10,000 steps", pic: "/zd-square.png" },
    { type: "spot", id: "za-honey", kicker: "Za Honey", title: "Za Honey", line: "All natural, local. Gold Za periodic tile with the ZD mark.", href: "#za-honey", cta: "See Za Honey", pic: "/za-honey-tile.png", logo: "/za-honey-logo.png" },
    { type: "spot", id: "prove", kicker: "Prove Any Action", title: "Prove Any Action", line: "Face-covered camera proof clips & live relays. Track and promote your movement.", href: "/prove", cta: "Prove it", pic: "/zd-square.png" },
    { type: "spot", id: "slot", kicker: "Hive schedule", title: "Schedule a 10-Minute Live Slot", line: "Claim your live window on the homepage stage and build your brand.", href: "#hiveSlots", cta: "Schedule slot", pic: "/zd-square.png" }
  ];
  var PROMO_MS = 6000;
  function playablePromo(list) {
    return (list || PROMO_PLAYLIST).filter(function (item) {
      if (!item || !item.type) return false;
      if (item.type === "mp4") return typeof item.src === "string" && item.src.length > 0;
      return item.type === "spot" && !!item.title;
    });
  }
  function promoVideoItem() { return { type: "mp4", id: "promo-video", src: isNode ? PROMO_VIDEO_SRC : promoVideoSrc(), title: "Zabbadat promo clip" }; }
  function promoReel(videoOk, list) {
    var slides = playablePromo(list);
    return videoOk ? [promoVideoItem()].concat(slides) : slides;
  }
  function heroMode(liveCount) { return (Math.floor(+liveCount || 0) > 0) ? "live" : "promo"; }
  function nextPromoIndex(i, n) {
    n = Math.floor(+n || 0); if (n <= 0) return 0;
    i = Math.floor(+i || 0); if (i < 0 || i >= n) i = 0;
    return (i + 1) % n;
  }
  function nextReelState(state, videoOk, slideCount) {
    state = state || {};
    slideCount = Math.floor(+slideCount || 0); if (slideCount < 0) slideCount = 0;
    videoOk = !!videoOk;
    if (state.phase === "video" && videoOk) return { phase: slideCount ? "slides" : "video", idx: 0 };
    var idx = Math.floor(+state.idx || 0); if (idx < 0) idx = 0;
    if (slideCount && idx + 1 < slideCount) return { phase: "slides", idx: idx + 1 };
    if (videoOk) return { phase: "video", idx: 0 };
    return { phase: "slides", idx: 0 };
  }

  var api = { COLL: COLL, STALE_MS: STALE_MS, HEARTBEAT_MS: HEARTBEAT_MS, MAX_PIC: MAX_PIC, THUMB: THUMB, ROTATE_MS: ROTATE_MS, isValidCode: isValidCode, okPic: okPic, safePic: safePic,
    watchHref: watchHref, toMs: toMs, entryFrom: entryFrom, isFresh: isFresh, activeEntries: activeEntries, fmtClock: fmtClock, viewersText: viewersText, clampViewers: clampViewers,
    nextRotateIndex: nextRotateIndex, rotateLabel: rotateLabel, PROMO_VIDEO_SRC: PROMO_VIDEO_SRC, PROMO_VIDEO_SRC_PORTRAIT: PROMO_VIDEO_SRC_PORTRAIT, wantsPortraitPromo: wantsPortraitPromo, promoVideoSrc: promoVideoSrc, PROMO_PLAYLIST: PROMO_PLAYLIST, PROMO_MS: PROMO_MS, playablePromo: playablePromo, promoVideoItem: promoVideoItem, promoReel: promoReel, heroMode: heroMode, nextPromoIndex: nextPromoIndex, nextReelState: nextReelState };
  if (isNode) module.exports = api;

  // ===================================== browser side =====================================
  var doc = root && root.document;
  if (!doc) return;
  root.ZabHiveWall = api;

  // -- home page: modern top stage + retro arcade wall, one shared WebRTC viewer --
  var rows = [], bound = false, tickT = 0, F = null, feeds = {}, io = null, rotateMs = ROTATE_MS, spotOnScreen = true;
  var rot = { code: "", idx: 0, paused: false, timer: 0, starts: 0, stops: 0 };
  var ui = { muted: true, minimized: false, audioKey: "" };
  var heroUi = { muted: true, idx: 0, timer: 0, mode: "promo", phase: "video", paused: false, videoOk: true, progressT: 0 };
  var seen = { hiveLiveTop: true, hiveLiveWall: true, zhHeroStage: true };
  var DECKS = [
    { key: "top", secId: "hiveLiveTop", plateSel: "#hiveLiveTop .hlw-plate", spotId: "hltSpot", clockId: "hltSpotClock", viewersId: "hltSpotViewers", watchId: "hltSpotWatch", gameId: "hltSpotGame", rotId: "hltRot", rotLabelId: "hltRotLabel", prevId: "hltPrev", nextId: "hltNext", pauseId: "hltPause", emptyId: "hltEmpty", countId: "hltCount", firstId: "hltFirstBtn", listId: "" },
    { key: "wall", secId: "hiveLiveWall", plateSel: "#hiveLiveWall .hlw-plate", spotId: "hlwSpot", clockId: "hlwSpotClock", viewersId: "hlwSpotViewers", watchId: "hlwSpotWatch", gameId: "hlwSpotGame", rotId: "hlwRot", rotLabelId: "hlwRotLabel", prevId: "hlwPrev", nextId: "hlwNext", pauseId: "hlwPause", emptyId: "hlwEmpty", countId: "hlwCount", firstId: "hlwFirstBtn", listId: "hlwList" }
  ];
  function el(tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function signaling() {
    try { if (F && root.ZabProve && root.ZabProve.firestoreSig && F.where && F.arrayUnion && F.Timestamp) return root.ZabProve.firestoreSig(F); } catch (e) {}
    return null;
  }
  function decksOnPage() { return DECKS.filter(function (d) { return !!doc.getElementById(d.secId); }); }
  function spotEl(deck) { return doc.getElementById((deck || DECKS[1]).spotId); }
  function allSpots() { return decksOnPage().map(function (d) { return ensureSpot(d); }).filter(Boolean); }
  function heroRoot() { return doc.getElementById("zhHeroStage"); }
  function heroLiveVideo() { var h = heroRoot(); return h ? h.querySelector(".zh-hero-feed") : null; }
  function allVideos() {
    var out = [];
    allSpots().forEach(function (spot) { var v = spot.querySelector(".hlw-feed"); if (v) out.push(v); });
    var hv = heroLiveVideo(); if (hv) out.push(hv);
    return out;
  }
  function refreshOnScreen() { spotOnScreen = !!(seen.hiveLiveTop || seen.hiveLiveWall || seen.zhHeroStage); }
  function applyMute() {
    decksOnPage().forEach(function (d) {
      var spot = ensureSpot(d); if (!spot) return;
      var video = spot.querySelector(".hlw-feed"), mute = spot.querySelector(".hlw-mute");
      var hear = !ui.muted && ui.audioKey === d.key;
      if (video) video.muted = !hear;
      if (mute) { mute.textContent = ui.muted ? "Unmute" : "Mute"; mute.setAttribute("aria-pressed", ui.muted ? "false" : "true"); }
    });
    var hv = heroLiveVideo(), hp = heroRoot() && heroRoot().querySelector(".zh-hero-promo"), hm = heroRoot() && heroRoot().querySelector(".zh-hero-mute");
    if (hv) hv.muted = !!heroUi.muted;
    if (hp) hp.muted = !!heroUi.muted;
    if (hm) { hm.textContent = heroUi.muted ? "Unmute" : "Mute"; hm.setAttribute("aria-pressed", heroUi.muted ? "false" : "true"); }
  }
  function applyMin() {
    decksOnPage().forEach(function (d) {
      var spot = ensureSpot(d); if (!spot) return;
      spot.classList.toggle("is-min", !!ui.minimized);
      var fold = spot.querySelector(".hlw-fold"), video = spot.querySelector(".hlw-feed");
      if (fold) { fold.textContent = ui.minimized ? "Expand" : "Minimize"; fold.setAttribute("aria-expanded", ui.minimized ? "false" : "true"); }
      showFallback(spot, ui.minimized || !video || video.hidden || !video.srcObject);
      if (!ui.minimized && video && video.srcObject) { var p = video.play(); if (p && p.catch) p.catch(function () {}); }
    });
  }
  function attachStream(ms) {
    allVideos().forEach(function (video) {
      video.autoplay = true; video.playsInline = true; video.setAttribute("playsinline", ""); video.setAttribute("webkit-playsinline", "");
      if (ms) { if (video.srcObject !== ms) video.srcObject = ms; }
      else video.srcObject = null;
      var p = video.play(); if (p && p.catch) p.catch(function () {});
    });
    applyMute();
    applyMin();
  }
  function stopFeed(code) {
    var f = feeds[code]; if (!f) return;
    try { if (f.viewer && f.viewer.stop) f.viewer.stop(); } catch (e) {}
    try { if (f.stream && f.stream.getTracks) f.stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e3) {} }); } catch (e4) {}
    attachStream(null);
    delete feeds[code];
    rot.stops++;
  }
  function stopAllFeeds() { Object.keys(feeds).forEach(stopFeed); }
  function showFallback(cardEl, on) {
    var img = cardEl && cardEl.querySelector(".hlw-pic img"), vid = cardEl && cardEl.querySelector(".hlw-feed");
    if (img) img.hidden = !on;
    if (vid) vid.hidden = !!on || (cardEl.classList && cardEl.classList.contains("is-min"));
  }
  function showFallbackAll(on) { allSpots().forEach(function (spot) { showFallback(spot, on); }); }
  function startFeed(code) {
    if (!code) return;
    if (feeds[code]) { attachStream(feeds[code].stream); return; } // already pinned on this streamer: no reconnect
    allSpots();
    var videos = allVideos(); if (!videos.length) return;
    var sig = signaling(), ZL = root.ZabbaLive;
    if (!sig || !ZL || !root.RTCPeerConnection) { showFallbackAll(true); return; }
    var hold = { stream: null, viewer: null };
    feeds[code] = hold;
    rot.starts++;
    hold.viewer = ZL.viewer(sig, {
      by: F && F.auth && F.auth.currentUser ? F.auth.currentUser.uid : null,
      onStream: function (seat, st) {
        if (seat !== 0) return;
        if (!st) { hold.stream = null; attachStream(null); showFallbackAll(true); return; }
        var ms = hold.stream || (hold.stream = new root.MediaStream());
        (st.getTracks ? st.getTracks() : []).forEach(function (t) { ms.getTracks().forEach(function (o) { if (o.kind === t.kind && o !== t) ms.removeTrack(o); }); if (ms.getTracks().indexOf(t) < 0) ms.addTrack(t); });
        attachStream(ms);
        showFallbackAll(false);
      },
      onState: function (seat, s) {
        if (seat !== 0) return;
        var liveVid = allVideos()[0];
        if (s === "full" || s === "failed" || s === "offline" || s === "connecting") showFallbackAll(s !== "live" && !(liveVid && liveVid.srcObject && liveVid.readyState >= 2));
        if (s === "live") showFallbackAll(false);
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
  function placeWall() {
    var top = doc.getElementById("hiveLiveTop"), dict = doc.getElementById("homeDictBlock");
    if (top && dict && dict.parentNode && dict.nextElementSibling !== top) dict.parentNode.insertBefore(top, dict.nextSibling);
    var wall = doc.getElementById("hiveLiveWall"), games = doc.querySelector(".home-games");
    if (wall && games && games.parentNode && games.nextElementSibling !== wall) games.parentNode.insertBefore(wall, games.nextSibling);
  }
  function ensureSpot(deck) {
    deck = deck || DECKS[1];
    var plate = doc.querySelector(deck.plateSel); if (!plate) return null;
    var spot = doc.getElementById(deck.spotId);
    if (spot && spot.querySelector(".hlw-feed")) return spot;
    if (!spot) { spot = el("div", "hlw-spot hlw-card"); spot.id = deck.spotId; }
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
    var t = el("span", "hlw-clock-num", "00:00"); t.id = deck.clockId;
    clock.appendChild(t);
    meta.appendChild(clock);
    var viewers = el("div", "hlw-viewers", "0 viewers"); viewers.id = deck.viewersId;
    meta.appendChild(viewers);
    var rotBar = el("div", "hlw-rot"); rotBar.id = deck.rotId; rotBar.hidden = true;
    var ind = el("span", "hlw-rot-lbl", ""); ind.id = deck.rotLabelId;
    var prev = el("button", "hlw-prev", "Prev"); prev.type = "button"; prev.id = deck.prevId;
    var next = el("button", "hlw-next", "Next"); next.type = "button"; next.id = deck.nextId;
    var pause = el("button", "hlw-pause", "Pause rotation"); pause.type = "button"; pause.id = deck.pauseId; pause.setAttribute("aria-pressed", "false");
    rotBar.appendChild(ind); rotBar.appendChild(prev); rotBar.appendChild(next); rotBar.appendChild(pause);
    meta.appendChild(rotBar);
    var tools = el("div", "hlw-tools");
    var mute = el("button", "hlw-mute", "Unmute"); mute.type = "button"; mute.setAttribute("aria-pressed", "false");
    mute.addEventListener("click", function () {
      if (ui.muted) { ui.muted = false; ui.audioKey = deck.key; }
      else ui.muted = true;
      applyMute();
      var p = video.play(); if (p && p.catch) p.catch(function () {});
    });
    var fold = el("button", "hlw-fold", "Minimize"); fold.type = "button"; fold.setAttribute("aria-expanded", "true");
    fold.addEventListener("click", function () { ui.minimized = !ui.minimized; applyMin(); });
    var full = el("button", "hlw-full", "Fullscreen"); full.type = "button";
    full.addEventListener("click", function () {
      var node = stage.requestFullscreen || stage.webkitRequestFullscreen;
      if (node) { try { node.call(stage); return; } catch (x) {} }
      var code = spot.getAttribute("data-code");
      try { if (code) root.location.href = watchHref(code); } catch (x2) {}
    });
    var a = el("a", "hlw-watch", "Watch live"); a.id = deck.watchId; a.href = "/prove.html"; a.setAttribute("aria-label", "Watch live face-covered stream");
    tools.appendChild(mute); tools.appendChild(fold); tools.appendChild(full); tools.appendChild(a);
    meta.appendChild(tools);
    spot.appendChild(meta);
    prev.addEventListener("click", function () { stepRotate(-1); });
    next.addEventListener("click", function () { stepRotate(1); });
    pause.addEventListener("click", function () {
      rot.paused = !rot.paused;
      paintRotChrome(activeEntries(rows, Date.now()).length);
      if (rot.paused) clearRotate(); else armRotate(activeEntries(rows, Date.now()).length);
    });
    if (!spot.parentNode) {
      var list = deck.listId ? doc.getElementById(deck.listId) : null;
      if (list) plate.insertBefore(spot, list); else plate.appendChild(spot);
    }
    if (feeds[rot.code] && feeds[rot.code].stream) attachStream(feeds[rot.code].stream);
    return spot;
  }
  function paintRotChrome(n) {
    decksOnPage().forEach(function (d) {
      var bar = doc.getElementById(d.rotId), lbl = doc.getElementById(d.rotLabelId), pause = doc.getElementById(d.pauseId);
      if (bar) bar.hidden = n < 2;
      if (lbl) lbl.textContent = rotateLabel(rot.idx, n, rot.paused);
      if (pause) { pause.textContent = rot.paused ? "Resume rotation" : "Pause rotation"; pause.setAttribute("aria-pressed", rot.paused ? "true" : "false"); }
    });
  }
  function paintSpot(e, now) {
    if (!e) return;
    decksOnPage().forEach(function (d) {
      var spot = ensureSpot(d); if (!spot) return;
      spot.hidden = false;
      spot.setAttribute("data-code", e.code);
      var img = spot.querySelector(".hlw-pic img");
      if (img && img.getAttribute("src") !== safePic(e.pic) && (!spot.querySelector(".hlw-feed") || spot.querySelector(".hlw-feed").hidden)) img.src = safePic(e.pic);
      var clock = doc.getElementById(d.clockId);
      if (clock) { clock.textContent = e.startedAt ? fmtClock(now - e.startedAt) : "00:00"; clock.setAttribute("data-started", e.startedAt ? String(e.startedAt) : ""); }
      var viewers = doc.getElementById(d.viewersId); if (viewers) viewers.textContent = viewersText(e.viewers);
      var game = doc.getElementById(d.gameId);
      if (!game && viewers && viewers.parentNode) { game = el("div", "hlw-game", ""); game.id = d.gameId; viewers.parentNode.insertBefore(game, viewers); }
      if (game) { game.textContent = e.label || ""; game.hidden = !e.label; }
      var a = doc.getElementById(d.watchId); if (a) { a.href = watchHref(e.code); a.setAttribute("aria-label", "Watch live: face-covered stream " + e.code); }
    });
    applyMute();
    applyMin();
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
    if (e.label) meta.appendChild(el("span", "hlw-game", e.label));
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
    var game = li.querySelector(".hlw-game");
    if (e.label) { if (!game) { game = el("span", "hlw-game", e.label); if (viewers && viewers.parentNode) viewers.parentNode.insertBefore(game, viewers); } else game.textContent = e.label; }
    else if (game && game.parentNode) game.parentNode.removeChild(game);
  }
  function feature(code, act, now, reconnect) {
    var n = act.length, i = 0;
    for (; i < n; i++) if (act[i].code === code) break;
    if (i >= n) { i = 0; code = n ? act[0].code : ""; }
    var changed = rot.code !== code;
    rot.idx = i; rot.code = code || "";
    if (!code) { stopAllFeeds(); allSpots().forEach(function (gone) { gone.hidden = true; }); clearRotate(); return; }
    paintSpot(act[i], now);
    paintRotChrome(n);
    if (reconnect || !feeds[code]) {
      if (reconnect) stopAllFeeds();
      if (spotOnScreen) startFeed(code);
    } else attachStream(feeds[code].stream);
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
  function paintDeckEmpty(live, n) {
    decksOnPage().forEach(function (d) {
      var sec = doc.getElementById(d.secId); if (!sec) return;
      var empty = doc.getElementById(d.emptyId), cnt = doc.getElementById(d.countId), spot = doc.getElementById(d.spotId);
      sec.setAttribute("data-live-count", String(n));
      if (!live) {
        if (spot) spot.hidden = true;
        if (empty) empty.hidden = false;
        if (cnt) { cnt.textContent = ""; cnt.hidden = true; }
      } else {
        if (empty) empty.hidden = true;
        if (cnt) { cnt.textContent = n === 1 ? "1 live now" : n + " live now"; cnt.hidden = false; }
      }
    });
  }
  function stopPromo() {
    if (heroUi.timer) { clearTimeout(heroUi.timer); heroUi.timer = 0; }
    if (heroUi.progressT) { clearInterval(heroUi.progressT); heroUi.progressT = 0; }
    var h = heroRoot(); if (!h) return;
    var pv = h.querySelector(".zh-hero-promo");
    if (pv) { try { pv.pause(); } catch (e) {} pv.hidden = true; }
  }
  function reduceMotion() {
    try { return !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; }
  }
  function setHeroProgress(ratio) {
    var h = heroRoot(); if (!h) return;
    var fill = h.querySelector(".zh-hero-progress-fill");
    var n = Math.max(0, Math.min(1, +ratio || 0));
    if (fill) fill.style.width = (n * 100).toFixed(2) + "%";
  }
  function paintHeroChrome(mode) {
    var h = heroRoot(); if (!h) return;
    var liveFlag = h.querySelector(".zh-hero-liveflag");
    var brand = h.querySelector(".zh-hero-brandbar");
    var reel = h.querySelector(".zh-hero-reel-lbl");
    var dots = h.querySelector(".zh-hero-dots");
    var ctrl = h.querySelector(".zh-hero-reel-ctrl");
    var pill = h.querySelector(".zh-hero-pill");
    var mute = h.querySelector(".zh-hero-mute");
    var full = h.querySelector(".zh-hero-full");
    var cta = h.querySelector(".zh-hero-cta");
    var live = mode === "live";
    if (liveFlag) liveFlag.hidden = !live;
    if (brand) brand.hidden = live;
    if (reel) reel.hidden = live;
    if (dots) dots.hidden = live;
    if (ctrl) ctrl.hidden = live;
    if (pill) {
      pill.hidden = false;
      pill.textContent = live ? "LIVE FROM THE HIVE" : "PROMO REEL";
      pill.classList.toggle("is-live", live);
      pill.classList.toggle("is-promo", !live);
    }
    if (mute) mute.hidden = !(live || heroUi.phase === "video");
    if (full) full.hidden = false;
    if (cta) cta.hidden = false;
  }
  function paintHeroDots() {
    var h = heroRoot(); if (!h) return;
    var wrap = h.querySelector(".zh-hero-dots"); if (!wrap) return;
    var slides = playablePromo();
    if (wrap.childNodes.length !== slides.length) {
      wrap.innerHTML = "";
      slides.forEach(function (item, i) {
        var b = el("button", "zh-hero-dotbtn");
        b.type = "button";
        b.setAttribute("role", "tab");
        b.setAttribute("aria-label", item.title || ("Slide " + (i + 1)));
        b.addEventListener("click", function () {
          heroUi.phase = "slides";
          heroUi.idx = i;
          heroUi.paused = false;
          paintHero(0);
        });
        wrap.appendChild(b);
      });
    }
    for (var i = 0; i < wrap.children.length; i++) {
      var on = heroUi.phase === "slides" && heroUi.idx === i;
      wrap.children[i].setAttribute("aria-selected", on ? "true" : "false");
    }
    var pause = h.querySelector(".zh-hero-pause");
    if (pause) { pause.textContent = heroUi.paused ? "Play" : "Pause"; pause.setAttribute("aria-pressed", heroUi.paused ? "true" : "false"); }
  }
  function armPromo() {
    if (heroUi.timer) { clearTimeout(heroUi.timer); heroUi.timer = 0; }
    if (heroUi.mode !== "promo" || heroUi.paused || reduceMotion()) return;
    if (heroUi.phase === "video" && heroUi.videoOk) return;
    var slides = playablePromo();
    if (!slides.length) return;
    heroUi.timer = setTimeout(function () {
      heroUi.timer = 0;
      var next = nextReelState({ phase: "slides", idx: heroUi.idx }, heroUi.videoOk, slides.length);
      heroUi.phase = next.phase; heroUi.idx = next.idx;
      paintHero(0);
    }, PROMO_MS);
  }
  function armVideoProgress() {
    if (heroUi.progressT) { clearInterval(heroUi.progressT); heroUi.progressT = 0; }
    var h = heroRoot(); if (!h) return;
    var pv = h.querySelector(".zh-hero-promo");
    heroUi.progressT = setInterval(function () {
      if (!pv || heroUi.phase !== "video" || !pv.duration) { setHeroProgress(0); return; }
      setHeroProgress(pv.currentTime / pv.duration);
    }, 200);
  }
  function failPromoVideo() {
    var h = heroRoot();
    var promoVid = h && h.querySelector(".zh-hero-promo");
    var cur = currentPromoSrc(promoVid);
    if (promoVid && cur.indexOf("zabbadat-hero-promo-portrait.mp4") >= 0) {
      applyPromoSrc(promoVid, PROMO_VIDEO_SRC, true);
      if (!heroUi.paused) { var p = promoVid.play(); if (p && p.catch) p.catch(function () {}); }
      return;
    }
    if (!heroUi.videoOk && heroUi.phase === "slides") return;
    heroUi.videoOk = false;
    heroUi.phase = "slides";
    heroUi.idx = 0;
    if (heroUi.mode === "promo") paintHero(0);
  }
  function paintHeroSlide(item) {
    var h = heroRoot(); if (!h || !item) return;
    var spot = h.querySelector(".zh-hero-spot");
    if (!spot) return;
    spot.hidden = false;
    var img = spot.querySelector(".zh-hero-spot-pic") || spot.querySelector("img");
    var logo = spot.querySelector(".zh-hero-spot-logo");
    var kicker = spot.querySelector(".zh-hero-spot-kicker");
    var title = spot.querySelector(".zh-hero-spot-title");
    var line = spot.querySelector(".zh-hero-spot-line");
    var cta = spot.querySelector(".zh-hero-spot-cta");
    if (img) { img.src = item.pic || FALLBACK_PIC; img.alt = item.title || "Zabbadat"; img.hidden = false; }
    if (logo) {
      if (item.logo) { logo.src = item.logo; logo.alt = "Za Honey logo"; logo.hidden = false; }
      else { logo.hidden = true; }
    }
    if (kicker) kicker.textContent = item.kicker || "Zabbadat";
    if (title) title.textContent = item.title || "Zabbadat";
    if (line) line.textContent = item.line || "Get seen without being seen.";
    if (cta) {
      cta.textContent = item.cta || "See more";
      if (item.href) cta.setAttribute("href", item.href); else cta.removeAttribute("href");
    }
    if (item.href) spot.setAttribute("data-href", item.href); else spot.removeAttribute("data-href");
    var slides = playablePromo();
    setHeroProgress(slides.length ? (heroUi.idx + 1) / slides.length : 0);
  }
  function currentPromoSrc(promoVid) {
    if (!promoVid) return "";
    var source = promoVid.querySelector("source");
    return (source && source.getAttribute("src")) || promoVid.getAttribute("src") || promoVid.currentSrc || "";
  }
  function applyPromoSrc(promoVid, nextSrc, keepTime) {
    if (!promoVid || !nextSrc) return false;
    var source = promoVid.querySelector("source");
    var cur = currentPromoSrc(promoVid);
    if (cur === nextSrc || (cur && cur.indexOf(nextSrc) >= 0)) return false;
    var t = keepTime ? (promoVid.currentTime || 0) : 0;
    var paused = !!promoVid.paused;
    var muted = !!promoVid.muted;
    if (source) source.setAttribute("src", nextSrc);
    else promoVid.setAttribute("src", nextSrc);
    try { promoVid.load(); } catch (e) {}
    promoVid.muted = muted;
    var restore = function () {
      try { if (t && promoVid.duration) promoVid.currentTime = Math.min(t, Math.max(0, promoVid.duration - 0.05)); } catch (e2) {}
      promoVid.muted = muted;
      if (!paused && !heroUi.paused && heroUi.phase === "video" && heroUi.mode === "promo") {
        var p = promoVid.play(); if (p && p.catch) p.catch(function () {});
      }
    };
    promoVid.addEventListener("loadedmetadata", restore, { once: true });
    return true;
  }
  function ensurePromoSrc(promoVid) {
    if (!promoVid) return;
    applyPromoSrc(promoVid, promoVideoSrc(), true);
  }
  function syncPromoOrientation() {
    var h = heroRoot(); if (!h) return;
    var promoVid = h.querySelector(".zh-hero-promo");
    if (!promoVid || heroUi.mode !== "promo" || heroUi.phase !== "video" || !heroUi.videoOk) return;
    if (applyPromoSrc(promoVid, promoVideoSrc(), true) && !heroUi.paused) {
      var p = promoVid.play(); if (p && p.catch) p.catch(function () {});
    }
  }
  function paintHero(liveCount, featured) {
    var h = heroRoot(); if (!h) return;
    var mode = heroMode(liveCount);
    heroUi.mode = mode;
    h.setAttribute("data-mode", mode);
    var liveVid = h.querySelector(".zh-hero-feed");
    var promoVid = h.querySelector(".zh-hero-promo");
    var spot = h.querySelector(".zh-hero-spot");
    if (mode === "live") {
      stopPromo();
      h.setAttribute("data-reel", "live");
      if (spot) spot.hidden = true;
      if (promoVid) promoVid.hidden = true;
      if (liveVid) { liveVid.hidden = false; liveVid.muted = !!heroUi.muted; }
      paintHeroChrome("live");
      if (featured && liveVid && liveVid.srcObject) { var p = liveVid.play(); if (p && p.catch) p.catch(function () {}); }
      return;
    }
    if (liveVid) { liveVid.hidden = true; liveVid.srcObject = null; }
    var slides = playablePromo();
    if (heroUi.videoOk && heroUi.phase !== "slides") heroUi.phase = "video";
    if (!heroUi.videoOk) heroUi.phase = "slides";
    if (heroUi.idx >= slides.length) heroUi.idx = 0;
    h.setAttribute("data-reel", heroUi.phase);
    paintHeroChrome("promo");
    paintHeroDots();
    if (heroUi.phase === "video" && promoVid && heroUi.videoOk) {
      if (spot) spot.hidden = true;
      promoVid.hidden = false;
      promoVid.muted = !!heroUi.muted;
      promoVid.loop = false;
      promoVid.playsInline = true;
      promoVid.setAttribute("playsinline", "");
      ensurePromoSrc(promoVid);
      promoVid.onended = function () {
        if (heroUi.mode !== "promo" || heroUi.paused) return;
        var next = nextReelState({ phase: "video", idx: 0 }, true, slides.length);
        heroUi.phase = next.phase; heroUi.idx = next.idx;
        paintHero(0);
      };
      promoVid.onerror = function () { failPromoVideo(); };
      if (!heroUi.paused) { var pp = promoVid.play(); if (pp && pp.catch) pp.catch(function () {}); }
      else { try { promoVid.pause(); } catch (e) {} }
      armVideoProgress();
      if (heroUi.timer) { clearTimeout(heroUi.timer); heroUi.timer = 0; }
      return;
    }
    if (promoVid) { try { promoVid.pause(); } catch (e) {} promoVid.hidden = true; }
    if (!slides.length) {
      if (spot) { spot.hidden = false; }
      paintHeroChrome("promo");
      return;
    }
    paintHeroSlide(slides[heroUi.idx]);
    armPromo();
  }
  function goHeroHref(href) {
    if (!href) return;
    try {
      if (href.charAt(0) === "#") {
        var eln = doc.querySelector(href);
        if (eln && eln.scrollIntoView) eln.scrollIntoView({ behavior: "smooth" });
        else root.location.hash = href;
      } else root.location.href = href;
    } catch (e) {}
  }
  function wireHero() {
    var h = heroRoot(); if (!h || h.__zhHero) return; h.__zhHero = 1;
    var mute = h.querySelector(".zh-hero-mute"), full = h.querySelector(".zh-hero-full");
    var go = h.querySelector(".zh-hero-go"), slot = h.querySelector(".zh-hero-slot");
    var pause = h.querySelector(".zh-hero-pause"), next = h.querySelector(".zh-hero-next");
    var promoVid = h.querySelector(".zh-hero-promo");
    if (promoVid) {
      promoVid.addEventListener("error", function () { failPromoVideo(); });
      var source = promoVid.querySelector("source");
      if (source) source.addEventListener("error", function () { failPromoVideo(); });
    }
    if (!root.__zhPromoOrient) {
      root.__zhPromoOrient = 1;
      var onOrient = function () { syncPromoOrientation(); };
      root.addEventListener("resize", onOrient);
      root.addEventListener("orientationchange", onOrient);
      try {
        var mq = root.matchMedia && root.matchMedia("(max-width: 767px) and (orientation: portrait)");
        if (mq) {
          if (mq.addEventListener) mq.addEventListener("change", onOrient);
          else if (mq.addListener) mq.addListener(onOrient);
        }
      } catch (eMq) {}
    }
    if (mute) mute.addEventListener("click", function () {
      heroUi.muted = !heroUi.muted;
      applyMute();
      var v = heroUi.mode === "live" ? heroLiveVideo() : promoVid;
      if (v) { var p = v.play(); if (p && p.catch) p.catch(function () {}); }
    });
    function heroNativeFs() { return doc.fullscreenElement || doc.webkitFullscreenElement || null; }
    function heroNativeFsOn() { var fs = heroNativeFs(); return !!(fs && (fs === h || h.contains(fs))); }
    function heroIsFs() { return !!(heroNativeFsOn() || h.classList.contains("zh-hero-fs")); }
    function setHeroFsChrome() {
      var on = heroIsFs();
      doc.documentElement.classList.toggle("zh-hero-fs-on", on);
      if (doc.body) doc.body.classList.toggle("zh-hero-fs-on", on);
      if (full) full.textContent = on ? "Exit" : "Fullscreen";
    }
    function setHeroFsLabel() { setHeroFsChrome(); }
    function enterHeroFsFallback() {
      h.classList.add("zh-hero-fs");
      setHeroFsChrome();
    }
    function exitHeroFsFallback() {
      h.classList.remove("zh-hero-fs");
      setHeroFsChrome();
    }
    function exitHeroFs() {
      if (h.classList.contains("zh-hero-fs")) { exitHeroFsFallback(); return; }
      var fs = heroNativeFs();
      if (!fs) { setHeroFsLabel(); return; }
      var ex = doc.exitFullscreen || doc.webkitExitFullscreen;
      if (ex) { try { var p = ex.call(doc); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
    }
    function enterHeroFs() {
      var node = h.requestFullscreen || h.webkitRequestFullscreen;
      if (node) {
        try {
          var req = node.call(h);
          if (req && req.then) {
            req.then(function () { setHeroFsLabel(); }).catch(function () { enterHeroFsFallback(); });
            return;
          }
          setTimeout(function () { if (!heroNativeFs()) enterHeroFsFallback(); else setHeroFsLabel(); }, 80);
          return;
        } catch (x) {}
      }
      var screen = h.querySelector(".zh-hero-screen") || h;
      var node2 = screen.requestFullscreen || screen.webkitRequestFullscreen;
      if (node2 && screen !== h) {
        try {
          var req2 = node2.call(screen);
          if (req2 && req2.then) {
            req2.then(function () { setHeroFsLabel(); }).catch(function () { enterHeroFsFallback(); });
            return;
          }
          setTimeout(function () { if (!heroNativeFs()) enterHeroFsFallback(); else setHeroFsLabel(); }, 80);
          return;
        } catch (x2) {}
      }
      enterHeroFsFallback();
    }
    if (full) full.addEventListener("click", function () {
      if (heroIsFs()) exitHeroFs();
      else enterHeroFs();
    });
    doc.addEventListener("fullscreenchange", setHeroFsLabel);
    doc.addEventListener("webkitfullscreenchange", setHeroFsLabel);
    doc.addEventListener("keydown", function (ev) {
      if (ev && ev.key === "Escape" && h.classList.contains("zh-hero-fs")) exitHeroFsFallback();
    });
    if (go) go.addEventListener("click", function () {
      var p = doc.getElementById("proveBtn");
      if (p) { try { p.click(); return; } catch (e) {} }
      try { root.location.href = "/prove.html"; } catch (e2) {}
    });
    if (slot) slot.addEventListener("click", function () {
      var t = doc.getElementById("hiveSlots");
      if (t && t.scrollIntoView) try { t.scrollIntoView({ behavior: "smooth", block: "start" }); return; } catch (e) {}
      try { root.location.hash = "#hiveSlots"; } catch (e2) {}
    });
    if (pause) pause.addEventListener("click", function () {
      heroUi.paused = !heroUi.paused;
      paintHero(heroUi.mode === "live" ? 1 : 0);
    });
    if (next) next.addEventListener("click", function () {
      var slides = playablePromo();
      var nextState = nextReelState({ phase: heroUi.phase, idx: heroUi.idx }, heroUi.videoOk, slides.length);
      heroUi.phase = nextState.phase; heroUi.idx = nextState.idx; heroUi.paused = false;
      paintHero(0);
    });
    var spot = h.querySelector(".zh-hero-spot");
    if (spot) spot.addEventListener("click", function (ev) {
      if (ev && ev.target && ev.target.closest && ev.target.closest("a")) return;
      goHeroHref(spot.getAttribute("data-href"));
    });
    paintHeroDots();
  }
  function paint() {
    if (!doc.getElementById("hiveLiveWall") && !doc.getElementById("hiveLiveTop") && !heroRoot()) return;
    var now = Date.now(), act = activeEntries(rows, now);
    placeWall();
    wireHero();
    if (!act.length) {
      clearRotate(); stopAllFeeds(); rot.code = ""; rot.idx = 0;
      var list = doc.getElementById("hlwList"); if (list) { list.innerHTML = ""; list.hidden = true; }
      paintDeckEmpty(false, 0);
      paintRotChrome(0);
      paintHero(0);
      return;
    }
    paintDeckEmpty(true, act.length);
    var stay = rot.code && act.some(function (e) { return e.code === rot.code; });
    if (stay) feature(rot.code, act, now, false); // pin: heartbeat updates never reconnect
    else feature(act[0].code, act, now, true);
    paintQueue(act, now);
    var feat = act.filter(function (e) { return e.code === rot.code; })[0] || act[0];
    paintHero(act.length, feat);
  }
  function tick() {
    var now = Date.now();
    var nums = doc.querySelectorAll("#hiveLiveTop .hlw-clock-num, #hiveLiveWall .hlw-clock-num, #hiveLiveWall .hlw-qclock");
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
    F = fsApi || F || root.ZabHiveWallFs || root.ZabHiveWallPending; if (bound || !F || (!doc.getElementById("hiveLiveWall") && !doc.getElementById("hiveLiveTop") && !heroRoot())) return false; bound = true;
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
        var id = en.target && en.target.id;
        if (id) seen[id] = !!en.isIntersecting;
      });
      refreshOnScreen();
      if (spotOnScreen) { if (rot.code) startFeed(rot.code); }
      else stopAllFeeds();
    }, { threshold: 0.15 });
    var top = doc.getElementById("hiveLiveTop"), wall = doc.getElementById("hiveLiveWall"), hero = heroRoot();
    if (io && top) io.observe(top);
    if (io && wall) io.observe(wall);
    if (io && hero) io.observe(hero);
    if (!io) spotOnScreen = true;
    paint();
    return true;
  };
  function wireFirst() {
    ["hlwFirstBtn", "hltFirstBtn"].forEach(function (id) {
      var b = doc.getElementById(id); if (!b || b.__hlw) return; b.__hlw = 1;
      b.addEventListener("click", function () {
        var p = doc.getElementById("proveBtn");
        if (p) { try { p.click(); return; } catch (e) {} }
        try { root.location.href = "/prove.html"; } catch (e) {}
      });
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
      var row = {
        uid: uid, code: code, pic: safePic(info.pic || currentPic()),
        viewers: clampViewers(info.viewers || 0), startedAt: F.serverTimestamp(), updatedAt: F.serverTimestamp()
      };
      if (info.label) row.label = String(info.label).slice(0, 40);
      if (info.kind) row.kind = String(info.kind).slice(0, 24);
      await F.setDoc(F.doc(F.db, COLL, code), row);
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
    stopPromo();
  });
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", function () { wireFirst(); wireHero(); paint(); if (!bound && (root.ZabHiveWallPending || root.ZabHiveWallFs)) api.bind(root.ZabHiveWallPending || root.ZabHiveWallFs); });
  else { wireFirst(); wireHero(); paint(); if (!bound && (root.ZabHiveWallPending || root.ZabHiveWallFs)) api.bind(root.ZabHiveWallPending || root.ZabHiveWallFs); }
})(typeof window !== "undefined" ? window : (typeof global !== "undefined" ? global : this));
