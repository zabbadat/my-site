// Fullscreen camera picker stays visible and clear of End set, Go live, Full screen, and breath cues.
const fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const R = []; const check = (n, ok, why) => { console.log((ok ? "PASS" : "FAIL") + "  " + n + (ok || !why ? "" : " :: " + why)); R.push(!!ok); };

function overlap(a, b, gap) {
  if (!a || !b) return false;
  const g = gap || 0;
  return !(a.right <= b.left + g || a.left >= b.right - g || a.bottom <= b.top + g || a.top >= b.bottom - g);
}

check("fullscreen picker hosts stay inside breath, push, plank, and squat wraps",
  /id="coolingWrap"[\s\S]*data-wl-cam-host="coolingWrap"[\s\S]*<\/div>\s*<div class="cooling-ring-wrap"/.test(html)
  && /id="camWrap"[\s\S]*data-wl-cam-host="camWrap"/.test(html)
  && /id="plankWrap"[\s\S]*data-wl-cam-host="plankWrap"/.test(html)
  && /id="sqWrap"[\s\S]*data-wl-cam-host="sqWrap"/.test(html));
check("fullscreen CSS shows the picker bar instead of hiding it",
  /#coolingWrap\.cam-fs > \[data-wl-cam-host="coolingWrap"\]/.test(html)
  && /#camWrap\.cam-fs > \[data-wl-cam-host="camWrap"\]/.test(html)
  && !/#coolingWrap\.cam-fs\+\[data-wl-cam-host="coolingWrap"\]\{display:none!important\}/.test(html));

async function browser() {
  let pw = null; for (const p of ["playwright", "/workspace/pwtools/node_modules/playwright"]) { try { pw = require(p); break; } catch (e) {} }
  const chrome = ["/usr/bin/google-chrome", "/usr/local/bin/google-chrome"].find((p) => fs.existsSync(p));
  if (!pw || !chrome) { console.log("SKIP  browser pass (playwright or chrome missing)"); return; }
  const http = require("http");
  const root = path.join(__dirname, "..");
  const types = { ".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".css": "text/css", ".webp": "image/webp", ".ico": "image/x-icon", ".json": "application/json" };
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
  const wraps = [
    { id: "coolingWrap", hash: "#cooling-box", end: "coolingCamStopBtn", extra: ["coolingCamCue"] },
    { id: "camWrap", hash: "#push", end: "camEndBtn", extra: ["camFsBtn"] },
    { id: "plankWrap", hash: "#plank", end: "plankEndBtn", extra: [] },
    { id: "sqWrap", hash: "#squats", end: "sqEndBtn", extra: [] }
  ];
  try {
    for (const vp of [{ w: 390, h: 844, name: "390" }, { w: 1280, h: 800, name: "1280" }]) {
      const c = await b.newContext({ viewport: { width: vp.w, height: vp.h }, isMobile: vp.w < 700, hasTouch: vp.w < 700 });
      const p = await c.newPage();
      for (const wrap of wraps) {
        await p.goto("http://127.0.0.1:" + port + "/" + wrap.hash, { waitUntil: "domcontentloaded" });
        await p.waitForTimeout(900);
        await p.evaluate((cfg) => {
          const el = document.getElementById(cfg.id);
          if (el) { el.hidden = false; el.removeAttribute("hidden"); el.classList.add("cam-fs"); }
          if (cfg.id === "coolingWrap") {
            const stop = document.getElementById("coolingCamStopBtn");
            if (stop) { stop.hidden = false; stop.removeAttribute("hidden"); }
            const cue = document.getElementById("coolingCamCue");
            if (cue) { cue.hidden = false; cue.removeAttribute("hidden"); }
          }
          if (typeof window.camFs === "function") window.camFs(cfg.id, true);
          if (cfg.id === "plankWrap") {
            const msg = document.getElementById("plankMsg");
            if (msg) msg.textContent = "Get into plank";
            const st = document.getElementById("plankStatus");
            if (st) st.textContent = "Clock starts on a proper plank.";
            const cue = document.getElementById("plankSidePrompt");
            if (cue) { cue.hidden = false; cue.removeAttribute("hidden"); cue.textContent = "Turn your phone to the side for optimal framing."; }
            if (!el.querySelector(".cam-fs-exit")) {
              const b = document.createElement("button");
              b.type = "button"; b.className = "btn ghost cam-fs-exit"; b.textContent = "Exit full screen";
              el.appendChild(b);
            }
          }
          if (window.ZabWorkoutLive && window.ZabWorkoutLive.paintDock) window.ZabWorkoutLive.paintDock(cfg.id);
        }, wrap);
        await p.waitForTimeout(600);
        const lay = await p.evaluate((cfg) => {
          const box = (el) => {
            if (!el || el.hidden) return null;
            const s = getComputedStyle(el);
            if (s.display === "none" || s.visibility === "hidden") return null;
            const r = el.getBoundingClientRect();
            if (r.width < 1 || r.height < 1) return null;
            return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
          };
          const host = document.querySelector('[data-wl-cam-host="' + cfg.id + '"]');
          const wrapEl = document.getElementById(cfg.id);
          return {
            hostInWrap: !!(wrapEl && host && wrapEl.contains(host)),
            quality: box(host && host.querySelector("[data-wl-quality]")),
            pick: box(host && host.querySelector("[data-wl-cam-pick]")),
            ind: box(host && host.querySelector("[data-wl-cam-ind]")),
            hint: box(host && host.querySelector("[data-wl-cam-hint]")),
            host: box(host),
            go: box(document.querySelector('[data-wl="' + cfg.id + '"] [data-wl-go]')),
            end: box(document.getElementById(cfg.end)),
            fsBtn: box(document.getElementById("camFsBtn")),
            exit: box(wrapEl && wrapEl.querySelector(".cam-fs-exit")),
            cue: box(document.getElementById("coolingCamCue")),
            plankMsg: box(document.getElementById("plankMsg")),
            plankStatus: box(document.getElementById("plankStatus")),
            plankCue: box(document.getElementById("plankSidePrompt")),
            indText: (host && host.querySelector("[data-wl-cam-ind]") || {}).textContent || "",
            hostDisplay: host ? getComputedStyle(host).display : "",
            wrapFs: !!(wrapEl && wrapEl.classList.contains("cam-fs"))
          };
        }, wrap);
        const hits = [];
        const controls = {
          go: lay.go, end: lay.end, fsBtn: wrap.id === "camWrap" ? null : lay.fsBtn, exit: lay.exit,
          cue: wrap.id === "coolingWrap" ? lay.cue : null,
          plankMsg: wrap.id === "plankWrap" ? lay.plankMsg : null,
          plankStatus: wrap.id === "plankWrap" ? lay.plankStatus : null,
          plankCue: wrap.id === "plankWrap" ? lay.plankCue : null
        };
        const pickerBits = { host: lay.host, quality: lay.quality, pick: lay.pick, hint: lay.hint };
        for (const [name, rect] of Object.entries(controls)) {
          for (const [bit, prect] of Object.entries(pickerBits)) {
            if (overlap(prect, rect, 1)) hits.push(name + " x " + bit);
          }
        }
        if (lay.go && lay.fsBtn && overlap(lay.go, lay.fsBtn, 1)) hits.push("go x fsBtn");
        if (lay.go && lay.exit && overlap(lay.go, lay.exit, 1)) hits.push("go x exit");
        if (lay.exit && lay.plankCue && overlap(lay.exit, lay.plankCue, 1)) hits.push("exit x plankCue");
        check("browser " + vp.name + " " + wrap.id + " fullscreen picker is visible and clear of controls",
          lay.wrapFs && lay.hostInWrap && lay.hostDisplay !== "none" && !!lay.quality && !!lay.host
          && lay.indText === "720p · Face cover active" && hits.length === 0,
          JSON.stringify({ hits, lay }));
      }

      await p.goto("http://127.0.0.1:" + port + "/#push", { waitUntil: "domcontentloaded" });
      await p.waitForTimeout(800);
      await p.evaluate(() => {
        const wrap = document.getElementById("camWrap");
        wrap.hidden = false; wrap.removeAttribute("hidden");
        wrap.classList.remove("cam-fs");
        if (window.ZabWorkoutLive && window.ZabWorkoutLive.paintDock) window.ZabWorkoutLive.paintDock("camWrap");
      });
      await p.waitForTimeout(400);
      const inline = await p.evaluate(() => {
        const box = (el) => {
          if (!el || el.hidden) return null;
          const s = getComputedStyle(el);
          if (s.display === "none" || s.visibility === "hidden") return null;
          const r = el.getBoundingClientRect();
          if (r.width < 1 || r.height < 1) return null;
          return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
        };
        return {
          go: box(document.querySelector('[data-wl="camWrap"] [data-wl-go]')),
          fsBtn: box(document.getElementById("camFsBtn")),
          end: box(document.getElementById("camEndBtn"))
        };
      });
      check("browser " + vp.name + " push inline Go live does not cover Full screen or End set",
        !!inline.go && !!inline.fsBtn && !overlap(inline.go, inline.fsBtn, 1) && !overlap(inline.go, inline.end, 1),
        JSON.stringify(inline));

      for (const inlineWrap of [
        { id: "plankWrap", hash: "#plank", end: "plankEndBtn" },
        { id: "sqWrap", hash: "#squats", end: "sqEndBtn" }
      ]) {
        await p.goto("http://127.0.0.1:" + port + "/" + inlineWrap.hash, { waitUntil: "domcontentloaded" });
        await p.waitForTimeout(800);
        await p.evaluate((cfg) => {
          const el = document.getElementById(cfg.id);
          if (el) { el.hidden = false; el.removeAttribute("hidden"); }
          if (typeof window.camFs === "function") { window.camFs(cfg.id, true); window.camFs(cfg.id, false); }
          if (el) el.classList.remove("cam-fs");
          if (cfg.id === "plankWrap") {
            const msg = document.getElementById("plankMsg");
            if (msg) msg.textContent = "Get into plank";
            const st = document.getElementById("plankStatus");
            if (st) st.textContent = "Clock starts on a proper plank.";
          }
          if (window.ZabWorkoutLive && window.ZabWorkoutLive.paintDock) window.ZabWorkoutLive.paintDock(cfg.id);
        }, inlineWrap);
        await p.waitForTimeout(500);
        const row = await p.evaluate((cfg) => {
          const box = (el) => {
            if (!el || el.hidden) return null;
            const s = getComputedStyle(el);
            if (s.display === "none" || s.visibility === "hidden") return null;
            const r = el.getBoundingClientRect();
            if (r.width < 1 || r.height < 1) return null;
            return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
          };
          const host = document.querySelector('[data-wl-cam-host="' + cfg.id + '"]');
          return {
            host: box(host),
            quality: box(host && host.querySelector("[data-wl-quality]")),
            pick: box(host && host.querySelector("[data-wl-cam-pick]")),
            hint: box(host && host.querySelector("[data-wl-cam-hint]")),
            end: box(document.getElementById(cfg.end)),
            go: box(document.querySelector('[data-wl="' + cfg.id + '"] [data-wl-go]')),
            plankMsg: box(document.getElementById("plankMsg")),
            plankStatus: box(document.getElementById("plankStatus")),
            fs: document.getElementById(cfg.id).classList.contains("cam-fs")
          };
        }, inlineWrap);
        const inlineHits = [];
        const pickerBits = { host: row.host, quality: row.quality, pick: row.pick, hint: row.hint };
        const texts = { end: row.end, go: row.go, plankMsg: inlineWrap.id === "plankWrap" ? row.plankMsg : null, plankStatus: inlineWrap.id === "plankWrap" ? row.plankStatus : null };
        for (const [name, rect] of Object.entries(texts)) {
          for (const [bit, prect] of Object.entries(pickerBits)) {
            if (overlap(prect, rect, 1)) inlineHits.push(name + " x " + bit);
          }
        }
        check("browser " + vp.name + " " + inlineWrap.id + " inline End set and Go live stay clear of the picker",
          !row.fs && !!row.host && !!row.hint && inlineHits.length === 0,
          JSON.stringify({ inlineHits, row }));
      }
      await c.close();
    }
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
