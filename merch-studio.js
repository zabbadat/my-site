/* Zabbadat Custom Shirt Studio: catalog, state, print-area mapping, and PNG export helpers.
 * Browser: window.ZabMerchStudio. Node tests: require("./merch-studio.js").
 */
(function (root) {
  "use strict";

  var STORAGE_KEY = "zabbadatMerchDesign";
  var MAX_CUSTOM = 60;

  var COLORS = [
    { id: "black", name: "Black", hex: "#111111" },
    { id: "white", name: "White", hex: "#F7F7F5" },
    { id: "dark-grey-heather", name: "Dark Grey Heather", hex: "#3E3F42" },
    { id: "athletic-heather", name: "Athletic Heather", hex: "#C8C9CB" },
    { id: "honey-gold", name: "Honey Gold", hex: "#D4A017" }
  ];
  var SIZES = ["S", "M", "L", "XL", "2XL", "3XL"];
  var INKS = [
    { id: "honey-gold", name: "Honey Gold", hex: "#D4A017" },
    { id: "white", name: "White", hex: "#FFFFFF" },
    { id: "jet-black", name: "Jet Black", hex: "#111111" }
  ];
  var TYPESETS = [
    { id: "bold-sans", name: "Bold Sans", family: "Outfit, Figtree, system-ui, sans-serif", weight: "800", tracking: "0.02em", transform: "none" },
    { id: "athletic", name: "Athletic Condensed", family: "Arial Narrow, Impact, Haettenschweiler, sans-serif", weight: "800", tracking: "0.08em", transform: "uppercase" },
    { id: "minimal", name: "Clean Minimal", family: "Figtree, Outfit, system-ui, sans-serif", weight: "500", tracking: "0.12em", transform: "none" }
  ];
  var SCALES = [
    { id: "small", name: "Small", k: 0.72 },
    { id: "medium", name: "Medium", k: 1 },
    { id: "large", name: "Large", k: 1.28 }
  ];
  var LAYOUTS = [
    { id: "none", name: "None" },
    { id: "logo", name: "Logo only" },
    { id: "phrase", name: "Phrase only" },
    { id: "logo-phrase", name: "Logo + Phrase" }
  ];

  var LOGOS = [
    { id: "official", name: "Zabbadat Official Branded Logo", src: "/zd-v2-lockup.svg", kind: "image", mono: true, w: 1200, h: 1500 },
    { id: "zd", name: "Zabbadat ZD Emblem", src: "/zd-v2-mark.svg", kind: "image", mono: true, w: 1024, h: 1024 },
    { id: "bpp", name: "BPP Icon", src: "/merch-bpp-icon.svg", kind: "image", mono: true, w: 256, h: 256 },
    { id: "za-honey", name: "Za Honey Logo", src: "/za-honey-logo-lg.png", kind: "image", mono: false, knockBlack: true, w: 400, h: 464 },
    { id: "url", name: "zabbadat.com", kind: "wordmark", text: "zabbadat.com", mono: true },
    { id: "icon-flex", name: "Flex / Strength figure", src: "/merch-icon-flex.svg", kind: "image", mono: true, line: true, w: 48, h: 48 },
    { id: "icon-ring", name: "Target / Washer ring", src: "/merch-icon-ring.svg", kind: "image", mono: true, line: true, w: 48, h: 48 },
    { id: "icon-push", name: "Push-up / Plank figure", src: "/merch-icon-push.svg", kind: "image", mono: true, line: true, w: 48, h: 48 },
    { id: "icon-stack", name: "3-Washer stack", src: "/merch-icon-stack.svg", kind: "image", mono: true, line: true, w: 48, h: 48 },
    { id: "icon-squat", name: "Squat Drop Your Tuts figure", src: "/merch-icon-squat.svg", kind: "image", mono: true, line: true, w: 48, h: 48 },
    { id: "icon-limbo", name: "Limbo / Roof-plank figure", src: "/merch-icon-limbo.svg", kind: "image", mono: true, line: true, w: 48, h: 48 },
    { id: "icon-strip", name: "6-icon movement strip", src: "/merch-icon-strip.svg", kind: "image", mono: true, line: true, wide: true, w: 336, h: 48 }
  ];

  var PHRASES = [
    { id: "cover-your-face", text: "Cover your face" },
    { id: "promote-your-brand", text: "Promote your brand" },
    { id: "show-your-market", text: "Show your market" },
    { id: "be-seen", text: "Be seen without being seen" },
    { id: "brand-up", text: "Brand up, face down" },
    { id: "drop-your-tuts", text: "Drop Your Tuts" },
    { id: "breathe-line", text: "Breathe. Activate. Score. Win. Rank. Reward." },
    { id: "ten-k", text: "To move, to breathe, and to walk 10,000 steps" },
    { id: "live-hive", text: "Live from the hive." }
  ];

  var SPOTS = [
    { id: "front", name: "Front", view: "front" },
    { id: "back", name: "Back", view: "back" },
    { id: "sleeveLeft", name: "Left Sleeve", view: "sleeves" },
    { id: "sleeveRight", name: "Right Sleeve", view: "sleeves" }
  ];

  var PRINT = {
    dpi: 300,
    colorSpace: "sRGB",
    front: { w: 4725, h: 5906, inches: "15.75 × 19.69", gelato: "front" },
    back: { w: 4725, h: 5906, inches: "15.75 × 19.69", gelato: "back" },
    sleeveLeft: { w: 1170, h: 1050, inches: "3.9 × 3.5", gelato: "sleeve-left" },
    sleeveRight: { w: 1170, h: 1050, inches: "3.9 × 3.5", gelato: "sleeve-right" },
    embroidery: { w: 1200, h: 1200, inches: "4 × 4", gelato: "chest-left-embroidery" }
  };

  var PRICE = {
    garment: "Bella+Canvas 3001 fitted unisex tee",
    baseFree: 10.69,
    basePlus: 8.55,
    shipFirst: 4.99,
    shipExtra: 0.99,
    label: "Estimate only: Bella+Canvas 3001 ~$10.69 free / ~$8.55 Gelato+ + $4.99 first shirt / $0.99 extra US shipping."
  };

  function emptySpot(placement) {
    return {
      layout: "none",
      logoId: "zd",
      phraseId: "brand-up",
      customPhrase: "",
      ink: "honey-gold",
      type: "bold-sans",
      scale: "medium",
      placement: placement || "",
      embroidery: false
    };
  }

  function defaultState() {
    return {
      colorId: "black",
      size: "M",
      quantity: 1,
      view: "front",
      spots: {
        front: emptySpot("center-chest"),
        back: emptySpot("center-back"),
        sleeveLeft: emptySpot(""),
        sleeveRight: emptySpot("")
      }
    };
  }

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function logoById(id) { for (var i = 0; i < LOGOS.length; i++) if (LOGOS[i].id === id) return LOGOS[i]; return null; }
  function phraseById(id) { for (var i = 0; i < PHRASES.length; i++) if (PHRASES[i].id === id) return PHRASES[i]; return null; }
  function colorById(id) { for (var i = 0; i < COLORS.length; i++) if (COLORS[i].id === id) return COLORS[i]; return COLORS[0]; }
  function inkById(id) { for (var i = 0; i < INKS.length; i++) if (INKS[i].id === id) return INKS[i]; return INKS[0]; }
  function typeById(id) { for (var i = 0; i < TYPESETS.length; i++) if (TYPESETS[i].id === id) return TYPESETS[i]; return TYPESETS[0]; }
  function scaleById(id) { for (var i = 0; i < SCALES.length; i++) if (SCALES[i].id === id) return SCALES[i]; return SCALES[1]; }

  function sanitizePhrase(raw) {
    var s = String(raw == null ? "" : raw);
    s = s.replace(/<[^>]*>/g, "");
    s = s.replace(/[\u0000-\u001F\u007F]/g, "");
    s = s.replace(/[<>&]/g, "");
    s = s.replace(/\s+/g, " ").trim();
    if (s.length > MAX_CUSTOM) s = s.slice(0, MAX_CUSTOM);
    return s;
  }

  function phraseText(spot) {
    if (!spot) return "";
    if (spot.phraseId === "custom") return sanitizePhrase(spot.customPhrase);
    var p = phraseById(spot.phraseId);
    return p ? p.text : "";
  }

  function spotIsActive(spot) {
    if (!spot || spot.layout === "none") return false;
    if (spot.layout === "logo" || spot.layout === "logo-phrase") {
      if (!logoById(spot.logoId)) return false;
    }
    if (spot.layout === "phrase" || spot.layout === "logo-phrase") {
      if (!phraseText(spot)) return false;
    }
    return true;
  }

  function printSizeForSpot(state, spotId) {
    if (spotId === "front" && state.spots.front.placement === "left-chest" && state.spots.front.embroidery) return PRINT.embroidery;
    return PRINT[spotId];
  }

  function contrastWarning(state) {
    var color = colorById(state.colorId);
    var notes = [];
    SPOTS.forEach(function (sp) {
      var spot = state.spots[sp.id];
      if (!spotIsActive(spot)) return;
      var ink = inkById(spot.ink);
      if (state.colorId === "black" && ink.id === "jet-black") {
        notes.push(sp.name + ": Black shirt with Jet Black ink. Gelato DTG keeps black transparent, so the print may vanish. Switch ink or keep the file transparent.");
      }
      if (state.colorId === "white" && ink.id === "white") {
        notes.push(sp.name + ": White shirt with White ink will not show. Pick Honey Gold or Jet Black.");
      }
      if (color.hex.toLowerCase() === ink.hex.toLowerCase()) {
        notes.push(sp.name + ": ink matches the shirt color.");
      }
    });
    return notes;
  }

  function estimateTotal(state, gelatoPlus) {
    var qty = Math.max(1, Math.min(25, parseInt(state.quantity, 10) || 1));
    var base = gelatoPlus ? PRICE.basePlus : PRICE.baseFree;
    var ship = PRICE.shipFirst + Math.max(0, qty - 1) * PRICE.shipExtra;
    return { qty: qty, base: base, ship: ship, total: +(base * qty + ship).toFixed(2), label: PRICE.label };
  }

  function applyPreset(id) {
    var s = defaultState();
    if (id === "brand-up-face-down") {
      s.spots.front.layout = "logo";
      s.spots.front.logoId = "zd";
      s.spots.front.placement = "left-chest";
      s.spots.front.ink = "honey-gold";
      s.spots.back.layout = "phrase";
      s.spots.back.phraseId = "brand-up";
      s.spots.back.placement = "upper-back";
      s.spots.back.ink = "honey-gold";
      s.spots.back.type = "athletic";
    } else if (id === "be-seen") {
      s.spots.front.layout = "logo";
      s.spots.front.logoId = "bpp";
      s.spots.front.placement = "center-chest";
      s.spots.back.layout = "phrase";
      s.spots.back.phraseId = "be-seen";
      s.spots.back.placement = "center-back";
      s.spots.back.type = "bold-sans";
    } else if (id === "cover-promote") {
      s.spots.front.layout = "logo-phrase";
      s.spots.front.logoId = "zd";
      s.spots.front.phraseId = "cover-your-face";
      s.spots.front.placement = "center-chest";
      s.spots.back.layout = "phrase";
      s.spots.back.phraseId = "promote-your-brand";
      s.spots.back.placement = "center-back";
      s.spots.sleeveLeft.layout = "phrase";
      s.spots.sleeveLeft.phraseId = "show-your-market";
      s.spots.sleeveLeft.scale = "small";
    } else if (id === "hive-10k") {
      s.spots.front.layout = "logo";
      s.spots.front.logoId = "za-honey";
      s.spots.front.placement = "left-chest";
      s.spots.back.layout = "phrase";
      s.spots.back.phraseId = "ten-k";
      s.spots.back.placement = "center-back";
      s.spots.back.scale = "small";
    } else if (id === "drop-your-tuts") {
      s.spots.front.layout = "logo";
      s.spots.front.logoId = "official";
      s.spots.front.placement = "left-chest";
      s.spots.front.ink = "honey-gold";
      s.spots.back.layout = "logo-phrase";
      s.spots.back.logoId = "url";
      s.spots.back.phraseId = "drop-your-tuts";
      s.spots.back.placement = "center-back";
      s.spots.back.ink = "honey-gold";
      s.spots.back.type = "athletic";
    }
    return s;
  }

  var PRESETS = [
    { id: "brand-up-face-down", name: "Brand Up, Face Down" },
    { id: "be-seen", name: "Be Seen Without Being Seen" },
    { id: "cover-promote", name: "Cover Your Face · Promote Your Brand" },
    { id: "hive-10k", name: "Hive Movement 10K" },
    { id: "drop-your-tuts", name: "Drop Your Tuts" }
  ];

  function normalizeState(raw) {
    var base = defaultState();
    if (!raw || typeof raw !== "object") return base;
    if (colorById(raw.colorId) && COLORS.some(function (c) { return c.id === raw.colorId; })) base.colorId = raw.colorId;
    if (SIZES.indexOf(raw.size) >= 0) base.size = raw.size;
    base.quantity = Math.max(1, Math.min(25, parseInt(raw.quantity, 10) || 1));
    if (["front", "back", "sleeves"].indexOf(raw.view) >= 0) base.view = raw.view;
    SPOTS.forEach(function (sp) {
      var src = raw.spots && raw.spots[sp.id];
      if (!src) return;
      var dst = base.spots[sp.id];
      if (LAYOUTS.some(function (l) { return l.id === src.layout; })) dst.layout = src.layout;
      if (logoById(src.logoId)) dst.logoId = src.logoId;
      if (src.phraseId === "custom" || phraseById(src.phraseId)) dst.phraseId = src.phraseId;
      dst.customPhrase = sanitizePhrase(src.customPhrase);
      if (INKS.some(function (i) { return i.id === src.ink; })) dst.ink = src.ink;
      if (TYPESETS.some(function (t) { return t.id === src.type; })) dst.type = src.type;
      if (SCALES.some(function (sc) { return sc.id === src.scale; })) dst.scale = src.scale;
      if (sp.id === "front" && ["center-chest", "left-chest"].indexOf(src.placement) >= 0) dst.placement = src.placement;
      if (sp.id === "back" && ["upper-back", "center-back"].indexOf(src.placement) >= 0) dst.placement = src.placement;
      dst.embroidery = !!(sp.id === "front" && dst.placement === "left-chest" && src.embroidery);
    });
    return base;
  }

  function loadState(storage) {
    try {
      var raw = (storage || root.localStorage).getItem(STORAGE_KEY);
      return raw ? normalizeState(JSON.parse(raw)) : applyPreset("brand-up-face-down");
    } catch (e) {
      return applyPreset("brand-up-face-down");
    }
  }

  function saveState(state, storage) {
    try { (storage || root.localStorage).setItem(STORAGE_KEY, JSON.stringify(normalizeState(state))); return true; }
    catch (e) { return false; }
  }

  function knockBlackBackground(imageData) {
    var d = imageData.data, w = imageData.width, h = imageData.height;
    var seen = new Uint8Array(w * h);
    var stack = [];
    function nearBlack(i) {
      var o = i * 4;
      return d[o] < 18 && d[o + 1] < 18 && d[o + 2] < 18;
    }
    function push(x, y) {
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      var i = y * w + x;
      if (seen[i]) return;
      seen[i] = 1;
      if (nearBlack(i) || d[i * 4 + 3] < 12) stack.push(i);
    }
    for (var x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
    for (var y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
    while (stack.length) {
      var i = stack.pop();
      d[i * 4 + 3] = 0;
      var cx = i % w, cy = (i / w) | 0;
      push(cx + 1, cy); push(cx - 1, cy); push(cx, cy + 1); push(cx, cy - 1);
    }
    return imageData;
  }

  function tintMono(ctx, inkHex) {
    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = inkHex;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.globalCompositeOperation = "source-over";
  }

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    MAX_CUSTOM: MAX_CUSTOM,
    COLORS: COLORS,
    SIZES: SIZES,
    INKS: INKS,
    TYPESETS: TYPESETS,
    SCALES: SCALES,
    LAYOUTS: LAYOUTS,
    LOGOS: LOGOS,
    PHRASES: PHRASES,
    SPOTS: SPOTS,
    PRINT: PRINT,
    PRICE: PRICE,
    PRESETS: PRESETS,
    defaultState: defaultState,
    emptySpot: emptySpot,
    clone: clone,
    logoById: logoById,
    phraseById: phraseById,
    colorById: colorById,
    inkById: inkById,
    typeById: typeById,
    scaleById: scaleById,
    sanitizePhrase: sanitizePhrase,
    phraseText: phraseText,
    spotIsActive: spotIsActive,
    printSizeForSpot: printSizeForSpot,
    contrastWarning: contrastWarning,
    estimateTotal: estimateTotal,
    applyPreset: applyPreset,
    normalizeState: normalizeState,
    loadState: loadState,
    saveState: saveState,
    knockBlackBackground: knockBlackBackground,
    tintMono: tintMono
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.ZabMerchStudio = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
