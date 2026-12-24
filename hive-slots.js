/* Scheduled 10-minute Hive live slots (Dec 24, 2026).
 * Signed-in members can reserve an open 10-minute spotlight window on the Hive stage.
 * Instant Go live still works whenever the stage is open.
 *
 * Collection: hiveSlots/{slotId}
 * slotId is the 10-minute UTC bucket, e.g. 20261224-1530
 * Fields: uid, label, kind, startAt, endAt, createdAt, optional handle / pic
 * startAt / endAt are integer UTC milliseconds. endAt == startAt + 600000.
 *
 * Browser: window.ZabHiveSlots. Node: require("./hive-slots.js").
 */
(function (root) {
  "use strict";
  var isNode = typeof module !== "undefined" && module.exports && typeof require === "function";
  var COLL = "hiveSlots";
  var SLOT_MS = 600000;
  var HORIZON_MS = 2 * 3600000;
  var SLOT_ID_RE = /^[0-9]{8}-(0[0-9]|1[0-9]|2[0-3])(00|10|20|30|40|50)$/;
  var KIND_RE = /^[a-z0-9_-]{1,24}$/i;
  var PATH_RE = /^\/[A-Za-z0-9._\/-]+\.(png|webp|jpe?g)$/;
  var DATA_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/=]+$/;
  var MOVEMENTS = [
    { kind: "prove", label: "Proof" },
    { kind: "breath", label: "Breathing" },
    { kind: "tuts", label: "TUTS / push-ups" },
    { kind: "plank", label: "Plank" },
    { kind: "squats", label: "Gyatt Squats" },
    { kind: "limbo", label: "Limbo Battles" },
    { kind: "zashers", label: "Zashers" },
    { kind: "mirror21", label: "Mirror-21" },
    { kind: "steps", label: "Step Equity" }
  ];

  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function bucketStart(ms) {
    ms = Math.floor(+ms || 0);
    return Math.floor(ms / SLOT_MS) * SLOT_MS;
  }
  function slotIdFromMs(ms) {
    var d = new Date(bucketStart(ms));
    return String(d.getUTCFullYear()) + pad2(d.getUTCMonth() + 1) + pad2(d.getUTCDate()) + "-" + pad2(d.getUTCHours()) + pad2(d.getUTCMinutes());
  }
  function parseSlotId(id) {
    if (typeof id !== "string" || !SLOT_ID_RE.test(id)) return null;
    var y = +id.slice(0, 4), mo = +id.slice(4, 6), da = +id.slice(6, 8);
    var hh = +id.slice(9, 11), mm = +id.slice(11, 13);
    var startAt = Date.UTC(y, mo - 1, da, hh, mm, 0, 0);
    if (!isFinite(startAt)) return null;
    if (slotIdFromMs(startAt) !== id) return null;
    return { id: id, startAt: startAt, endAt: startAt + SLOT_MS };
  }
  function isValidSlotId(id) { return !!parseSlotId(id); }
  function upcomingSlots(now, horizonMs) {
    now = Math.floor(+now || Date.now());
    horizonMs = horizonMs == null ? HORIZON_MS : Math.max(SLOT_MS, Math.floor(+horizonMs || HORIZON_MS));
    var start = bucketStart(now), end = now + horizonMs, out = [];
    for (var t = start; t < end; t += SLOT_MS) {
      out.push({ id: slotIdFromMs(t), startAt: t, endAt: t + SLOT_MS });
    }
    return out;
  }
  function localSlotLabel(startAt, locale) {
    try {
      return new Date(startAt).toLocaleTimeString(locale || undefined, { hour: "numeric", minute: "2-digit" });
    } catch (e) {
      var d = new Date(startAt);
      return pad2(d.getHours()) + ":" + pad2(d.getMinutes());
    }
  }
  function cleanLabel(s) {
    s = String(s == null ? "" : s).replace(/[<>]/g, "").trim();
    return s.slice(0, 40);
  }
  function cleanKind(s) {
    s = String(s == null ? "" : s).replace(/[^a-z0-9_-]/gi, "").slice(0, 24);
    return s;
  }
  function okPic(p) {
    return typeof p === "string" && p.length > 0 && p.length <= 60000 && (PATH_RE.test(p) || DATA_RE.test(p));
  }
  function movementByKind(kind) {
    for (var i = 0; i < MOVEMENTS.length; i++) if (MOVEMENTS[i].kind === kind) return MOVEMENTS[i];
    return MOVEMENTS[0];
  }
  function slotState(row, uid) {
    if (!row || !row.uid) return "open";
    if (uid && row.uid === uid) return "yours";
    return "booked";
  }
  function validateCreate(payload, slotId, now) {
    payload = payload || {};
    var parsed = parseSlotId(slotId);
    if (!parsed) return { ok: false, error: "bad-slot-id" };
    var uid = typeof payload.uid === "string" ? payload.uid : "";
    if (!uid || uid.length > 128) return { ok: false, error: "bad-uid" };
    if (typeof payload.label !== "string" || payload.label.length > 40) return { ok: false, error: "bad-label" };
    var label = cleanLabel(payload.label);
    if (!label) return { ok: false, error: "bad-label" };
    if (typeof payload.kind !== "string" || payload.kind.length > 24) return { ok: false, error: "bad-kind" };
    var kind = cleanKind(payload.kind);
    if (!kind || !KIND_RE.test(kind)) return { ok: false, error: "bad-kind" };
    var startAt = payload.startAt, endAt = payload.endAt;
    if (typeof startAt !== "number" || typeof endAt !== "number" || startAt !== Math.floor(startAt) || endAt !== Math.floor(endAt)) {
      return { ok: false, error: "bad-window-type" };
    }
    if (startAt !== parsed.startAt || endAt !== parsed.endAt || endAt !== startAt + SLOT_MS) {
      return { ok: false, error: "bad-window" };
    }
    now = Math.floor(+now || Date.now());
    if (startAt < bucketStart(now) || startAt >= now + HORIZON_MS) return { ok: false, error: "out-of-range" };
    if (payload.handle != null && (typeof payload.handle !== "string" || payload.handle.length > 32)) return { ok: false, error: "bad-handle" };
    if (payload.pic != null && !okPic(payload.pic)) return { ok: false, error: "bad-pic" };
    var row = { uid: uid, label: label, kind: kind, startAt: startAt, endAt: endAt };
    if (payload.handle) row.handle = String(payload.handle).slice(0, 32);
    if (payload.pic) row.pic = payload.pic;
    return { ok: true, row: row, slotId: slotId };
  }
  function canCancel(row, uid) { return !!(row && uid && row.uid === uid); }
  function canOverwrite(existing, uid) {
    if (!existing || !existing.uid) return true;
    return false;
  }

  var api = {
    COLL: COLL, SLOT_MS: SLOT_MS, HORIZON_MS: HORIZON_MS, SLOT_ID_RE: SLOT_ID_RE, MOVEMENTS: MOVEMENTS,
    bucketStart: bucketStart, slotIdFromMs: slotIdFromMs, parseSlotId: parseSlotId, isValidSlotId: isValidSlotId,
    upcomingSlots: upcomingSlots, localSlotLabel: localSlotLabel, cleanLabel: cleanLabel, cleanKind: cleanKind,
    okPic: okPic, movementByKind: movementByKind, slotState: slotState, validateCreate: validateCreate,
    canCancel: canCancel, canOverwrite: canOverwrite
  };
  if (isNode) module.exports = api;

  var doc = root && root.document;
  if (!doc) return;
  root.ZabHiveSlots = api;

  var F = null, bound = false, rows = {}, user = null, tickT = 0, selectedId = "", busy = false;
  function $(id) { return doc.getElementById(id); }
  function uidNow() {
    try { return (user && user.uid) || (F && F.auth && F.auth.currentUser && F.auth.currentUser.uid) || ""; } catch (e) { return ""; }
  }
  function handleNow() {
    try {
      var u = user || (F && F.auth && F.auth.currentUser);
      var n = (u && (u.displayName || u.handle)) || "";
      return String(n).replace(/[<>]/g, "").slice(0, 32);
    } catch (e) { return ""; }
  }
  function picNow() {
    try {
      var u = root.ZabPfp && typeof root.ZabPfp.currentUrl === "function" ? root.ZabPfp.currentUrl() : "";
      return okPic(u) ? u : "";
    } catch (e) { return ""; }
  }
  function say(msg) {
    var el = $("hiveSlotsNote");
    if (el) el.textContent = msg || "";
  }
  function promptSignIn() {
    say("Sign in to reserve a 10-minute Hive live slot.");
    try {
      if (typeof root.requireSignIn === "function") { root.requireSignIn("hive slot"); return; }
    } catch (e) {}
    var b = $("signInBtn") || $("play");
    if (b && b.click) try { b.click(); } catch (e2) {}
  }
  function selectedMovement() {
    var sel = $("hiveSlotsKind");
    var kind = sel && sel.value ? sel.value : "prove";
    return movementByKind(kind);
  }
  function paint() {
    var host = $("hiveSlots");
    if (!host) return;
    var list = $("hiveSlotsList");
    if (!list) return;
    var now = Date.now(), slots = upcomingSlots(now), uid = uidNow();
    if (!selectedId || !slots.some(function (s) { return s.id === selectedId; })) selectedId = slots[0] ? slots[0].id : "";
    list.innerHTML = "";
    slots.forEach(function (s) {
      var row = rows[s.id] || null;
      var state = slotState(row, uid);
      var btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "hs-slot is-" + state + (s.id === selectedId ? " is-sel" : "");
      btn.setAttribute("data-slot-id", s.id);
      btn.setAttribute("aria-pressed", s.id === selectedId ? "true" : "false");
      var time = doc.createElement("span"); time.className = "hs-time"; time.textContent = localSlotLabel(s.startAt);
      var st = doc.createElement("span"); st.className = "hs-state";
      st.textContent = state === "open" ? "Open" : (state === "yours" ? "Yours" : "Booked");
      btn.appendChild(time); btn.appendChild(st);
      if (row && row.label) {
        var lab = doc.createElement("span"); lab.className = "hs-label"; lab.textContent = row.label; btn.appendChild(lab);
      }
      btn.addEventListener("click", function () { selectedId = s.id; paint(); });
      list.appendChild(btn);
    });
    var picked = slots.filter(function (s) { return s.id === selectedId; })[0];
    var row = picked ? rows[picked.id] : null;
    var state = slotState(row, uid);
    var reserve = $("hiveSlotsReserve"), cancel = $("hiveSlotsCancel"), sign = $("hiveSlotsSignIn");
    if (sign) sign.hidden = !!uid;
    if (reserve) {
      reserve.hidden = !uid || state !== "open";
      reserve.disabled = !!busy || !picked;
    }
    if (cancel) {
      cancel.hidden = !uid || state !== "yours";
      cancel.disabled = !!busy;
    }
    var pickNote = $("hiveSlotsPick");
    if (pickNote) {
      if (!picked) pickNote.textContent = "";
      else if (state === "open") pickNote.textContent = localSlotLabel(picked.startAt) + " · Open · 10 min";
      else if (state === "yours") pickNote.textContent = localSlotLabel(picked.startAt) + " · Yours · " + (row.label || "");
      else pickNote.textContent = localSlotLabel(picked.startAt) + " · Booked" + (row && row.label ? " · " + row.label : "");
    }
  }
  async function loadRows() {
    if (!F || !F.doc) return;
    var slots = upcomingSlots(Date.now());
    var next = {};
    for (var i = 0; i < slots.length; i++) {
      var id = slots[i].id;
      try {
        if (F.getDoc) {
          var snap = await F.getDoc(F.doc(F.db, COLL, id));
          if (snap && snap.exists && snap.exists()) next[id] = snap.data();
          else if (snap && snap.exists === true && snap.data) next[id] = snap.data();
        }
      } catch (e) {}
    }
    rows = next;
    paint();
  }
  function watchRows() {
    if (!F) return;
    if (F.onSnapshot && F.collection) {
      try {
        F.onSnapshot(F.collection(F.db, COLL), function (snap) {
          var next = {};
          try {
            snap.forEach(function (d) {
              if (isValidSlotId(d.id)) next[d.id] = d.data();
            });
          } catch (e) {}
          rows = next;
          paint();
        }, function () { loadRows(); });
        return;
      } catch (e2) {}
    }
    loadRows();
  }
  async function reserve() {
    var uid = uidNow();
    if (!uid) { promptSignIn(); return; }
    if (!F || !F.setDoc || !F.doc || !F.serverTimestamp) { say("Slot booking isn't available right now."); return; }
    var slots = upcomingSlots(Date.now());
    var picked = slots.filter(function (s) { return s.id === selectedId; })[0];
    if (!picked) { say("Pick an open 10-minute slot."); return; }
    if (rows[picked.id] && rows[picked.id].uid) { say("That slot is already booked."); paint(); return; }
    var mv = selectedMovement();
    var payload = { uid: uid, label: mv.label, kind: mv.kind, startAt: picked.startAt, endAt: picked.endAt };
    var handle = handleNow(); if (handle) payload.handle = handle;
    var pic = picNow(); if (pic) payload.pic = pic;
    var v = validateCreate(payload, picked.id, Date.now());
    if (!v.ok) { say("That slot can't be reserved."); return; }
    busy = true; paint();
    try {
      var row = { uid: v.row.uid, label: v.row.label, kind: v.row.kind, startAt: v.row.startAt, endAt: v.row.endAt, createdAt: F.serverTimestamp() };
      if (v.row.handle) row.handle = v.row.handle;
      if (v.row.pic) row.pic = v.row.pic;
      await F.setDoc(F.doc(F.db, COLL, picked.id), row);
      rows[picked.id] = row;
      say("Reserved " + localSlotLabel(picked.startAt) + " for " + mv.label + ". Instant Go live still works if the stage is open.");
    } catch (e) {
      say("Couldn't reserve that slot. It may have just been booked.");
      await loadRows();
    }
    busy = false; paint();
  }
  async function cancel() {
    var uid = uidNow();
    if (!uid) { promptSignIn(); return; }
    var row = rows[selectedId];
    if (!canCancel(row, uid)) { say("You can only cancel your own slot."); return; }
    if (!F || !F.deleteDoc || !F.doc) { say("Couldn't cancel that slot right now."); return; }
    busy = true; paint();
    try {
      await F.deleteDoc(F.doc(F.db, COLL, selectedId));
      delete rows[selectedId];
      say("Slot cancelled. The window is open again.");
    } catch (e) {
      say("Couldn't cancel that slot.");
    }
    busy = false; paint();
  }
  function wireUi() {
    var reserveBtn = $("hiveSlotsReserve"), cancelBtn = $("hiveSlotsCancel"), signBtn = $("hiveSlotsSignIn"), kind = $("hiveSlotsKind");
    if (reserveBtn && !reserveBtn.__hs) { reserveBtn.__hs = 1; reserveBtn.addEventListener("click", function () { reserve(); }); }
    if (cancelBtn && !cancelBtn.__hs) { cancelBtn.__hs = 1; cancelBtn.addEventListener("click", function () { cancel(); }); }
    if (signBtn && !signBtn.__hs) { signBtn.__hs = 1; signBtn.addEventListener("click", function () { promptSignIn(); }); }
    if (kind && !kind.__hs) { kind.__hs = 1; kind.addEventListener("change", function () { paint(); }); }
    paint();
  }
  api.setUser = function (u) { user = u && u.uid ? u : null; paint(); };
  api.render = function (map) { rows = map || {}; paint(); };
  api.bind = function (fsApi) {
    F = fsApi || F || root.ZabHiveSlotsFs || root.ZabHiveSlotsPending;
    if (!F || !doc.getElementById("hiveSlots")) return false;
    wireUi();
    if (!bound) { bound = true; watchRows(); }
    else paint();
    clearInterval(tickT);
    tickT = setInterval(function () { paint(); }, 30000);
    return true;
  };
  function boot() {
    wireUi();
    if (!bound && (root.ZabHiveSlotsPending || root.ZabHiveSlotsFs)) api.bind(root.ZabHiveSlotsPending || root.ZabHiveSlotsFs);
  }
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", boot);
  else boot();
})(typeof window !== "undefined" ? window : (typeof global !== "undefined" ? global : this));
