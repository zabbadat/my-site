/* Shared stream-camera helpers: enumerate UVC / built-in cameras, 720p vs 1080p
 * constraints, canvas size, and bitrate. This helper never opens a camera —
 * callers keep the existing sign-in gates and open the camera themselves.
 * Browser: window.ZabStreamCam. Node: require("./stream-cam.js").
 */
(function (root) {
  "use strict";
  var QUALITY_KEY = "zabStreamQuality";
  var DEVICE_KEY = "zabStreamDevice";
  var EXPLICIT_KEY = "zabStreamDeviceExplicit";
  var HINT = "DJI Osmo Pocket / USB webcam supported — 1080p Pro keeps Profile Protection active on every frame";
  var STANDARD = { id: "standard", label: "Standard 720p", width: 1280, height: 720, portraitW: 720, portraitH: 1280, fps: 30, minBps: 2000000, maxBps: 2500000, clipBps: 1800000 };
  var PRO = { id: "pro", label: "Pro 1080p", width: 1920, height: 1080, portraitW: 1080, portraitH: 1920, fps: 30, minBps: 4500000, maxBps: 5500000, clipBps: 5000000 };

  function qualityOf(q) { return q === "pro" || q === PRO.id ? PRO : STANDARD; }
  function storedQuality(store) {
    try { var s = store || (root && root.localStorage); var v = s && s.getItem(QUALITY_KEY); return v === "pro" ? "pro" : "standard"; } catch (e) { return "standard"; }
  }
  function saveQuality(q, store) {
    q = qualityOf(q).id;
    try { var s = store || (root && root.localStorage); if (s) s.setItem(QUALITY_KEY, q); } catch (e) {}
    return q;
  }
  function storedDevice(store) {
    try { var s = store || (root && root.localStorage); return (s && s.getItem(DEVICE_KEY)) || ""; } catch (e) { return ""; }
  }
  function storedExplicit(store) {
    try { var s = store || (root && root.localStorage); return !!(s && s.getItem(EXPLICIT_KEY) === "1"); } catch (e) { return false; }
  }
  function saveDevice(id, store, explicit) {
    try {
      var s = store || (root && root.localStorage);
      if (s) {
        if (id) s.setItem(DEVICE_KEY, id); else s.removeItem(DEVICE_KEY);
        if (explicit && id) s.setItem(EXPLICIT_KEY, "1");
        else s.removeItem(EXPLICIT_KEY);
      }
    } catch (e) {}
    return id || "";
  }

  function isOsmoLabel(label) {
    return /osmo|dji/.test(String(label || "").toLowerCase());
  }
  function isBuiltInLabel(label) {
    var t = String(label || "").toLowerCase();
    if (!t) return false;
    if (/usb|uvc|osmo|dji|hdmi|capture|elgato/.test(t)) return false;
    return /front|user|facetime|integrated|built-?in|isight|true.?depth|back|rear|environment|world|ultra.?wide|telephoto/.test(t);
  }
  function isGenericUvcLabel(label) {
    var t = String(label || "").toLowerCase().replace(/\s+/g, " ").trim();
    if (!t) return true;
    return /^(uvc( camera| video)?|usb( ?2\.0| ?3\.0)?( camera| video( device)?| webcam)?|usb webcam|webcam|hd webcam|camera|video device)$/.test(t)
      || /uvc|usb video|usb2\.0 camera|usb camera/.test(t);
  }
  function isExternalLabel(label) {
    var t = String(label || "").toLowerCase();
    if (!t) return false;
    if (isOsmoLabel(t)) return true;
    if (isBuiltInLabel(t)) return false;
    return /uvc|usb|hdmi|capture|elgato|cam link|blackmagic|sony|canon|nikon|panasonic|lumix|gopro|insta360|logitech|razer|avermedia|magewell|webcam/.test(t);
  }
  function isFrontLabel(label) {
    return /front|user|facetime|integrated|built-?in|isight|true.?depth/.test(String(label || "").toLowerCase());
  }
  function isBackLabel(label) {
    return /back|rear|environment|world|ultra.?wide|telephoto/.test(String(label || "").toLowerCase());
  }
  function prettyLabel(dev, index) {
    var raw = String((dev && (dev.label || dev.name)) || "").trim();
    var kind = classify(dev);
    if (kind === "osmo") {
      if (/osmo pocket/i.test(raw)) return /dji/i.test(raw) ? "DJI Osmo Pocket" : "Osmo Pocket";
      return raw || "Osmo Pocket";
    }
    if (kind === "external") return (!raw || isGenericUvcLabel(raw)) ? "USB Webcam" : raw;
    if (kind === "front") return raw || "Built-in Front";
    if (kind === "back") return raw || "Built-in Back";
    return raw || ("Camera " + ((index || 0) + 1));
  }
  function classify(dev) {
    var label = String((dev && (dev.label || dev.name)) || "");
    if (isOsmoLabel(label)) return "osmo";
    if (isExternalLabel(label)) return "external";
    if (isFrontLabel(label)) return "front";
    if (isBackLabel(label)) return "back";
    return "unknown";
  }
  function listFrom(devices) {
    return (devices || []).filter(function (d) { return d && (d.kind === "videoinput" || !d.kind); }).map(function (d, i) {
      var kind = classify(d);
      return {
        deviceId: d.deviceId || "",
        groupId: d.groupId || "",
        label: prettyLabel(d, i),
        rawLabel: d.label || "",
        kind: kind,
        external: kind === "osmo" || kind === "external"
      };
    }).filter(function (d) { return !!d.deviceId; });
  }
  function pickExternal(list) {
    list = list || [];
    for (var i = 0; i < list.length; i++) if (list[i].kind === "osmo") return list[i];
    for (var j = 0; j < list.length; j++) if (list[j].external) return list[j];
    return null;
  }
  function pickPreferred(list, savedId, preferExternal, explicit) {
    list = list || [];
    var saved = null, i;
    if (savedId) {
      for (i = 0; i < list.length; i++) if (list[i].deviceId === savedId) { saved = list[i]; break; }
    }
    if (saved && explicit !== false) return saved;
    if (preferExternal !== false) {
      var ext = pickExternal(list);
      if (ext) return ext;
    }
    return saved || list[0] || null;
  }
  function pickerState(list, selectedId) {
    list = list || [];
    var selected = null, hasExternal = false, i;
    for (i = 0; i < list.length; i++) {
      if (list[i] && list[i].external) hasExternal = true;
      if (list[i] && list[i].deviceId === selectedId) selected = list[i];
    }
    return {
      show: list.length > 1 || hasExternal,
      hasExternal: hasExternal,
      selectedExternal: !!(selected && selected.external),
      highlight: hasExternal
    };
  }
  function fillPicker(sel, list, selected, doc) {
    var st = pickerState(list, selected);
    if (!sel) return st;
    doc = doc || sel.ownerDocument || (root && root.document);
    if (!doc || typeof doc.createElement !== "function") return st;
    sel.innerHTML = "";
    (list || []).forEach(function (d) {
      var o = doc.createElement("option");
      o.value = d.deviceId;
      o.textContent = d.label;
      if (d.external) o.setAttribute("data-external", "1");
      sel.appendChild(o);
    });
    if (selected) sel.value = selected;
    sel.hidden = !st.show;
    if (sel.classList && typeof sel.classList.toggle === "function") {
      sel.classList.toggle("is-external", !!st.selectedExternal);
      sel.classList.toggle("has-external", !!st.hasExternal);
    }
    if (typeof sel.setAttribute === "function") sel.setAttribute("data-external", st.selectedExternal ? "1" : "0");
    return st;
  }
  function newlyAdded(prev, next) {
    var seen = {};
    (prev || []).forEach(function (d) { if (d && d.deviceId) seen[d.deviceId] = 1; });
    return (next || []).filter(function (d) { return d && d.deviceId && !seen[d.deviceId]; });
  }

  function videoConstraints(opts) {
    opts = opts || {};
    var q = qualityOf(opts.quality);
    var portrait = !!opts.portrait;
    var w = portrait ? q.portraitW : q.width;
    var h = portrait ? q.portraitH : q.height;
    var video = {
      width: { ideal: w },
      height: { ideal: h },
      frameRate: { ideal: q.fps, max: 30 }
    };
    if (opts.deviceId) video.deviceId = { exact: opts.deviceId };
    else if (opts.facing) video.facingMode = opts.facing === "environment" ? { ideal: "environment" } : "user";
    return video;
  }
  function gumConstraints(opts) {
    opts = opts || {};
    return { video: videoConstraints(opts), audio: opts.audio !== false };
  }
  function fallbackConstraints(opts) {
    opts = opts || {};
    var video = videoConstraints({ quality: opts.quality, portrait: opts.portrait, facing: opts.facing || "user" });
    delete video.deviceId;
    return { video: video, audio: !!opts.audio };
  }

  function canvasSize(vw, vh, quality) {
    vw = Math.max(0, Math.round(+vw || 0));
    vh = Math.max(0, Math.round(+vh || 0));
    if (!vw || !vh) {
      var q = qualityOf(quality);
      return { w: q.width, h: q.height, k: 1 };
    }
    var maxW = qualityOf(quality).id === "pro" ? 1920 : 1280;
    var long = Math.max(vw, vh);
    var k = long > maxW ? maxW / long : 1;
    return { w: Math.max(2, Math.round(vw * k)), h: Math.max(2, Math.round(vh * k)), k: k };
  }
  function liveBitrate(quality) {
    var q = qualityOf(quality);
    return Math.round((q.minBps + q.maxBps) / 2);
  }
  function clipBitrate(quality) { return qualityOf(quality).clipBps; }
  function resolutionLabel(w, h) {
    w = Math.round(+w || 0); h = Math.round(+h || 0);
    var short = Math.min(w, h), long = Math.max(w, h);
    if (short >= 1000 || long >= 1800) return "1080p";
    if (short >= 700 || long >= 1200) return "720p";
    if (short >= 460 || long >= 800) return "480p";
    if (w && h) return w + "×" + h;
    return qualityOf("standard").label.replace("Standard ", "");
  }
  function indicatorText(opts) {
    opts = opts || {};
    var res = opts.resolution || resolutionLabel(opts.width, opts.height) || (qualityOf(opts.quality).id === "pro" ? "1080p" : "720p");
    var cover = opts.coverOn === false ? "Face cover off" : "Face cover active";
    return res + " · " + cover;
  }
  function applySenderBitrate(sender, bps) {
    try {
      if (!sender || typeof sender.getParameters !== "function" || typeof sender.setParameters !== "function") return false;
      var prm = sender.getParameters() || {};
      if (!prm.encodings || !prm.encodings.length) prm.encodings = [{}];
      prm.encodings[0].maxBitrate = Math.max(100000, Math.round(+bps || 0));
      var r = sender.setParameters(prm);
      if (r && typeof r.catch === "function") r.catch(function () {});
      return true;
    } catch (e) { return false; }
  }
  function applyStreamBitrate(streamOrPc, bps) {
    var n = 0;
    try {
      var pc = streamOrPc;
      if (pc && typeof pc.getSenders === "function") {
        pc.getSenders().forEach(function (s) { if (s && s.track && s.track.kind === "video" && applySenderBitrate(s, bps)) n++; });
      }
    } catch (e) {}
    return n;
  }

  async function enumerate(nav) {
    nav = nav || (root && root.navigator);
    var md = nav && nav.mediaDevices;
    if (!md || typeof md.enumerateDevices !== "function") return [];
    try { return listFrom(await md.enumerateDevices()); } catch (e) { return []; }
  }

  var api = {
    QUALITY_KEY: QUALITY_KEY, DEVICE_KEY: DEVICE_KEY, EXPLICIT_KEY: EXPLICIT_KEY, HINT: HINT, STANDARD: STANDARD, PRO: PRO,
    qualityOf: qualityOf, storedQuality: storedQuality, saveQuality: saveQuality, storedDevice: storedDevice, storedExplicit: storedExplicit, saveDevice: saveDevice,
    isExternalLabel: isExternalLabel, isOsmoLabel: isOsmoLabel, isGenericUvcLabel: isGenericUvcLabel, classify: classify, prettyLabel: prettyLabel, listFrom: listFrom,
    pickExternal: pickExternal, pickPreferred: pickPreferred, newlyAdded: newlyAdded, pickerState: pickerState, fillPicker: fillPicker,
    videoConstraints: videoConstraints, gumConstraints: gumConstraints, fallbackConstraints: fallbackConstraints,
    canvasSize: canvasSize, liveBitrate: liveBitrate, clipBitrate: clipBitrate, resolutionLabel: resolutionLabel,
    indicatorText: indicatorText, applySenderBitrate: applySenderBitrate, applyStreamBitrate: applyStreamBitrate, enumerate: enumerate
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.ZabStreamCam = api;
})(typeof window !== "undefined" ? window : (typeof global !== "undefined" ? global : this));
