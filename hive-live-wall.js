/* Live Now in the Hive (Dec 21, 2026, local). Public live directory for opted-in Prove streams.
 *
 * Directory: Firestore hiveLive/{code}, one small doc per stream whose caster ticked
 * "List on the Hive live wall so anyone on zabbadat.com can watch" (unchecked by default: link-only).
 * Fields: uid, code, pic (Brand Profile Picture: a site path or a small JPEG data URL thumbnail), viewers, startedAt, updatedAt.
 * The caster writes it when going live (or when ticking the box while live), heartbeats updatedAt every 20 s, and deletes it on
 * End stream / Stop / leaving the page. Readers hide any entry whose heartbeat is older than 90 s (crash, closed tab, lost network).
 * Rules: anyone reads; only the signed-in caster (uid) writes or deletes their own entry (firestore.rules, hiveLive block).
 * Nothing here carries video: viewers still watch peer-to-peer at /prove.html?watch=CODE, face covered on the caster's device.
 * Browser: window.ZabHiveWall. Node: require("./hive-live-wall.js").
 */
(function (root) {
  "use strict";
  var isNode = typeof module !== "undefined" && module.exports && typeof require === "function";
  var COLL = "hiveLive", STALE_MS = 90000, HEARTBEAT_MS = 20000, MAX_PIC = 60000, THUMB = 128, MAX_CARDS = 24;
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

  var api = { COLL: COLL, STALE_MS: STALE_MS, HEARTBEAT_MS: HEARTBEAT_MS, MAX_PIC: MAX_PIC, THUMB: THUMB, isValidCode: isValidCode, okPic: okPic, safePic: safePic,
    watchHref: watchHref, toMs: toMs, entryFrom: entryFrom, isFresh: isFresh, activeEntries: activeEntries, fmtClock: fmtClock, viewersText: viewersText, clampViewers: clampViewers };
  if (isNode) module.exports = api;

  // ===================================== browser side =====================================
  var doc = root && root.document;
  if (!doc) return;
  root.ZabHiveWall = api;

  // -- home page: the Live Now in the Hive section --
  var rows = [], bound = false, tickT = 0, F = null;
  function el(tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function card(e, now) {
    var li = el("li", "hlw-card"); li.setAttribute("data-code", e.code);
    var pic = el("div", "hlw-pic");
    var img = doc.createElement("img"); img.src = safePic(e.pic); img.alt = "Brand Profile Picture of a live member"; img.width = 96; img.height = 96; img.decoding = "async";
    img.onerror = function () { if (img.getAttribute("src") !== FALLBACK_PIC) img.src = FALLBACK_PIC; };
    pic.appendChild(img);
    var live = el("span", "hlw-live"); live.appendChild(el("span", "hlw-dot")); live.appendChild(doc.createTextNode("LIVE"));
    pic.appendChild(live);
    li.appendChild(pic);
    var meta = el("div", "hlw-meta");
    var clock = el("div", "hlw-clock");
    clock.appendChild(el("span", "hlw-clock-lbl", "Proof time"));
    var t = el("span", "hlw-clock-num", e.startedAt ? fmtClock(now - e.startedAt) : "00:00"); t.setAttribute("data-started", e.startedAt ? String(e.startedAt) : "");
    clock.appendChild(t);
    meta.appendChild(clock);
    meta.appendChild(el("div", "hlw-viewers", viewersText(e.viewers)));
    var a = el("a", "hlw-watch", "Watch live"); a.href = watchHref(e.code); a.setAttribute("aria-label", "Watch live: face-covered stream " + e.code);
    meta.appendChild(a);
    li.appendChild(meta);
    return li;
  }
  function paint() {
    var sec = doc.getElementById("hiveLiveWall"); if (!sec) return;
    var list = doc.getElementById("hlwList"), empty = doc.getElementById("hlwEmpty");
    var now = Date.now(), act = activeEntries(rows, now);
    if (list) { list.textContent = ""; act.forEach(function (e) { list.appendChild(card(e, now)); }); list.hidden = !act.length; }
    if (empty) empty.hidden = !!act.length;
    sec.setAttribute("data-live-count", String(act.length));
    var cnt = doc.getElementById("hlwCount"); if (cnt) { cnt.textContent = act.length ? (act.length === 1 ? "1 live now" : act.length + " live now") : ""; cnt.hidden = !act.length; }
  }
  function tick() {
    var now = Date.now();
    var nums = doc.querySelectorAll("#hlwList .hlw-clock-num");
    for (var i = 0; i < nums.length; i++) { var s = +nums[i].getAttribute("data-started"); if (s) nums[i].textContent = fmtClock(now - s); }
    if (rows.some(function (e) { return !isFresh(e, now); })) paint(); // a heartbeat went stale: drop that card
  }
  api.render = function (list) { rows = (list || []).map(function (d) { return d && d.code && d.updatedAt !== undefined && d.pic !== undefined && !d.__raw ? d : entryFrom(d && (d.id || d.code), d); }).filter(Boolean); paint(); };
  api.bind = function (fsApi) {
    F = fsApi || F; if (bound || !F || !doc.getElementById("hiveLiveWall")) return false; bound = true;
    try {
      var q = F.query ? F.query(F.collection(F.db, COLL), F.limit ? F.limit(60) : undefined) : F.collection(F.db, COLL);
      if (F.query && !F.limit) q = F.query(F.collection(F.db, COLL));
      F.onSnapshot(q, function (snap) {
        var out = []; try { snap.forEach(function (d) { var e = entryFrom(d.id, d.data()); if (e) out.push(e); }); } catch (x) {}
        rows = out; paint();
      }, function () { rows = []; paint(); }); // rules not published yet or offline: calm empty state, never broken
    } catch (e) { rows = []; paint(); }
    clearInterval(tickT); tickT = setInterval(tick, 1000);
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
  });
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", function () { wireFirst(); paint(); }); else { wireFirst(); paint(); }
})(typeof window !== "undefined" ? window : (typeof global !== "undefined" ? global : this));
