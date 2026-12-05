// Real-click landing check for the TUTS tile, the top-bar TUTS link and the four Time Under Tension Movements links.
// Usage: node tools/tuts-landing-playwright.mjs [base-url] [screenshot-dir]
// With no base-url it serves this checkout on a local static server. Exit code 1 if any assertion fails.
import { chromium } from "playwright";
import http from "http";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SHOTS = process.argv[3] || "";
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let BASE = process.argv[2], server = null;
if (!BASE) {
  const types = { ".html": "text/html", ".js": "application/javascript", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".mp4": "video/mp4" };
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
const viewports = [
  ["desktop", { viewport: { width: 1280, height: 800 } }],
  ["mobile", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }]
];
// [label, real-click selector, section id, mode wanted (null = not a push-up mode), heading selector]
const cases = [
  ["TUTS tile", "#tileTut", "tut-board", "long", "#tut-board > h2"],
  ["TUTS nav link", 'nav a[href="#push"]', "tut-board", "long", "#tut-board > h2"],
  ["Plank Push Press tile", "#tilePpp", "push", "long", "#push > h2"],
  ["Plank House tile", '.home-games a[href="#plank"]', "plank", null, "#plank > h2"],
  ["Gyatt Squats tile", "#tileSquats", "squats", null, "#squats > h2"],
  ["List: Plank Push Press", "ol.tut-moves a#tutMovePpp", "push", "long", "#push > h2"],
  ["List: Plank House", 'ol.tut-moves a[href="#plank"]', "plank", null, "#plank > h2"],
  ["List: Gyatt Squats", 'ol.tut-moves a[href="#squats"]', "squats", null, "#squats > h2"],
  ["List: Gyatt Limbo Squats", "ol.tut-moves a#tutMoveLimbo", "limbo", null, "#limbo"]
];
const results = []; let failed = 0;
const check = (name, ok, extra) => { if (!ok) failed++; console.log((ok ? "PASS  " : "FAIL  ") + name + (extra ? "  " + extra : "")); };
const browser = await chromium.launch();
for (const [vpName, opts] of viewports) {
  for (const [label, sel, id, mode, headSel] of cases) {
    for (const start of ["fresh", "sets-mode-mid-page"]) {
      if (start !== "fresh" && mode !== "long") continue;
      const ctx = await browser.newContext(opts); const page = await ctx.newPage(); const errs = [];
      page.on("pageerror", (e) => errs.push(String(e).slice(0, 160)));
      await page.goto(BASE + "/", { waitUntil: "load" }); await sleep(1800);
      if (start !== "fresh") { await page.evaluate(() => { document.getElementById("modeSetsBtn").click(); window.scrollTo(0, 5000); }); await sleep(400); }
      const loc = page.locator(sel).first();
      await loc.scrollIntoViewIfNeeded(); await sleep(400);
      const href = await loc.getAttribute("href");
      await loc.click(); // real mouse click at the element's centre, no JS call
      await sleep(2600);
      const m = await page.evaluate(([hs]) => {
        const h = document.querySelector(hs); const nav = document.querySelector("nav");
        const r = h.getBoundingClientRect();
        const lb = document.getElementById("modeLongBtn");
        return { y: Math.round(scrollY), headTop: Math.round(r.top), navBottom: Math.round(nav.getBoundingClientRect().bottom), headText: (h.textContent || "").trim().slice(0, 40), longPressed: lb && lb.getAttribute("aria-pressed") === "true", hash: location.hash };
      }, [headSel]);
      const gap = m.headTop - m.navBottom;
      const tag = `${vpName} / ${label} / ${start}`;
      check(`${tag}: heading sits ~8px below the sticky bar`, Math.abs(gap - 8) <= 3, `gap=${gap}px y=${m.y} heading="${m.headText}" href=${href}`);
      if (mode === "long") check(`${tag}: time-under-tension mode active`, m.longPressed);
      check(`${tag}: no page errors`, errs.length === 0, errs.join(" | "));
      results.push({ vp: vpName, label, start, href, id, mode, ...m, gap });
      if (SHOTS && start === "fresh") await page.screenshot({ path: path.join(SHOTS, `${vpName}-${label.replace(/[^A-Za-z0-9]+/g, "-")}.png`) });
      await ctx.close();
    }
  }
}
// The list links must land at the same scrollY as their home tile.
for (const vpName of ["desktop", "mobile"]) for (const [l, t] of [["List: Plank Push Press", "Plank Push Press tile"], ["List: Plank House", "Plank House tile"], ["List: Gyatt Squats", "Gyatt Squats tile"]]) {
  const a = results.find((r) => r.vp === vpName && r.label === l && r.start === "fresh"), b = results.find((r) => r.vp === vpName && r.label === t && r.start === "fresh");
  check(`${vpName}: ${l} lands where the ${t} lands`, a && b && Math.abs(a.y - b.y) <= 2, `${a && a.y} vs ${b && b.y}`);
}
for (const vpName of ["desktop", "mobile"]) {
  const a = results.find((r) => r.vp === vpName && r.label === "TUTS tile" && r.start === "fresh"), b = results.find((r) => r.vp === vpName && r.label === "TUTS nav link" && r.start === "fresh");
  check(`${vpName}: TUTS nav link lands where the TUTS tile lands`, Math.abs(a.y - b.y) <= 2, `${a.y} vs ${b.y}`);
}
await browser.close(); if (server) server.close();
fs.writeFileSync(path.join(SHOTS || "/tmp", "tuts-landing-results.json"), JSON.stringify(results, null, 1));
console.log(failed ? `${failed} FAILED` : "ALL PASS"); process.exit(failed ? 1 : 0);
