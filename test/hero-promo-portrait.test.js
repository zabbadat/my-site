// Upright-phone portrait promo: asset, source switching, 3:4 stage, readable type, no overflow.
const fs = require("fs"), path = require("path"), { spawnSync } = require("child_process");
const root = path.join(__dirname, "..");
const rd = (f) => fs.readFileSync(path.join(root, f), "utf8");
const idx = rd("index.html"), wall = rd("hive-live-wall.js");
const H = require("../hive-live-wall.js");
const R = []; const check = (n, ok, why) => { console.log((ok ? "PASS" : "FAIL") + "  " + n + (ok || !why ? "" : " :: " + why)); R.push(!!ok); };

const LOCKED_H1 = '<h1><span class="za-gold">Za</span>bbadat — health equity, gamified wellness, where real unaffiliated AI movement resides to go live &amp; grow your hive.</h1>';
const land = path.join(root, "promo", "zabbadat-hero-promo.mp4");
const port = path.join(root, "promo", "zabbadat-hero-promo-portrait.mp4");

function probe(fp) {
  const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height,pix_fmt", "-show_entries", "format=duration,size", "-of", "json", fp], { encoding: "utf8" });
  if (r.status !== 0) return null;
  try { return JSON.parse(r.stdout); } catch (e) { return null; }
}

check("owner-locked homepage h1 is verbatim", idx.includes(LOCKED_H1));
check("PR #10 top order stays logo, stage, Powered by, Za Honey, eyebrow, h1",
  idx.indexOf('class="home-art"') < idx.indexOf('class="home-line"')
  && idx.indexOf('class="home-line"') < idx.indexOf('id="zhHeroStage"')
  && idx.indexOf('id="zhHeroStage"') < idx.indexOf('<p class="zh-powered">')
  && /<\/div>\s*<p class="zh-powered"><span>Powered by:<\/span><\/p>\s*<a class="zh-hero-link" href="#za-honey"/.test(idx));
check("zero retired brand spelling in homepage and hive wall",
  !new RegExp("p" + "ona", "i").test(idx + wall) && /Zabbadat/.test(idx));
check("portrait and landscape promo files exist and stay web-sized",
  fs.existsSync(land) && fs.existsSync(port)
  && fs.statSync(land).size > 1000000 && fs.statSync(land).size < 6000000
  && fs.statSync(port).size > 1000000 && fs.statSync(port).size < 6000000);
check("generator script rebuilds both promo orientations",
  fs.existsSync(path.join(root, "tools", "make-hero-promo.mjs"))
  && /zabbadat-hero-promo-portrait\.mp4/.test(rd("tools/make-hero-promo.mjs"))
  && /1080/.test(rd("tools/make-hero-promo.mjs")) && /1440/.test(rd("tools/make-hero-promo.mjs")));

const landMeta = probe(land), portMeta = probe(port);
if (landMeta && portMeta) {
  const lv = (landMeta.streams || []).find((s) => s.codec_type === "video") || {};
  const la = (landMeta.streams || []).find((s) => s.codec_type === "audio") || {};
  const pv = (portMeta.streams || []).find((s) => s.codec_type === "video") || {};
  const pa = (portMeta.streams || []).find((s) => s.codec_type === "audio") || {};
  check("landscape promo is 1920x1080 H.264 yuv420p with AAC, ~54.5s",
    lv.codec_name === "h264" && lv.width === 1920 && lv.height === 1080 && lv.pix_fmt === "yuv420p"
    && la.codec_name === "aac" && Math.abs(+landMeta.format.duration - 54.53) < 0.2);
  check("portrait promo is 1080x1440 H.264 yuv420p with AAC, ~54.5s",
    pv.codec_name === "h264" && pv.width === 1080 && pv.height === 1440 && pv.pix_fmt === "yuv420p"
    && pa.codec_name === "aac" && Math.abs(+portMeta.format.duration - 54.53) < 0.2);
} else {
  check("ffprobe available for promo dimension checks", false, "ffprobe missing or failed");
}

check("responsive source helpers pick portrait only on upright phones",
  H.PROMO_VIDEO_SRC === "/promo/zabbadat-hero-promo.mp4"
  && H.PROMO_VIDEO_SRC_PORTRAIT === "/promo/zabbadat-hero-promo-portrait.mp4"
  && H.promoVideoSrc({ innerWidth: 375, innerHeight: 812, matchMedia: () => ({ matches: true }) }) === H.PROMO_VIDEO_SRC_PORTRAIT
  && H.promoVideoSrc({ innerWidth: 430, innerHeight: 932, matchMedia: () => ({ matches: true }) }) === H.PROMO_VIDEO_SRC_PORTRAIT
  && H.promoVideoSrc({ innerWidth: 844, innerHeight: 390, matchMedia: () => ({ matches: false }) }) === H.PROMO_VIDEO_SRC
  && H.promoVideoSrc({ innerWidth: 1280, innerHeight: 800, matchMedia: () => ({ matches: false }) }) === H.PROMO_VIDEO_SRC
  && /orientationchange/.test(wall) && /syncPromoOrientation/.test(wall));
