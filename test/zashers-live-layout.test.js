// Camera picker and Go live stay in normal flow on the Zashers match card and every shared dock.
// Regression: PR camera picker was injected into the absolute .wl-dock and covered Camera / PFP / help / Watch both.
const fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const js = fs.readFileSync(path.join(__dirname, "..", "workout-live.js"), "utf8");
const m21 = fs.readFileSync(path.join(__dirname, "..", "mirror21-test.html"), "utf8");
const R = []; const check = (n, ok, why) => { console.log((ok ? "PASS" : "FAIL") + "  " + n + (ok || !why ? "" : " :: " + why)); R.push(!!ok); };

function overlap(a, b, gap) {
  if (!a || !b) return false;
  const g = gap || 0;
  return !(a.right <= b.left + g || a.left >= b.right - g || a.bottom <= b.top + g || a.top >= b.bottom - g);
}

check("paintCamDock places the camera bar in a flow host, never inside the overlay dock",
  /data-wl-cam-host/.test(js) && /placeCamBar/.test(js) && !/dock\.insertBefore\(bar, dock\.firstChild\)/.test(js)
  && /className = "wl-cam-flow"/.test(js));
check("Zashers match camera card keeps quality host, Camera, Show my PFP, help, then Go live in document order",
  html.indexOf('data-wl-cam-host="zmCamWrap"') < html.indexOf('id="zmCamBtn"')
  && html.indexOf('id="zmCamBtn"') < html.indexOf('id="zmShowPfp"')
  && html.indexOf('id="zmShowPfp"') < html.indexOf('id="zmCamNote"')
  && html.indexOf('id="zmCamNote"') < html.indexOf('data-wl="zmCamWrap"'));
check("Zashers Live tab keeps quality host, help, Watch both cameras, then Go live in document order",
  html.indexOf('data-wl-cam-host="zmLiveSlot"') < html.indexOf('id="zlCastHelp"')
  && html.indexOf('id="zlCastHelp"') < html.indexOf('id="zlWatchBoth"')
  && html.indexOf('id="zlWatchBoth"') < html.indexOf('data-wl="zmLiveSlot"'));
