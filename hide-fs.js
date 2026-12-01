// Today's Hide full-screen breathe view (owner, Nov 30 2026).
// Tapping Breathe under the picture opens a full-screen takeover AND starts the existing breath
// (cooling-box.js still owns the start, the 4-count, the ring, the voice and the cues; this file
// never starts or stops a breath). The ring opens large and central over the dimmed picture,
// then, once the existing gate has unlocked the hunt (hide-daily.js), it glides down into the
// bottom dock and the picture takes over. Finds, hit boxes and zoom are hide-daily.js's own:
// this file only sizes the picture to the screen and asks hide-daily to re-clamp its pan/zoom.
// Close (X, Esc or browser Back) restores the page exactly where it was.
(function (root) {
  var FS = {
    INTRO_MS: 1800,      // ring stays large and central at least this long after the tap
    TAP_WINDOW_MS: 1500, // a breath start this soon after a tap on the Hide ring opens the takeover
    FLIP_MS: 620,        // ring-to-dock glide
    SECTION_ID: "todays-hide"
  };

  function fitSize(stageW, stageH, natW, natH) {
    var aspect = natW > 0 && natH > 0 ? natW / natH : 1152 / 864;
    if (!(stageW > 0) || !(stageH > 0)) return { w: 0, h: 0 };
    var w = Math.min(stageW, stageH * aspect);
    return { w: Math.floor(w), h: Math.floor(w / aspect) };
  }

  function countText(found, total) {
    total = Math.max(1, total | 0);
    found = Math.max(0, Math.min(total, found | 0));
    return found + "/" + total;
  }

  function mount(doc) {
    doc = doc || (typeof document !== "undefined" ? document : null);
    if (!doc || !doc.getElementById) return null;
    var win = doc.defaultView || root;
    var section = doc.getElementById(FS.SECTION_ID);
    var cue = doc.getElementById("todaysHideBreath");
    var stage = doc.getElementById("todaysHideStage");
    var img = doc.getElementById("todaysHideImg");
    var list = doc.getElementById("todaysHideList");
    var slot = section && section.querySelector(".th-breath-slot");
    var ringWrap = doc.getElementById("todaysHideRing");
    if (!section || !cue || !stage || !img || !slot) return null;

    var bar = doc.createElement("div");
    bar.className = "th-fs-bar";
    bar.innerHTML =
      '<button type="button" class="th-fs-close" id="todaysHideClose" aria-label="Close full screen">' +
      '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button>' +
      '<span class="th-fs-title">Today\u2019s Hide</span>' +
      '<span class="th-fs-count" id="todaysHideCount" aria-live="polite" aria-label="Found">0/1</span>';
    section.insertBefore(bar, section.firstChild);
    var closeBtn = bar.querySelector(".th-fs-close");
    var countEl = bar.querySelector(".th-fs-count");

    var pendingRestore = false, prevRestoration = "", savedTop = 0;
    function restoreScroll() {
      // Put the Hide section back at the same spot on screen it had when the view opened
      // (content above it may have changed height while breathing).
      var y = savedY;
      try { y = (win.pageYOffset || 0) + section.getBoundingClientRect().top - savedTop; } catch (e) {}
      try { win.scrollTo({ top: y, left: 0, behavior: "instant" }); } catch (e) { try { win.scrollTo(0, y); } catch (e2) {} }
    }
    var isOpen = false, pushed = false, ourFs = false, savedY = 0, hidden = [];
    var tapAt = 0, armRunning = false, openedAt = 0, introTimer = 0, lastFocus = null;

    function reduced() {
      try { return win.matchMedia && win.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; }
    }
    function coarse() {
      try { return win.matchMedia && win.matchMedia("(pointer: coarse)").matches; } catch (e) { return false; }
    }
    function hideApi() { return root.ZabbadatHide || null; }

    function paintCount() {
      var items = list && !list.hidden ? list.querySelectorAll("li").length : 0;
      var total = items || 1;
      var found = items ? list.querySelectorAll("button.th-done").length : 0;
      if (section.classList.contains("th-found")) found = total;
      countEl.textContent = countText(found, total);
      countEl.setAttribute("aria-label", found + " of " + total + " found");
    }

    function clearDockPad() {
      section.style.paddingTop = "";
      section.style.paddingBottom = "";
    }
    function fit() {
      if (!isOpen) return;
      // Measure the free stage cell, then let the stage fill it and contain the picture
      // inside (no small floating frame in a dark field). Finds stay on the image box.
      img.style.width = ""; stage.style.width = ""; stage.style.height = "";
      clearDockPad();
      section.classList.add("th-fs-measure");
      var cw = stage.clientWidth, ch = stage.clientHeight;
      section.classList.remove("th-fs-measure");
      var natW = img.naturalWidth || 1152, natH = img.naturalHeight || 864;
      var s = fitSize(cw, ch, natW, natH);
      var docked = !section.classList.contains("th-fs-intro");
      if (docked && s.w > 0) {
        // Tight frame around the picture so the ring sits directly under it, not under a letterbox.
        // A bigger ring may only use leftover height. If the cell is shorter than a
        // full-width 4:3 picture, the ring is already at the media-query size that
        // leaves the picture its width (desktop/landscape stay height-bound as before).
        img.style.width = s.w + "px";
        stage.style.width = s.w + "px";
        stage.style.height = s.h + "px";
        // Width-bound pictures leave leftover height. Split it evenly above the
        // picture and below the controls so the stack doesn't sit in one empty band.
        var leftover = Math.max(0, ch - s.h);
        var ringEl = ringWrap || slot;
        var ringBox = ringEl && ringEl.getBoundingClientRect && ringEl.getBoundingClientRect();
        var stageBox = stage.getBoundingClientRect();
        var ringBeside = ringBox && stageBox && ringBox.left >= stageBox.right - 2;
        // Portrait leftover is split as padding. In a side-column landscape dock the
        // ring sits beside the picture, so extra section padding would shrink it.
        if (leftover > 2 && !ringBeside) {
          var cs = win.getComputedStyle(section);
          var half = leftover / 2;
          section.style.paddingTop = ((parseFloat(cs.paddingTop) || 0) + half) + "px";
          section.style.paddingBottom = ((parseFloat(cs.paddingBottom) || 0) + half) + "px";
        }
      } else {
        if (cw > 0 && ch > 0) {
          stage.style.width = cw + "px";
          stage.style.height = ch + "px";
        }
        if (s.w > 0) img.style.width = s.w + "px";
      }
      var H = hideApi();
      if (H && H.refit) H.refit();
    }

    function hideRest() {
      hidden = [];
      var node = section;
      while (node && node.parentElement && node !== doc.body) {
        var par = node.parentElement;
        for (var c = par.firstElementChild; c; c = c.nextElementSibling) {
          if (c === node) continue;
          var tag = c.tagName;
          if (tag === "SCRIPT" || tag === "STYLE" || tag === "LINK" || tag === "META") continue;
          if (c.classList.contains("th-fs-hidden")) continue;
          c.classList.add("th-fs-hidden");
          hidden.push(c);
        }
        node = par;
      }
    }
    function showRest() {
      for (var i = 0; i < hidden.length; i++) hidden[i].classList.remove("th-fs-hidden");
      hidden = [];
    }
    function lockBody() {
      var body = doc.body;
      if (!body) return;
      body.style.position = "fixed";
      body.style.top = "-" + savedY + "px";
      body.style.left = "0";
      body.style.right = "0";
      body.style.width = "100%";
    }
    function unlockBody() {
      var body = doc.body;
      if (!body) return;
      body.style.position = "";
      body.style.top = "";
      body.style.left = "";
      body.style.right = "";
      body.style.width = "";
    }

    function goNativeFs() {
      if (!coarse()) return;
      var de = doc.documentElement;
      var req = de.requestFullscreen || de.webkitRequestFullscreen;
      if (!req || doc.fullscreenElement || doc.webkitFullscreenElement) return;
      try {
        var p = req.call(de, { navigationUI: "hide" });
        ourFs = true;
        if (p && p.catch) p.catch(function () { ourFs = false; });
      } catch (e) { ourFs = false; }
    }
    function leaveNativeFs() {
      if (!ourFs) return;
      ourFs = false;
      var ex = doc.exitFullscreen || doc.webkitExitFullscreen;
      if (ex && (doc.fullscreenElement || doc.webkitFullscreenElement)) {
        try { var p = ex.call(doc); if (p && p.catch) p.catch(function () {}); } catch (e) {}
      }
    }

    function ringRect() { return (ringWrap || slot).getBoundingClientRect(); }

    function endIntro() {
      if (introTimer) { win.clearTimeout(introTimer); introTimer = 0; }
      if (!isOpen || !section.classList.contains("th-fs-intro")) return;
      var r1 = ringRect();
      section.classList.remove("th-fs-intro");
      fit();
      if (reduced() || !slot.animate) return;
      var r2 = ringRect(), s2 = slot.getBoundingClientRect();
      if (!(r2.width > 0)) return;
      var dx = (r1.left + r1.width / 2) - (r2.left + r2.width / 2);
      var dy = (r1.top + r1.height / 2) - (r2.top + r2.height / 2);
      var k = r1.width / r2.width;
      var ox = (r2.left + r2.width / 2) - s2.left, oy = (r2.top + r2.height / 2) - s2.top;
      // Apply the inverse transform in this same turn so one frame of the
      // already-docked layout cannot paint before the glide starts.
      var from = "translate(" + dx + "px," + dy + "px) scale(" + k + ")";
      slot.style.transformOrigin = ox + "px " + oy + "px";
      slot.style.transform = from;
      try {
        var a = slot.animate([
          { transform: from },
          { transform: "none" }
        ], { duration: FS.FLIP_MS, easing: "cubic-bezier(.22,.8,.24,1)", fill: "both" });
        a.onfinish = function () { slot.style.transform = ""; slot.style.transformOrigin = ""; };
      } catch (e) { slot.style.transform = ""; slot.style.transformOrigin = ""; }
    }
    function maybeEndIntro() {
      if (!isOpen || !section.classList.contains("th-fs-intro")) return;
      var wait = FS.INTRO_MS - (Date.now() - openedAt);
      if (section.classList.contains("th-locked") || wait > 0) {
        if (introTimer) win.clearTimeout(introTimer);
        introTimer = win.setTimeout(maybeEndIntro, Math.max(120, wait));
        return;
      }
      endIntro();
    }

    function open() {
      if (isOpen) return;
      isOpen = true;
      tapAt = 0; armRunning = false;
      openedAt = Date.now();
      savedY = win.pageYOffset || doc.documentElement.scrollTop || 0;
      savedTop = section.getBoundingClientRect().top;
      lastFocus = doc.activeElement;
      hideRest();
      lockBody();
      doc.documentElement.classList.add("th-fs-on");
      section.classList.add("th-fs", "th-fs-intro");
      section.setAttribute("role", "dialog");
      section.setAttribute("aria-modal", "true");
      section.setAttribute("aria-label", "Today's Hide");
      paintCount();
      goNativeFs();
      try {
        if (win.history && win.history.pushState) {
          if ("scrollRestoration" in win.history) { prevRestoration = win.history.scrollRestoration; win.history.scrollRestoration = "manual"; }
          win.history.pushState({ thFs: 1 }, "");
          pushed = true;
        }
      } catch (e) { pushed = false; }
      fit();
      maybeEndIntro();
      try { if (closeBtn && closeBtn.focus) closeBtn.focus({ preventScroll: true }); } catch (e) {}
    }

    function close(fromPop) {
      if (!isOpen) return;
      isOpen = false;
      if (introTimer) { win.clearTimeout(introTimer); introTimer = 0; }
      section.classList.remove("th-fs", "th-fs-intro");
      section.removeAttribute("role");
      section.removeAttribute("aria-modal");
      section.removeAttribute("aria-label");
      doc.documentElement.classList.remove("th-fs-on");
      unlockBody();
      showRest();
      img.style.width = ""; stage.style.width = ""; stage.style.height = "";
      clearDockPad();
      var H = hideApi();
      if (H && H.refit) H.refit();
      leaveNativeFs();
      if (pushed && !fromPop) {
        pushed = false;
        try { if (win.history.state && win.history.state.thFs) { pendingRestore = true; win.history.back(); } } catch (e) { pendingRestore = false; }
      }
      pushed = false;
      restoreScroll();
      if (!pendingRestore) {
        try { if (prevRestoration) win.history.scrollRestoration = prevRestoration; } catch (e) {}
      }
      try {
        if (cue && cue.focus) cue.focus({ preventScroll: true });
        else if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
      } catch (e) {}
    }

    function arm(e) {
      if (e && e.type === "keydown") {
        var k = e.key || e.code;
        if (k !== "Enter" && k !== " " && k !== "Spacebar" && k !== "Space") return;
      }
      if (isOpen) return;
      if (e && (e.type === "pointerdown" || e.type === "touchstart" || e.type === "keydown" || !tapAt || Date.now() - tapAt > FS.TAP_WINDOW_MS)) {
        armRunning = cue.getAttribute("aria-pressed") === "true";
      }
      tapAt = Date.now();
    }
    // Breath already running (closed the view mid-breath): a tap on the ring reopens the view.
    function reopen(e) {
      if (e && e.type === "keydown") {
        var k = e.key || e.code;
        if (k !== "Enter" && k !== " " && k !== "Spacebar" && k !== "Space") return;
      }
      if (!armRunning || isOpen || !tapAt || Date.now() - tapAt > FS.TAP_WINDOW_MS) return;
      armRunning = false;
      win.setTimeout(function () { if (!isOpen && cue.getAttribute("aria-pressed") === "true") open(); }, 0);
    }
    ["pointerdown", "touchstart", "click", "keydown"].forEach(function (t) {
      cue.addEventListener(t, arm, { capture: true, passive: true });
    });
    ["pointerup", "touchend", "click", "keydown"].forEach(function (t) {
      cue.addEventListener(t, reopen, { passive: true });
    });

    var MO = root.MutationObserver;
    if (MO) {
      var wasPressed = cue.getAttribute("aria-pressed") === "true";
      new MO(function () {
        var now = cue.getAttribute("aria-pressed") === "true";
        var started = now && !wasPressed;
        wasPressed = now;
        if (started && !isOpen && tapAt && Date.now() - tapAt < FS.TAP_WINDOW_MS) open();
      }).observe(cue, { attributes: true, attributeFilter: ["aria-pressed"] });
      new MO(function () { paintCount(); if (isOpen) maybeEndIntro(); })
        .observe(section, { attributes: true, attributeFilter: ["class"] });
      if (list) new MO(paintCount).observe(list, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "hidden"] });
    }

    closeBtn.addEventListener("click", function (e) { if (e && e.preventDefault) e.preventDefault(); close(false); });
    doc.addEventListener("keydown", function (e) { if (isOpen && e && (e.key === "Escape" || e.key === "Esc")) close(false); });
    win.addEventListener("popstate", function () {
      if (isOpen) { pushed = false; close(true); return; }
      if (pendingRestore) {
        // Back to the page entry: keep the reader exactly where they were, not where the browser saved.
        pendingRestore = false;
        restoreScroll();
        win.setTimeout(function () {
          restoreScroll();
          try { if (win.history.scrollRestoration === "manual" && prevRestoration) win.history.scrollRestoration = prevRestoration; } catch (e) {}
        }, 60);
      }
    });
    win.addEventListener("resize", fit);
    if (win.visualViewport && win.visualViewport.addEventListener) win.visualViewport.addEventListener("resize", fit);
    img.addEventListener("load", fit);
    paintCount();

    return { open: open, close: close, fit: fit, isOpen: function () { return isOpen; }, endIntro: endIntro, savedTop: function () { return savedTop; } };
  }

  var api = { FS: FS, fitSize: fitSize, countText: countText, mount: mount, ctl: null };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else {
    root.ZabHideFs = api;
    if (typeof document !== "undefined") {
      var go = function () { if (!api.ctl) api.ctl = mount(document); };
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", go);
      else go();
    }
  }
})(typeof window !== "undefined" ? window : this);
