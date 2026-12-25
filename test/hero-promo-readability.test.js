// Promo-slide readability on #zhHeroStage: larger secondary type, fullscreen (native + iPhone fallback), no clip/overflow.
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
const rd = (f) => fs.readFileSync(path.join(root, f), "utf8");
const idx = rd("index.html"), wall = rd("hive-live-wall.js");
const R = []; const check = (n, ok, why) => { console.log((ok ? "PASS" : "FAIL") + "  " + n + (ok || !why ? "" : " :: " + why)); R.push(!!ok); };

const LOCKED_H1 = '<h1><span class="za-gold">Za</span>bbadat — health equity, gamified wellness, where real unaffiliated AI movement resides to go live &amp; grow your hive.</h1>';
const PFP_LABEL = "Enable profile protection - cover your face, promote your brand, show your market, be seen without being seen, brand up face down.";

check("owner-locked homepage h1 is verbatim", idx.includes(LOCKED_H1));
check("PR #10 top order is unchanged: home-art, home-line, giant stage, Powered by, Za Honey tile, single-line eyebrow",
  idx.indexOf('class="home-art"') < idx.indexOf('class="home-line"')
  && idx.indexOf('class="home-line"') < idx.indexOf('id="zhHeroStage"')
  && idx.indexOf('id="zhHeroStage"') < idx.indexOf('<p class="zh-powered">')
  && /<\/div>\s*<p class="zh-powered"><span>Powered by:<\/span><\/p>\s*<a class="zh-hero-link" href="#za-honey"/.test(idx)
  && /<div class="eyebrow">Movement · <span class="zh-brand-word">Brand<\/span> · Breath · 10,000 steps<\/div>/.test(idx)
  && /\.zh-hero-link\{[^}]*width:110px/.test(idx));
check("zero retired brand spelling and Zabbadat stays exact",
  !new RegExp("p" + "ona", "i").test(idx + wall) && /Zabbadat/.test(idx));
check("profile protection toggle uses the owner-approved longer line",
  idx.includes(PFP_LABEL) && !/Enable profile protection - cover your face, promote your brand\.<\/span>/.test(idx));
