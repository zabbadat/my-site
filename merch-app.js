/* Zabbadat Custom Shirt Studio UI. Depends on merch-studio.js and gelato-order.js. */
(function () {
  "use strict";
  var S = window.ZabMerchStudio, G = window.ZabGelatoOrder;
  if (!S || !G) return;

  var state = S.loadState();
  var imgCache = {};
  var $ = function (id) { return document.getElementById(id); };

  function loadImage(src) {
    if (imgCache[src]) return imgCache[src];
    imgCache[src] = new Promise(function (resolve, reject) {
      var img = new Image();
      img.decoding = "async";
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error("Could not load " + src)); };
      img.src = src;
    });
    return imgCache[src];
  }

  function logoHtml(logo, inkHex) {
    if (!logo) return "";
    if (logo.kind === "wordmark") {
      return '<span class="wordmark" style="color:' + inkHex + '">' + logo.text + "</span>";
    }
    if (logo.mono) {
      return '<span class="mark-mono' + (logo.wide ? " is-wide" : "") + (logo.line ? " is-line" : "") + '" style="background:' + inkHex + ";-webkit-mask-image:url(" + logo.src + ");mask-image:url(" + logo.src + ')" role="img" aria-label="' + logo.name + '"></span>';
    }
    return '<img class="mark-photo" src="' + logo.src + '" alt="' + logo.name + '" decoding="async">';
  }

  function spotInner(spot) {
    if (!S.spotIsActive(spot)) return "";
    var ink = S.inkById(spot.ink);
    var type = S.typeById(spot.type);
    var scale = S.scaleById(spot.scale);
    var html = '<div class="spot-art" style="--k:' + scale.k + ";color:" + ink.hex + ";font-family:" + type.family + ";font-weight:" + type.weight + ";letter-spacing:" + type.tracking + ";text-transform:" + type.transform + '">';
    if (spot.layout === "logo" || spot.layout === "logo-phrase") html += logoHtml(S.logoById(spot.logoId), ink.hex);
    if (spot.layout === "phrase" || spot.layout === "logo-phrase") html += '<span class="phrase">' + escapeHtml(S.phraseText(spot)) + "</span>";
    html += "</div>";
    return html;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }

  function teeSvg(fill) {
    var stroke = fill.toLowerCase() === "#111111" ? "rgba(212,160,23,.55)" : "rgba(0,0,0,.35)";
    return '<svg class="tee" viewBox="0 0 400 480" aria-hidden="true">' +
      '<path fill="' + fill + '" stroke="' + stroke + '" stroke-width="4" d="M118 46c18 22 46 34 82 34s64-12 82-34l52 28 28 62-46 22-16-28v292c0 18-14 32-32 32H132c-18 0-32-14-32-32V130l-16 28-46-22 28-62 52-28z"/>' +
      '<path fill="none" stroke="rgba(255,255,255,.28)" stroke-width="4" d="M150 58c14 16 32 24 50 24s36-8 50-24"/>' +
      "</svg>";
  }

  function renderPreview() {
    var color = S.colorById(state.colorId);
    var stage = $("previewStage");
    stage.setAttribute("data-view", state.view);
    stage.style.setProperty("--shirt", color.hex);
    var views = {
      front: $("viewFront"),
      back: $("viewBack"),
      sleeves: $("viewSleeves")
    };
    Object.keys(views).forEach(function (k) { views[k].hidden = state.view !== k; });
    $("shirtFront").innerHTML = teeSvg(color.hex);
    $("shirtBack").innerHTML = teeSvg(color.hex);
    $("shirtSleeveL").innerHTML = teeSvg(color.hex);
    $("shirtSleeveR").innerHTML = teeSvg(color.hex);
    placeSpot("guideFront", state.spots.front, state.spots.front.placement);
    placeSpot("guideBack", state.spots.back, state.spots.back.placement);
    placeSpot("guideSleeveL", state.spots.sleeveLeft, "sleeve");
    placeSpot("guideSleeveR", state.spots.sleeveRight, "sleeve");
    $("guideFront").innerHTML = '<span class="guide-lbl">' + (state.spots.front.placement === "left-chest" ? "Left chest" : "Center chest") + (state.spots.front.embroidery ? " · embroidery" : "") + "</span>" + spotInner(state.spots.front);
    $("guideBack").innerHTML = '<span class="guide-lbl">' + (state.spots.back.placement === "upper-back" ? "Upper back" : "Center back") + "</span>" + spotInner(state.spots.back);
    $("guideSleeveL").innerHTML = '<span class="guide-lbl">Left sleeve</span>' + spotInner(state.spots.sleeveLeft);
    $("guideSleeveR").innerHTML = '<span class="guide-lbl">Right sleeve</span>' + spotInner(state.spots.sleeveRight);
    document.querySelectorAll("[data-view-btn]").forEach(function (b) {
      b.classList.toggle("is-on", b.getAttribute("data-view-btn") === state.view);
      b.setAttribute("aria-pressed", b.getAttribute("data-view-btn") === state.view ? "true" : "false");
    });
  }

  function placeSpot(id, spot, placement) {
    var el = $(id);
    el.className = "print-guide place-" + (placement || "center");
    el.classList.toggle("is-empty", !S.spotIsActive(spot));
  }

  function fillSelect(sel, items, value, labelKey) {
    sel.innerHTML = items.map(function (it) {
      var id = typeof it === "string" ? it : it.id;
      var label = typeof it === "string" ? it : (it[labelKey] || it.name || it.text);
      return '<option value="' + id + '"' + (id === value ? " selected" : "") + ">" + escapeHtml(label) + "</option>";
    }).join("");
  }

  function renderControls() {
    document.querySelectorAll("[data-color]").forEach(function (b) {
      b.classList.toggle("is-on", b.getAttribute("data-color") === state.colorId);
      b.setAttribute("aria-pressed", b.getAttribute("data-color") === state.colorId ? "true" : "false");
    });
    document.querySelectorAll("[data-size]").forEach(function (b) {
      b.classList.toggle("is-on", b.getAttribute("data-size") === state.size);
    });
    $("qty").value = String(state.quantity);
    var est = S.estimateTotal(state, false);
    var estPlus = S.estimateTotal(state, true);
    $("priceEst").textContent = S.PRICE.label + " For " + est.qty + " shirt" + (est.qty > 1 ? "s" : "") + ": about $" + est.total.toFixed(2) + " Gelato free, or $" + estPlus.total.toFixed(2) + " Gelato+.";
    var C = window.ZabMerchCheckout;
    if (C && $("checkoutTotal")) {
      var quote = C.priceQuote(state.quantity);
      $("checkoutTotal").textContent = "Checkout total: $" + quote.totalUsd + " ($" + quote.retailUsd + " × " + quote.quantity + " + $" + quote.shippingUsd + " US shipping).";
    }
    S.SPOTS.forEach(function (sp) { renderSpotCard(sp.id); });
    var warns = S.contrastWarning(state);
    $("inkWarn").hidden = !warns.length;
    $("inkWarn").textContent = warns.join(" ");
    $("payloadJson").textContent = JSON.stringify(currentPayload(), null, 2);
  }

  function renderSpotCard(id) {
    var spot = state.spots[id];
    var card = $("spot-" + id);
    card.querySelector("[data-layout]").value = spot.layout;
    card.querySelector("[data-logo]").value = spot.logoId;
    card.querySelector("[data-phrase]").value = spot.phraseId;
    card.querySelector("[data-custom]").value = spot.customPhrase;
    card.querySelector("[data-ink]").value = spot.ink;
    card.querySelector("[data-type]").value = spot.type;
    card.querySelector("[data-scale]").value = spot.scale;
    var gallery = card.querySelector("[data-logo-gallery]");
    if (gallery) {
      gallery.querySelectorAll("[data-logo-id]").forEach(function (b) {
        b.classList.toggle("is-on", b.getAttribute("data-logo-id") === spot.logoId);
      });
    }
    var logoWrap = card.querySelector("[data-logo-wrap]");
    var phraseWrap = card.querySelector("[data-phrase-wrap]");
    var customWrap = card.querySelector("[data-custom-wrap]");
    logoWrap.hidden = !(spot.layout === "logo" || spot.layout === "logo-phrase");
    phraseWrap.hidden = !(spot.layout === "phrase" || spot.layout === "logo-phrase");
    customWrap.hidden = spot.phraseId !== "custom" || phraseWrap.hidden;
    if (id === "front") {
      card.querySelector("[data-placement]").value = spot.placement;
      var emb = card.querySelector("[data-embroidery]");
      emb.disabled = spot.placement !== "left-chest";
      emb.checked = !!spot.embroidery && spot.placement === "left-chest";
      card.querySelector("[data-emb-wrap]").hidden = spot.placement !== "left-chest";
    }
    if (id === "back") card.querySelector("[data-placement]").value = spot.placement;
    card.classList.toggle("is-off", spot.layout === "none");
  }

  function currentPayload() {
    return G.buildDraftPayload(state, {}, {});
  }

  function renderAll() {
    renderPreview();
    renderControls();
  }

  function bindSpot(id) {
    var card = $("spot-" + id);
    card.addEventListener("change", function (e) {
      var t = e.target, spot = state.spots[id];
      if (t.matches("[data-layout]")) spot.layout = t.value;
      if (t.matches("[data-logo]")) spot.logoId = t.value;
      if (t.matches("[data-phrase]")) spot.phraseId = t.value;
      if (t.matches("[data-ink]")) spot.ink = t.value;
      if (t.matches("[data-type]")) spot.type = t.value;
      if (t.matches("[data-scale]")) spot.scale = t.value;
      if (t.matches("[data-placement]")) {
        spot.placement = t.value;
        if (id === "front" && spot.placement !== "left-chest") spot.embroidery = false;
      }
      if (t.matches("[data-embroidery]")) spot.embroidery = !!t.checked && spot.placement === "left-chest";
      renderAll();
    });
    card.addEventListener("input", function (e) {
      if (e.target.matches("[data-custom]")) {
        state.spots[id].customPhrase = S.sanitizePhrase(e.target.value);
        e.target.value = state.spots[id].customPhrase;
        renderPreview();
        $("payloadJson").textContent = JSON.stringify(currentPayload(), null, 2);
      }
    });
  }

  function drawWordmark(ctx, text, x, y, w, h, ink, type) {
    ctx.fillStyle = ink;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    var size = Math.floor(h * 0.42);
    ctx.font = type.weight + " " + size + "px " + type.family;
    while (size > 12 && ctx.measureText(text).width > w * 0.92) {
      size -= 2;
      ctx.font = type.weight + " " + size + "px " + type.family;
    }
    ctx.fillText(text, x + w / 2, y + h / 2);
  }

  function drawPhrase(ctx, text, x, y, w, h, ink, type) {
    ctx.fillStyle = ink;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    var shown = type.transform === "uppercase" ? text.toUpperCase() : text;
    var size = Math.floor(h * 0.38);
    ctx.font = type.weight + " " + size + "px " + type.family;
    var words = shown.split(" ");
    var lines = [], line = "";
    words.forEach(function (word) {
      var next = line ? line + " " + word : word;
      if (ctx.measureText(next).width > w * 0.9 && line) { lines.push(line); line = word; }
      else line = next;
    });
    if (line) lines.push(line);
    while (size > 14 && (lines.length * size * 1.2 > h * 0.92 || lines.some(function (ln) { return ctx.measureText(ln).width > w * 0.92; }))) {
      size -= 2;
      ctx.font = type.weight + " " + size + "px " + type.family;
      lines = []; line = "";
      words.forEach(function (word) {
        var next = line ? line + " " + word : word;
        if (ctx.measureText(next).width > w * 0.9 && line) { lines.push(line); line = word; }
        else line = next;
      });
      if (line) lines.push(line);
    }
    var total = lines.length * size * 1.2;
    var start = y + (h - total) / 2 + size * 0.6;
    lines.forEach(function (ln, i) { ctx.fillText(ln, x + w / 2, start + i * size * 1.2); });
  }

  async function rasterLogo(logo, inkHex, boxW, boxH) {
    var c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(boxW));
    c.height = Math.max(1, Math.round(boxH));
    var ctx = c.getContext("2d");
    if (logo.kind === "wordmark") {
      drawWordmark(ctx, logo.text, 0, 0, c.width, c.height, inkHex, S.typeById("bold-sans"));
      return c;
    }
    var img = await loadImage(logo.src);
    var scale = Math.min(c.width / img.width, c.height / img.height);
    var dw = img.width * scale, dh = img.height * scale;
    var dx = (c.width - dw) / 2, dy = (c.height - dh) / 2;
    ctx.drawImage(img, dx, dy, dw, dh);
    if (logo.knockBlack) {
      var data = ctx.getImageData(0, 0, c.width, c.height);
      S.knockBlackBackground(data);
      ctx.putImageData(data, 0, 0);
    } else if (logo.mono) {
      S.tintMono(ctx, inkHex);
    }
    return c;
  }

  async function exportSpotPng(spotId) {
    var spot = state.spots[spotId];
    if (!S.spotIsActive(spot)) throw new Error("That print spot is empty.");
    var size = S.printSizeForSpot(state, spotId);
    var canvas = document.createElement("canvas");
    canvas.width = size.w;
    canvas.height = size.h;
    var ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, size.w, size.h);
    var ink = S.inkById(spot.ink);
    var type = S.typeById(spot.type);
    var scale = S.scaleById(spot.scale);
    var padX = size.w * 0.08, padY = size.h * 0.08;
    var boxW = size.w - padX * 2, boxH = size.h - padY * 2;
    var logoH = spot.layout === "logo" ? boxH * 0.72 * scale.k : boxH * 0.42 * scale.k;
    var phraseH = spot.layout === "phrase" ? boxH * 0.7 * scale.k : boxH * 0.28 * scale.k;
    var y = padY;
    if (spot.layout === "logo" || spot.layout === "logo-phrase") {
      var logo = S.logoById(spot.logoId);
      var logoCanvas = await rasterLogo(logo, ink.hex, boxW * 0.86 * scale.k, logoH);
      ctx.drawImage(logoCanvas, (size.w - logoCanvas.width) / 2, y + (spot.layout === "logo" ? (boxH - logoCanvas.height) / 2 : 0));
      y += logoCanvas.height + size.h * 0.03;
    }
    if (spot.layout === "phrase" || spot.layout === "logo-phrase") {
      var py = spot.layout === "phrase" ? padY + (boxH - phraseH) / 2 : y;
      drawPhrase(ctx, S.phraseText(spot), padX, py, boxW, phraseH, ink.hex, type);
    }
    return canvas;
  }

  function downloadCanvas(canvas, name) {
    return new Promise(function (resolve) {
      canvas.toBlob(function (blob) {
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = name;
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 1500);
        resolve(blob);
      }, "image/png");
    });
  }

  async function downloadActive() {
    var ids = G.activeSpotIds(state);
    if (!ids.length) { $("exportNote").textContent = "Choose at least one print spot before exporting."; return; }
    $("exportNote").textContent = "Rendering 300 DPI transparent PNGs…";
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      var canvas = await exportSpotPng(id);
      var gelato = G.fileTypeForSpot(id, state.spots[id]);
      await downloadCanvas(canvas, "zabbadat-" + gelato + "-300dpi.png");
    }
    var warns = S.contrastWarning(state);
    $("exportNote").textContent = "Downloaded " + ids.length + " print-ready PNG" + (ids.length > 1 ? "s" : "") + " at 300 DPI sRGB with transparent backgrounds." + (warns.length ? " " + warns[0] : "");
  }

  async function previewFunction() {
    $("fnNote").textContent = "Checking Gelato draft payload…";
    try {
      var res = await fetch("/.netlify/functions/gelato-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ design: state, fileUrls: {} })
      });
      var data = await res.json();
      $("payloadJson").textContent = JSON.stringify(data.payload || data, null, 2);
      $("fnNote").textContent = data.message || data.error || ("Function mode: " + (data.mode || res.status));
    } catch (e) {
      $("payloadJson").textContent = JSON.stringify(currentPayload(), null, 2);
      $("fnNote").textContent = "Local preview of the Gelato v4 draft payload. Set GELATO_API_KEY in Netlify env vars to submit a real draft. This is not a placed order.";
    }
  }

  function initPickers() {
    var colorRow = $("colorRow");
    colorRow.innerHTML = S.COLORS.map(function (c) {
      return '<button type="button" class="swatch" data-color="' + c.id + '" style="--sw:' + c.hex + '" aria-label="' + c.name + '" title="' + c.name + " " + c.hex + '"></button>';
    }).join("");
    $("sizeRow").innerHTML = S.SIZES.map(function (sz) {
      return '<button type="button" class="chip" data-size="' + sz + '">' + sz + "</button>";
    }).join("");
    $("presetRow").innerHTML = S.PRESETS.map(function (p) {
      return '<button type="button" class="preset" data-preset="' + p.id + '">' + escapeHtml(p.name) + "</button>";
    }).join("");
    S.SPOTS.forEach(function (sp) {
      var card = $("spot-" + sp.id);
      fillSelect(card.querySelector("[data-layout]"), S.LAYOUTS, "none", "name");
      fillSelect(card.querySelector("[data-logo]"), S.LOGOS, "zd", "name");
      var phrases = S.PHRASES.concat([{ id: "custom", text: "Custom phrase" }]);
      fillSelect(card.querySelector("[data-phrase]"), phrases, "brand-up", "text");
      fillSelect(card.querySelector("[data-ink]"), S.INKS, "honey-gold", "name");
      fillSelect(card.querySelector("[data-type]"), S.TYPESETS, "bold-sans", "name");
      fillSelect(card.querySelector("[data-scale]"), S.SCALES, "medium", "name");
      var gallery = card.querySelector("[data-logo-gallery]");
      if (gallery) {
        gallery.innerHTML = S.LOGOS.map(function (logo) {
          var thumb = logo.kind === "wordmark"
            ? '<span class="mini-word">zabbadat.com</span>'
            : '<img class="' + (logo.wide ? "is-wide" : "") + '" src="' + logo.src + '" alt="" width="' + (logo.wide ? "56" : "28") + '" height="' + (logo.wide ? "16" : "28") + '">';
          return '<button type="button" class="logo-pick" data-logo-id="' + logo.id + '" aria-label="' + escapeHtml(logo.name) + '">' + thumb + "<span>" + escapeHtml(logo.name) + "</span></button>";
        }).join("");
        gallery.addEventListener("click", function (e) {
          var b = e.target.closest("[data-logo-id]"); if (!b) return;
          state.spots[sp.id].logoId = b.getAttribute("data-logo-id");
          if (state.spots[sp.id].layout === "none" || state.spots[sp.id].layout === "phrase") state.spots[sp.id].layout = "logo";
          renderAll();
        });
      }
      bindSpot(sp.id);
    });
  }

  function bindChrome() {
    $("colorRow").addEventListener("click", function (e) {
      var b = e.target.closest("[data-color]"); if (!b) return;
      state.colorId = b.getAttribute("data-color"); renderAll();
    });
    $("sizeRow").addEventListener("click", function (e) {
      var b = e.target.closest("[data-size]"); if (!b) return;
      state.size = b.getAttribute("data-size"); renderAll();
    });
    $("qty").addEventListener("change", function () {
      state.quantity = Math.max(1, Math.min(25, parseInt($("qty").value, 10) || 1));
      renderAll();
    });
    $("presetRow").addEventListener("click", function (e) {
      var b = e.target.closest("[data-preset]"); if (!b) return;
      var keep = { colorId: state.colorId, size: state.size, quantity: state.quantity, view: state.view };
      state = S.applyPreset(b.getAttribute("data-preset"));
      state.colorId = keep.colorId; state.size = keep.size; state.quantity = keep.quantity; state.view = keep.view;
      renderAll();
    });
    document.querySelectorAll("[data-view-btn]").forEach(function (b) {
      b.addEventListener("click", function () { state.view = b.getAttribute("data-view-btn"); renderAll(); });
    });
    $("saveBtn").addEventListener("click", function () {
      S.saveState(state);
      $("saveNote").textContent = "Design saved on this device.";
    });
    $("resetBtn").addEventListener("click", function () {
      state = S.applyPreset("brand-up-face-down");
      S.saveState(state);
      $("saveNote").textContent = "Design reset to Brand Up, Face Down.";
      renderAll();
    });
    $("downloadBtn").addEventListener("click", function () { downloadActive().catch(function (err) { $("exportNote").textContent = err.message; }); });
    $("payloadBtn").addEventListener("click", function () {
      $("payloadDrawer").hidden = !$("payloadDrawer").hidden;
      previewFunction();
    });
    $("copyJsonBtn").addEventListener("click", function () {
      var text = $("payloadJson").textContent;
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text);
      $("fnNote").textContent = "Gelato v4 JSON copied.";
    });
    $("checkoutBtn").addEventListener("click", function () { startCheckout(); });
  }

  function showCheckoutBanner(text) {
    var el = $("checkoutBanner");
    el.hidden = !text;
    el.textContent = text || "";
  }

  function handleCheckoutQuery() {
    var q = new URLSearchParams(location.search || "");
    var status = q.get("checkout");
    if (status === "success") showCheckoutBanner("Payment received. Gelato fulfillment starts from the Stripe webhook once the print files and Gelato key are in place.");
    if (status === "canceled") showCheckoutBanner("Checkout canceled. Your shirt design is still here.");
  }

  async function startCheckout() {
    showCheckoutBanner("Starting checkout…");
    try {
      var res = await fetch("/.netlify/functions/create-merch-checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ design: state, quantity: state.quantity, fileUrls: {} })
      });
      var data = await res.json();
      if (data.mode === "preview-only") {
        showCheckoutBanner(data.message || "Checkout and Gelato fulfillment are wired and ready once STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, and GELATO_API_KEY are added in Netlify.");
        return;
      }
      if (data.mode === "stripe-checkout" && data.url) {
        location.href = data.url;
        return;
      }
      showCheckoutBanner(data.error || "Checkout could not start.");
    } catch (e) {
      showCheckoutBanner("Checkout and Gelato fulfillment are wired and ready once STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, and GELATO_API_KEY are added in Netlify.");
    }
  }

  initPickers();
  bindChrome();
  renderAll();
  handleCheckoutQuery();
  window.ZabMerchApp = { getState: function () { return state; }, exportSpotPng: exportSpotPng, renderAll: renderAll };
})();
