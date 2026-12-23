// /prove last-30s live clip + post-stream start/end trim. Pure rolling-window and trim bounds,
// compressed MP4/WebM export options, and page wiring. Browser pass when Playwright + Chrome exist.
const fs = require("fs"), path = require("path");
const C = require("../prove-clip.js");
const R = []; const check = (n, ok, why) => { console.log((ok ? "PASS" : "FAIL") + "  " + n + (ok || !why ? "" : " :: " + why)); R.push(!!ok); };
const root = path.join(__dirname, "..");
const page = fs.readFileSync(path.join(root, "prove.html"), "utf8");
const js = fs.readFileSync(path.join(root, "prove-stream.js"), "utf8");
const clipJs = fs.readFileSync(path.join(root, "prove-clip.js"), "utf8");

check("live rolling buffer uses one recorder, not two overlapping 30 s slots", /function startRoll\(/.test(clipJs) && /stopRoll\(\)/.test(clipJs) && !/CLIP_STAGGER_MS\) startSlot/.test(clipJs) && !/function startSlot\(/.test(clipJs));
check("export: 1.8 Mbps video and 96 kbps audio", C.CLIP_VIDEO_BPS === 1800000 && C.CLIP_AUDIO_BPS === 96000
  && C.recorderOptions("video/mp4").videoBitsPerSecond === 1800000 && C.recorderOptions("video/mp4").audioBitsPerSecond === 96000
  && C.recorderOptions("video/mp4").mimeType === "video/mp4");
check("export: MP4 preferred, then WebM fallback",
  C.pickClipType({ isTypeSupported: (t) => /mp4/.test(t) }) === "video/mp4;codecs=avc1,mp4a.40.2"
  && C.pickClipType({ isTypeSupported: (t) => t === "video/webm" }) === "video/webm"
  && C.pickClipType({ isTypeSupported: () => false }) === "");
check("export: file names keep mp4/webm and optional 30s/trim tags",
  /\.mp4$/.test(C.clipFileName("video/mp4", new Date("2026-12-22T04:00:00Z"), "30s"))
  && /30s/.test(C.clipFileName("video/mp4", new Date("2026-12-22T04:00:00Z"), "30s"))
  && /\.webm$/.test(C.clipFileName("video/webm", new Date("2026-12-22T04:00:00Z"), "trim")));

// ---- rolling 30 s window ----
{
  const buf = C.createRollingBuffer({ windowMs: 30000 });
  buf.start(0);
  for (let t = 0; t <= 45000; t += 1000) buf.push({ size: 100 + t }, t);
  const snap = buf.snapshot(45000);
  check("rolling: after 45 s the window is the last 30 s (from 15 s to 45 s)", snap.durationMs === 30000 && snap.fromMs === 15000 && snap.ready, JSON.stringify({ d: snap.durationMs, from: snap.fromMs, n: snap.mediaCount }));
  check("rolling: chunks older than 30 s drop off the media window", snap.chunks.filter((c) => !c.init).every((c) => c.t >= 15000) && snap.mediaCount === 31, "mediaCount=" + snap.mediaCount);
  check("rolling: the init chunk is kept so a later slice still names the codec", snap.chunks[0] && snap.chunks[0].init === true && snap.chunks[0].t === 0);
  const short = C.createRollingBuffer(); short.start(1000);
  for (let t = 1000; t <= 13000; t += 1000) short.push({ size: 8 }, t);
  const s2 = short.snapshot(13000);
  check("rolling: a 12 s live buffer reports 12 s, not a padded 30 s", s2.durationMs === 12000 && s2.fromMs === 1000 && s2.ready);
  const empty = C.createRollingBuffer(); empty.start(0);
  check("rolling: empty buffer is not ready", empty.snapshot(5000).ready === false && empty.availableMs(5000) === 0);
  const plan = C.lastWindowPlan(45000), plan2 = C.lastWindowPlan(8000);
  check("rolling: lastWindowPlan is [elapsed-30s, elapsed] once past 30 s, else [0, elapsed]",
    plan.startMs === 15000 && plan.endMs === 45000 && plan.durationMs === 30000 && plan2.startMs === 0 && plan2.durationMs === 8000);
  const rollBlob = C.createRollingBuffer({ windowMs: 30000 });
  rollBlob.start(0);
  for (let t = 0; t <= 45000; t += 1000) rollBlob.push(new Blob([new Uint8Array(1000)]), t);
  const lastBlob = C.blobFromRoll(rollBlob, "video/webm", 45000);
  const lastSnap = rollBlob.snapshot(45000);
  const expectSize = lastSnap.chunks.reduce((n, c) => n + (c.data && c.data.size ? c.data.size : 0), 0);
  check("clip last 30 seconds exports only the rolling window plus the kept init segment",
    lastBlob && lastBlob.size === expectSize && lastSnap.durationMs === 30000 && lastSnap.chunks[0].init === true && lastSnap.chunks.every((c) => c.init || c.t >= 15000) && lastBlob.size === 32000 && lastBlob.size < 46000,
    JSON.stringify({ size: lastBlob && lastBlob.size, expectSize, n: lastSnap.chunks.length, d: lastSnap.durationMs }));
  check("clipLast30 uses blobFromRoll so the export is the last 30 seconds, not every chunk since going live",
    /blobFromRoll\(roll, type, now\)/.test(clipJs) && /kind: "last30"/.test(clipJs));
}

// ---- overlapping clean segments ----
{
  const liveAt = 0;
  const at40 = C.segmentSlots(40000, liveAt);
  const pick40 = C.pickSegment(at40, 40000);
  check("segments: at 40 s live there is a complete 30 s slice", at40.some((s) => s.complete && s.durationMs === 30000) && pick40 && pick40.durationMs === 30000, JSON.stringify(at40));
  const at12 = C.segmentSlots(12000, liveAt);
  const pick12 = C.pickSegment(at12, 12000);
  check("segments: before 30 s the pick is the longest clean slice so far", pick12 && pick12.durationMs === 12000 && !pick12.complete, JSON.stringify(pick12));
  const at50 = C.segmentSlots(50000, liveAt);
  const pick50 = C.pickSegment(at50, 50000);
  check("segments: at 50 s the pick is a recent complete ~30 s segment, not a 5 s stub", pick50 && pick50.complete && pick50.durationMs >= 29000, JSON.stringify(pick50));
}

// ---- trim start / end bounds ----
{
  const a = C.clampTrim(4000, 18000, 30000);
  check("trim: in-range start/end keep a 14 s clip", a.ok && a.startMs === 4000 && a.endMs === 18000 && a.durationMs === 14000);
  const b = C.clampTrim(-500, 90000, 20000);
  check("trim: start/end clamp to [0, duration]", b.startMs === 0 && b.endMs === 20000 && b.durationMs === 20000);
  const c = C.clampTrim(12000, 3000, 20000);
  check("trim: swapped handles are ordered start < end", c.startMs === 3000 && c.endMs === 12000 && c.durationMs === 9000);
  const d = C.clampTrim(5000, 5200, 20000);
  check("trim: a drag shorter than 1 s is expanded to the 1 s minimum", d.durationMs === 1000 && d.endMs - d.startMs === 1000);
  const e = C.clampTrim(19800, 20000, 20000);
  check("trim: min duration at the tail still ends at duration", e.endMs === 20000 && e.durationMs === 1000 && e.startMs === 19000);
  const z = C.clampTrim(0, 0, 0);
  check("trim: zero-length recording cannot export", z.ok === false && z.durationMs === 0);
  const p = C.exportPlan(2500, 17500, 30000);
  check("trim: export plan shows start, end, trimmed duration and compressed bitrates",
    p.ok && p.startLabel === "00:02" && p.endLabel === "00:17" && p.clipLabel === "00:15"
    && p.videoBitsPerSecond === 1800000 && p.audioBitsPerSecond === 96000, JSON.stringify(p));
  const rect = { left: 10, width: 200 };
  const dragS = C.trimFromPointer(10, rect, 20000, "start", { startMs: 0, endMs: 20000 });
  const dragE = C.trimFromPointer(210, rect, 20000, "end", { startMs: 0, endMs: 20000 });
  const dragMid = C.trimFromPointer(110, rect, 20000, "start", { startMs: 0, endMs: 20000 });
  check("trim: pointer drag maps bar position to start/end and stays inside the recording",
    dragS.startMs === 0 && dragE.endMs === 20000 && dragMid.startMs === 10000 && dragMid.endMs === 20000);
  check("clock: 0 -> 00:00, 65 s -> 01:05", C.fmtMs(0) === "00:00" && C.fmtMs(65000) === "01:05");
}

// ---- page + wiring ----
check("page loads prove-clip.js before prove-stream.js",
  page.indexOf('<script src="/prove-clip.js"></script>') > 0 && page.indexOf('<script src="/prove-clip.js"></script>') < page.indexOf('<script src="/prove-stream.js"></script>'));
check("live: Clip last 30 seconds button is in the full-screen controls, 44px, pixel border",
  /id="proveClip30Btn"[^>]*>Clip last 30 seconds</.test(page) && /#proveClip30Btn\{[^}]*min-height:44px/.test(page) && /#proveClip30Btn\{[^}]*border-radius:0/.test(page) && /#proveClip30Btn\{[^}]*border:2px solid #c6ff00/.test(page));
check("live: the 30 s button is shown only while a stream is live, and tapping it does not end the stream",
  /c30\.hidden = !live/.test(js) && /function clipLast30\(/.test(js) && /S\.clipper\.clipLast30\(\)/.test(js)
  && !/function clipLast30\([\s\S]{0,400}goOffline/.test(js) && /if \(gen === S\.gen && \(S\.caster \|\| S\.whip\)\) startLiveClipper\(\)/.test(js));
check("live: 30 s clip feedback says the clip is ready to share or download",
  /Last 30 seconds ready\. Tap Save clip or Share clip/.test(js) && /Saving the last 30 seconds/.test(clipJs));
check("post-stream: trim bar with start/end handles, start time, end time and trimmed duration",
  /id="clipTrim"/.test(page) && /id="clipTrimBar"/.test(page) && /id="clipTrimH0"[^>]*aria-label="Start point"/.test(page) && /id="clipTrimH1"[^>]*aria-label="End point"/.test(page)
  && /id="clipTrimStart"/.test(page) && /id="clipTrimEnd"/.test(page) && /id="clipTrimDur"/.test(page) && /id="clipTrimExport"/.test(page));
check("post-stream: trim chrome is squared pixel borders with 44px handles",
  /\.clip-trim\{[^}]*border:2px solid #c6ff00/.test(page) && /\.clip-trim\{[^}]*border-radius:0/.test(page) && /\.clip-trim-h\{[^}]*width:44px;height:44px/.test(page) && /\.clip-trim-bar\{[^}]*height:44px/.test(page));
check("post-stream: ending a live stream finishes the auto recording and opens the Share/Save review with the trim bar",
  /async function goOffline\(\) \{ finishLiveClip\(\); wallRemove\(\);/.test(js) && /showTrimForBlob\(blob\)/.test(js) && /id="clipTrim"/.test(page)
  && /rec\.auto \? "Stream recording ready\. Trim start and end\."/.test(js) && /if \(!\(S\.caster \|\| S\.whip\)\) return; if \(r && r\.blob\) presentClipBlob\(r\.blob, "last30"\)/.test(js));
check("export path uses 1.8 Mbps / 96 kbps (Save clip and clip tools)",
  /CLIP_VIDEO_BPS = 1800000/.test(js) && /CLIP_AUDIO_BPS = 96000/.test(js) && /videoBitsPerSecond: CLIP_VIDEO_BPS, audioBitsPerSecond: CLIP_AUDIO_BPS/.test(js)
  && /CLIP_VIDEO_BPS = 1800000/.test(clipJs) && /CLIP_AUDIO_BPS = 96000/.test(clipJs));
check("cam-fs hides the Netlify badge/drawer so bottom clip buttons stay clickable, without restoring the 72px spacer",
  /html\.prove-fs \[data-netlify-deploy-id\]/.test(page) && /hideNetlifyBadge\(S\.fs\)/.test(js) && !/padding-bottom:calc\(72px/.test(page));
check("Save clip tap gives status feedback and uses the share sheet on Apple mobile when file share exists",
  /function saveClipTap\(/.test(js) && /Saving clip/.test(js) && /appleMobile\(\)/.test(js) && /\$\("clipSaveLink"\); if \(csv\) csv\.addEventListener\("click", saveClipTap\)/.test(js)
  && /Clip ready\. Tap Save clip or Share clip/.test(js));
check("share failure downloads once and does not click Save clip, which would re-enter the Apple share path",
  /function downloadClipFile\(/.test(js) && /if \(!isShareCancel\(e\)\) downloadClipFile\(\)/.test(js) && !/if \(!isShareCancel\(e\)\) \{ var sv = \$\("clipSaveLink"\)/.test(js));
check("phone clip review reserves space under Exit and scrolls inside the card",
  /:has\(#clipBox:not\(\[hidden\]\)\) \.prove-controls\{top:calc\(62px/.test(page) && /:has\(#clipBox:not\(\[hidden\]\)\) \.clip-box\{[^}]*max-height:min\(52dvh,28rem\)/.test(page));
check("clip tools record the covered canvas, never a raw camera <video> in the streamer section",
  /canvas\.captureStream\(CLIP_FPS\)/.test(clipJs) && !/<video/.test(page.slice(page.indexOf('<section id="proofHost">'), page.indexOf('<section id="proofWatch"'))));
check("Hive wall lists by default and native Zabbadat badge stays on",
  /id="hiveWallOptRow"[^>]*aria-checked="true"/.test(page) && /On by default/.test(page));
check("no retired lane name, and clip files stay on the prove lane (no washers mix-in)",
  !new RegExp("po" + "na", "i").test(page + js + clipJs) && !/washers|RENOb Joe|lane=washers/i.test(clipJs + page.slice(page.indexOf("proveClip30Btn") - 80, page.indexOf("proveClip30Btn") + 80)));

async function browser() {
  let pw = null; for (const p of ["playwright", "/workspace/pwtools/node_modules/playwright"]) { try { pw = require(p); break; } catch (e) {} }
  if (!pw || !fs.existsSync("/usr/bin/google-chrome")) { console.log("SKIP  browser pass (playwright or chrome missing)"); return; }
  const http = require("http");
  const types = { ".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".css": "text/css", ".webp": "image/webp", ".ico": "image/x-icon" };
  const srv = http.createServer((q, r) => { let f = decodeURIComponent(q.url.split("?")[0]); if (f === "/") f = "/index.html"; const fp = path.join(root, f); fs.readFile(fp, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { "content-type": types[path.extname(fp)] || "application/octet-stream" }); r.end(d); }); }).listen(0);
  const port = srv.address().port;
  const b = await pw.chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"], headless: true });
  try {
    const c = await b.newContext({ viewport: { width: 390, height: 844 } });
    const p = await c.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
    await p.goto("http://127.0.0.1:" + port + "/prove.html?sig=local", { waitUntil: "domcontentloaded" });
    await p.waitForTimeout(800);
    const idle = await p.evaluate(() => ({ clipLoaded: !!window.ZabProveClip, btn: !!document.getElementById("proveClip30Btn"), hidden: document.getElementById("proveClip30Btn").hidden, trim: !!document.getElementById("clipTrim") }));
    check("browser: prove.html loads ZabProveClip, 30 s button and trim bar", idle.clipLoaded && idle.btn && idle.trim, JSON.stringify(idle));
    await p.evaluate(() => { window.ZabProve.setUser({ uid: "t-clip30", displayName: "T" }); });
    await p.evaluate(() => window.ZabProve.startCamera()); await p.waitForTimeout(1500);
    const cam = await p.evaluate(() => ({ running: window.ZabProve._state.running, btnHidden: document.getElementById("proveClip30Btn").hidden }));
    check("browser: camera on, not live -> 30 s button stays hidden", cam.running && cam.btnHidden, JSON.stringify(cam));
    await p.evaluate(() => {
      const badge = document.createElement("div"); badge.id = "netlify-badge"; badge.textContent = "Netlify";
      badge.style.cssText = "position:fixed;right:8px;bottom:8px;z-index:2147483647;width:120px;height:48px;background:#fff;color:#000";
      document.body.appendChild(badge);
    });
    await p.evaluate(() => window.ZabProve.goLive()); await p.waitForTimeout(4500);
    const badge = await p.evaluate(() => { const el = document.getElementById("netlify-badge"); const cs = el && getComputedStyle(el); const save = document.getElementById("proveClipBtn"); const r = save.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { hidden: !cs || cs.display === "none" || cs.visibility === "hidden", hit: top && (top.id === "proveClipBtn" || (top.closest && top.closest("#proveClipBtn"))) }; });
    check("browser: full-screen camera hides a bottom Netlify badge and Save clip stays hittable", badge.hidden && badge.hit, JSON.stringify(badge));
    const live = await p.evaluate(() => ({ live: !!(window.ZabProve._state.caster || window.ZabProve._state.whip), btnHidden: document.getElementById("proveClip30Btn").hidden, clipper: !!(window.ZabProve._state.clipper && window.ZabProve._state.clipper.live()) }));
    check("browser: going live shows Clip last 30 seconds and starts the rolling buffer without dropping the stream", live.live && !live.btnHidden && live.clipper, JSON.stringify(live));
    await p.evaluate(() => document.getElementById("proveClip30Btn").click()); await p.waitForTimeout(2500);
    const clipped = await p.evaluate(() => {
      const box = (id) => { const el = document.getElementById(id); const r = el.getBoundingClientRect(); return { t: r.top, b: r.bottom, l: r.left, r: r.right, hidden: !!el.hidden }; };
      const hit = (a, b) => !(a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t);
      const exit = box("proveExitX"), end = box("proofLiveBtn");
      return { live: !!(window.ZabProve._state.caster || window.ZabProve._state.whip), box: !document.getElementById("clipBox").hidden, note: document.getElementById("clipNote").textContent, size: window.ZabProve._state.clipFile && window.ZabProve._state.clipFile.size, trim: !document.getElementById("clipTrim").hidden, start: document.getElementById("clipTrimStart").textContent, end: document.getElementById("clipTrimEnd").textContent, dur: document.getElementById("clipTrimDur").textContent, endTop: end.t, endVisible: end.t >= 0 && end.b <= window.innerHeight, exitClear: !hit(exit, end) };
    });
    check("browser: one tap saves a clip, stream stays live, trim readouts are visible", clipped.live && clipped.box && clipped.size > 0 && clipped.trim && /^\d{2}:\d{2}$/.test(clipped.start) && /^\d{2}:\d{2}$/.test(clipped.end) && /^\d{2}:\d{2}$/.test(clipped.dur), JSON.stringify(clipped));
    check("browser: with the clip card open, End stream stays in the 390px viewport and does not overlap Exit", clipped.live && clipped.endVisible && clipped.exitClear && clipped.endTop >= 0, JSON.stringify(clipped));
    const before = await p.evaluate(() => ({ start: document.getElementById("clipTrimStart").textContent, end: document.getElementById("clipTrimEnd").textContent, dur: document.getElementById("clipTrimDur").textContent }));
    const bar = await p.$("#clipTrimBar");
    const box = await bar.boundingBox();
    await p.mouse.move(box.x + 8, box.y + box.height / 2); await p.mouse.down(); await p.mouse.move(box.x + box.width * 0.25, box.y + box.height / 2); await p.mouse.up();
    await p.mouse.move(box.x + box.width - 8, box.y + box.height / 2); await p.mouse.down(); await p.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2); await p.mouse.up();
    const dragged = await p.evaluate(() => ({ start: document.getElementById("clipTrimStart").textContent, end: document.getElementById("clipTrimEnd").textContent, dur: document.getElementById("clipTrimDur").textContent }));
    check("browser: dragging trim handles updates start, end and duration", (dragged.start !== before.start || dragged.end !== before.end) && dragged.dur !== "00:00", JSON.stringify({ before, dragged }));
    await p.evaluate(() => window.ZabProve.goOffline()); await p.waitForTimeout(2000);
    const ended = await p.evaluate(() => {
      const box = (id) => { const el = document.getElementById(id); const r = el.getBoundingClientRect(); return { t: r.top, b: r.bottom, l: r.left, r: r.right }; };
      const hit = (a, b) => !(a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t);
      const exit = box("proveExitX"), go = box("proofLiveBtn"), stop = box("proveStopBtn"), note = box("clipNote");
      return { live: !!(window.ZabProve._state.caster || window.ZabProve._state.whip), box: !document.getElementById("clipBox").hidden, trim: !document.getElementById("clipTrim").hidden, btnHidden: document.getElementById("proveClip30Btn").hidden, note: document.getElementById("clipNote").textContent, heading: document.getElementById("clipBoxText").textContent, exitClear: !hit(exit, go), stopClear: !hit(stop, note), goTop: go.t };
    });
    check("browser: ending the stream hides the 30 s button and keeps the trim review", !ended.live && ended.box && ended.trim && ended.btnHidden, JSON.stringify(ended));
    check("browser: after End stream, Exit does not overlap Go live and Stop and exit does not overlap the status note", ended.exitClear && ended.stopClear && ended.goTop >= 0, JSON.stringify(ended));
    check("browser: ending the stream replaces the last-30s card heading with the full recording review", ended.heading === "Stream recording ready. Trim start and end." && /Stream ended/.test(ended.note), JSON.stringify(ended));
    await p.evaluate(() => {
      window.__saved = [];
      const a = document.getElementById("clipSaveLink");
      a.addEventListener("click", function () { window.__saved.push(document.getElementById("clipNote").textContent); });
    });
    await p.click("#clipSaveLink"); await p.waitForTimeout(200);
    const saveTap = await p.evaluate(() => ({ note: document.getElementById("clipNote").textContent, shared: (window.__shared || []).length }));
    check("browser: tapping Save clip gives status feedback", /Sav|Share|download|ready/i.test(saveTap.note), JSON.stringify(saveTap));
    check("browser: no page errors", errs.length === 0, errs.join(" | "));
  } finally { await b.close(); srv.close(); }
}
browser().then(() => { console.log("\n" + R.filter(Boolean).length + "/" + R.length + " passed"); process.exit(R.every(Boolean) ? 0 : 1); }, (e) => { console.log("FAIL  browser pass :: " + (e && e.stack || e)); process.exit(1); });
