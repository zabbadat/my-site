// TUTS tile + top-bar land on the Time Under Tension card: top edge ~22px below the live sticky nav,
// heading fully visible with breathing room, focus + highlight, held through late shifts.
// Usage: node tools/tuts-def-playwright.mjs [base-url] [screenshot-dir]
import { chromium, webkit, devices } from "/workspace/zd-tuts-fix/node_modules/playwright/index.mjs";
import http from "http";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SHOTS = process.argv[3] || "";
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let BASE = process.argv[2], server = null;
if (!BASE) {
  const types = { ".html": "text/html", ".js": "application/javascript", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".webp": "image/webp", ".mp4": "video/mp4", ".ico": "image/x-icon" };
  server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split("?")[0]); if (p === "/") p = "/index.html";
    const f = path.join(root, p);
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  BASE = "http://127.0.0.1:" + server.address().port;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const envs = [
  ["chromium desktop (click)", chromium, { viewport: { width: 1280, height: 800 } }, "click"],
  ["chromium Pixel 7 Android (tap)", chromium, devices["Pixel 7"], "tap"],
  ["webkit iPhone 15 (tap)", webkit, devices["iPhone 15"], "tap"]
];
const targets = [["TUTS tile", "#tileTut"], ["top-bar TUTS link", 'nav a[href="#push"][data-go-tuts]']];
const starts = ["fresh", "mid-page", "other-section"];
let failed = 0, n = 0;
const check = (name, ok, extra) => { n++; if (!ok) failed++; console.log((ok ? "PASS  " : "FAIL  ") + name + (extra ? "  " + extra : "")); };
const rows = [];
for (const [envName, eng, dev, how] of envs) {
  const browser = await eng.launch();
  for (const [tName, sel] of targets) for (const start of starts) {
    const ctx = await browser.newContext({ ...dev }); const page = await ctx.newPage(); const errs = [];
    page.on("pageerror", (e) => errs.push(String(e).slice(0, 140)));
    await page.goto(BASE + "/", { waitUntil: "load" }); await sleep(1800);
    if (start === "mid-page") { await page.evaluate(() => window.scrollTo(0, 4000)); await sleep(400); }
    if (start === "other-section") {
      const steps = page.locator('nav a[href="#steps"]');
      await steps.scrollIntoViewIfNeeded();
      if (how === "tap") await steps.tap(); else await steps.click();
      await sleep(800);
    }
    const loc = page.locator(sel).first();
    await loc.scrollIntoViewIfNeeded(); await sleep(300);
    if (how === "tap") await loc.tap(); else await loc.click();
    const measure = () => page.evaluate(() => {
      const card = document.getElementById("tut-card");
      const heading = card && card.querySelector("h3");
      const def = document.getElementById("tut-def");
      const nv = document.querySelector("nav");
      const navR = nv ? nv.getBoundingClientRect() : null;
      const cardR = card ? card.getBoundingClientRect() : null;
      const hR = heading ? heading.getBoundingClientRect() : null;
      const navB = navR ? navR.bottom : null;
      const cardOff = (cardR && navB != null) ? Math.round(cardR.top - navB) : null;
      const headingOff = (hR && navB != null) ? Math.round(hR.top - navB) : null;
      const headingBot = (hR && navB != null) ? Math.round(hR.bottom - navB) : null;
      return {
        cardOff, headingOff, headingBot,
        navBottom: navB != null ? Math.round(navB) : null,
        navHeight: navR ? Math.round(navR.height) : null,
        cardTopUnderBar: !!(cardR && navB != null && cardR.top < navB - 0.5),
        headingUnderBar: !!(hR && navB != null && hR.top < navB - 0.5),
        headingFullyVisible: !!(hR && navB != null && hR.top >= navB - 0.5 && hR.bottom <= (window.innerHeight || 0) + 0.5),
        hash: location.hash,
        active: document.activeElement && document.activeElement.id,
        flash: !!(card && card.classList.contains("tut-def-flash")),
        headingText: heading ? (heading.textContent || "").replace(/\s+/g, " ").trim().slice(0, 40) : "",
        defText: def ? (def.textContent || "").slice(0, 40) : ""
      };
    });
    await sleep(1000); const s1 = await measure();
    await sleep(1500); const s3 = await measure();
    await page.evaluate(() => { const d = document.createElement("div"); d.id = "late-shift"; d.style.cssText = "height:520px"; document.querySelector("#approach") && document.querySelector("#approach").before(d); });
    await sleep(600); const s35 = await measure();
    await sleep(2500); const s6 = await measure();
    const tag = `${envName} / ${tName} / ${start}`;
    const cardOk = (x) => x && x.cardOff != null && x.cardOff >= 18 && x.cardOff <= 28 && !x.cardTopUnderBar;
    const headOk = (x) => x && !x.headingUnderBar && x.headingFullyVisible && x.headingOff != null && x.headingOff >= 8;
    check(`${tag}: card top ~22px below the live sticky bar (20–24 target, ±4 for rounding) at 1s, 2.5s, after a late shift, and ~6s`,
      [s1, s3, s35, s6].every(cardOk), `cardOff ${s1.cardOff}/${s3.cardOff}/${s35.cardOff}/${s6.cardOff} navH ${s1.navHeight}->${s6.navHeight} navB ${s1.navBottom}`);
    check(`${tag}: heading fully visible with breathing room; no part of heading or card top under the bar`,
      [s1, s3, s35, s6].every(headOk) && [s1, s3, s35, s6].every((x) => !x.cardTopUnderBar && !x.headingUnderBar),
      `headingOff ${s1.headingOff}/${s3.headingOff}/${s35.headingOff}/${s6.headingOff} underBar card=${s6.cardTopUnderBar} h=${s6.headingUnderBar} vis=${s6.headingFullyVisible}`);
    check(`${tag}: activeElement is #tut-card, hash #tut-def, flash seen, heading text present, no page errors`,
      s1.active === "tut-card" && s6.active === "tut-card" && s6.hash === "#tut-def" && s1.flash && /Time Under Tension/i.test(s1.headingText) && /Time under tension/i.test(s1.defText) && errs.length === 0,
      `active=${s1.active}->${s6.active} hash=${s6.hash} flash=${s1.flash} h="${s1.headingText}" errs=${errs.join("|")}`);
    rows.push({ envName, tName, start, s1, s3, s35, s6, errs });
    if (SHOTS) {
      const fn = `${envName.replace(/[^A-Za-z0-9]+/g, "-")}-${tName.replace(/[^A-Za-z0-9]+/g, "-")}-${start}.png`;
      await page.screenshot({ path: path.join(SHOTS, fn), fullPage: false });
    }
    await ctx.close();
  }
  await browser.close();
}
if (server) server.close();
const out = path.join(SHOTS || "/tmp", "tuts-heading-results.json");
fs.writeFileSync(out, JSON.stringify(rows, null, 1));
console.log(failed ? `${failed} of ${n} FAILED` : `ALL PASS (${n})`);
console.log("results " + out);
process.exit(failed ? 1 : 0);
