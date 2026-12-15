/* Zabbadat prove page: the cover picture picker. The member's Brand Profile Picture storage and source of truth stay in bpp.js / pfp.js:
 * - Signed in: the same pictures and the same saved choice as the Brand Profile Picture on the home page (ZabBpp.items / select / handleFile;
 *   cache zabBpp:<uid> + the account sync), so a pick here is the pick everywhere. Uploads follow the same gate (ZabBpp.allowed()).
 * - Signed out: the built-in pictures only (bpp.js PRESETS), kept on this device in localStorage zabBpp:guest. No uploads, no account.
 * Either way the pick goes through ZabPfp.setPicture, so prove-stream.js redraws the cover on the stream canvas at once.
 * The Google / X account photo is never offered and never read here.
 * Pure helpers are exported for tests (Node). Browser: window.ZabCover. */
(function (root) {
  "use strict";
  var LABEL = "Choose the picture that covers your face."; // the ONE wording for every label, button, heading and aria-label of the picker
  var GUEST_KEY = "zabBpp:guest", DEFAULT_ID = "zd";
  var FALLBACK = [{ id: "zd", name: "Zabbadat logo", src: "/zd-square.png" }, { id: "zd-v2", name: "Zabbadat v2 mark", src: "/zd-v2-icon-512.png" }, { id: "za-honey", name: "Za Honey", src: "/za-honey-tile.png" }];
  var doc = root && root.document;
  function $(id) { return doc && doc.getElementById(id); }
  function presets() { var B = root.ZabBpp; return B && B.PRESETS && B.PRESETS.length ? B.PRESETS : FALLBACK; }
  function presetById(id) { var l = presets(); for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null; }
  function guestRead(st) { try { var j = JSON.parse(st.getItem(GUEST_KEY) || "null"); if (j && typeof j.choice === "string" && presetById(j.choice)) return j.choice; } catch (e) {} return ""; }
  function guestWrite(st, id) { try { if (presetById(id)) { st.setItem(GUEST_KEY, JSON.stringify({ choice: id })); return true; } } catch (e) {} return false; }
  function guestSrc(id) { var p = presetById(id); return p && p.id !== DEFAULT_ID ? p.src : ""; } // default = pfp.js's own built-in logo
  function store() { try { return root.localStorage; } catch (e) { return null; } }
  function user() { var B = root.ZabBpp; return B && B.state && B.state.user ? B.state.user : null; }
  function B() { return root.ZabBpp || null; }
  function current() {
    var b = B();
    if (user() && b && b.effective) { var e = b.effective(); return { id: e.id, name: e.name, src: e.src }; }
    var st = store(), id = (st && guestRead(st)) || DEFAULT_ID, p = presetById(id) || presets()[0]; return { id: p.id, name: p.name, src: p.src };
  }
  function choices() {
    var b = B();
    if (user() && b && b.items) { var all = b.items(); return b.allowed && b.allowed() ? all : all.filter(function (i) { return i.builtIn; }); }
    return presets().map(function (p) { return { id: p.id, name: p.name, src: p.src, builtIn: true }; });
  }
  function applyGuest() { // signed out: put the saved built-in pick on the cover (a signed-in member's own pick wins, set by bpp.js)
    if (user()) return; var Z = root.ZabPfp, st = store(); if (!Z || !Z.setPicture || !st) return;
    var id = guestRead(st); if (id) Z.setPicture(guestSrc(id));
  }
  function select(id) {
    var b = B();
    if (user() && b && b.select) { b.select(id); }
    else { var st = store(); if (!st || !presetById(id)) return; guestWrite(st, id); var Z = root.ZabPfp; if (Z && Z.setPicture) Z.setPicture(guestSrc(id)); }
    paint();
  }
  function label() {
    if (!doc) return;
    [].forEach.call(doc.querySelectorAll("[data-cover-label]"), function (e) { e.textContent = LABEL; });
    [].forEach.call(doc.querySelectorAll("[data-cover-aria]"), function (e) { e.setAttribute("aria-label", LABEL); });
  }
  function paint() {
    if (!doc) return;
    var cur = current();
    [].forEach.call(doc.querySelectorAll(".cover-thumb"), function (im) { if (im.getAttribute("src") !== cur.src) im.src = cur.src; });
    var grid = $("coverGrid"); if (grid) {
      grid.textContent = "";
      choices().forEach(function (it) {
        var b = doc.createElement("button"); b.type = "button"; b.className = "cover-choice" + (it.id === cur.id ? " is-sel" : ""); b.dataset.id = it.id;
        b.setAttribute("aria-label", it.name); b.setAttribute("aria-pressed", it.id === cur.id ? "true" : "false");
        var im = doc.createElement("img"); im.alt = ""; im.width = 56; im.height = 56; im.decoding = "async"; im.src = it.src; im.onerror = function () { b.hidden = true; }; b.appendChild(im);
        b.onclick = function () { select(it.id); };
        grid.appendChild(b);
      });
    }
    var bb = B(), up = $("coverUpload"); if (up) up.hidden = !(user() && bb && bb.allowed && bb.allowed());
  }
  function open() { var s = $("coverSheet"); if (!s) return; paint(); s.hidden = false; [].forEach.call(doc.querySelectorAll("[data-cover-open]"), function (e) { e.setAttribute("aria-expanded", "true"); }); try { var f = s.querySelector(".cover-choice.is-sel") || $("coverDone"); if (f) f.focus({ preventScroll: true }); } catch (e) {} }
  function close() { var s = $("coverSheet"); if (!s) return; s.hidden = true; [].forEach.call(doc.querySelectorAll("[data-cover-open]"), function (e) { e.setAttribute("aria-expanded", "false"); }); }
  function afterUser() { applyGuest(); paint(); }
  var api = { LABEL: LABEL, GUEST_KEY: GUEST_KEY, guestRead: guestRead, guestWrite: guestWrite, guestSrc: guestSrc, presetById: presetById, current: current, choices: choices, select: select, open: open, close: close, paint: paint, afterUser: afterUser, applyGuest: applyGuest };
  root.ZabCover = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  function init() {
    if (!doc || !$("coverSheet")) return;
    label();
    [].forEach.call(doc.querySelectorAll("[data-cover-open]"), function (e) { e.addEventListener("click", function (ev) { ev.stopPropagation(); var s = $("coverSheet"); if (s && !s.hidden) close(); else open(); }); });
    var d = $("coverDone"); if (d) d.addEventListener("click", close);
    var up = $("coverUpload"), fi = $("coverFile");
    if (up && fi) { up.addEventListener("click", function () { fi.click(); }); fi.addEventListener("change", function () { var f = fi.files && fi.files[0]; fi.value = ""; var b = B(); if (f && b && b.handleFile) Promise.resolve(b.handleFile(f, null)).then(paint, paint); }); }
    // Escape closes the picker first (and only the picker); with it shut, Escape still exits full screen as before
    root.addEventListener("keydown", function (e) { var s = $("coverSheet"); if (e.key === "Escape" && s && !s.hidden) { e.stopImmediatePropagation(); e.preventDefault(); close(); } }, true);
    try { if (root.ZabPfp && root.ZabPfp.onPicture) root.ZabPfp.onPicture(function () { paint(); }); } catch (e) {}
    applyGuest(); paint();
  }
  if (doc) { if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", init); else init(); }
})(typeof window !== "undefined" ? window : this);
