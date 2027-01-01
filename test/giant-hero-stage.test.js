// Giant homepage hero media screen: layout, live/promo reel switching, video+slide fallback, and locked hero invariants.
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
const rd = (f) => fs.readFileSync(path.join(root, f), "utf8");
const idx = rd("index.html"), wall = rd("hive-live-wall.js");
const H = require("../hive-live-wall.js");
const R = []; const check = (n, ok, why) => { console.log((ok ? "PASS" : "FAIL") + "  " + n + (ok || !why ? "" : " :: " + why)); R.push(!!ok); };

const LOCKED_H1 = '<h1><span class="za-gold">Za</span>bbadat — health equity, gamified wellness, where real unaffiliated AI movement resides to go live &amp; grow your hive.</h1>';
const heroBlock = (idx.match(/<div class="zh-hero">[\s\S]*?<\/div>\s*<div class="zh-title"/) || [""])[0];
const promoPath = path.join(root, "promo", "zabbadat-hero-promo.mp4");
const promoPortraitPath = path.join(root, "promo", "zabbadat-hero-promo-portrait.mp4");

check("owner-locked homepage h1 is verbatim", idx.includes(LOCKED_H1));
check("hero eyebrow stays Movement · Brand · Breath · 10,000 steps",
  /<div class="eyebrow">Movement · <span class="zh-brand-word">Brand<\/span> · Breath · 10,000 steps<\/div>/.test(idx));
check("zero retired brand spelling in homepage, hive wall, and this test's user-facing copy",
  !new RegExp("p" + "ona", "i").test(idx + wall) && /Zabbadat/.test(idx));
check("top .zh-hero leads with the giant #zhHeroStage, then Powered by: and a small Za Honey tile",
  /<div class="zh-hero">\s*<div class="zh-hero-stage" id="zhHeroStage"/.test(idx)
  && heroBlock.indexOf('id="zhHeroStage"') >= 0
  && /<\/div>\s*<p class="zh-powered"><span>Powered by:<\/span><\/p>\s*<a class="zh-hero-link" href="#za-honey"/.test(heroBlock)
  && idx.indexOf('class="home-art"') < idx.indexOf('class="home-line"')
  && idx.indexOf('class="home-line"') < idx.indexOf('id="zhHeroStage"')
  && idx.indexOf('id="zhHeroStage"') < idx.indexOf('<p class="zh-powered">')
  && !/<p class="zh-powered"><span>Powered by:<\/span><\/p>\s*<div class="zh-hero">/.test(idx)
  && /\.zh-hero-link\{[^}]*width:110px/.test(idx));
check("Za Honey section and later logos stay on the page",
  /<section id="za-honey"/.test(idx) && /za-honey-logo\.png/.test(idx) && /za-honey-tile\.png/.test(idx)
  && /za-honey-logo-lg\.png/.test(idx));