check("Zashers Go live docks sit in normal flow, not absolute overlay",
  /#zmCamBox \.wl-dock,#zmLiveSlot \.wl-dock\{position:static;/.test(html));
check("shared camera hosts exist for push, plank, breath, squats, and limbo",
  ["camWrap", "plankWrap", "coolingWrap", "sqWrap", "glbCamWrap"].every((id) => html.includes('data-wl-cam-host="' + id + '"')));
check("fullscreen cameras keep the picker host inside the wrap, not hidden by cam-fs",
  /id="camWrap"[\s\S]*data-wl-cam-host="camWrap"/.test(html)
  && /id="plankWrap"[\s\S]*data-wl-cam-host="plankWrap"[\s\S]*id="plankStatus"/.test(html)
  && /id="sqWrap"[\s\S]*data-wl-cam-host="sqWrap"[\s\S]*id="sqStatus"/.test(html)
  && /id="coolingWrap"[\s\S]*data-wl-cam-host="coolingWrap"/.test(html)
  && !/#coolingWrap\.cam-fs\+\[data-wl-cam-host="coolingWrap"\]\{display:none!important\}/.test(html)
  && !/#camWrap\.cam-fs \[data-wl-cam-host="camWrap"\][^{]*\{display:none!important\}/.test(html));
check("Mirror-21 test page is unchanged: no stream-cam.js and no camera picker host",
  !/stream-cam\.js/.test(m21) && !/data-wl-cam-host="m21Wrap"/.test(m21));
check("Full screen and Exit full screen sit at the top-right, clear of Go live",
  /#camFsBtn\{[^}]*top:calc\(3\.35rem/.test(html) && /\.cam-fs > \.cam-fs-exit\{[^}]*top:calc\(3\.35rem/.test(html));
check("Live tab static DJI hint stays in markup once and is hidden when the flow picker is present",
  (html.match(/id="zlCamHint"/g) || []).length === 1
  && /#zmLiveSlot:has\(\[data-wl-cam\]\) #zlCamHint/.test(html));
check("Go live buttons keep the squared broadcast-monitor style",
  /\.wl-btn\{[^}]*border-radius:0/.test(html) && /\.wl-btn\{[^}]*"Press Start 2P"/.test(html)
  && /data-wl-go>Go live</.test(html));

async function browser() {
  let pw = null; for (const p of ["playwright", "/workspace/pwtools/node_modules/playwright"]) { try { pw = require(p); break; } catch (e) {} }
  const chrome = ["/usr/bin/google-chrome", "/usr/local/bin/google-chrome"].find((p) => fs.existsSync(p));
  if (!pw || !chrome) { console.log("SKIP  browser pass (playwright or chrome missing)"); return; }
  const http = require("http");
  const root = path.join(__dirname, "..");
  const types = { ".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".css": "text/css", ".webp": "image/webp", ".ico": "image/x-icon", ".json": "application/json", ".mp4": "video/mp4" };
  const srv = http.createServer((q, r) => {
    let f = decodeURIComponent(q.url.split("?")[0]); if (f === "/") f = "/index.html";
    fs.readFile(path.join(root, f), (e, d) => {
      if (e) { r.writeHead(404); r.end(); return; }
      r.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" });
      r.end(d);
    });
  }).listen(0);
  const port = srv.address().port;
  const b = await pw.chromium.launch({
    executablePath: chrome,
    args: ["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
    headless: true
  });
  try {
    for (const vp of [{ w: 390, h: 844, name: "390" }, { w: 1280, h: 800, name: "1280" }]) {
      const c = await b.newContext({ viewport: { width: vp.w, height: vp.h }, isMobile: vp.w < 700, hasTouch: vp.w < 700 });
      const p = await c.newPage();
      await p.goto("http://127.0.0.1:" + port + "/#zabbaMatch", { waitUntil: "domcontentloaded" });
      await p.waitForTimeout(1200);
      await p.evaluate(() => {
        const show = (id) => { const el = document.getElementById(id); if (el) { el.hidden = false; el.removeAttribute("hidden"); } };
        show("zmGame"); show("zmCamBox"); show("zmLiveSlot"); show("zmCancel"); show("zmCamFacing");
        if (window.ZabWorkoutLive && window.ZabWorkoutLive.paintDock) {
          window.ZabWorkoutLive.paintDock("zmCamWrap");
          window.ZabWorkoutLive.paintDock("zmLiveSlot");
        }
      });
      await p.waitForTimeout(700);
      const lay = await p.evaluate(() => {
        const box = (el) => {
          if (!el || el.hidden) return null;
          const s = getComputedStyle(el);
          if (s.display === "none" || s.visibility === "hidden") return null;
          const r = el.getBoundingClientRect();
          if (r.width < 1 || r.height < 1) return null;
          return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
        };
        const visText = (root, needle) => [...root.querySelectorAll("*")].filter((el) => {
          const s = getComputedStyle(el);
          if (el.hidden || s.display === "none" || s.visibility === "hidden") return false;
          return [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.indexOf(needle) >= 0);
        }).length;
        const camHost = document.querySelector('[data-wl-cam-host="zmCamWrap"]');
        const liveHost = document.querySelector('[data-wl-cam-host="zmLiveSlot"]');
        return {
          camQuality: box(camHost && camHost.querySelector("[data-wl-quality]")),
          camInd: box(camHost && camHost.querySelector("[data-wl-cam-ind]")),
          camHint: box(camHost && camHost.querySelector("[data-wl-cam-hint]")),
          camBtn: box(document.getElementById("zmCamBtn")),
          facing: box(document.getElementById("zmCamFacing")),
          pfp: box(document.getElementById("zmShowPfpRow")),
          note: box(document.getElementById("zmCamNote")),
          camGo: box(document.querySelector('[data-wl="zmCamWrap"] [data-wl-go]')),
          liveQuality: box(liveHost && liveHost.querySelector("[data-wl-quality]")),
          liveInd: box(liveHost && liveHost.querySelector("[data-wl-cam-ind]")),
          liveHint: box(liveHost && liveHost.querySelector("[data-wl-cam-hint]")),
          liveHelp: box(document.getElementById("zlCastHelp")),
          watch: box(document.getElementById("zlWatchBoth")),
          fsBtn: box(document.getElementById("zlFsBtn")),
          liveGo: box(document.querySelector('[data-wl="zmLiveSlot"] [data-wl-go]')),
          camDockPos: getComputedStyle(document.querySelector('[data-wl="zmCamWrap"]')).position,
          liveDockPos: getComputedStyle(document.querySelector('[data-wl="zmLiveSlot"]')).position,
          camBarInDock: !!document.querySelector('[data-wl="zmCamWrap"] [data-wl-cam]'),
          liveBarInDock: !!document.querySelector('[data-wl="zmLiveSlot"] [data-wl-cam]'),
          camDji: visText(document.getElementById("zmCamBox"), "DJI Osmo Pocket"),
          liveDji: visText(document.getElementById("zmLiveSlot"), "DJI Osmo Pocket"),
          goFont: getComputedStyle(document.querySelector('[data-wl="zmCamWrap"] [data-wl-go]')).fontFamily,
          orderCam: camHost && document.getElementById("zmCamBtn") && camHost.compareDocumentPosition(document.getElementById("zmCamBtn")) & Node.DOCUMENT_POSITION_FOLLOWING,
          qualityBeforeCam: camHost && camHost.querySelector("[data-wl-quality]") && document.getElementById("zmCamBtn")
            && camHost.querySelector("[data-wl-quality]").compareDocumentPosition(document.getElementById("zmCamBtn")) & Node.DOCUMENT_POSITION_FOLLOWING,
          indBeforeCam: camHost && camHost.querySelector("[data-wl-cam-ind]")
            && camHost.querySelector("[data-wl-cam-ind]").compareDocumentPosition(document.getElementById("zmCamBtn")) & Node.DOCUMENT_POSITION_FOLLOWING,
          goAfterNote: document.getElementById("zmCamNote") && document.querySelector('[data-wl="zmCamWrap"] [data-wl-go]')
            && document.getElementById("zmCamNote").compareDocumentPosition(document.querySelector('[data-wl="zmCamWrap"] [data-wl-go]')) & Node.DOCUMENT_POSITION_FOLLOWING
        };
      });
      const pairs = [
        ["camQuality", "camBtn"], ["camQuality", "facing"], ["camInd", "camBtn"], ["camHint", "pfp"], ["camHint", "note"],
        ["camGo", "note"], ["camGo", "camBtn"], ["camGo", "pfp"],
        ["liveQuality", "liveHelp"], ["liveInd", "liveHelp"], ["liveHint", "watch"], ["liveHint", "fsBtn"],
        ["liveGo", "watch"], ["liveGo", "fsBtn"], ["liveGo", "liveHelp"]
      ];
      const hits = pairs.filter(([a, b]) => overlap(lay[a], lay[b], 1)).map(([a, b]) => a + " x " + b);
      const stacked = lay.camQuality && lay.camInd && lay.camBtn && lay.pfp && lay.note && lay.camGo
        && lay.camQuality.bottom <= lay.camInd.top + 2
        && lay.camInd.bottom <= lay.camBtn.top + 8
        && lay.camBtn.bottom <= lay.pfp.top + 8
        && lay.note.bottom <= lay.camGo.top + 8;
      check("browser " + vp.name + ": Zashers camera and Live tab controls stay in flow with no overlap",
        hits.length === 0 && stacked && lay.camDockPos === "static" && lay.liveDockPos === "static"
        && !lay.camBarInDock && !lay.liveBarInDock && lay.camDji === 1 && lay.liveDji === 1
        && lay.qualityBeforeCam && lay.indBeforeCam && lay.goAfterNote
        && /Press Start 2P/i.test(lay.goFont || ""),
        JSON.stringify({ hits, stacked, camDockPos: lay.camDockPos, liveDockPos: lay.liveDockPos, camDji: lay.camDji, liveDji: lay.liveDji, goFont: lay.goFont }));

      for (const wrap of [
        { id: "camWrap", hash: "#push" },
        { id: "plankWrap", hash: "#plank" },
        { id: "coolingWrap", hash: "#breath" },
        { id: "sqWrap", hash: "#squats" }
      ]) {
        await p.goto("http://127.0.0.1:" + port + "/" + wrap.hash, { waitUntil: "domcontentloaded" });
        await p.waitForTimeout(800);
        await p.evaluate((id) => {
          const el = document.getElementById(id);
          if (el) { el.hidden = false; el.removeAttribute("hidden"); }
          if (window.ZabWorkoutLive && window.ZabWorkoutLive.paintDock) window.ZabWorkoutLive.paintDock(id);
        }, wrap.id);
        await p.waitForTimeout(500);
        const other = await p.evaluate((id) => {
          const box = (el) => {
            if (!el || el.hidden) return null;
            const s = getComputedStyle(el);
            if (s.display === "none" || s.visibility === "hidden") return null;
            const r = el.getBoundingClientRect();
            if (r.width < 1 || r.height < 1) return null;
            return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
          };
          const host = document.querySelector('[data-wl-cam-host="' + id + '"]');
          const wrapEl = document.getElementById(id);
          const video = wrapEl && wrapEl.querySelector("video");
          return {
            inDock: !!document.querySelector('[data-wl="' + id + '"] [data-wl-cam]'),
            quality: box(host && host.querySelector("[data-wl-quality]")),
            hint: box(host && host.querySelector("[data-wl-cam-hint]")),
            video: box(video),
            hostPos: host ? getComputedStyle(host).position : "",
            dji: host ? [...host.querySelectorAll("[data-wl-cam-hint]")].filter((el) => /DJI Osmo Pocket/.test(el.textContent || "")).length : 0
          };
        }, wrap.id);
        const otherHits = [];
        if (overlap(other.quality, other.video, 1)) otherHits.push("quality x video");
        if (overlap(other.hint, other.video, 1)) otherHits.push("hint x video");
        check("browser " + vp.name + ": " + wrap.id + " camera picker sits in flow and does not cover the preview",
          !other.inDock && other.hostPos === "static" && otherHits.length === 0 && other.dji === 1 && !!other.quality,
          JSON.stringify({ otherHits, inDock: other.inDock, hostPos: other.hostPos, dji: other.dji }));
      }
      await c.close();
    }

    const cProve = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const prove = await cProve.newPage();
    await prove.goto("http://127.0.0.1:" + port + "/prove.html", { waitUntil: "domcontentloaded" });
    await prove.waitForTimeout(800);
    const proveLay = await prove.evaluate(() => {
      const box = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, pos: getComputedStyle(el).position };
      };
      return {
        quality: box(document.getElementById("proveQualityPage")),
        hint: box(document.getElementById("proveCamHintPage")),
        btn: box(document.getElementById("proofCamBtn")),
        dji: [...document.querySelectorAll("#proveCamHintPage")].filter((el) => /DJI Osmo Pocket/.test(el.textContent || "")).length
      };
    });
    check("browser 390: /prove camera picker stays in flow and does not cover Prove it",
      proveLay.quality && proveLay.quality.pos === "static" && !overlap(proveLay.quality, proveLay.btn, 1)
      && !overlap(proveLay.hint, proveLay.btn, 1) && proveLay.dji === 1,
      JSON.stringify(proveLay));
    await cProve.close();
  } finally {
    await b.close();
    srv.close();
  }
}

(async () => {
  try { await browser(); } catch (e) { check("browser pass", false, String(e && e.stack || e)); }
  console.log("\n" + R.filter(Boolean).length + "/" + R.length + " passed");
  process.exit(R.every(Boolean) ? 0 : 1);
})();