check("portrait CSS uses a 3:4 stage and larger upright slide type, inline and fullscreen",
  /@media \(max-width:767px\) and \(orientation:portrait\)/.test(idx)
  && /\.zh-hero-screen\{aspect-ratio:3\/4\}/.test(idx)
  && /object-fit:contain/.test(idx)
  && /\.zh-hero-spot-kicker\{font-size:clamp\(1\.22rem,5\.4vw,1\.42rem\)/.test(idx)
  && /\.zh-hero-spot-cta\{font-size:1\.22rem/.test(idx)
  && /\.zh-hero-stage:fullscreen \.zh-hero-spot-title[\s\S]*clamp\(2\.45rem,11vw,3\.15rem\)/.test(idx));

async function browser() {
  let pw = null; for (const p of ["playwright", "/workspace/pwtools/node_modules/playwright"]) { try { pw = require(p); break; } catch (e) {} }
  const chrome = ["/usr/bin/google-chrome", "/usr/local/bin/google-chrome"].find((p) => fs.existsSync(p));
  if (!pw || !chrome) { console.log("SKIP  browser pass (playwright or chrome missing)"); return; }
  const http = require("http");
  const types = { ".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".css": "text/css", ".webp": "image/webp", ".ico": "image/x-icon", ".json": "application/json", ".mp4": "video/mp4" };
  const srv = http.createServer((q, r) => {
    let f = decodeURIComponent(q.url.split("?")[0]); if (f === "/") f = "/index.html";
    const fp = path.join(root, f);
    fs.readFile(fp, (e, d) => {
      if (e) { r.writeHead(404); r.end(); return; }
      r.writeHead(200, { "content-type": types[path.extname(fp)] || "application/octet-stream" });
      r.end(d);
    });
  }).listen(0);
  const portN = srv.address().port;
  const b = await pw.chromium.launch({ executablePath: chrome, args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"], headless: true });
  try {
    for (const vp of [
      { w: 375, h: 812, name: "375", portrait: true },
      { w: 390, h: 844, name: "390", portrait: true },
      { w: 430, h: 932, name: "430", portrait: true },
      { w: 1280, h: 800, name: "1280", portrait: false },
      { w: 1440, h: 900, name: "1440", portrait: false }
    ]) {
      const c = await b.newContext({ viewport: { width: vp.w, height: vp.h }, isMobile: vp.portrait, hasTouch: vp.portrait });
      const p = await c.newPage(); const errs = [];
      p.on("pageerror", (e) => errs.push(String(e)));
      await p.goto("http://127.0.0.1:" + portN + "/", { waitUntil: "domcontentloaded" });
      await p.waitForTimeout(1600);
      const home = await p.evaluate(() => {
        const stage = document.getElementById("zhHeroStage");
        const screen = stage.querySelector(".zh-hero-screen");
        const promo = stage.querySelector(".zh-hero-promo");
        const src = (promo.querySelector("source") && promo.querySelector("source").getAttribute("src")) || promo.currentSrc || "";
        const sr = screen.getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
          ratio: sr.height ? sr.width / sr.height : 0,
          src,
          muted: !!promo.muted,
          paused: !!promo.paused,
          videoW: promo.videoWidth,
          videoH: promo.videoHeight
        };
      });
      check("browser " + vp.name + ": 0px overflow, matching promo source and stage ratio",
        !home.overflow
        && (vp.portrait
          ? (/zabbadat-hero-promo-portrait\.mp4/.test(home.src) && home.ratio > 0.7 && home.ratio < 0.8)
          : (/zabbadat-hero-promo\.mp4/.test(home.src) && !/portrait/.test(home.src) && home.ratio > 1.6 && home.ratio < 1.9)),
        JSON.stringify(home));

      if (vp.portrait) {
        await p.setViewportSize({ width: vp.h, height: vp.w });
        await p.waitForTimeout(700);
        const landNow = await p.evaluate(() => {
          const promo = document.querySelector("#zhHeroStage .zh-hero-promo");
          const src = (promo.querySelector("source") && promo.querySelector("source").getAttribute("src")) || promo.currentSrc || "";
          return { src, muted: !!promo.muted, overflow: document.documentElement.scrollWidth > window.innerWidth + 1 };
        });
        check("browser " + vp.name + ": rotating to landscape switches back to the 16:9 clip and keeps mute",
          /zabbadat-hero-promo\.mp4/.test(landNow.src) && !/portrait/.test(landNow.src) && landNow.muted && !landNow.overflow,
          JSON.stringify(landNow));
        await p.setViewportSize({ width: vp.w, height: vp.h });
        await p.waitForTimeout(700);
        const portNow = await p.evaluate(() => {
          const promo = document.querySelector("#zhHeroStage .zh-hero-promo");
          const src = (promo.querySelector("source") && promo.querySelector("source").getAttribute("src")) || promo.currentSrc || "";
          return { src, muted: !!promo.muted };
        });
        check("browser " + vp.name + ": rotating back to portrait restores the upright clip and mute",
          /zabbadat-hero-promo-portrait\.mp4/.test(portNow.src) && portNow.muted,
          JSON.stringify(portNow));
      }
      check("browser " + vp.name + ": no page errors", errs.length === 0, errs.join(" | "));
      await c.close();
    }
  } finally { await b.close(); srv.close(); }
}

browser().then(() => { console.log("\n" + R.filter(Boolean).length + "/" + R.length + " passed"); process.exit(R.every(Boolean) ? 0 : 1); }, (e) => { console.log("FAIL  browser pass :: " + (e && e.stack || e)); process.exit(1); });