check("giant stage CSS is a widescreen centerpiece, not a 280px side box",
  /\.zh-hero-stage\{[^}]*width:min\(1360px,98vw\)/.test(idx)
  && /\.zh-hero-screen\{[^}]*aspect-ratio:16\/9/.test(idx)
  && /@media \(max-width:700px\)\{[\s\S]*?\.zh-hero-stage\{width:min\(100%,98\.5vw\)/.test(idx)
  && !/\.zh-hero-stage\{[^}]*width:min\(280px,34vw\)/.test(idx)
  && !/\.zh-hero-stage\{flex:0 0 auto;width:min\(320px,88vw\)\}/.test(idx));
check("broadcast bars, LIVE FROM THE HIVE, PROMO REEL, dots, pause/next, unmute, fullscreen, Go live, Schedule slot are in the hero markup",
  /LIVE FROM THE HIVE/.test(idx) && /ZABBADAT · LIVE HIVE STAGE/.test(idx) && /PROMO REEL/.test(idx)
  && /class="zh-hero-dots"/.test(idx) && /class="zh-hero-pause"/.test(idx) && /class="zh-hero-next"/.test(idx)
  && /class="zh-hero-mute"/.test(idx) && /class="zh-hero-full"/.test(idx)
  && /class="zh-hero-go">Go live</.test(idx) && /class="zh-hero-slot">Schedule slot</.test(idx)
  && /min-height:44px;min-width:44px/.test(idx));
check("promo video tag points at the real Zabbadat clip with muted autoplay and no forced loop attribute",
  /<video class="zh-hero-promo"[^>]*playsinline[^>]*muted[^>]*autoplay/.test(idx)
  && /<source src="\/promo\/zabbadat-hero-promo\.mp4" type="video\/mp4">/.test(idx)
  && !/<video class="zh-hero-promo"[^>]*\sloop[\s>]/.test(idx)
  && fs.existsSync(promoPath) && fs.statSync(promoPath).size > 1000000
  && fs.existsSync(promoPortraitPath) && fs.statSync(promoPortraitPath).size > 1000000);
check("upright portrait phones get a 3:4 hero screen and the portrait promo clip",
  /@media \(max-width:767px\) and \(orientation:portrait\)\{[\s\S]*?\.zh-hero-screen\{aspect-ratio:3\/4\}/.test(idx)
  && /zabbadat-hero-promo-portrait\.mp4/.test(wall)
  && /wantsPortraitPromo/.test(wall) && /promoVideoSrc/.test(wall)
  && H.PROMO_VIDEO_SRC_PORTRAIT === "/promo/zabbadat-hero-promo-portrait.mp4"
  && H.wantsPortraitPromo({ innerWidth: 390, innerHeight: 844, matchMedia: () => ({ matches: true }) }) === true
  && H.wantsPortraitPromo({ innerWidth: 1440, innerHeight: 900, matchMedia: () => ({ matches: false }) }) === false
  && H.promoVideoSrc({ innerWidth: 390, innerHeight: 844, matchMedia: () => ({ matches: true }) }) === H.PROMO_VIDEO_SRC_PORTRAIT
  && H.promoVideoSrc({ innerWidth: 1280, innerHeight: 800, matchMedia: () => ({ matches: false }) }) === H.PROMO_VIDEO_SRC);
check("five advertising slides carry the owner captions and Za Honey art",
  H.PROMO_PLAYLIST.length === 5
  && H.PROMO_PLAYLIST[0].title === "Live from the Hive"
  && H.PROMO_PLAYLIST[0].line === "Brand up, face down. Go live, get seen without being seen, and grow your hive."
  && H.PROMO_PLAYLIST[1].title === "Move. Breathe. Walk 10,000 Steps."
  && H.PROMO_PLAYLIST[1].line === "Health equity you can train, wellness you can score. Earn ZAB and rank up."
  && H.PROMO_PLAYLIST[2].title === "Za Honey"
  && H.PROMO_PLAYLIST[2].line === "All natural, local. Gold Za periodic tile with the ZD mark."
  && H.PROMO_PLAYLIST[2].pic === "/za-honey-tile.png" && H.PROMO_PLAYLIST[2].logo === "/za-honey-logo.png"
  && H.PROMO_PLAYLIST[3].title === "Prove Any Action"
  && H.PROMO_PLAYLIST[3].line === "Face-covered camera proof clips & live relays. Track and promote your movement."
  && H.PROMO_PLAYLIST[3].href === "/prove"
  && H.PROMO_PLAYLIST[4].title === "Schedule a 10-Minute Live Slot"
  && H.PROMO_PLAYLIST[4].line === "Claim your live window on the homepage stage and build your brand.");
check("reel helpers: live vs promo, video then slides then back, missing video falls back to slides",
  H.heroMode(0) === "promo" && H.heroMode(1) === "live"
  && H.PROMO_VIDEO_SRC === "/promo/zabbadat-hero-promo.mp4"
  && H.promoReel(true)[0].type === "mp4" && H.promoReel(true)[0].src === H.PROMO_VIDEO_SRC
  && H.promoReel(false).every((x) => x.type === "spot") && H.promoReel(false).length === 5
  && H.nextReelState({ phase: "video" }, true, 5).phase === "slides"
  && H.nextReelState({ phase: "slides", idx: 0 }, true, 5).idx === 1
  && H.nextReelState({ phase: "slides", idx: 4 }, true, 5).phase === "video"
  && H.nextReelState({ phase: "slides", idx: 4 }, false, 5).phase === "slides"
  && H.nextReelState({ phase: "slides", idx: 4 }, false, 5).idx === 0);
check("hive-live-wall still paints the giant hero and shares the WebRTC feed with #hiveLiveTop / #hiveLiveWall",
  /function paintHero\(/.test(wall) && /zhHeroStage/.test(wall) && /zh-hero-feed/.test(wall)
  && /hiveLiveTop: true, hiveLiveWall: true, zhHeroStage: true/.test(wall)
  && /failPromoVideo/.test(wall) && /PROMO_VIDEO_SRC/.test(wall)
  && /id="hiveLiveTop"/.test(idx) && /id="hiveLiveWall"/.test(idx) && /id="hiveSlots"/.test(idx));
check("Check A camera pose and Check B Google sign-in files are still present",
  fs.existsSync(path.join(root, "prove-stream.js")) && fs.existsSync(path.join(root, "netlify/edge-functions/google-credential.js"))
  && /id="signInBtn"/.test(idx));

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
  const port = srv.address().port;
  const b = await pw.chromium.launch({ executablePath: chrome, args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"], headless: true });
  try {
    for (const vp of [
      { w: 1440, h: 900, name: "1440" },
      { w: 1280, h: 800, name: "1280" },
      { w: 390, h: 844, name: "390" },
      { w: 375, h: 812, name: "375" },
      { w: 430, h: 932, name: "430" },
      { w: 1920, h: 1080, name: "1920" }
    ]) {
      const c = await b.newContext({ viewport: { width: vp.w, height: vp.h } });
      const p = await c.newPage(); const errs = [];
      p.on("pageerror", (e) => errs.push(String(e)));
      await p.goto("http://127.0.0.1:" + port + "/", { waitUntil: "domcontentloaded" });
      await p.waitForTimeout(1800);
      const home = await p.evaluate(() => {
        const stage = document.getElementById("zhHeroStage");
        const hero = document.querySelector(".zh-hero");
        const screen = stage && stage.querySelector(".zh-hero-screen");
        const promo = stage && stage.querySelector(".zh-hero-promo");
        const sr = stage && stage.getBoundingClientRect();
        const scr = screen && screen.getBoundingClientRect();
        const eyebrow = document.querySelector(".zh-title .eyebrow");
        const er = eyebrow && eyebrow.getBoundingClientRect();
        const h1 = document.querySelector("#zhTitle h1");
        return {
          overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
          stageW: sr && sr.width,
          stageH: sr && sr.height,
          screenRatio: scr && scr.height ? scr.width / scr.height : 0,
          centered: !!(sr && Math.abs((sr.left + sr.right) / 2 - window.innerWidth / 2) < 24),
          smallTile: (() => { const a = hero && hero.querySelector(".zh-hero-link"); const p = hero && hero.querySelector(".zh-powered"); if (!a || !p || !stage) return false; const ar = a.getBoundingClientRect(); const pr = p.getBoundingClientRect(); return ar.width >= 100 && ar.width <= 120 && pr.top >= sr.bottom - 2 && ar.top >= pr.bottom - 2 && /Powered by:/.test(p.textContent); })(),
          noPoweredAbove: !document.querySelector(".zh-powered + .zh-hero") && !(document.querySelector(".zh-hero") && document.querySelector(".zh-hero").previousElementSibling && /Powered by:/.test(document.querySelector(".zh-hero").previousElementSibling.textContent || "")),
          mode: stage && stage.getAttribute("data-mode"),
          reel: stage && stage.getAttribute("data-reel"),
          promoVisible: !!(promo && !promo.hidden),
          promoSrc: promo && ((promo.querySelector("source") && promo.querySelector("source").getAttribute("src")) || promo.getAttribute("src") || promo.currentSrc),
          mute: !!(stage && stage.querySelector(".zh-hero-mute") && !stage.querySelector(".zh-hero-mute").hidden),
          full: !!(stage && stage.querySelector(".zh-hero-full") && !stage.querySelector(".zh-hero-full").hidden),
          dots: stage ? stage.querySelectorAll(".zh-hero-dots button").length : 0,
          pause: !!(stage && stage.querySelector(".zh-hero-pause")),
          next: !!(stage && stage.querySelector(".zh-hero-next")),
          brand: stage && stage.querySelector(".zh-hero-brandbar") && stage.querySelector(".zh-hero-brandbar").textContent,
          reelLbl: stage && stage.querySelector(".zh-hero-reel-lbl") && stage.querySelector(".zh-hero-reel-lbl").textContent,
          eyebrow: eyebrow && eyebrow.textContent.replace(/\s+/g, " ").trim(),
          eyebrowFits: !!(er && er.left >= 4 && er.right <= window.innerWidth - 4 && eyebrow.scrollWidth <= eyebrow.clientWidth + 2 && getComputedStyle(eyebrow).whiteSpace === "nowrap" && er.height < parseFloat(getComputedStyle(eyebrow).fontSize) * 1.7),
          eyebrowSize: eyebrow && parseFloat(getComputedStyle(eyebrow).fontSize),
          h1: h1 && h1.innerHTML,
          honeySection: !!document.getElementById("za-honey")
        };
      });
      const minW = vp.w <= 700 ? vp.w * 0.94 : Math.min(1100, vp.w * 0.9);
      const portraitPhone = vp.w <= 767 && vp.h > vp.w;
      const ratioOk = portraitPhone ? (home.screenRatio > 0.7 && home.screenRatio < 0.8) : (home.screenRatio > 1.6 && home.screenRatio < 1.9);
      const srcOk = portraitPhone
        ? /zabbadat-hero-promo-portrait\.mp4/.test(home.promoSrc || "")
        : (/zabbadat-hero-promo\.mp4/.test(home.promoSrc || "") && !/portrait/.test(home.promoSrc || ""));
      check("browser " + vp.name + ": giant centered hero screen, promo clip, controls, unclipped eyebrow, small Za Honey tile under Powered by:",
        !home.overflow && home.centered && home.smallTile && home.noPoweredAbove && home.stageW >= minW && ratioOk
        && home.mode === "promo" && home.promoVisible && srcOk
        && home.mute && home.full && home.dots === 5 && home.pause && home.next
        && home.brand === "ZABBADAT · LIVE HIVE STAGE" && home.reelLbl === "PROMO REEL"
        && home.eyebrow === "Movement · Brand · Breath · 10,000 steps" && home.eyebrowFits && home.eyebrowSize >= (vp.w <= 430 ? 13 : 28)
        && home.h1 === '<span class="za-gold">Za</span>bbadat — health equity, gamified wellness, where real unaffiliated AI movement resides to go live &amp; grow your hive.'
        && home.honeySection,
        JSON.stringify(home));

      if (vp.w === 1440 || vp.w === 390) {
        const fallback = await p.evaluate(() => {
          const stage = document.getElementById("zhHeroStage");
          const promo = stage.querySelector(".zh-hero-promo");
          promo.dispatchEvent(new Event("error"));
          const source = promo.querySelector("source");
          if (source) source.dispatchEvent(new Event("error"));
          const spot = stage.querySelector(".zh-hero-spot");
          return {
            reel: stage.getAttribute("data-reel"),
            spotShown: !!(spot && !spot.hidden),
            title: spot && spot.querySelector(".zh-hero-spot-title") && spot.querySelector(".zh-hero-spot-title").textContent,
            line: spot && spot.querySelector(".zh-hero-spot-line") && spot.querySelector(".zh-hero-spot-line").textContent,
            dots: stage.querySelectorAll(".zh-hero-dots button").length
          };
        });
        check("browser " + vp.name + ": missing/failed promo video falls back to the first advertising slide",
          fallback.reel === "slides" && fallback.spotShown && fallback.title === "Live from the Hive"
          && /Brand up, face down/.test(fallback.line || "") && fallback.dots === 5,
          JSON.stringify(fallback));

        const stepped = await p.evaluate(() => {
          const stage = document.getElementById("zhHeroStage");
          stage.querySelector(".zh-hero-next").click();
          const honeyDot = stage.querySelectorAll(".zh-hero-dots button")[2];
          honeyDot.click();
          const spot = stage.querySelector(".zh-hero-spot");
          return {
            title: spot.querySelector(".zh-hero-spot-title").textContent,
            line: spot.querySelector(".zh-hero-spot-line").textContent,
            pic: (spot.querySelector(".zh-hero-spot-pic") || {}).src || "",
            logoHidden: !!(spot.querySelector(".zh-hero-spot-logo") && spot.querySelector(".zh-hero-spot-logo").hidden)
          };
        });
        check("browser " + vp.name + ": next and slide dots reach the Za Honey advertising slide",
          stepped.title === "Za Honey" && /All natural, local/.test(stepped.line) && /za-honey-tile\.png/.test(stepped.pic) && !stepped.logoHidden,
          JSON.stringify(stepped));

        const live = await p.evaluate(() => {
          const now = Date.now();
          window.ZabHiveWall.render([{ id: "ABCDE", code: "ABCDE", pic: "/za-honey-tile.png", viewers: 2, startedAt: now - 5000, updatedAt: now, label: "Proof", kind: "prove" }]);
          const stage = document.getElementById("zhHeroStage");
          return {
            mode: stage.getAttribute("data-mode"),
            liveShown: !stage.querySelector(".zh-hero-feed").hidden,
            promoHidden: !!stage.querySelector(".zh-hero-promo").hidden,
            flag: stage.querySelector(".zh-hero-liveflag") && !stage.querySelector(".zh-hero-liveflag").hidden,
            flagText: stage.querySelector(".zh-hero-liveflag") && stage.querySelector(".zh-hero-liveflag").textContent.replace(/\s+/g, " ").trim(),
            mute: !stage.querySelector(".zh-hero-mute").hidden,
            full: !stage.querySelector(".zh-hero-full").hidden,
            top: !!document.getElementById("hiveLiveTop"),
            wall: !!document.getElementById("hiveLiveWall")
          };
        });
        check("browser " + vp.name + ": live Hive stream cuts over on the giant screen with LIVE FROM THE HIVE, Unmute, Fullscreen",
          live.mode === "live" && live.liveShown && live.promoHidden && live.flag && /LIVE FROM THE HIVE/.test(live.flagText)
          && live.mute && live.full && live.top && live.wall,
          JSON.stringify(live));
      }
      check("browser " + vp.name + ": no page errors on home", errs.length === 0, errs.join(" | "));
      await c.close();
    }
  } finally { await b.close(); srv.close(); }
}

browser().then(() => { console.log("\n" + R.filter(Boolean).length + "/" + R.length + " passed"); process.exit(R.every(Boolean) ? 0 : 1); }, (e) => { console.log("FAIL  browser pass :: " + (e && e.stack || e)); process.exit(1); });
