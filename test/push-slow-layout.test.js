// Slow TUT camera layout: phase cues stay clear of the camera caption, End set, and Go live dock
// on narrow phones (360-430) and desktop, inline and full screen.
const fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const R = []; const check = (n, ok, why) => { console.log((ok ? "PASS" : "FAIL") + "  " + n + (ok || !why ? "" : " :: " + why)); R.push(!!ok); };

check("camera stage keeps End set, Full screen, video, and Go live on the preview",
  /<div id="camWrap"[\s\S]*<div id="camStage">[\s\S]*id="camFsBtn"[\s\S]*id="camEndBtn"[\s\S]*id="camVid"[\s\S]*data-wl="camWrap"[\s\S]*<\/div>\s*<div id="slowPaceGuide"/.test(html));
check("full-screen Slow TUT guide sits above measured camera-control clearance",
  /#camWrap\.cam-fs #slowPaceGuide\{[^}]*bottom:var\(--slow-pace-clearance/.test(html)
  && /function layoutSlowGuide\(/.test(html)
  && /--slow-pace-clearance/.test(html)
  && /consider\(\$\("camEndBtn"\)\)/.test(html)
  && /wrap\.querySelector\("\.wl-dock"\)/.test(html));
check("Slow TUT cues, science blurb, and unified ZA stay in place",
  /Rest and breathe at the top\./.test(html)
  && /id="slowTutScience">Time under tension is how long a muscle stays loaded\./.test(html)
  && !/Soviet|Russia|USSR/i.test(html)
  && !/Pona/i.test(html)
  && /Slow push-ups earn the same ZAB as the same workout at standard pace/.test(html));
check("push-up heading and pace buttons use the owner names Push-Up TUTS, OG Push-Ups, and SloTUT",
  /<h2 class="push-brand">Push-Up <span class="tuts-brand">TUTS<\/span><\/h2>/.test(html)
  && /id="modeSetsBtn" aria-pressed="false">OG Push-Ups<\/button>/.test(html)
  && /id="paceSlowBtn" aria-pressed="false">SloTUT<\/button>/.test(html)
  && !/id="paceStandardBtn"/.test(html) && !/>Standard pace</.test(html)
  && !/id="paceSlowBtn"[^>]*>Slow TUT</.test(html) && !/SloW|Slo TUT|SlowTUT/.test(html));
check("push-up controls stay complete inside a tighter card: mode, pace, and a SloTUT options drawer",
  /id="pushControls"/.test(html) && /id="slowPaceOptions"/.test(html) && /id="slowPaceSummary"/.test(html)
  && /id="modeLongBtn"/.test(html) && /id="paceSlowBtn"/.test(html) && /id="slowBeginnerBtn"/.test(html)
  && /id="slowStanceRaisedBtn"/.test(html) && /id="slowHalfway"/.test(html)
  && /#push \.mode-toggle \{[^}]*border-radius: 12px/.test(html));

function overlap(a, b, gap) {
  if (!a || !b) return false;
  const g = gap || 0;
  return !(a.right <= b.left + g || a.left >= b.right - g || a.bottom <= b.top + g || a.top >= b.bottom - g);
}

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
  const b = await pw.chromium.launch({ executablePath: chrome, args: ["--no-sandbox"], headless: true });
  const cues = [
    "Rest and breathe at the top.",
    "Inhale while lowering.",
    "Hold at the bottom.",
    "Exhale while pushing up.",
    "Hold halfway, elbows near 90 degrees.",
    "Camera lost you. Paused until you are back in view."
  ];
  try {
    for (const vp of [{ w: 360, h: 740, name: "360" }, { w: 390, h: 844, name: "390" }, { w: 430, h: 932, name: "430" }, { w: 1280, h: 800, name: "1280" }, { w: 844, h: 390, name: "844x390" }]) {
      for (const mode of ["fs", "inline"]) {
        const c = await b.newContext({ viewport: { width: vp.w, height: vp.h }, isMobile: vp.w < 700, hasTouch: vp.w < 700 });
        const p = await c.newPage();
        await p.goto("http://127.0.0.1:" + port + "/#push", { waitUntil: "domcontentloaded" });
        await p.waitForTimeout(1200);
        for (const cue of cues) {
          const paused = /Paused/.test(cue);
          await p.evaluate(({ mode, cue, paused }) => {
            const wrap = document.getElementById("camWrap");
            wrap.hidden = false; wrap.removeAttribute("hidden");
            if (typeof window.camFs === "function") window.camFs("camWrap", mode === "fs");
            else wrap.classList.toggle("cam-fs", mode === "fs");
            const guide = document.getElementById("slowPaceGuide");
            guide.hidden = false; guide.removeAttribute("hidden");
            document.getElementById("slowPaceCue").textContent = cue;
            document.getElementById("slowPaceNoteLine").textContent = paused ? "Paused. Untracked time is not counted. Stay out of view and the set ends." : "";
            if (window.ZabWorkoutLive && window.ZabWorkoutLive.paintDock) window.ZabWorkoutLive.paintDock("camWrap");
            if (typeof window.layoutSlowGuide === "function") window.layoutSlowGuide();
          }, { mode, cue, paused });
          await p.waitForTimeout(350);
          await p.evaluate(() => { if (typeof window.layoutSlowGuide === "function") window.layoutSlowGuide(); });
          const lay = await p.evaluate(() => {
            const box = (el) => {
              if (!el || el.hidden) return null;
              const s = getComputedStyle(el);
              if (s.display === "none" || s.visibility === "hidden") return null;
              const r = el.getBoundingClientRect();
              if (r.width < 1 || r.height < 1) return null;
              return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
            };
            return {
              cue: box(document.getElementById("slowPaceCue")),
              note: box(document.getElementById("slowPaceNoteLine")),
              guide: box(document.getElementById("slowPaceGuide")),
              bar: box(document.getElementById("slowPaceBar")),
              ind: box(document.querySelector('[data-wl-cam-host="camWrap"] [data-wl-cam-ind]')),
              dock: box(document.querySelector('[data-wl="camWrap"]')),
              camBar: box(document.querySelector('[data-wl-cam-host="camWrap"] [data-wl-cam]')),
              end: box(document.getElementById("camEndBtn")),
              fsBtn: box(document.getElementById("camFsBtn")),
              go: box(document.querySelector('[data-wl="camWrap"] [data-wl-go]')),
              hint: box(document.querySelector('[data-wl-cam-host="camWrap"] [data-wl-cam-hint]')),
              indText: (document.querySelector('[data-wl-cam-host="camWrap"] [data-wl-cam-ind]') || {}).textContent || ""
            };
          });
          const targets = { ind: lay.ind, dock: lay.dock, camBar: lay.camBar, end: lay.end, fsBtn: mode === "inline" ? lay.fsBtn : null, go: lay.go, hint: lay.hint };
          const hits = [];
          for (const [name, rect] of Object.entries(targets)) {
            if (overlap(lay.cue, rect, 1) || overlap(lay.guide, rect, 1) || overlap(lay.note, rect, 1) || overlap(lay.bar, rect, 1)) hits.push(name);
          }
          check("browser " + vp.name + " " + mode + " cue stays clear: " + cue,
            lay.indText === "720p · Face cover active" && hits.length === 0 && !!lay.cue && !!lay.bar && !!lay.ind && !!lay.camBar,
            JSON.stringify({ hits, cue: lay.cue, ind: lay.ind, dock: lay.dock, end: lay.end, camBar: lay.camBar }));
        }
        await c.close();
      }
    }
    for (const vp of [{ w: 390, h: 844, name: "390" }, { w: 1280, h: 800, name: "1280" }]) {
      const c = await b.newContext({ viewport: { width: vp.w, height: vp.h }, isMobile: vp.w < 700, hasTouch: vp.w < 700 });
      const p = await c.newPage();
      await p.goto("http://127.0.0.1:" + port + "/#push", { waitUntil: "domcontentloaded" });
      await p.waitForTimeout(1200);
      const card = await p.evaluate(() => {
        const push = document.getElementById("push");
        const vis = (el) => {
          if (!el || el.hidden) return false;
          const s = getComputedStyle(el);
          if (s.display === "none" || s.visibility === "hidden") return false;
          const r = el.getBoundingClientRect();
          return r.width > 1 && r.height > 1;
        };
        const buttons = [...push.querySelectorAll("button")].filter(vis);
        const pace = document.getElementById("pushPaceToggle");
        const panel = document.getElementById("slowPacePanel");
        const drawer = document.getElementById("slowPaceOptions");
        const og = document.getElementById("modeSetsBtn");
        const slotut = document.getElementById("paceSlowBtn");
        const challenge = document.getElementById("modeChallengeBtn");
        const ogBox = og && og.getBoundingClientRect();
        const slowBox = slotut && slotut.getBoundingClientRect();
        const chalBox = challenge && challenge.getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
          visibleButtons: buttons.map((b) => b.id || b.textContent.trim()),
          paceVisible: vis(pace) && vis(slotut),
          ogVisible: vis(og),
          challengeVisible: vis(challenge),
          slotutBelowOg: !!(ogBox && slowBox && slowBox.top >= ogBox.bottom - 1),
          slotutBesideChallenge: !!(chalBox && slowBox && Math.abs(slowBox.top - chalBox.top) < 8 && slowBox.left >= chalBox.right - 2),
          noStandardPace: ![...push.querySelectorAll("button")].some((b) => /Standard pace/.test(b.textContent || "")),
          panelHidden: !!(panel && panel.hidden),
          drawerClosed: !drawer || !drawer.open,
          start: vis(document.getElementById("pushStartBtn"))
        };
      });
      check("browser " + vp.name + " default push card stays compact: OG Push-Ups and SloTUT visible, SloTUT below OG Push-Ups beside the challenge, no Standard pace, no overflow",
        !card.overflow && card.paceVisible && card.ogVisible && card.challengeVisible && card.slotutBelowOg && card.slotutBesideChallenge && card.noStandardPace && card.panelHidden && card.start
        && !card.visibleButtons.includes("slowBeginnerBtn") && !card.visibleButtons.includes("slowStanceStdBtn") && !card.visibleButtons.includes("paceStandardBtn"),
        JSON.stringify(card));
      await p.evaluate(() => {
        const slow = document.getElementById("paceSlowBtn");
        if (slow) slow.click();
      });
      await p.waitForTimeout(200);
      const slowCard = await p.evaluate(() => {
        const vis = (el) => {
          if (!el || el.hidden) return false;
          const s = getComputedStyle(el);
          if (s.display === "none" || s.visibility === "hidden") return false;
          const r = el.getBoundingClientRect();
          return r.width > 1 && r.height > 1;
        };
        const drawer = document.getElementById("slowPaceOptions");
        return {
          panel: vis(document.getElementById("slowPacePanel")),
          summary: (document.getElementById("slowPaceSummary") || {}).textContent || "",
          science: vis(document.getElementById("slowTutScience")),
          levelHidden: !vis(document.getElementById("slowBeginnerBtn")),
          drawerClosed: !!(drawer && !drawer.open)
        };
      });
      check("browser " + vp.name + " Slow TUT keeps secondary level/stance in the closed options drawer",
        slowCard.panel && slowCard.drawerClosed && slowCard.levelHidden && slowCard.science && /Regular · 5 reps/.test(slowCard.summary),
        JSON.stringify(slowCard));
      await p.evaluate(() => { const d = document.getElementById("slowPaceOptions"); if (d) d.open = true; });
      await p.waitForTimeout(150);
      const opened = await p.evaluate(() => {
        const vis = (el) => {
          if (!el) return false;
          const s = getComputedStyle(el);
          if (s.display === "none" || s.visibility === "hidden") return false;
          const r = el.getBoundingClientRect();
          return r.width > 1 && r.height > 1;
        };
        return {
          beginner: vis(document.getElementById("slowBeginnerBtn")),
          regular: vis(document.getElementById("slowStandardBtn")),
          advanced: vis(document.getElementById("slowAdvancedBtn")),
          stance: vis(document.getElementById("slowStanceStdBtn")),
          raised: vis(document.getElementById("slowStanceRaisedBtn")),
          halfway: vis(document.getElementById("slowHalfway"))
        };
      });
      check("browser " + vp.name + " opening Slow TUT options reveals level, stance, and halfway hold",
        opened.beginner && opened.regular && opened.advanced && opened.stance && opened.raised && opened.halfway,
        JSON.stringify(opened));
      await c.close();
    }
  } finally {
    await b.close();
    srv.close();
  }
}

(async () => {
  await browser();
  const ok = R.filter(Boolean).length;
  console.log(`\n${ok}/${R.length} passed`);
  process.exit(ok === R.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
