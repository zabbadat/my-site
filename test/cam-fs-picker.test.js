// Fullscreen camera picker stays visible and clear of End set, Go live, Full screen, and breath cues.
const fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const R = []; const check = (n, ok, why) => { console.log((ok ? "PASS" : "FAIL") + "  " + n + (ok || !why ? "" : " :: " + why)); R.push(!!ok); };

function overlap(a, b, gap) {
  if (!a || !b) return false;
  const g = gap || 0;
  return !(a.right <= b.left + g || a.left >= b.right - g || a.bottom <= b.top + g || a.top >= b.bottom - g);
}
function contains(a, b) {
  return a && b && a.left <= b.left + 1 && a.top <= b.top + 1 && a.right >= b.right - 1 && a.bottom >= b.bottom - 1;
}
function related(nodes, a, b) {
  const na = nodes && nodes[a], nb = nodes && nodes[b];
  return !!(na && nb && (na === nb || na.contains(nb) || nb.contains(na)));
}
function pairHits(items, kin) {
  const hits = [];
  const names = Object.keys(items);
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      const a = items[names[i]], b = items[names[j]];
      if (!a || !b) continue;
      const key = names[i] + "|" + names[j], key2 = names[j] + "|" + names[i];
      if (kin && (kin[key] || kin[key2]) && (contains(a, b) || contains(b, a))) continue;
      if (overlap(a, b, 1) || contains(a, b) || contains(b, a)) hits.push(names[i] + " x " + names[j]);
    }
  }
  return hits;
}

check("fullscreen picker hosts stay inside breath, push, plank, and squat wraps",
  /id="coolingWrap"[\s\S]*data-wl-cam-host="coolingWrap"[\s\S]*<\/div>\s*<div class="cooling-ring-wrap"/.test(html)
  && /id="camWrap"[\s\S]*data-wl-cam-host="camWrap"/.test(html)
  && /id="plankWrap"[\s\S]*data-wl-cam-host="plankWrap"/.test(html)
  && /id="sqWrap"[\s\S]*data-wl-cam-host="sqWrap"/.test(html));
