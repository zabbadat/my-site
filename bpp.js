/* Zabbadat Brand Profile Picker (BPP; name + acronym live in BPP_NAME below). Member perk, Dec 6 2026. Pick the picture that covers your face on every camera.
 * - Built-in pictures (site assets) plus your own uploads or a photo taken with the front camera.
 * - Every upload / photo is CONFORMED to the current built-in PFP (/zd-square.png): exactly TARGET.w x TARGET.h,
 *   PNG truecolor RGB 8-bit (same as that file, no alpha: transparency is flattened onto the cover backing), and never
 *   more bytes than that file (TARGET.maxBytes). Colours / detail step down silently until it fits; a flat colour is the
 *   last step, so it ALWAYS fits. Users never see a format or size error; only unreadable files are refused.
 * - The pick drives pfp.js (ZabPfp.setPicture): the same picture on the live camera cover, in recordings and on the
 *   profile badge. A picture that fails to load falls back to the built-in logo (pfp.js), never a bare face.
 * - THE GATE (one place): BPP_MEMBERS_ONLY below is the default; the live switch is Firestore config/bpp.membersOnly
 *   (no redeploy). firestore.rules enforces the same rule server-side (bppAllowed). gateAllows() is the only client check.
 * Pure helpers are exported for tests (Node). Browser: window.ZabBpp.
 */
