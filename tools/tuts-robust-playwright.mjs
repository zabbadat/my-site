// TUTS tile + top-bar link landing, robust version: chromium and webkit, desktop / Android / iPhone profiles, real taps on touch,
// fresh / returning (reload) / hash already #push or #tut-board / mid-page starts, and a late layout shift injected above the
// target 2.5 s after the click (Safari has no scroll anchoring). Measures the heading offset below the sticky bar at 1s, 2.5s (before
// the shift), 3.5s and 6s. Usage: node tools/tuts-robust-playwright.mjs [base-url] [screenshot-dir]. Exit 1 on any failure.
import { chromium, webkit, devices } from "playwright";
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
const envs = [
  ["chromium desktop (click)", chromium, { viewport: { width: 1280, height: 800 } }, "click"],
  ["chromium Pixel 7 Android (tap)", chromium, devices["Pixel 7"], "tap"],
  ["webkit desktop (click)", webkit, { viewport: { width: 1280, height: 800 } }, "click"],
  ["webkit iPhone 15 (tap)", webkit, devices["iPhone 15"], "tap"]
];
const targets = [["TUTS tile", "#tileTut"], ["top-bar TUTS link", 'nav a[href="#push"]']];
const starts = ["fresh", "returning", "hash-push", "hash-tut-board", "mid-page"];
let failed = 0, n = 0;
const check = (name, ok, extra) => { n++; if (!ok) failed++; console.log((ok ? "PASS  " : "FAIL  ") + name + (extra ? "  " + extra : "")); };
const rows = [];
for (const [envName, eng, dev, how] of envs.filter((e) => !process.env.ONLY_ENV || e[0].includes(process.env.ONLY_ENV))) {
  const browser = await eng.launch();
  for (const [tName, sel] of targets.filter((t) => !process.env.ONLY_TARGET || t[0].includes(process.env.ONLY_TARGET))) for (const start of starts.filter((x) => !process.env.ONLY_START || x === process.env.ONLY_START)) {
    const ctx = await browser.newContext({ ...dev }); const page = await ctx.newPage(); const errs = [];
    page.on("pageerror", (e) => errs.push(String(e).slice(0, 140)));
    const url = BASE + "/" + (start === "hash-push" ? "#push" : start === "hash-tut-board" ? "#tut-board" : "");
    await page.goto(url, { waitUntil: "load" }); await sleep(2200);
    if (start === "returning") { await page.reload({ waitUntil: "load" }); await sleep(1500); }
    if (start === "mid-page") { await page.evaluate(() => window.scrollTo(0, 9000)); await sleep(300); }
    const loc = page.locator(sel).first();
    if (start !== "hash-push" && start !== "hash-tut-board") { await loc.scrollIntoViewIfNeeded(); await sleep(400); }
    else await loc.scrollIntoViewIfNeeded().catch(() => {}); // already at the hash: still tap the link
    if (how === "tap") await loc.tap(); else await loc.click();
    const m = {}; let t0 = 0;
    const measure = () => page.evaluate(() => { const h = document.querySelector("#tut-board > h2"); const nv = document.querySelector("nav"); return { off: Math.round(h.getBoundingClientRect().top - nv.getBoundingClientRect().bottom), long: document.getElementById("modeLongBtn").getAttribute("aria-pressed") === "true", hash: location.hash }; });
    await sleep(1000); m.s1 = await measure();
    await sleep(1500); m.s3 = await measure();
    await page.evaluate(() => { const d = document.createElement("div"); d.style.cssText = "height:520px"; document.querySelector("#approach").before(d); }); // late layout shift
    await sleep(500); m.s35 = await measure();
    await sleep(2500); m.s6 = await measure();
    const tag = `${envName} / ${tName} / ${start}`;
    check(`${tag}: heading ~8px below bar at 1s, 2.5s, 3s (right after a late layout shift) and 5.5s`, [m.s1, m.s3, m.s35, m.s6].every((x) => Math.abs(x.off - 8) <= 3), `offsets ${m.s1.off}/${m.s3.off}/${m.s35.off}/${m.s6.off}`);
    check(`${tag}: long mode active, hash #tut-board, no page errors`, m.s6.long && m.s6.hash === "#tut-board" && errs.length === 0, `hash=${m.s6.hash} ${errs.join("|")}`);
    rows.push({ envName, tName, start, ...m });
    if (SHOTS && start === "fresh") await page.screenshot({ path: path.join(SHOTS, `${envName.replace(/[^A-Za-z0-9]+/g, "-")}-${tName.replace(/[^A-Za-z0-9]+/g, "-")}.png`) });
    await ctx.close();
  }
  // A user scroll must stop the hold: wheel/touch after the landing is not dragged back.
  if (eng === chromium && !dev.isMobile) {
    const ctx = await browser.newContext({ ...dev }); const page = await ctx.newPage();
    await page.goto(BASE + "/", { waitUntil: "load" }); await sleep(2000);
    await page.locator("#tileTut").click(); await sleep(800);
    await page.mouse.move(600, 400); await page.mouse.wheel(0, 700); await sleep(1500);
    const off = await page.evaluate(() => Math.round(document.querySelector("#tut-board > h2").getBoundingClientRect().top - document.querySelector("nav").getBoundingClientRect().bottom));
    check(`${envName}: user scroll after landing is respected (hold stops)`, off < -300, `offset ${off}`);
    await ctx.close();
  }
  await browser.close();
}
if (server) server.close();
fs.writeFileSync(path.join(SHOTS || "/tmp", "tuts-robust-results.json"), JSON.stringify(rows, null, 1));
console.log(failed ? `${failed} of ${n} FAILED` : `ALL PASS (${n})`); process.exit(failed ? 1 : 0);