check("fullscreen CSS shows the picker bar instead of hiding it",
  /\.cam-fs > \.cam-fs-bottom/.test(html)
  && /function camFsStack\(/.test(html)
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
    { id: "coolingWrap", hash: "#cooling-box", end: "coolingCamStopBtn", vid: "coolingVid" },
    { id: "camWrap", hash: "#push", end: "camEndBtn", vid: "camVid" },
    { id: "plankWrap", hash: "#plank", end: "plankEndBtn", vid: "plankVid" },
    { id: "sqWrap", hash: "#squats", end: "sqEndBtn", vid: "sqVid" }
  ];
  const cameras = {
    1: [{ kind: "videoinput", deviceId: "front-1", label: "Front Camera" }],
    2: [
      { kind: "videoinput", deviceId: "front-1", label: "Front Camera" },
      { kind: "videoinput", deviceId: "osmo-1", label: "DJI Osmo Pocket" }
    ],
    3: [
      { kind: "videoinput", deviceId: "front-1", label: "Front Camera" },
      { kind: "videoinput", deviceId: "osmo-1", label: "DJI Osmo Pocket" },
      { kind: "videoinput", deviceId: "usb-1", label: "USB Webcam" }
    ]
  };
  const plankStates = [
    { name: "Ready", msg: "Ready", status: "Clock starts on a proper plank." },
    { name: "Get into plank", msg: "Get into plank", status: "Step back until you're head to heels." },
    { name: "Move a little closer", msg: "Move a little closer", status: "Step back until you're head to heels." },
    { name: "Hold still", msg: "Hold still…", status: "Clock starts on a proper plank." },
    { name: "Holding", msg: "Holding", status: "Clock starts on a proper plank." },
    { name: "Knees down", msg: "Knees down! Fix it", status: "Knees down" },
    { name: "running", msg: "Holding", status: "Clock started." }
  ];
  try {
    for (const camCount of [1, 2, 3]) {
    for (const vp of [{ w: 390, h: 844, name: "390" }, { w: 390, h: 664, name: "390x664" }, { w: 375, h: 667, name: "375x667" }, { w: 1280, h: 800, name: "1280" }, { w: 844, h: 390, name: "844x390" }, { w: 740, h: 360, name: "740x360" }]) {
      const c = await b.newContext({ viewport: { width: vp.w, height: vp.h }, isMobile: vp.w < 900, hasTouch: vp.w < 900 });
      await c.addInitScript((list) => {
        const devices = list.map((d) => ({ ...d, groupId: "g", toJSON() { return this; } }));
        const md = navigator.mediaDevices;
        if (md) md.enumerateDevices = async () => devices;
        let gate;
        Object.defineProperty(window, "SignInGate", {
          configurable: true,
          set(v) {
            const create = v.createSignInGate.bind(v);
            v.createSignInGate = (opts) => create(Object.assign({}, opts, { isSignedIn: () => true }));
            gate = v;
          },
          get() { return gate; }
        });
      }, cameras[camCount]);
      const p = await c.newPage();
      for (const wrap of wraps) {
        await p.goto("http://127.0.0.1:" + port + "/?cam=" + camCount + "-" + vp.name + "-" + wrap.id + wrap.hash, { waitUntil: "domcontentloaded" });
        await p.waitForTimeout(900);
        if (wrap.id === "coolingWrap") {
          await p.evaluate(() => {
            if (window.ZabCoolingHost) {
              window.ZabCoolingHost.user = () => ({ uid: "layout-test" });
              window.ZabCoolingHost.requireSignIn = () => true;
            }
          });
          await p.click("#coolingCamBtn");
          await p.waitForTimeout(800);
        }
        if (wrap.id === "plankWrap") {
          await p.click("#plankCamBtn");
          await p.waitForTimeout(900);
        } else if (wrap.id === "camWrap") {
          await p.click("#pushStartBtn");
          await p.waitForTimeout(900);
        } else if (wrap.id === "sqWrap") {
          await p.evaluate(() => {
            if (window.ZabSquatHost) {
              window.ZabSquatHost.user = () => ({ uid: "layout-test" });
              window.ZabSquatHost.requireSignIn = () => true;
            }
          });
          await p.click("#sqStartBtn");
          await p.waitForTimeout(900);
        }
        await p.evaluate((cfg) => {
          const el = document.getElementById(cfg.id);
          if (cfg.id === "plankWrap") {
            const msg = document.getElementById("plankMsg");
            if (msg) msg.textContent = "Get into plank";
            const st = document.getElementById("plankStatus");
            if (st) st.textContent = "Step back until you're head to heels.";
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
        await p.evaluate(async (cfg) => {
          const vid = document.getElementById(cfg.vid);
          if (!vid || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
          try {
            const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
            vid.srcObject = stream;
            await vid.play();
            if (window.ZabPfp && window.ZabPfp.prepare) window.ZabPfp.prepare(vid);
            if (window.ZabPfp && window.ZabPfp.frame) window.ZabPfp.frame(vid, []);
            if (cfg.id === "plankWrap" && window.ZabPfp && window.ZabPfp.plankFrame) window.ZabPfp.plankFrame(vid, [], "ready");
          } catch (e) {}
        }, wrap);
        await p.waitForTimeout(700);
        const lay = await p.evaluate((cfg) => {
          const box = (el) => {
            if (!el || el.hidden) return null;
            const s = getComputedStyle(el);
            if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) === 0) return null;
            const drawn = el.querySelector && el.querySelector("svg.arcade-crisp");
            const r = (drawn || el).getBoundingClientRect();
            if (r.width < 1 || r.height < 1) return null;
            return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
          };
          const host = document.querySelector('[data-wl-cam-host="' + cfg.id + '"]');
          const wrapEl = document.getElementById(cfg.id);
          const shield = wrapEl && wrapEl.querySelector("canvas.pfp-shield");
          let logo = null;
          if (shield && shield.width > 2 && shield.height > 2) {
            const sr = shield.getBoundingClientRect();
            const pix = shield.getContext("2d").getImageData(0, 0, shield.width, shield.height).data;
            let minX = shield.width, minY = shield.height, maxX = 0, maxY = 0, n = 0;
            for (let y = 0; y < shield.height; y += 2) for (let x = 0; x < shield.width; x += 2) {
              const i = (y * shield.width + x) * 4;
              if (pix[i] > 220 && pix[i + 1] > 220 && pix[i + 2] > 220) {
                n++; if (x < minX) minX = x; if (y < minY) minY = y; if (x > maxX) maxX = x; if (y > maxY) maxY = y;
              }
            }
            if (n > 20) {
              const sx = sr.width / shield.width, sy = sr.height / shield.height;
              logo = { left: sr.left + minX * sx, top: sr.top + minY * sy, right: sr.left + maxX * sx, bottom: sr.top + maxY * sy };
            }
          }
          const hud = wrapEl && wrapEl.querySelector(".arcade-strip:not([hidden])");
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
            exitClipped: (() => { const ex = wrapEl && wrapEl.querySelector(".cam-fs-exit"); if (!ex) return false; const r = ex.getBoundingClientRect(); return ex.scrollWidth > ex.clientWidth + 1 || r.right > window.innerWidth + 1 || r.left < -1 || r.bottom > window.innerHeight + 1; })(),
            cue: box(document.getElementById("coolingCamCue")),
            ring: box(document.getElementById("coolingCamRing")),
            plankMsg: box(document.getElementById("plankMsg")),
            plankStatus: box(document.getElementById("plankStatus")),
            plankCue: box(document.getElementById("plankSidePrompt")),
            hud: box(hud),
            timer: box(document.getElementById(cfg.id === "plankWrap" ? "plankHudClock" : cfg.id === "camWrap" ? "camHudClock" : cfg.id === "sqWrap" ? "sqHudTut" : "coolingCamClock")),
            logo,
            pickHidden: !!(host && host.querySelector("[data-wl-cam-pick]") && host.querySelector("[data-wl-cam-pick]").hidden),
            indText: (host && host.querySelector("[data-wl-cam-ind]") || {}).textContent || "",
            hostDisplay: host ? getComputedStyle(host).display : "",
            wrapFs: !!(wrapEl && wrapEl.classList.contains("cam-fs")),
            stacked: !!(wrapEl && wrapEl.querySelector(":scope > .cam-fs-bottom")),
            videoH: (() => { const v = document.getElementById(cfg.vid); return v ? v.getBoundingClientRect().height : 0; })(),
            hintBottom: (() => { const h = host && host.querySelector("[data-wl-cam-hint]"); return h ? h.getBoundingClientRect().bottom : 0; })(),
            viewH: window.innerHeight,
            endTop: (document.getElementById(cfg.end) || {}).getBoundingClientRect ? document.getElementById(cfg.end).getBoundingClientRect().top : 0,
            goTop: (document.querySelector('[data-wl="' + cfg.id + '"] [data-wl-go]') || { getBoundingClientRect: () => ({ top: 0 }) }).getBoundingClientRect().top,
            kin: (() => {
              const els = {
                go: document.querySelector('[data-wl="' + cfg.id + '"] [data-wl-go]'),
                end: document.getElementById(cfg.end),
                exit: wrapEl && wrapEl.querySelector(".cam-fs-exit"),
                cue: document.getElementById("coolingCamCue"),
                ring: document.getElementById("coolingCamRing"),
                plankMsg: document.getElementById("plankMsg"),
                plankStatus: document.getElementById("plankStatus"),
                plankCue: document.getElementById("plankSidePrompt"),
                hud, timer: document.getElementById(cfg.id === "plankWrap" ? "plankHudClock" : cfg.id === "camWrap" ? "camHudClock" : cfg.id === "sqWrap" ? "sqHudTut" : "coolingCamClock"),
                host, quality: host && host.querySelector("[data-wl-quality]"),
                pick: host && host.querySelector("[data-wl-cam-pick]"),
                ind: host && host.querySelector("[data-wl-cam-ind]"),
                hint: host && host.querySelector("[data-wl-cam-hint]")
              };
              const kin = {};
              const names = Object.keys(els);
              for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
                const a = els[names[i]], b = els[names[j]];
                if (a && b && (a === b || a.contains(b) || b.contains(a))) kin[names[i] + "|" + names[j]] = true;
              }
              return kin;
            })()
          };
        }, wrap);
        const hits = pairHits({
          go: lay.go, end: lay.end, fsBtn: wrap.id === "camWrap" ? null : lay.fsBtn, exit: lay.exit,
          cue: wrap.id === "coolingWrap" ? lay.cue : null,
          ring: wrap.id === "coolingWrap" ? lay.ring : null,
          plankMsg: wrap.id === "plankWrap" ? lay.plankMsg : null,
          plankStatus: wrap.id === "plankWrap" ? lay.plankStatus : null,
          plankCue: wrap.id === "plankWrap" ? lay.plankCue : null,
          hud: lay.hud, timer: lay.timer, logo: lay.logo,
          host: lay.host, quality: lay.quality, pick: lay.pick, ind: lay.ind, hint: lay.hint
        }, lay.kin);
        const pickOk = camCount === 1 ? lay.pickHidden || !lay.pick : !!lay.pick;
        const sideBySide = !lay.go || !lay.end || Math.abs(lay.endTop - lay.goTop) < 28;
        check("browser " + camCount + "cam " + vp.name + " " + wrap.id + " fullscreen picker is visible and clear of controls",
          lay.wrapFs && lay.stacked && lay.hostInWrap && lay.hostDisplay !== "none" && !!lay.quality && !!lay.host && pickOk && sideBySide
          && lay.videoH >= 160 && lay.hintBottom <= lay.viewH + 1 && lay.indText === "720p · Face cover active" && hits.length === 0 && !lay.exitClipped,
          JSON.stringify({ hits, lay }));
        const texts = await p.evaluate((cfg) => {
          const wrapEl = document.getElementById(cfg.id);
          const vis = (el) => {
            if (!el || el.hidden) return false;
            const s = getComputedStyle(el);
            if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) === 0) return false;
            const drawn = el.querySelector && el.querySelector("svg.arcade-crisp");
            const r = (drawn || el).getBoundingClientRect();
            return r.width > 1 && r.height > 1;
          };
          const nodes = [...wrapEl.querySelectorAll("p, button, span, select, label")].filter(vis);
          const shield = wrapEl.querySelector("canvas.pfp-shield");
          let logo = null;
          if (shield && shield.width > 2 && shield.height > 2 && Number(getComputedStyle(shield).opacity) !== 0) {
            const sr = shield.getBoundingClientRect();
            const pix = shield.getContext("2d").getImageData(0, 0, shield.width, shield.height).data;
            let minX = shield.width, minY = shield.height, maxX = 0, maxY = 0, n = 0;
            for (let y = 0; y < shield.height; y += 2) for (let x = 0; x < shield.width; x += 2) {
              const i = (y * shield.width + x) * 4;
              if (pix[i] > 220 && pix[i + 1] > 220 && pix[i + 2] > 220) {
                n++; if (x < minX) minX = x; if (y < minY) minY = y; if (x > maxX) maxX = x; if (y > maxY) maxY = y;
              }
            }
            if (n > 20) {
              const sx = sr.width / shield.width, sy = sr.height / shield.height;
              logo = { left: sr.left + minX * sx, top: sr.top + minY * sy, right: sr.left + maxX * sx, bottom: sr.top + maxY * sy };
            }
          }
          const items = {};
          const kin = {};
          nodes.forEach((el, i) => {
            const drawn = el.querySelector && el.querySelector("svg.arcade-crisp");
            const r = (drawn || el).getBoundingClientRect();
            items["t" + i] = { left: r.left, top: r.top, right: r.right, bottom: r.bottom, el };
          });
          const names = Object.keys(items);
          for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
            const a = items[names[i]].el, b = items[names[j]].el;
            if (a.contains(b) || b.contains(a)) kin[names[i] + "|" + names[j]] = true;
          }
          const rects = {};
          names.forEach((n) => { const r = items[n]; rects[n] = { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; });
          if (logo) rects.logo = logo;
          return { rects, kin, labels: nodes.map((el) => (el.id || el.className || el.tagName) + ":" + String(el.textContent || "").trim().slice(0, 40)) };
        }, wrap);
        const textHits = pairHits(texts.rects, texts.kin);
        check("browser " + camCount + "cam " + vp.name + " " + wrap.id + " fullscreen visible text and pills do not overlap",
          textHits.length === 0, JSON.stringify({ textHits, labels: texts.labels }));
        await p.waitForTimeout(3500);
        const exitPaint = await p.evaluate((cfg) => {
          const wrapEl = document.getElementById(cfg.id);
          const exit = wrapEl.querySelector(".cam-fs-exit")
            || (cfg.id === "camWrap" ? document.getElementById("camFsBtn") : null)
            || (cfg.id === "coolingWrap" ? document.getElementById("coolingCamStopBtn") : null);
          if (!exit || exit.hidden || getComputedStyle(exit).display === "none") return { skipped: true };
          const r = exit.getBoundingClientRect();
          const inset = Math.min(8, r.width / 4, r.height / 4);
          const pts = [
            [r.left + r.width / 2, r.top + r.height / 2],
            [r.left + inset, r.top + inset],
            [r.right - inset, r.top + inset],
            [r.left + inset, r.bottom - inset],
            [r.right - inset, r.bottom - inset]
          ];
          const tops = pts.map(([x, y]) => {
            const hit = document.elementFromPoint(x, y);
            return hit === exit || (hit && exit.contains(hit));
          });
          const range = document.createRange();
          range.selectNodeContents(exit);
          const t = range.getBoundingClientRect();
          const strip = document.getElementById("sessionStrip");
          const stripBox = strip && getComputedStyle(strip).display !== "none" && !strip.hidden ? strip.getBoundingClientRect() : null;
          const stripOver = !!(stripBox && !(stripBox.right <= r.left || stripBox.left >= r.right || stripBox.bottom <= r.top || stripBox.top >= r.bottom));
          return {
            skipped: false,
            tops,
            textFits: t.left >= r.left - 0.5 && t.right <= r.right + 0.5 && t.top >= r.top - 0.5 && t.bottom <= r.bottom + 0.5,
            inView: r.left >= -1 && r.top >= -1 && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1,
            overflowClip: exit.scrollWidth > exit.clientWidth + 1 || exit.scrollHeight > exit.clientHeight + 1,
            stripOver
          };
        }, wrap);
        check("browser " + camCount + "cam " + vp.name + " " + wrap.id + " fullscreen Exit stays painted and unclipped",
          exitPaint.skipped || (exitPaint.tops.every(Boolean) && exitPaint.textFits && exitPaint.inView && !exitPaint.overflowClip && !exitPaint.stripOver),
          JSON.stringify(exitPaint));
        if (wrap.id === "plankWrap" || wrap.id === "sqWrap" || wrap.id === "camWrap") {
          const hudHits = await p.evaluate((cfg) => {
            const wrapEl = document.getElementById(cfg.id);
            const vis = (el) => {
              if (!el || el.hidden) return false;
              const s = getComputedStyle(el);
              if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) === 0) return false;
              const drawn = el.querySelector && el.querySelector("svg.arcade-crisp");
              const r = (drawn || el).getBoundingClientRect();
              return r.width > 1 && r.height > 1;
            };
            const textBox = (el) => {
              const drawn = el.querySelector && el.querySelector("svg.arcade-crisp");
              const r = (drawn || el).getBoundingClientRect();
              return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
            };
            const nodes = [...wrapEl.querySelectorAll("p, button, span, select, label")].filter(vis);
            const hud = cfg.id === "plankWrap" ? document.getElementById("plankHud")
              : cfg.id === "sqWrap" ? document.getElementById("sqHud")
              : document.getElementById("camHud");
            const focus = cfg.id === "plankWrap"
              ? [document.getElementById("plankHudClock")].filter(vis)
              : [...(hud ? hud.querySelectorAll("span, .arcade-num, .arcade-lbl") : [])].filter(vis);
            const hits = [];
            focus.forEach((a) => {
              const ar = textBox(a);
              nodes.forEach((b) => {
                if (a === b || a.contains(b) || b.contains(a)) return;
                const br = textBox(b);
                if (!(ar.right <= br.left + 1 || ar.left >= br.right - 1 || ar.bottom <= br.top + 1 || ar.top >= br.bottom - 1)) {
                  hits.push((a.id || a.textContent.trim().slice(0, 16)) + " x " + (b.id || b.textContent.trim().slice(0, 16)));
                }
              });
            });
            return hits;
          }, wrap);
          check("browser " + camCount + "cam " + vp.name + " " + wrap.id + " fullscreen HUD text does not intersect other text",
            hudHits.length === 0, JSON.stringify(hudHits));
        }
      }

      for (const state of plankStates) {
        await p.goto("http://127.0.0.1:" + port + "/?st=" + camCount + "-" + vp.name + "-" + state.name + "#plank", { waitUntil: "domcontentloaded" });
        await p.waitForTimeout(500);
        await p.click("#plankCamBtn");
        await p.waitForTimeout(700);
        await p.evaluate((st) => {
          const cue = document.getElementById("plankSidePrompt");
          cue.hidden = false; cue.removeAttribute("hidden");
          cue.textContent = "Turn your phone to the side for optimal framing.";
          if (window.ZabWorkoutLive && window.ZabWorkoutLive.paintDock) window.ZabWorkoutLive.paintDock("plankWrap");
        }, state);
        await p.waitForTimeout(200);
        const stLay = await p.evaluate((st) => {
          document.getElementById("plankMsg").textContent = st.msg;
          document.getElementById("plankStatus").textContent = st.status;
          const box = (el) => {
            if (!el || el.hidden) return null;
            const s = getComputedStyle(el);
            if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) === 0) return null;
            const drawn = el.querySelector && el.querySelector("svg.arcade-crisp");
            const r = (drawn || el).getBoundingClientRect();
            if (r.width < 1 || r.height < 1) return null;
            return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
          };
          const host = document.querySelector('[data-wl-cam-host="plankWrap"]');
          const shield = document.querySelector("#plankWrap canvas.pfp-shield");
          let logo = null;
          if (shield && shield.width > 2 && shield.height > 2) {
            const sr = shield.getBoundingClientRect();
            const pix = shield.getContext("2d").getImageData(0, 0, shield.width, shield.height).data;
            let minX = shield.width, minY = shield.height, maxX = 0, maxY = 0, n = 0;
            for (let y = 0; y < shield.height; y += 2) for (let x = 0; x < shield.width; x += 2) {
              const i = (y * shield.width + x) * 4;
              if (pix[i] > 220 && pix[i + 1] > 220 && pix[i + 2] > 220) {
                n++; if (x < minX) minX = x; if (y < minY) minY = y; if (x > maxX) maxX = x; if (y > maxY) maxY = y;
              }
            }
            if (n > 20) {
              const sx = sr.width / shield.width, sy = sr.height / shield.height;
              logo = { left: sr.left + minX * sx, top: sr.top + minY * sy, right: sr.left + maxX * sx, bottom: sr.top + maxY * sy };
            }
          }
          return {
            msg: box(document.getElementById("plankMsg")),
            status: box(document.getElementById("plankStatus")),
            cue: box(document.getElementById("plankSidePrompt")),
            end: box(document.getElementById("plankEndBtn")),
            go: box(document.querySelector('[data-wl="plankWrap"] [data-wl-go]')),
            exit: box(document.querySelector("#plankWrap .cam-fs-exit")),
            hud: box(document.getElementById("plankHud")),
            timer: box(document.getElementById("plankHudClock")),
            logo,
            host: box(host),
            quality: box(host && host.querySelector("[data-wl-quality]")),
            pick: box(host && host.querySelector("[data-wl-cam-pick]")),
            hint: box(host && host.querySelector("[data-wl-cam-hint]")),
            msgText: document.getElementById("plankMsg").textContent,
            statusText: document.getElementById("plankStatus").textContent,
            kin: (() => {
              const els = {
                msg: document.getElementById("plankMsg"), status: document.getElementById("plankStatus"),
                cue: document.getElementById("plankSidePrompt"), end: document.getElementById("plankEndBtn"),
                go: document.querySelector('[data-wl="plankWrap"] [data-wl-go]'),
                exit: document.querySelector("#plankWrap .cam-fs-exit"),
                hud: document.getElementById("plankHud"), timer: document.getElementById("plankHudClock"),
                host, quality: host && host.querySelector("[data-wl-quality]"),
                pick: host && host.querySelector("[data-wl-cam-pick]"), hint: host && host.querySelector("[data-wl-cam-hint]")
              };
              const kin = {};
              const names = Object.keys(els);
              for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
                const a = els[names[i]], b = els[names[j]];
                if (a && b && (a.contains(b) || b.contains(a))) kin[names[i] + "|" + names[j]] = true;
              }
              return kin;
            })()
          };
        }, state);
        const stateHits = pairHits({
          msg: stLay.msg, status: stLay.status, cue: stLay.cue, end: stLay.end, go: stLay.go,
          exit: stLay.exit, hud: stLay.hud, timer: stLay.timer, logo: stLay.logo,
          host: stLay.host, quality: stLay.quality, pick: stLay.pick, hint: stLay.hint
        }, stLay.kin);
        check("browser " + camCount + "cam " + vp.name + " plank " + state.name + " messages stay clear of controls",
          stLay.msgText === state.msg && stLay.statusText === state.status && stateHits.length === 0,
          JSON.stringify({ stateHits, stLay }));
      }

      await p.goto("http://127.0.0.1:" + port + "/?pushin=" + camCount + "-" + vp.name + "#push", { waitUntil: "domcontentloaded" });
      await p.waitForTimeout(800);
      await p.click("#pushStartBtn");
      await p.waitForTimeout(900);
      await p.evaluate(() => { const b = document.getElementById("camFsBtn"); if (b) b.click(); });
      await p.waitForTimeout(400);
      const inline = await p.evaluate(() => {
        const box = (el) => {
          if (!el || el.hidden) return null;
          const s = getComputedStyle(el);
          if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) === 0) return null;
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
      check("browser " + camCount + "cam " + vp.name + " push inline Go live does not cover Full screen or End set",
        !!inline.go && !!inline.fsBtn && !overlap(inline.go, inline.fsBtn, 1) && !overlap(inline.go, inline.end, 1),
        JSON.stringify(inline));

      for (const inlineWrap of [
        { id: "camWrap", hash: "#push", end: "camEndBtn" },
        { id: "plankWrap", hash: "#plank", end: "plankEndBtn" },
        { id: "sqWrap", hash: "#squats", end: "sqEndBtn" },
        { id: "coolingWrap", hash: "#cooling-box", end: "coolingCamStopBtn" }
      ]) {
        await p.goto("http://127.0.0.1:" + port + "/?in=" + camCount + "-" + vp.name + "-" + inlineWrap.id + inlineWrap.hash, { waitUntil: "domcontentloaded" });
        await p.waitForTimeout(800);
        if (inlineWrap.id === "coolingWrap") {
          await p.evaluate(() => {
            if (window.ZabCoolingHost) {
              window.ZabCoolingHost.user = () => ({ uid: "layout-test" });
              window.ZabCoolingHost.requireSignIn = () => true;
            }
          });
          await p.click("#coolingCamBtn");
          await p.waitForTimeout(800);
          await p.click("#coolingCamStopBtn");
          await p.waitForTimeout(400);
        } else if (inlineWrap.id === "camWrap") {
          await p.click("#pushStartBtn");
          await p.waitForTimeout(900);
          await p.evaluate(() => { const b = document.getElementById("camFsBtn"); if (b) b.click(); });
          await p.waitForTimeout(400);
        } else if (inlineWrap.id === "plankWrap") {
          await p.click("#plankCamBtn");
          await p.waitForTimeout(900);
          await p.click("#plankWrap .cam-fs-exit");
          await p.waitForTimeout(400);
        } else if (inlineWrap.id === "sqWrap") {
          await p.evaluate(() => {
            if (window.ZabSquatHost) {
              window.ZabSquatHost.user = () => ({ uid: "layout-test" });
              window.ZabSquatHost.requireSignIn = () => true;
            }
          });
          await p.click("#sqStartBtn");
          await p.waitForTimeout(900);
          await p.click("#sqWrap .cam-fs-exit");
          await p.waitForTimeout(400);
        }
        await p.evaluate((cfg) => {
          if (cfg.id === "plankWrap") {
            const msg = document.getElementById("plankMsg");
            if (msg) msg.textContent = "Get into plank";
            const st = document.getElementById("plankStatus");
            if (st) st.textContent = "Step back until you're head to heels.";
          }
          if (window.ZabWorkoutLive && window.ZabWorkoutLive.paintDock) window.ZabWorkoutLive.paintDock(cfg.id);
        }, inlineWrap);
        await p.waitForTimeout(300);
        const row = await p.evaluate((cfg) => {
          const box = (el) => {
            if (!el || el.hidden) return null;
            const s = getComputedStyle(el);
            if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) === 0) return null;
            const drawn = el.querySelector && el.querySelector("svg.arcade-crisp");
            const r = (drawn || el).getBoundingClientRect();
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
            fsBtn: box(document.getElementById("camFsBtn")),
            plankMsg: box(document.getElementById("plankMsg")),
            plankStatus: box(document.getElementById("plankStatus")),
            plankCue: box(document.getElementById("plankSidePrompt")),
            coolCue: box(document.getElementById("coolingCamCue")),
            fs: document.getElementById(cfg.id).classList.contains("cam-fs"),
            kin: (() => {
              const els = {
                host, quality: host && host.querySelector("[data-wl-quality]"),
                pick: host && host.querySelector("[data-wl-cam-pick]"), hint: host && host.querySelector("[data-wl-cam-hint]"),
                end: document.getElementById(cfg.end), go: document.querySelector('[data-wl="' + cfg.id + '"] [data-wl-go]'),
                fsBtn: document.getElementById("camFsBtn"),
                plankMsg: document.getElementById("plankMsg"), plankStatus: document.getElementById("plankStatus"),
                plankCue: document.getElementById("plankSidePrompt"), coolCue: document.getElementById("coolingCamCue")
              };
              const kin = {};
              const names = Object.keys(els);
              for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
                const a = els[names[i]], b = els[names[j]];
                if (a && b && (a.contains(b) || b.contains(a))) kin[names[i] + "|" + names[j]] = true;
              }
              return kin;
            })()
          };
        }, inlineWrap);
        const inlineHits = pairHits({
          host: row.host, quality: row.quality, pick: row.pick, hint: row.hint,
          end: row.end, go: row.go,
          fsBtn: inlineWrap.id === "camWrap" ? row.fsBtn : null,
          plankMsg: inlineWrap.id === "plankWrap" ? row.plankMsg : null,
          plankStatus: inlineWrap.id === "plankWrap" ? row.plankStatus : null,
          plankCue: inlineWrap.id === "plankWrap" ? row.plankCue : null,
          coolCue: inlineWrap.id === "coolingWrap" ? row.coolCue : null
        }, row.kin);
        const inlineReady = inlineWrap.id === "coolingWrap" ? !row.fs : (!row.fs && !!row.host && !!row.hint);
        check("browser " + camCount + "cam " + vp.name + " " + inlineWrap.id + " inline visible controls and messages do not overlap",
          inlineReady && inlineHits.length === 0,
          JSON.stringify({ inlineHits, row }));
      }
      await c.close();
    }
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