check("promo type floors rose above the old tiny mobile sizes",
  /\.zh-hero-spot-kicker\{[^}]*font-size:clamp\(1\.05rem/.test(idx)
  && /\.zh-hero-spot-line\{[^}]*font-size:clamp\(1\.15rem/.test(idx)
  && /\.zh-hero-pill\{[^}]*font-size:clamp\(\.9rem/.test(idx)
  && /\.zh-hero-brandbar,\.zh-hero-reel-lbl\{[^}]*font-size:clamp\(\.95rem/.test(idx)
  && /@media \(max-width:700px\)\{[\s\S]*?\.zh-hero-spot-kicker\{font-size:clamp\(1rem,4\.2vw,1\.15rem\)/.test(idx)
  && /@media \(max-width:700px\)\{[\s\S]*?\.zh-hero-spot-title\{font-size:clamp\(1\.7rem,7\.6vw,2\.15rem\)/.test(idx)
  && /@media \(max-width:700px\)\{[\s\S]*?\.zh-hero-spot-line\{font-size:clamp\(1\.12rem,4\.6vw,1\.28rem\)/.test(idx)
  && !/\.zh-hero-spot-kicker\{[^}]*font-size:clamp\(\.72rem/.test(idx)
  && !/\.zh-hero-spot-line\{[^}]*font-size:clamp\(\.88rem/.test(idx)
  && !/\.zh-hero-pill\{[^}]*font-size:clamp\(\.68rem/.test(idx));
check("fullscreen type covers native :fullscreen, :-webkit-full-screen, and the iPhone .zh-hero-fs fallback",
  /\.zh-hero-stage:fullscreen[\s\S]*\.zh-hero-stage:-webkit-full-screen[\s\S]*\.zh-hero-stage\.zh-hero-fs/.test(idx)
  && /\.zh-hero-stage:fullscreen \.zh-hero-spot-title[\s\S]*\.zh-hero-stage\.zh-hero-fs \.zh-hero-spot-title/.test(idx)
  && /\.zh-hero-stage:fullscreen \.zh-hero-spot-line[\s\S]*\.zh-hero-stage\.zh-hero-fs \.zh-hero-spot-line/.test(idx)
  && /html\.zh-hero-fs-on/.test(idx)
  && /@media \(max-height:500px\) and \(orientation:landscape\)/.test(idx));
check("hero Fullscreen uses native API then the CSS fallback class, with Exit / Escape",
  /zh-hero-fs/.test(wall) && /enterHeroFsFallback/.test(wall) && /webkitRequestFullscreen/.test(wall)
  && /full\.textContent = on \? "Exit" : "Fullscreen"/.test(wall)
  && /ev\.key === "Escape"/.test(wall));
check("mobile promo slides get a taller screen so enlarged copy can fit",
  /#zhHeroStage\[data-reel="slides"\] \.zh-hero-screen\{aspect-ratio:1\/1\}/.test(idx)
  && /@media \(max-width:767px\) and \(orientation:portrait\)\{[\s\S]*?aspect-ratio:3\/4/.test(idx)
  && /@media \(max-width:767px\) and \(orientation:portrait\)\{[\s\S]*?\.zh-hero-spot-title\{font-size:clamp\(2\.15rem,9\.4vw,2\.7rem\)/.test(idx)
  && /@media \(max-width:767px\) and \(orientation:portrait\)\{[\s\S]*?\.zh-hero-spot-line\{font-size:clamp\(1\.32rem,5\.6vw,1\.55rem\)/.test(idx));
check("Check A camera pose and Check B Google sign-in files are still present",
  fs.existsSync(path.join(root, "prove-stream.js")) && fs.existsSync(path.join(root, "netlify/edge-functions/google-credential.js"))
  && /id="signInBtn"/.test(idx));

function slideAudit() {
  const stage = document.getElementById("zhHeroStage");
  const screen = stage.querySelector(".zh-hero-screen");
  const spot = stage.querySelector(".zh-hero-spot");
  const sr = screen.getBoundingClientRect();
  const fsOn = !!(document.fullscreenElement || document.webkitFullscreenElement || stage.classList.contains("zh-hero-fs"));
  const sels = [".zh-hero-spot-kicker", ".zh-hero-spot-title", ".zh-hero-spot-line", ".zh-hero-spot-cta", ".zh-hero-pill", ".zh-hero-brandbar", ".zh-hero-reel-lbl"];
  const sizes = {};
  const clipped = [];
  const overflowed = [];
  sels.forEach((sel) => {
    const el = stage.querySelector(sel);
    if (!el || el.hidden || getComputedStyle(el).display === "none") { sizes[sel] = null; return; }
    sizes[sel] = parseFloat(getComputedStyle(el).fontSize);
    const r = el.getBoundingClientRect();
    if (sel.indexOf("spot") >= 0 || sel.indexOf("pill") >= 0) {
      if (r.top < sr.top - 1.5 || r.bottom > sr.bottom + 1.5 || r.left < sr.left - 1.5 || r.right > sr.right + 1.5) clipped.push(sel);
    }
    if (el.scrollWidth > el.clientWidth + 2) overflowed.push(sel);
  });
  const kids = [...spot.querySelectorAll("img, p, a")].filter((el) => !el.hidden && getComputedStyle(el).display !== "none" && getComputedStyle(el).visibility !== "hidden");
  const overlaps = [];
  for (let i = 0; i < kids.length; i++) {
    for (let j = i + 1; j < kids.length; j++) {
      const a = kids[i].getBoundingClientRect(), b = kids[j].getBoundingClientRect();
      if (!(a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1)) {
        overlaps.push((kids[i].className || kids[i].tagName) + "/" + (kids[j].className || kids[j].tagName));
      }
    }
  }
  return {
    overflowDoc: document.documentElement.scrollWidth > window.innerWidth + 1,
    reel: stage.getAttribute("data-reel"),
    fsOn,
    screen: { w: sr.width, h: sr.height },
    sizes, clipped, overflowed, overlaps,
    title: spot.querySelector(".zh-hero-spot-title") && spot.querySelector(".zh-hero-spot-title").textContent
  };
}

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
      { w: 375, h: 812, name: "375", mobile: true },
      { w: 390, h: 844, name: "390", mobile: true },
      { w: 430, h: 932, name: "430", mobile: true },
      { w: 844, h: 390, name: "844x390", mobile: true },
      { w: 1440, h: 900, name: "1440", mobile: false }
    ]) {
      const c = await b.newContext({ viewport: { width: vp.w, height: vp.h }, isMobile: vp.mobile, hasTouch: vp.mobile });
      const p = await c.newPage(); const errs = [];
      p.on("pageerror", (e) => errs.push(String(e)));
      await p.goto("http://127.0.0.1:" + port + "/", { waitUntil: "domcontentloaded" });
      await p.waitForTimeout(1200);

      const pfp = await p.evaluate((label) => {
        const row = document.getElementById("pfpRow");
        row.hidden = false;
        const lbl = row.querySelector(".pfp-lbl");
        const sw = row.querySelector(".pfp-sw");
        const rr = row.getBoundingClientRect(), lr = lbl.getBoundingClientRect(), sr = sw.getBoundingClientRect();
        return {
          text: lbl.textContent,
          wrap: lr.height > parseFloat(getComputedStyle(lbl).fontSize) * 1.6,
          overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
          clipped: lr.right > window.innerWidth - 2 || lr.left < 2 || rr.right > window.innerWidth + 1,
          beside: sr.right <= lr.left + 2,
          fits: rr.left >= 0 && rr.right <= window.innerWidth + 1
        };
      }, PFP_LABEL);
      if (vp.w <= 430) {
        check("browser " + vp.name + ": profile protection label wraps cleanly beside the switch",
          pfp.text === PFP_LABEL && pfp.wrap && !pfp.overflow && !pfp.clipped && pfp.beside && pfp.fits,
          JSON.stringify(pfp));
      } else {
        check("browser " + vp.name + ": profile protection label is the new line with no overflow",
          pfp.text === PFP_LABEL && !pfp.overflow && !pfp.clipped && pfp.beside && pfp.fits,
          JSON.stringify(pfp));
      }

      await p.evaluate(() => {
        const stage = document.getElementById("zhHeroStage");
        const promo = stage.querySelector(".zh-hero-promo");
        promo.dispatchEvent(new Event("error"));
        const source = promo.querySelector("source");
        if (source) source.dispatchEvent(new Event("error"));
        const pause = stage.querySelector(".zh-hero-pause");
        if (pause && pause.getAttribute("aria-pressed") !== "true") pause.click();
      });
      await p.waitForTimeout(200);

      const minInline = vp.w <= 430
        ? { kicker: 15.5, title: 27, line: 17.5, pill: 13.5, brand: 13.5, cta: 16 }
        : vp.w <= 900
          ? { kicker: 16, title: 24, line: 17, pill: 14, brand: 14, cta: 16 }
          : { kicker: 16.5, title: 29, line: 18, pill: 14, brand: 15, cta: 17 };

      for (let i = 0; i < 5; i++) {
        const slide = await p.evaluate(slideAudit);
        const s = slide.sizes;
        check("browser " + vp.name + " slide " + (i + 1) + " inline: enlarged readable type, no clip/overlap/overflow",
          slide.reel === "slides" && !slide.overflowDoc && slide.clipped.length === 0 && slide.overlaps.length === 0 && slide.overflowed.length === 0
          && s[".zh-hero-spot-kicker"] >= minInline.kicker && s[".zh-hero-spot-title"] >= minInline.title
          && s[".zh-hero-spot-line"] >= minInline.line && s[".zh-hero-pill"] >= minInline.pill
          && s[".zh-hero-brandbar"] >= minInline.brand && s[".zh-hero-spot-cta"] >= minInline.cta,
          JSON.stringify(slide));
        await p.evaluate(() => {
          document.querySelector("#zhHeroStage .zh-hero-next").click();
          const pause = document.querySelector("#zhHeroStage .zh-hero-pause");
          if (pause && pause.getAttribute("aria-pressed") !== "true") pause.click();
        });
        await p.waitForTimeout(80);
      }

      await p.evaluate(() => {
        const dots = document.querySelectorAll("#zhHeroStage .zh-hero-dots button");
        if (dots[0]) dots[0].click();
        const pause = document.querySelector("#zhHeroStage .zh-hero-pause");
        if (pause && pause.getAttribute("aria-pressed") !== "true") pause.click();
      });
      await p.click("#zhHeroStage .zh-hero-full");
      await p.waitForTimeout(350);
      const fsSlide = await p.evaluate(slideAudit);
      const fsMin = vp.h <= 500
        ? { kicker: 18, title: 26, line: 19, pill: 14, brand: 14, cta: 16 }
        : vp.w <= 430
          ? { kicker: 18, title: 32, line: 19.5, pill: 15.5, brand: 15.5, cta: 17 }
          : { kicker: 18, title: 34, line: 20, pill: 15.5, brand: 16, cta: 18 };
      const fs = fsSlide.sizes;
      check("browser " + vp.name + " fullscreen: promo wording is larger and unclipped",
        fsSlide.fsOn && !fsSlide.overflowDoc && fsSlide.clipped.length === 0 && fsSlide.overlaps.length === 0 && fsSlide.overflowed.length === 0
        && fs[".zh-hero-spot-kicker"] >= fsMin.kicker && fs[".zh-hero-spot-title"] >= fsMin.title
        && fs[".zh-hero-spot-line"] >= fsMin.line && fs[".zh-hero-pill"] >= fsMin.pill
        && fs[".zh-hero-brandbar"] >= fsMin.brand && fs[".zh-hero-spot-cta"] >= fsMin.cta,
        JSON.stringify(fsSlide));

      const exited = await p.evaluate(async () => {
        const stage = document.getElementById("zhHeroStage");
        stage.querySelector(".zh-hero-full").click();
        await new Promise((r) => setTimeout(r, 250));
        return {
          native: !!(document.fullscreenElement || document.webkitFullscreenElement),
          fallback: stage.classList.contains("zh-hero-fs"),
          label: stage.querySelector(".zh-hero-full").textContent
        };
      });
      check("browser " + vp.name + ": Exit leaves fullscreen / fallback",
        !exited.native && !exited.fallback && exited.label === "Fullscreen",
        JSON.stringify(exited));

      const fallback = await p.evaluate(() => {
        const stage = document.getElementById("zhHeroStage");
        stage.classList.add("zh-hero-fs");
        document.documentElement.classList.add("zh-hero-fs-on");
        return true;
      });
      await p.waitForTimeout(80);
      const fb = await p.evaluate(slideAudit);
      check("browser " + vp.name + " CSS fallback fullscreen keeps enlarged unclipped promo type",
        fallback && fb.fsOn && fb.clipped.length === 0 && fb.overlaps.length === 0 && !fb.overflowDoc
        && fb.sizes[".zh-hero-spot-kicker"] >= fsMin.kicker && fb.sizes[".zh-hero-spot-line"] >= fsMin.line,
        JSON.stringify(fb));

      check("browser " + vp.name + ": no page errors on home", errs.length === 0, errs.join(" | "));
      await c.close();
    }
  } finally { await b.close(); srv.close(); }
}

browser().then(() => { console.log("\n" + R.filter(Boolean).length + "/" + R.length + " passed"); process.exit(R.every(Boolean) ? 0 : 1); }, (e) => { console.log("FAIL  browser pass :: " + (e && e.stack || e)); process.exit(1); });