(function (root) {
  "use strict";
  // ---- the user-facing name + acronym: ONE spot. Change here and every heading, nav/footer link, button and aria text follows.
  // label is the working label (not final). Alternatives: "Brand Profile Picker", "Brand Picker", "Brand Maker".
  var BPP_NAME = { label: "Brand Profile Picture", acronym: "BPP", full: "Brand Profile Picker" }; // working label, not final. Alternatives: "Brand Profile Picker", "Brand Picker", "Brand Maker".
  // ---- the gate ----
  var BPP_MEMBERS_ONLY = false; // default while config/bpp is missing or unread. Flip live: set config/bpp {membersOnly: true}.
  function gateAllows(o) {
    if (!o || !o.signedIn) return false;
    var mo = typeof o.membersOnly === "boolean" ? o.membersOnly : BPP_MEMBERS_ONLY;
    return !mo || o.member === true;
  }
  // ---- target: the PFP the site uses now (/zd-square.png: 512 x 512, PNG colour type 2 RGB 8-bit, 31,377 bytes) ----
  var TARGET = { w: 512, h: 512, type: "image/png", colorType: 2, bitDepth: 8, maxBytes: 31377, ref: "/zd-square.png", back: [11, 13, 26] };
  var PRESETS = [
    { id: "zd", name: "Zabbadat logo", src: "/zd-square.png" },
    { id: "zd-v2", name: "Zabbadat v2 mark", src: "/zd-v2-icon-512.png" },
    { id: "za-honey", name: "Za Honey", src: "/za-honey-tile.png" }
  ];
  var DEFAULT_ID = "zd", MAX_UPLOADS = 6, MAX_IN = 60 * 1024 * 1024;
  var ID_RE = /^u[a-z0-9]{6,24}$/;
  function presetById(id) { for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) return PRESETS[i]; return null; }

  // ---- file sniffing (magic bytes, not the name or the claimed type) ----
  function ascii(u8, a, b) { var s = ""; for (var i = a; i < b && i < u8.length; i++) s += String.fromCharCode(u8[i]); return s; }
  function sniff(u8) {
    if (!u8 || !u8.length) return "empty";
    if (u8[0] === 0x89 && ascii(u8, 1, 4) === "PNG") return "png";
    if (u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff) return "jpeg";
    if (ascii(u8, 0, 4) === "RIFF" && ascii(u8, 8, 12) === "WEBP") return "webp";
    if (ascii(u8, 0, 4) === "GIF8") return "gif";
    if (u8[0] === 0x42 && u8[1] === 0x4d) return "bmp";
    if (ascii(u8, 4, 8) === "ftyp") {
      var brand = ascii(u8, 8, 12), rest = ascii(u8, 16, Math.min(u8.length, 64));
      if (/^avi[fs]/.test(brand) || /avif/.test(rest)) return "avif";
      if (/^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)/.test(brand) || /heic|mif1/.test(rest)) return "heic";
    }
    var head = ascii(u8, 0, Math.min(u8.length, 512)).replace(/^\uFEFF/, "").trimStart().toLowerCase();
    if (/^<\?xml[\s\S]*<svg|^<svg|^<!doctype svg/.test(head) || (head.charAt(0) === "<" && head.indexOf("<svg") !== -1)) return "svg";
    return "unknown";
  }
  // One-line reasons, only for files that truly cannot be used.
  var REASON = {
    empty: "That file is empty.",
    svg: "SVG drawings can't be used as a PFP. Try a photo.",
    unknown: "That file isn't a picture we can open.",
    huge: "That file is too big to open (over 60 MB).",
    decode: "We couldn't open that picture."
  };

  // ---- crop: a square, centred on a face box when we have one, else centred (a little high on tall photos) ----
  // adj (optional crop adjust): { zoom >= 1, dx, dy in -1..1 } moves the square inside the picture.
  function cropRect(w, h, face, adj) {
    var side = Math.min(w, h), cx = w / 2, cy = h / 2;
    if (face && face.width > 0 && face.height > 0) {
      side = Math.min(side, Math.max(face.width, face.height) * 2.2);
      cx = face.x + face.width / 2; cy = face.y + face.height / 2;
    } else if (h > w) cy = Math.max(side / 2, h * 0.38); // portrait photo: heads sit in the upper part
    var z = adj && adj.zoom > 1 ? Math.min(adj.zoom, 4) : 1; side = side / z;
    if (adj) { cx += (adj.dx || 0) * (w - side) / 2; cy += (adj.dy || 0) * (h - side) / 2; }
    side = Math.max(1, Math.min(side, w, h));
    var sx = Math.min(Math.max(0, cx - side / 2), w - side), sy = Math.min(Math.max(0, cy - side / 2), h - side);
    return { sx: sx, sy: sy, side: side };
  }

  // ---- pixels ----
  function flatten(rgba, back) { // RGBA -> RGB over the cover backing (the target has no alpha)
    var n = rgba.length >> 2, out = new Uint8Array(n * 3), b = back || TARGET.back;
    for (var i = 0, j = 0, k = 0; i < n; i++, j += 4, k += 3) {
      var a = rgba[j + 3];
      if (a === 255) { out[k] = rgba[j]; out[k + 1] = rgba[j + 1]; out[k + 2] = rgba[j + 2]; }
      else { var f = a / 255; out[k] = Math.round(rgba[j] * f + b[0] * (1 - f)); out[k + 1] = Math.round(rgba[j + 1] * f + b[1] * (1 - f)); out[k + 2] = Math.round(rgba[j + 2] * f + b[2] * (1 - f)); }
    }
    return out;
  }
  function blocky(rgb, w, h, f) { // average f x f blocks, repeat them: same size, far less detail (compresses well)
    if (f <= 1) return rgb;
    var out = new Uint8Array(rgb.length);
    for (var by = 0; by < h; by += f) for (var bx = 0; bx < w; bx += f) {
      var r = 0, g = 0, b = 0, c = 0, ye = Math.min(h, by + f), xe = Math.min(w, bx + f), y, x, i;
      for (y = by; y < ye; y++) for (x = bx; x < xe; x++) { i = (y * w + x) * 3; r += rgb[i]; g += rgb[i + 1]; b += rgb[i + 2]; c++; }
      r = Math.round(r / c); g = Math.round(g / c); b = Math.round(b / c);
      for (y = by; y < ye; y++) for (x = bx; x < xe; x++) { i = (y * w + x) * 3; out[i] = r; out[i + 1] = g; out[i + 2] = b; }
    }
    return out;
  }
  function quantize(rgb, n) { // median cut on a 5-bit histogram; returns new RGB with at most n colours
    var hist = new Uint32Array(32768), len = rgb.length / 3, i, k;
    for (i = 0; i < len; i++) hist[((rgb[i * 3] >> 3) << 10) | ((rgb[i * 3 + 1] >> 3) << 5) | (rgb[i * 3 + 2] >> 3)]++;
    var bins = []; for (k = 0; k < 32768; k++) if (hist[k]) bins.push(k);
    var R = function (k) { return k >> 10; }, G = function (k) { return (k >> 5) & 31; }, B = function (k) { return k & 31; }, CH = [R, G, B];
    var boxes = [bins];
    while (boxes.length < n) {
      var best = -1, bestScore = 0, bestCh = 0;
      for (var bi = 0; bi < boxes.length; bi++) {
        var bx = boxes[bi]; if (bx.length < 2) continue;
        var cnt = 0, rng = [0, 0, 0];
        for (var c = 0; c < 3; c++) { var lo = 31, hi = 0; for (var q = 0; q < bx.length; q++) { var v = CH[c](bx[q]); if (v < lo) lo = v; if (v > hi) hi = v; } rng[c] = hi - lo; }
        for (q = 0; q < bx.length; q++) cnt += hist[bx[q]];
        var ch = rng[0] >= rng[1] && rng[0] >= rng[2] ? 0 : rng[1] >= rng[2] ? 1 : 2, score = rng[ch] * Math.sqrt(cnt);
        if (rng[ch] > 0 && score > bestScore) { bestScore = score; best = bi; bestCh = ch; }
      }
      if (best < 0) break;
      var box = boxes[best], f = CH[bestCh]; box.sort(function (a, b) { return f(a) - f(b); });
      var tot = 0; for (q = 0; q < box.length; q++) tot += hist[box[q]];
      var acc = 0, cut = 1; for (q = 0; q < box.length - 1; q++) { acc += hist[box[q]]; if (acc >= tot / 2) { cut = q + 1; break; } cut = q + 1; }
      boxes.splice(best, 1, box.slice(0, cut), box.slice(cut));
    }
    var pal = boxes.map(function (bx) { var r = 0, g = 0, b = 0, c = 0; for (var q = 0; q < bx.length; q++) { var w = hist[bx[q]]; r += (R(bx[q]) * 8 + 4) * w; g += (G(bx[q]) * 8 + 4) * w; b += (B(bx[q]) * 8 + 4) * w; c += w; } return [Math.round(r / c), Math.round(g / c), Math.round(b / c)]; });
    var map = new Int32Array(32768).fill(-1);
    var out = new Uint8Array(rgb.length);
    for (i = 0; i < len; i++) {
      var key = ((rgb[i * 3] >> 3) << 10) | ((rgb[i * 3 + 1] >> 3) << 5) | (rgb[i * 3 + 2] >> 3), p = map[key];
      if (p < 0) { var rr = R(key) * 8 + 4, gg = G(key) * 8 + 4, bb = B(key) * 8 + 4, bd = 1e9; for (var pi = 0; pi < pal.length; pi++) { var d = (pal[pi][0] - rr) * (pal[pi][0] - rr) + (pal[pi][1] - gg) * (pal[pi][1] - gg) + (pal[pi][2] - bb) * (pal[pi][2] - bb); if (d < bd) { bd = d; p = pi; } } map[key] = p; }
      out[i * 3] = pal[p][0]; out[i * 3 + 1] = pal[p][1]; out[i * 3 + 2] = pal[p][2];
    }
    return out;
  }
  function solid(rgb) { var r = 0, g = 0, b = 0, n = rgb.length / 3; for (var i = 0; i < rgb.length; i += 3) { r += rgb[i]; g += rgb[i + 1]; b += rgb[i + 2]; } var o = new Uint8Array(rgb.length); r = Math.round(r / n); g = Math.round(g / n); b = Math.round(b / n); for (i = 0; i < o.length; i += 3) { o[i] = r; o[i + 1] = g; o[i + 2] = b; } return o; }

  // ---- PNG (colour type 2, 8-bit RGB, same as the target file) ----
  var CRC = null;
  function crc32(u8, a, b) { if (!CRC) { CRC = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; } } var x = 0xffffffff; for (var i = a; i < b; i++) x = CRC[(x ^ u8[i]) & 255] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0; }
  function chunk(type, data) { var o = new Uint8Array(12 + data.length), dv = new DataView(o.buffer); dv.setUint32(0, data.length); for (var i = 0; i < 4; i++) o[4 + i] = type.charCodeAt(i); o.set(data, 8); dv.setUint32(8 + data.length, crc32(o, 4, 8 + data.length)); return o; }
  function filterRows(rgb, w, h) { // per row: the filter with the smallest sum of |bytes| (None/Sub/Up/Paeth)
    var stride = w * 3, out = new Uint8Array(h * (stride + 1)), cand = [new Uint8Array(stride), new Uint8Array(stride), new Uint8Array(stride), new Uint8Array(stride)], types = [0, 1, 2, 4];
    for (var y = 0; y < h; y++) {
      var row = y * stride, prev = (y - 1) * stride, bestT = 0, bestS = Infinity;
      for (var t = 0; t < 4; t++) {
        var cd = cand[t], s = 0;
        for (var i = 0; i < stride; i++) {
          var x = rgb[row + i], a = i >= 3 ? rgb[row + i - 3] : 0, b = y > 0 ? rgb[prev + i] : 0, c = i >= 3 && y > 0 ? rgb[prev + i - 3] : 0, v;
          if (types[t] === 0) v = x; else if (types[t] === 1) v = x - a; else if (types[t] === 2) v = x - b;
          else { var p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v = x - (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); }
          v &= 255; cd[i] = v; s += v < 128 ? v : 256 - v; if (s >= bestS) break;
        }
        if (s < bestS) { bestS = s; bestT = t; }
      }
      // recompute the winner fully (the loop may have stopped early for losers only)
      var cw = cand[bestT]; for (i = 0; i < stride; i++) { var X = rgb[row + i], A = i >= 3 ? rgb[row + i - 3] : 0, Bv = y > 0 ? rgb[prev + i] : 0, C = i >= 3 && y > 0 ? rgb[prev + i - 3] : 0, V; var T = types[bestT]; if (T === 0) V = X; else if (T === 1) V = X - A; else if (T === 2) V = X - Bv; else { var P2 = A + Bv - C, qa = Math.abs(P2 - A), qb = Math.abs(P2 - Bv), qc = Math.abs(P2 - C); V = X - (qa <= qb && qa <= qc ? A : qb <= qc ? Bv : C); } cw[i] = V & 255; }
      out[y * (stride + 1)] = types[bestT]; out.set(cw, y * (stride + 1) + 1);
    }
    return out;
  }
  function encodePng(rgb, w, h, deflate) { // deflate(Uint8Array) -> Promise<Uint8Array> in zlib format
    var ihdr = new Uint8Array(13), dv = new DataView(ihdr.buffer); dv.setUint32(0, w); dv.setUint32(4, h); ihdr[8] = TARGET.bitDepth; ihdr[9] = TARGET.colorType; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
    return Promise.resolve(deflate(filterRows(rgb, w, h))).then(function (z) {
      var sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), parts = [sig, chunk("IHDR", ihdr), chunk("IDAT", z), chunk("IEND", new Uint8Array(0))];
      var n = 0; parts.forEach(function (p) { n += p.length; }); var o = new Uint8Array(n), off = 0; parts.forEach(function (p) { o.set(p, off); off += p.length; }); return o;
    });
  }
  // Conform: rgba is TARGET.w x TARGET.h already (cropped + scaled). Steps down until bytes <= maxBytes. Always resolves.
  var LADDER = [[1, 0], [1, 256], [1, 64], [2, 256], [2, 64], [3, 128], [3, 48], [4, 96], [4, 32], [6, 64], [6, 24], [8, 48], [8, 16], [12, 32], [16, 16], [24, 12], [32, 8], [64, 4]];
  function conform(rgba, w, h, deflate, opts) {
    var max = (opts && opts.maxBytes) || TARGET.maxBytes, rgb = flatten(rgba, opts && opts.back), steps = 0, i = 0;
    function attempt() {
      if (i >= LADDER.length) { steps++; return encodePng(solid(rgb), w, h, deflate).then(function (b) { return { bytes: b, step: "solid", steps: steps }; }); }
      var st = LADDER[i++], px = blocky(rgb, w, h, st[0]); if (st[1]) px = quantize(px, st[1]);
      steps++;
      return encodePng(px, w, h, deflate).then(function (b) { return b.length <= max ? { bytes: b, step: st[0] + "px/" + (st[1] || "full"), steps: steps } : attempt(); });
    }
    return attempt();
  }
  function pngInfo(u8) { // for tests / checks: signature + IHDR
    if (!u8 || u8.length < 33 || sniff(u8) !== "png") return null; var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    return { w: dv.getUint32(16), h: dv.getUint32(20), bitDepth: u8[24], colorType: u8[25], bytes: u8.length };
  }
  function b64(u8) { var s = "", CH = 0x8000; for (var i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH)); return typeof btoa === "function" ? btoa(s) : Buffer.from(u8).toString("base64"); }
  function dataUrlOk(d) { return typeof d === "string" && d.length <= 22 + Math.ceil(TARGET.maxBytes / 3) * 4 && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(d); }
  function newId() { return "u" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  var api = { BPP_NAME: BPP_NAME, BPP_MEMBERS_ONLY: BPP_MEMBERS_ONLY, gateAllows: gateAllows, TARGET: TARGET, PRESETS: PRESETS, DEFAULT_ID: DEFAULT_ID, MAX_UPLOADS: MAX_UPLOADS, MAX_IN: MAX_IN, ID_RE: ID_RE,
    sniff: sniff, REASON: REASON, cropRect: cropRect, flatten: flatten, blocky: blocky, quantize: quantize, encodePng: encodePng, conform: conform, pngInfo: pngInfo, b64: b64, dataUrlOk: dataUrlOk, newId: newId, presetById: presetById };
  if (typeof module !== "undefined" && module.exports) { module.exports = api; return; }

  // =================== browser ===================
  var doc = root.document, $ = function (id) { return doc.getElementById(id); };
  function deflateBrowser(u8) {
    if (typeof CompressionStream === "function") {
      var cs = new CompressionStream("deflate"), w = cs.writable.getWriter(); w.write(u8); w.close();
      return new Response(cs.readable).arrayBuffer().then(function (ab) { return new Uint8Array(ab); });
    }
    // No CompressionStream (very old browsers): stored blocks. Big, so the ladder ends on a flat colour (still fits).
    var n = u8.length, blocks = Math.ceil(n / 65535) || 1, o = new Uint8Array(2 + n + blocks * 5 + 4), p = 0; o[p++] = 0x78; o[p++] = 0x01;
    for (var b = 0; b < blocks; b++) { var a = b * 65535, l = Math.min(65535, n - a); o[p++] = b === blocks - 1 ? 1 : 0; o[p++] = l & 255; o[p++] = l >> 8; o[p++] = ~l & 255; o[p++] = (~l >> 8) & 255; o.set(u8.subarray(a, a + l), p); p += l; }
    var s1 = 1, s2 = 0; for (var i = 0; i < n; i++) { s1 = (s1 + u8[i]) % 65521; s2 = (s2 + s1) % 65521; } o[p++] = s2 >> 8; o[p++] = s2 & 255; o[p++] = s1 >> 8; o[p++] = s1 & 255;
    return Promise.resolve(o.subarray(0, p));
  }
  api.deflate = deflateBrowser;
  var heicLib = null;
  function loadHeic() { // only when this browser can't decode an iPhone HEIC photo itself (Safari can; Chrome can't)
    if (root.heic2any) return Promise.resolve(root.heic2any);
    if (heicLib) return heicLib;
    heicLib = new Promise(function (res, rej) { var s = doc.createElement("script"); s.src = "/vendor/heic2any.min.js"; s.async = true; s.onload = function () { root.heic2any ? res(root.heic2any) : rej(new Error("heic")); }; s.onerror = function () { heicLib = null; rej(new Error("heic")); }; doc.head.appendChild(s); });
    return heicLib;
  }
  function decodeBlob(blob) { // -> { src (drawable), w, h }; EXIF rotation applied (from-image); GIF = first frame
    var viaImg = function () { return new Promise(function (res, rej) { var u = URL.createObjectURL(blob), im = new Image(); im.decoding = "async"; im.onload = function () { res({ src: im, w: im.naturalWidth, h: im.naturalHeight, url: u }); }; im.onerror = function () { URL.revokeObjectURL(u); rej(new Error("decode")); }; im.src = u; }); };
    if (typeof createImageBitmap === "function") return createImageBitmap(blob, { imageOrientation: "from-image" }).then(function (b) { if (!b.width || !b.height) throw new Error("decode"); return { src: b, w: b.width, h: b.height }; }).catch(viaImg);
    return viaImg();
  }
  function findFace(dec) { // cheap: the browser's own FaceDetector when it has one; else none (centre crop)
    try { if (typeof root.FaceDetector !== "function") return Promise.resolve(null); var fd = new root.FaceDetector({ fastMode: true, maxDetectedFaces: 1 }); return fd.detect(dec.src).then(function (f) { return f && f[0] ? f[0].boundingBox : null; }, function () { return null; }); } catch (e) { return Promise.resolve(null); }
  }
  function render(dec, face, adj) { // crop + scale onto TARGET canvas, then conform
    var cv = doc.createElement("canvas"); cv.width = TARGET.w; cv.height = TARGET.h;
    var x = cv.getContext("2d", { willReadFrequently: true }), r = cropRect(dec.w, dec.h, face, adj);
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high";
    x.drawImage(dec.src, r.sx, r.sy, r.side, r.side, 0, 0, TARGET.w, TARGET.h);
    var px = x.getImageData(0, 0, TARGET.w, TARGET.h).data;
    return conform(px, TARGET.w, TARGET.h, deflateBrowser).then(function (o) { return { data: "data:image/png;base64," + b64(o.bytes), bytes: o.bytes.length, step: o.step }; });
  }
  // File -> conformed PNG data URL. Rejects only with { reason } for files that truly can't be used.
  function processFile(file) {
    var fail = function (k) { var e = new Error(REASON[k]); e.reason = REASON[k]; e.kind = k; throw e; };
    return Promise.resolve().then(function () {
      if (!file || !file.size) fail("empty");
      if (file.size > MAX_IN) fail("huge");
      return file.slice(0, 1024).arrayBuffer();
    }).then(function (ab) {
      var kind = sniff(new Uint8Array(ab));
      if (kind === "svg") fail("svg");
      if (kind === "empty") fail("empty");
      if (kind === "unknown" && !/^image\//.test(file.type || "")) fail("unknown");
      var tryHeic = function () { return loadHeic().then(function (h) { return h({ blob: file, toType: "image/jpeg", quality: 0.92 }); }).then(function (out) { return decodeBlob(Array.isArray(out) ? out[0] : out); }); };
      var dec = kind === "heic" ? decodeBlob(file).catch(tryHeic) : decodeBlob(file);
      return dec.catch(function () { fail(kind === "unknown" ? "unknown" : "decode"); });
    }).then(function (dec) {
      return findFace(dec).then(function (face) { return render(dec, face, null).then(function (o) { o.dec = dec; o.face = face; return o; }); });
    });
  }
  api.processFile = processFile; api.render = render;

  // ---- state ----
  var S = { user: null, member: false, membersOnly: null, choice: DEFAULT_ID, uploads: [], fs: null, offs: [], pendingT: 0, writeTimer: null, busy: false, adjust: null, lastFile: null, open: false };
  api.state = S;
  function allowed() { return gateAllows({ signedIn: !!S.user, member: S.member, membersOnly: S.membersOnly }); }
  api.allowed = allowed;
  function items() { var list = PRESETS.map(function (p) { return { id: p.id, name: p.name, src: p.src, builtIn: true }; }), n = 0; S.uploads.forEach(function (u) { if (!u.hidden && !u.unreadable && dataUrlOk(u.data)) { n += 1; list.push({ id: u.id, name: "My picture " + n, src: u.data, builtIn: false }); } }); return list; }
  function effective() {
    var list = items(), id = S.choice;
    if (!allowed()) { var p = presetById(id); return p ? { id: p.id, name: p.name, src: p.src, builtIn: true } : list[0]; } // members-only on: built-ins only
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return list[0]; // deleted / hidden / missing: the built-in default
  }
  api.effective = effective; api.items = items;
  function cacheKey() { return S.user ? "zabBpp:" + S.user.uid : ""; }
  function saveCache() { try { if (S.user) localStorage.setItem(cacheKey(), JSON.stringify({ choice: S.choice, uploads: S.uploads.map(function (u) { return { id: u.id, data: u.data, hidden: !!u.hidden }; }) })); } catch (e) { try { localStorage.setItem(cacheKey(), JSON.stringify({ choice: S.choice, uploads: [] })); } catch (e2) {} } }
  function loadCache() { try { var j = JSON.parse(localStorage.getItem(cacheKey()) || "null"); if (j && typeof j.choice === "string") { S.choice = j.choice; S.uploads = Array.isArray(j.uploads) ? j.uploads.filter(function (u) { return u && ID_RE.test(u.id) && dataUrlOk(u.data); }) : []; } } catch (e) {} }
  function applyPicture() {
    var Z = root.ZabPfp; if (!Z || !Z.setPicture) return;
    var e = S.user ? effective() : null;
    Z.setPicture(e && e.id !== DEFAULT_ID ? e.src : ""); // default = pfp.js's own built-in logo
  }
  function status(t, isErr) { var s = $("bppStatus"); if (s) { s.textContent = t || ""; s.classList.toggle("is-err", !!isErr); } var r = $("bppAgain"); if (r) r.hidden = !isErr || !S.lastPick; }

  // ---- UI ----
  function paint() {
    var card = $("bpp"); if (!card) return;
    card.hidden = !S.user; // signed out: no picker, no upload
    try { ["bppSelectHere", "bppSelectHereHero"].forEach(function (id) { var sb = $(id); if (sb) sb.setAttribute("aria-expanded", S.user && S.open ? "true" : "false"); });
      var ri = $("bppRoomImg"); if (ri) { var rs = ""; try { rs = (root.ZabPfp && root.ZabPfp.pictureSrc && root.ZabPfp.pictureSrc()) || ""; } catch (e) {} rs = rs || "/zd-square.png"; if (ri.getAttribute("src") !== rs) ri.src = rs; if (!ri._fb) { ri._fb = 1; ri.onerror = function () { if (ri.getAttribute("src") !== "/zd-square.png") ri.src = "/zd-square.png"; }; } } } catch (e) {}
    var wrap = $("bppSection"); if (wrap) wrap.hidden = !S.user; // signed out: the whole band is gone, no gap
    try { doc.body.classList.toggle("has-bpp", !!S.user); } catch (e) {}
    ["bppNavLink", "bppFootLink"].forEach(function (id) { var l = $(id); if (l) l.style.display = S.user ? "" : "none"; }); // BPP links only when it can open
    if (!S.user) { S.open = false; stopSnap(); card.classList.remove("is-open", "is-closed"); card.removeAttribute("role"); card.removeAttribute("tabindex"); card.removeAttribute("aria-expanded"); return; }
    var ok = allowed(), lock = $("bppLocked"); card.classList.toggle("is-locked", !ok); if (lock) lock.hidden = ok;
    card.classList.toggle("is-open", !!S.open); card.classList.toggle("is-closed", !S.open);
    card.setAttribute("aria-expanded", S.open ? "true" : "false");
    if (!S.open) { card.setAttribute("role", "button"); card.setAttribute("tabindex", "0"); card.setAttribute("aria-label", "Open " + BPP_NAME.full + " (" + BPP_NAME.acronym + ")"); }
    else { card.removeAttribute("role"); card.removeAttribute("tabindex"); card.setAttribute("aria-label", BPP_NAME.full + " (" + BPP_NAME.acronym + ")"); }
    var tools = $("bppTools"), openBtn = $("bppOpen"); if (tools) tools.hidden = false; if (openBtn) { openBtn.hidden = !!S.open; openBtn.disabled = S.busy; }
    var mem = $("bppMembersOnly"); if (mem) mem.hidden = ok;
    ["bppTake", "bppUpload"].forEach(function (id) { var b = $(id); if (b) { b.disabled = !ok || S.busy; b.setAttribute("aria-disabled", (!ok || S.busy) ? "true" : "false"); if (!ok) b.title = "Members only"; else b.removeAttribute("title"); } });
    var all = items(), list = ok ? all : all.filter(function (i) { return i.builtIn; }), cur = effective();
    var big = $("bppBigImg"); if (big && big.getAttribute("src") !== cur.src) big.src = cur.src;
    var nm = $("bppName"); if (nm) nm.textContent = cur.name;
    var idx = 0; list.forEach(function (it, i) { if (it.id === cur.id) idx = i; });
    var cnt = $("bppCount"); if (cnt) cnt.textContent = (idx + 1) + " of " + list.length;
    var grid = $("bppGrid"); if (grid) {
      grid.textContent = "";
      all.forEach(function (it) {
        var canSel = ok || it.builtIn;
        var cell = doc.createElement("div"); cell.className = "bpp-cell" + (canSel && it.id === cur.id ? " is-sel" : ""); cell.setAttribute("role", "listitem");
        var b = doc.createElement("button"); b.type = "button"; b.className = "bpp-thumb"; b.setAttribute("aria-pressed", canSel && it.id === cur.id ? "true" : "false"); b.setAttribute("aria-label", it.name + (canSel && it.id === cur.id ? " (selected)" : ""));
        b.dataset.id = it.id; var im = doc.createElement("img"); im.alt = ""; im.src = it.src; im.width = 64; im.height = 64; im.decoding = "async"; im.onerror = function () {
          var u = S.uploads.filter(function (x) { return x.id === it.id; })[0];
          if (u && !u.unreadable) { u.unreadable = true; paint(); }
          else cell.hidden = true;
        }; b.appendChild(im);
        if (canSel && it.id === cur.id) { var ck = doc.createElement("span"); ck.className = "bpp-check"; ck.textContent = "✓ Selected"; b.appendChild(ck); }
        b.onclick = function (e) { e.stopPropagation(); if (canSel) select(it.id); else status("Members only. You can delete this picture."); };
        cell.appendChild(b);
        if (!it.builtIn) {
          var del = doc.createElement("button"); del.type = "button"; del.className = "bpp-del"; del.setAttribute("aria-label", "Delete " + it.name); del.textContent = "×"; del.onclick = function (e) { e.stopPropagation(); remove(it.id); }; cell.appendChild(del);
          if (ok) { var rep = doc.createElement("button"); rep.type = "button"; rep.className = "bpp-rep"; rep.textContent = "Replace"; rep.setAttribute("aria-label", "Replace " + it.name); rep.onclick = function (e) { e.stopPropagation(); S.replaceId = it.id; var f = $("bppFile"); if (f) f.click(); }; cell.appendChild(rep); }
        }
        grid.appendChild(cell);
      });
    }
    var adj = $("bppAdjustBtn"); if (adj) adj.hidden = !(ok && S.adjust && S.adjust.id === cur.id);
  }
  api.paint = paint;
  function step(dir) {
    var list = allowed() ? items() : items().filter(function (i) { return i.builtIn; }), cur = effective(), idx = 0;
    list.forEach(function (it, i) { if (it.id === cur.id) idx = i; });
    select(list[(idx + dir + list.length) % list.length].id);
  }
  api.step = step;
  function writeChoiceSoon() {
    if (!S.fs || !S.user) return;
    if (S.writeTimer) clearTimeout(S.writeTimer);
    var uid = S.user.uid;
    S.writeTimer = setTimeout(function () { S.writeTimer = null; var c = S.choice; S.fs.setChoice(uid, c, S.uploads.filter(function (u) { return !u.hidden; }).length).catch(function () {}).then(function () { S.pendingT = Date.now(); }); }, 350); // rapid taps: one write, the last one tapped
  }
  function select(id) {
    if (!S.user) return;
    S.choice = id; S.pendingT = Date.now(); saveCache(); applyPicture(); paint(); writeChoiceSoon();
    var e = effective(); status("Selected: " + e.name + ". It shows on your camera and profile.");
  }
  api.select = select;
  function remove(id) {
    S.uploads = S.uploads.filter(function (u) { return u.id !== id; });
    if (S.adjust && S.adjust.id === id) S.adjust = null;
    var wasSel = S.choice === id; if (wasSel) S.choice = DEFAULT_ID;
    S.pendingT = Date.now(); saveCache(); applyPicture(); paint();
    if (S.fs && S.user) { S.fs.delPic(S.user.uid, id).catch(function () {}); if (wasSel) writeChoiceSoon(); }
    status(wasSel ? "Deleted. Back to the Zabbadat logo." : "Deleted.");
  }
  api.remove = remove;
  function addConformed(o, replaceId) {
    var id = replaceId && S.uploads.some(function (u) { return u.id === replaceId; }) ? replaceId : newId();
    var dropped = [];
    if (id === replaceId) S.uploads = S.uploads.map(function (u) { return u.id === id ? { id: id, data: o.data } : u; });
    else {
      S.uploads.push({ id: id, data: o.data });
      while (S.uploads.length > MAX_UPLOADS) { var drop = S.uploads.filter(function (u) { return u.id !== S.choice && u.id !== id; })[0] || S.uploads[0]; S.uploads = S.uploads.filter(function (u) { return u !== drop; }); dropped.push(drop.id); }
    }
    if (o.dec) S.adjust = { id: id, dec: o.dec, face: o.face, adj: { zoom: 1, dx: 0, dy: 0 } };
    var write = Promise.resolve();
    if (S.fs && S.user) {
      dropped.forEach(function (did) { write = write.then(function () { return S.fs.delPic(S.user.uid, did); }).catch(function () {}); });
      write = write.then(function () { return S.fs.putPic(S.user.uid, id, o.data); }).catch(function () { status("Saved on this phone. It will sync when you're back online."); });
    }
    select(id);
    return id;
  }
  api.addConformed = addConformed;
  function handleFile(file, replaceId) {
    if (!file || !allowed()) return Promise.resolve();
    S.lastPick = { file: file, replaceId: replaceId }; S.busy = true; paint(); status("Getting your picture ready…");
    return processFile(file).then(function (o) { S.busy = false; addConformed(o, replaceId); status("Saved and selected. It shows on your camera and profile."); },
      function (e) { S.busy = false; paint(); status(e && e.reason ? e.reason : REASON.decode, true); });
  }
  api.handleFile = handleFile;
  // Optional crop adjust (only for a picture added this visit; never required): drag the big preview, zoom slider.
  var adjTimer = null;
  function reAdjust() {
    var a = S.adjust; if (!a) return; if (adjTimer) clearTimeout(adjTimer);
    adjTimer = setTimeout(function () { render(a.dec, a.face, a.adj).then(function (o) { if (S.adjust !== a) return; S.uploads = S.uploads.map(function (u) { return u.id === a.id ? { id: a.id, data: o.data } : u; }); saveCache(); applyPicture(); paint(); if (S.fs && S.user) S.fs.putPic(S.user.uid, a.id, o.data).catch(function () {}); }); }, 180);
  }

  function phoneCapture() {
    try {
      var ua = (root.navigator && navigator.userAgent) || "";
      if (/iPhone|iPod|iPad|Android.+Mobile|Mobile.+Android/i.test(ua)) return true;
      return !!(root.matchMedia && matchMedia("(pointer: coarse) and (hover: none)").matches);
    } catch (e) { return false; }
  }
  var snapStream = null;
  function stopSnap() {
    try { if (snapStream) snapStream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    snapStream = null;
    var v = $("bppSnapVid"), box = $("bppSnap");
    if (v) { try { v.srcObject = null; } catch (e) {} }
    if (box) box.hidden = true;
  }
  function fileCancel() {
    var el = $("bppStatus"), t = el ? el.textContent : "";
    if (/upload a photo instead/i.test(t) || /permission was denied/i.test(t) || /No camera/i.test(t)) return;
    status("No photo taken. You can upload one instead.");
  }
  function startSnap() {
    if (!S.user) { status("Sign in to use the camera."); return; } // camera hard gate (Dec 14): no camera for a signed-out visitor
    openPicker();
    if (!(root.navigator && navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === "function")) {
      status("No camera on this device. You can upload a photo instead.");
      var cam = $("bppCam"); if (cam) cam.click();
      return;
    }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false }).then(function (stream) {
      snapStream = stream;
      var box = $("bppSnap"), v = $("bppSnapVid");
      if (box) box.hidden = false;
      if (v) { v.srcObject = stream; if (v.play) Promise.resolve(v.play()).catch(function () {}); }
      status("Line up, then tap Snap.");
    }).catch(function () {
      status("No camera, or permission was denied. You can upload a photo instead.");
      var cam = $("bppCam"); if (cam) cam.click();
    });
  }
  function snapShot() {
    var v = $("bppSnapVid"); if (!v || !(v.videoWidth > 0)) { status("The camera isn't ready yet."); return; }
    var c = doc.createElement("canvas"); c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext("2d").drawImage(v, 0, 0);
    stopSnap();
    var done = function (blob) {
      if (!blob) { status("Couldn't capture that frame. You can upload a photo instead."); return; }
      var file = new File([blob], "snap.jpg", { type: blob.type || "image/jpeg" });
      handleFile(file, null);
    };
    if (c.toBlob) c.toBlob(done, "image/jpeg", 0.92);
    else { try { var u = c.toDataURL("image/jpeg", 0.92), bstr = atob(u.split(",")[1]), arr = new Uint8Array(bstr.length), i; for (i = 0; i < bstr.length; i++) arr[i] = bstr.charCodeAt(i); done(new Blob([arr], { type: "image/jpeg" })); } catch (e) { done(null); } }
  }
  function openPicker() {
    if (!S.user) return;
    if (!S.open) { S.open = true; paint(); }
    try { var st = $("bppStage"); if (st && S.open) st.focus(); } catch (e) {}
  }
  api.openPicker = openPicker; api.stopSnap = stopSnap; api.startSnap = startSnap; api.phoneCapture = phoneCapture;

  function wireUi() {
    var prev = $("bppPrev"), next = $("bppNext"), take = $("bppTake"), up = $("bppUpload"), fIn = $("bppFile"), cam = $("bppCam"), retry = $("bppAgain"), stage = $("bppStage"), adjB = $("bppAdjustBtn"), adjP = $("bppAdjust"), zoom = $("bppZoom"), done = $("bppAdjustDone"), card = $("bpp"), openBtn = $("bppOpen"), snapBtn = $("bppSnapBtn"), snapCancel = $("bppSnapCancel");
    if (!stage || stage._pfp) return; stage._pfp = 1;
    if (prev) prev.onclick = function () { step(-1); };
    if (next) next.onclick = function () { step(1); };
    stage.addEventListener("keydown", function (e) { if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); } else if (e.key === "ArrowRight") { e.preventDefault(); step(1); } });
    // swipe to cycle (or drag to move the crop while adjusting)
    var sx = 0, sy = 0, down = false, base = null;
    stage.addEventListener("pointerdown", function (e) { down = true; sx = e.clientX; sy = e.clientY; base = S.adjust && adjP && !adjP.hidden ? { dx: S.adjust.adj.dx, dy: S.adjust.adj.dy } : null; try { stage.setPointerCapture(e.pointerId); } catch (x) {} });
    stage.addEventListener("pointermove", function (e) { if (!down || !base) return; var r = stage.getBoundingClientRect(), k = 2 / Math.max(1, r.width); S.adjust.adj.dx = Math.max(-1, Math.min(1, base.dx - (e.clientX - sx) * k)); S.adjust.adj.dy = Math.max(-1, Math.min(1, base.dy - (e.clientY - sy) * k)); reAdjust(); });
    var end = function (e) { if (!down) return; down = false; if (base) { base = null; return; } var dx = e.clientX - sx, dy = e.clientY - sy; if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.3) step(dx < 0 ? 1 : -1); };
    stage.addEventListener("pointerup", end); stage.addEventListener("pointercancel", function () { down = false; base = null; });
    if (up && fIn) up.onclick = function () { S.replaceId = null; fIn.click(); };
    if (fIn) fIn.onchange = function () { var f = fIn.files && fIn.files[0], rid = S.replaceId; S.replaceId = null; fIn.value = ""; handleFile(f, rid); };
    if (take) take.onclick = function (e) { e.stopPropagation(); if (!allowed()) return; if (phoneCapture()) { if (cam) cam.click(); } else startSnap(); };
    if (cam) {
      cam.onchange = function () { var f = cam.files && cam.files[0]; cam.value = ""; if (!f) { fileCancel(); return; } handleFile(f, null); };
      cam.addEventListener("cancel", fileCancel);
    }
    if (fIn && !fIn._bppCancel) { fIn._bppCancel = 1; fIn.addEventListener("cancel", fileCancel); }
    if (openBtn) openBtn.onclick = function (e) { e.stopPropagation(); openPicker(); };
    if (snapBtn) snapBtn.onclick = function (e) { e.stopPropagation(); snapShot(); };
    if (snapCancel) snapCancel.onclick = function (e) { e.stopPropagation(); stopSnap(); status(""); };
    if (card && !card._bppOpen) {
      card._bppOpen = 1;
      card.addEventListener("click", function (e) {
        if (S.open) return;
        if (S.open && e.target.closest && e.target.closest("a, button, input, label, video, #bppTools, #bppSnap, .bpp-arrow, #bppStage, #bppAdjustBtn")) return;
        if (!S.open && e.target.closest && e.target.closest("a, button, input, label, video, #bppSnap")) return;
        openPicker();
      });
      card.addEventListener("keydown", function (e) {
        if (S.open || e.target !== card) return;
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openPicker(); }
      });
    }
    ["bppNavLink", "bppFootLink"].forEach(function (id) {
      var l = $(id); if (!l || l._bppOpen) return; l._bppOpen = 1;
      l.addEventListener("click", function () { openPicker(); });
    });
    // Brand profile room (owner Dec 15): "brand profile select here" opens the existing picker; signed out it uses the same sign-in path as #pfpDefBpp.
    // Dec 16: the same handler serves #bppSelectHere (brand profile section) and the new #bppSelectHereHero in the hero.
    ["bppSelectHere", "bppSelectHereHero"].forEach(function (selId) {
    var selHere = $(selId);
    if (selHere && !selHere._bppOpen) {
      selHere._bppOpen = 1;
      selHere.addEventListener("click", function (e) {
        var pin = doc.getElementById("pinHead");
        var navh = pin && pin.offsetHeight ? pin.offsetHeight : (parseFloat((doc.documentElement && (doc.defaultView || root).getComputedStyle(doc.documentElement).getPropertyValue("--navh")) || "72") || 72);
        var yOf = function (el) { return el.getBoundingClientRect().top + ((root.scrollY || (doc.documentElement && doc.documentElement.scrollTop) || 0)) - navh - 8; };
        var go = function (el, focus) {
          if (!el) return;
          try { root.scrollTo({ top: Math.max(0, yOf(el)), behavior: "smooth" }); } catch (err) { try { root.scrollTo(0, Math.max(0, yOf(el))); } catch (err2) {} }
          if (focus) { if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1"); try { el.focus({ preventScroll: true }); } catch (err) { try { el.focus(); } catch (err2) {} } }
        };
        if (!S.user) {
          e.preventDefault();
          try { sessionStorage.setItem("zabBppSelectAfterSignIn", "1"); } catch (err) {}
          go($("signInBtn") || $("play"), true);
          return;
        }
        e.preventDefault();
        if (S.open) { S.open = false; paint(); return; } // tap again closes the picker
        openPicker();
        go($("bpp") || $("bppSection"), false);
      });
    }
    });
    var defBpp = $("pfpDefBpp");
    if (defBpp && !defBpp._bppOpen) {
      defBpp._bppOpen = 1;
      defBpp.addEventListener("click", function (e) {
        var pin = doc.getElementById("pinHead");
        var navh = pin && pin.offsetHeight ? pin.offsetHeight : (parseFloat((doc.documentElement && (doc.defaultView || root).getComputedStyle(doc.documentElement).getPropertyValue("--navh")) || "72") || 72);
        var yOf = function (el) { return el.getBoundingClientRect().top + ((root.scrollY || (doc.documentElement && doc.documentElement.scrollTop) || 0)) - navh - 8; };
        var go = function (el, focus) {
          if (!el) return;
          try { root.scrollTo({ top: Math.max(0, yOf(el)), behavior: "smooth" }); } catch (err) { try { root.scrollTo(0, Math.max(0, yOf(el))); } catch (err2) {} }
          if (focus) {
            if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
            try { el.focus({ preventScroll: true }); } catch (err) { try { el.focus(); } catch (err2) {} }
          }
        };
        if (!S.user) {
          e.preventDefault();
          var btn = $("signInBtn") || $("play");
          go(btn, true);
          return;
        }
        e.preventDefault();
        try { if (root.history && root.history.replaceState) root.history.replaceState(null, "", "#bpp"); else root.location.hash = "bpp"; } catch (err) {}
        openPicker();
        go($("bpp") || $("bppSection"), true);
      });
    }
    if (root.location && /#bpp/.test(root.location.hash || "")) { try { if (S.user) openPicker(); } catch (e) {} }
    if (retry) retry.onclick = function () { status(""); if (fIn) fIn.click(); }; // one tap: pick another file
    if (adjB && adjP) adjB.onclick = function () { adjP.hidden = !adjP.hidden; if (zoom && S.adjust) zoom.value = String(S.adjust.adj.zoom); };
    if (zoom) zoom.oninput = function () { if (!S.adjust) return; S.adjust.adj.zoom = parseFloat(zoom.value) || 1; reAdjust(); };
    if (done && adjP) done.onclick = function () { adjP.hidden = true; };
    var img = $("bppBigImg"); if (img) img.onerror = function () { if (img.getAttribute("src") !== TARGET.ref) img.src = TARGET.ref; }; // never an empty preview
  }

  // ---- account sync ----
  // fs adapter (index.html Firebase module): watchConfig(cb), watchMember(uid, cb), watchChoice(uid, cb), watchPics(uid, cb),
  // setChoice(uid, id), putPic(uid, id, dataUrl), delPic(uid, id), report(targetUid, picId, reason)
  function stopAll() { S.offs.forEach(function (f) { try { f(); } catch (e) {} }); S.offs = []; }
  function clearCache(uid) { try { if (uid) localStorage.removeItem("zabBpp:" + uid); } catch (e) {} }
  function onUser(user, fs) {
    var uid = user && user.uid ? user.uid : null, prev = S.user && S.user.uid;
    if (prev === uid && S.fs === (fs || S.fs)) return;
    if (prev && !uid) clearCache(prev); // leave no pictures on a shared device
    stopSnap();
    stopAll(); S.user = uid ? user : null; S.fs = fs || S.fs; S.member = false; S.choice = DEFAULT_ID; S.uploads = []; S.adjust = null; S.open = false;
    if (S.user) loadCache();
    if (S.user) { var want = false; try { want = sessionStorage.getItem("zabBppSelectAfterSignIn") === "1"; if (want) sessionStorage.removeItem("zabBppSelectAfterSignIn"); } catch (e) {}
      if (want) setTimeout(function () { try { openPicker(); var el = $("bpp") || $("bppSection"); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) {} }, 400); }
    applyPicture(); paint();
    if (!S.user || !S.fs) return;
    try {
      S.offs.push(S.fs.watchConfig(function (c) { S.membersOnly = c && typeof c.membersOnly === "boolean" ? c.membersOnly : null; applyPicture(); paint(); }));
      S.offs.push(S.fs.watchMember(uid, function (d) { var M = root.ZabbaMembers; S.member = !!(d && (M && M.memberFromDoc ? M.memberFromDoc(d, Date.now()).active : d.active === true)); applyPicture(); paint(); }));
      S.offs.push(S.fs.watchChoice(uid, function (d) { if (Date.now() - S.pendingT < 2500 || S.writeTimer) return; if (d && typeof d.choice === "string") { S.choice = d.choice; saveCache(); applyPicture(); paint(); } }));
      S.offs.push(S.fs.watchPics(uid, function (list) { if (Date.now() - S.pendingT < 2500) return; S.uploads = (list || []).filter(function (u) { return ID_RE.test(u.id) && dataUrlOk(u.data); }).sort(function (a, b) { return (a.at || 0) - (b.at || 0); }).map(function (u) { return { id: u.id, data: u.data, hidden: u.hidden === true }; }); saveCache(); applyPicture(); paint(); }));
    } catch (e) {}
  }
  api.onUser = onUser;
  // Moderation hook (owner undecided): anyone signed in can file a report; an admin can set pics/{id}.hidden = true in the
  // console and that picture stops showing (falls back to the built-in). No review workflow here.
  api.report = function (targetUid, picId, reason) { if (!S.fs || !S.user || !S.fs.report) return Promise.reject(new Error("Sign in first.")); return S.fs.report(targetUid, picId, String(reason || "").slice(0, 200)); };
  root.ZabBpp = api;
  function label() { // fills [data-bpp-label] / [data-bpp-acronym] / [data-bpp-open] text and the aria / alt texts from BPP_NAME
    try {
      var N = BPP_NAME, named = N.label + " (" + N.acronym + ")";
      doc.querySelectorAll("[data-bpp-label]").forEach(function (e) { e.textContent = N.label; });
      doc.querySelectorAll("[data-bpp-acronym]").forEach(function (e) { e.textContent = N.acronym; });
      doc.querySelectorAll("[data-bpp-open]").forEach(function (e) { e.textContent = "Open " + N.acronym; e.setAttribute("aria-label", "Open " + N.full + " (" + N.acronym + ")"); });
      doc.querySelectorAll("[data-bpp-aria]").forEach(function (e) { e.setAttribute("aria-label", named + e.getAttribute("data-bpp-aria")); });
      doc.querySelectorAll("[data-bpp-aria-full]").forEach(function (e) { e.setAttribute("aria-label", N.full + " (" + N.acronym + ")" + e.getAttribute("data-bpp-aria-full")); });
      doc.querySelectorAll("[data-bpp-alt]").forEach(function (e) { e.setAttribute("alt", named + e.getAttribute("data-bpp-alt")); });
      var card = $("bpp"); if (card) card.setAttribute("aria-label", N.full + " (" + N.acronym + ")");
    } catch (e) {}
  }
  function init() { label(); wireUi(); paint(); }
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", init); else init();
})(typeof window !== "undefined" ? window : this);
