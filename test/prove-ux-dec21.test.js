// Prove camera UX polish (owner Dec 21, 2026, local bundle): no bottom canvas bar, no 72px phone spacer, compact pre-live controls,
// full clear-out while live, multi-select branded platform badges on the prove relay lane, head-sized cover when an eye is weak,
// smoother tracking with prompt shrink (fail closed), auto-record Go live -> End stream, Record-only mode.
const fs = require("fs"), path = require("path");
const PS = require("../prove-stream.js");
const R = []; const check = (n, ok, why) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !why ? "" : " :: " + why}`); R.push(!!ok); };
const root = path.join(__dirname, "..");
const page = fs.readFileSync(path.join(root, "prove.html"), "utf8");
const js = fs.readFileSync(path.join(root, "prove-stream.js"), "utf8");
const K = (name, x, y, score = 0.9) => ({ name, x, y, score });

// 1. bottom bar
check("no bottom canvas bar: drawBar removed and compose never draws it", !/drawBar/.test(js) && /if \(S\.startAt\) drawStamp\(x, w, h\);/.test(js));
check("top green pixel clock strip stays", /id="proveStrip" class="arcade-strip"/.test(page) && /\.arcade-strip \.arcade-num\{[^}]*color:#7dff7d/.test(page));
// 2. spacer
check("72px phone bottom spacer removed", !/padding-bottom:calc\(72px/.test(page) && !/@media \(max-width:699px\)\{\.prove-wrap\.cam-fs \.prove-controls\{padding-bottom/.test(page));
// 3. compact
check("compact pre-live stack: 4px gaps, low bottom padding, compact Hive toggle on one line", /\.prove-wrap\.cam-fs \.prove-controls\{gap:4px;padding-bottom:calc\(6px/.test(page) && /\.prove-wrap\.cam-fs \.hive-opt \.hive-opt-lbl::before\{content:"List on the Hive live wall"\}/.test(page) && /\.prove-wrap\.cam-fs \.hive-opt \.hive-opt-hint\{position:absolute!important/.test(page));
// platforms
for (const suf of ["Page", ""]) {
  const id = "proveBcastMode" + suf;
  const i = page.indexOf(`id="${id}"`), blk = page.slice(i, page.indexOf("</div>", i));
  const names = ["builtin", "youtube", "twitch", "kick", "tiktok"];
  check(`platform badges (${suf || "live controls"}): Built-in, YouTube, Twitch, Kick, TikTok as multi-select aria-pressed buttons, Built-in on by default`,
    names.every((k) => blk.includes(`data-plat="${k}"`)) && (blk.match(/aria-pressed=/g) || []).length === 5 && /data-plat="builtin" aria-pressed="true"/.test(blk) && (blk.match(/<svg class="plat-ic"|<img class="plat-ic"/g) || []).length === 5 && /role="group"/.test(page.slice(i, i + 120)));
}
check("old 2-way radio toggle labels are gone", !/Built-in \(Zabbadat link\)<\/button>/.test(page) && !/role="radio"/.test(page.slice(page.indexOf('id="proofHost"'))));
check("brand marks: official Simple Icons paths for YouTube/Twitch/Kick/TikTok in brand colors, ZD mark inline in honey-gold #D4A017 (no pale filter), unselected badges not greyed", /fill="#FF0000"/.test(page) && /fill="#9146FF"/.test(page) && /fill="#53FC18"/.test(page) && /#25F4EE/.test(page) && /#FE2C55/.test(page) && (page.match(/fill="#D4A017"/g) || []).length >= 4 && !/plat-builtin \.plat-ic\{filter/.test(page) && !/zd-v2-mark\.svg/.test(page.slice(page.indexOf('id="proofHost"'))) && /M23\.498 6\.186/.test(page) && /M11\.571 4\.714h1\.715v5\.143H11\.57z/.test(page) && /M1\.333 0h8v5\.333H12V2\.667h2\.667V0h8v8H20v2\.667/.test(page) && /M12\.525\.02c1\.31-\.02/.test(page) && !/opacity:\.62;filter:grayscale/.test(page));
check("selected vs unselected badge states styled", /\.plat-pick \.plat-badge\.is-on\{opacity:1;filter:none;border-color:#c6ff00/.test(page));
{
  const d = PS.normalizePlats(null);
  check("default destinations: Built-in only", d.builtin && !d.youtube && !d.twitch && !d.kick && !d.tiktok && PS.platsMode(d) === "builtin");
  let p = PS.togglePlat(d, "twitch");
  p = PS.togglePlat(p, "kick");
  check("multi-select: Built-in + Twitch + Kick can be on together; mode uses the relay", p.builtin && p.twitch && p.kick && PS.platsMode(p) === "youtube" && PS.externalDests(p).join(",") === "twitch,kick");
  check("destinations pass cleanly on the prove lane: &dest=twitch,kick", PS.relayUrlFor(p) === "/.netlify/functions/youtube-whip?lane=prove&dest=twitch,kick" && PS.isProveWhipUrl(PS.relayUrlFor(p)));
  let q = PS.togglePlat(p, "builtin"); q = PS.togglePlat(q, "twitch"); q = PS.togglePlat(q, "kick");
  check("native Zabbadat stays on: Built-in cannot be toggled off, even with simulcast selected", PS.normalizePlats({}).builtin === true && PS.togglePlat({ builtin: true, youtube: true }, "builtin").builtin === true && PS.togglePlat({ tiktok: true }, "tiktok").builtin === true && PS.normalizePlats({ youtube: true, twitch: true }).builtin === true);
  check("unknown platform names are ignored", PS.externalDests("youtube,<script>,twitch").join(",") === "youtube,twitch");
  check("relay probe and publish carry the chosen destinations; relay failure still falls back to Built-in", /root\.fetch\(relayUrlFor\(S\.plats\)/.test(js) && /"dest=" \+ dd\.join\(","\)/.test(js) && /fallbackToBuiltin/.test(js));
  check("native Zabbadat streaming always starts the watch link, including alongside YouTube/Twitch/Kick/TikTok simulcast", /var alsoP2p = await startBuiltin\(gen\); if \(gen !== S\.gen\) return; if \(alsoP2p && S\.code\) wallSync\(\);/.test(js) && /out\.builtin = true/.test(js));
  check("no stream key is ever asked for or stored", !/<input[^>]*(stream.?key|twitch.?key|kick.?key|tiktok.?key)/i.test(page) && !/streamKey|twitchKey|kickKey/i.test(js));
}
// 4. live clear-out
check("while live, setup controls hide: cover pill, platform badges, Hive toggle, consent line, relay box, Stop and exit", ["#coverPillLive", "\.prove-controls \.plat-pick", "#hiveWallOptRow", "#proveConsentLine", "#proveStopBtn"].every((sel) => page.includes(`.prove-wrap.cam-fs.is-live ${sel}`)) && /is-live #proveStopBtn\{display:none!important\}/.test(page));
check("is-live follows S.caster || S.whip and clears when the stream ends", /classList\.toggle\("is-live", !!\(S\.caster \|\| S\.whip\)\)/.test(js));
// 5. face cover
{
  const portrait = [K("nose", 209, 248, .49), K("left_eye", 295, 197, .70), K("right_eye", 206, 198, .59), K("left_ear", 487, 273, .69), K("right_ear", 231, 232, .43), K("left_shoulder", 657, 547, .62), K("right_shoulder", 52, 583, .69), K("left_hip", 552, 1251, .65), K("right_hip", 157, 1271, .41)];
  const set = (arr, names, s) => arr.map((k) => names.includes(k.name) ? Object.assign({}, k, { score: s }) : k);
  const base = PS.coverFor(portrait, 720, 1280);
  const weakL = PS.coverFor(set(portrait, ["left_eye"], 0.2), 720, 1280);
  const weakBoth = PS.coverFor(set(portrait, ["left_eye", "right_eye"], 0.2), 720, 1280);
  const weakAll = PS.coverFor(set(portrait, ["left_eye", "right_eye", "nose"], 0.2), 720, 1280);
  check(`portrait selfie, one eye weak: head-sized (r ${weakL.r.toFixed(1)} vs both eyes ${base.r.toFixed(1)}; was ~542)`, Math.abs(weakL.r - base.r) < 1 && weakL.r < 120);
  check(`portrait selfie, both eyes weak: head-sized (r ${weakBoth.r.toFixed(1)}; was ~652)`, Math.abs(weakBoth.r - base.r) < 1);
  check(`portrait selfie, eyes + nose weak (0.2): still head-sized (r ${weakAll.r.toFixed(1)})`, Math.abs(weakAll.r - base.r) < 1);
  const eyes = portrait.slice(0, 5).filter((k, i) => i !== 3);
  check("weak-eye cover still contains nose, eyes and near ear", eyes.every((k) => Math.hypot(k.x - weakBoth.x, k.y - weakBoth.y) <= weakBoth.r + 0.5));
  const noFace = set(portrait, ["left_eye", "right_eye", "nose", "left_ear", "right_ear"], 0.05);
  const nf = PS.coverFor(noFace, 720, 1280);
  check("no usable face point: older (larger) cover or blanket, never a small guess", nf === null || nf.r > base.r * 2, JSON.stringify(nf));
}
// smoothing
{
  const src = js.slice(js.indexOf("function createCoverMotion"), js.indexOf("function createCoverMotion") + 3000);
  check("smoothing: still-head tau 150 ms; shrink holds ~300 ms then eases (tauRShrinkMs 280, maxVrShrink 160)", /tauMs: 150/.test(src) && /tauFastMs: 42/.test(src) && /tauRShrinkMs: 280/.test(src) && /maxVrShrink: 160/.test(src) && /holdShrinkMs: 300/.test(src) && /maxVr: 220/.test(src));
  // person backs up: radius target drops 200 -> 80; hold ~300 ms, then a slower shrink
  const m = PS.createCoverMotion();
  m.setTarget({ x: 100, y: 100, r: 200 }, 0);
  let t = 0, t90 = null, held = true;
  for (t = 16; t <= 2500; t += 16) { m.setTarget({ x: 100, y: 100, r: 80 }, t); const s = m.sample(t); if (t < 280 && s.r < 190) held = false; if (t90 == null && s.r <= 80 + 0.1 * 120) t90 = t; }
  check("backing up: expanded radius holds for about 300 ms before shrinking", held);
  check(`backing up: cover shrinks 90% of the way after the hold (took ${t90} ms)`, t90 != null && t90 >= 300 && t90 <= 1800);
  // fail closed: fast move, drawn disc always contains the latest detection
  const m2 = PS.createCoverMotion();
  let ok = true, worst = 0;
  m2.setTarget({ x: 100, y: 100, r: 60 }, 0);
  for (let k = 1; k <= 60; k++) {
    const c = { x: 100 + k * 14, y: 100 + Math.sin(k / 3) * 40, r: 60 + (k % 7) * 6 };
    const tt = k * 33; m2.setTarget(c, tt);
    for (const u of [tt + 8, tt + 16, tt + 30]) { const s = m2.sample(u); const gap = Math.hypot(c.x - s.x, c.y - s.y) + c.r - s.r; worst = Math.max(worst, gap); if (gap > 0.01) ok = false; }
  }
  check(`fail closed: drawn disc always contains the latest detected cover during fast motion (worst gap ${worst.toFixed(2)} px)`, ok);
}
// auto record + clip tuning
check("clip compression: 1.8 Mbps video, 96 kbps audio", PS.CLIP_VIDEO_BPS === 1800000 && PS.CLIP_AUDIO_BPS === 96000 && /videoBitsPerSecond: clipBps, audioBitsPerSecond: CLIP_AUDIO_BPS/.test(js) && /CLIP_VIDEO_BPS/.test(js) && !/videoBitsPerSecond: 2500000/.test(js));
check("clip memory cap 150 MB finalizes cleanly", PS.CLIP_MAX_BYTES === 150 * 1024 * 1024 && /rec\.bytes >= CLIP_MAX_BYTES/.test(js) && /mr\.stop\(\)/.test(js));
check("MP4 preferred (iPhone) then WebM", PS.pickClipType({ isTypeSupported: (t) => /mp4/.test(t) }) === "video/mp4;codecs=avc1,mp4a.40.2");
check("Go live auto-starts the on-device recording once the stream is up", /if \(gen === S\.gen && \(S\.caster \|\| S\.whip\)\) autoStartLiveClip\(\);/.test(js) && /function autoStartLiveClip\(\) \{[\s\S]{0,300}startClip\(\{ auto: true \}\)/.test(js));
check("End stream finishes the full-duration recording and shows the clip box", /async function goOffline\(\) \{ finishLiveClip\(\);/.test(js) && /function finishLiveClip\(\) \{[\s\S]{0,120}stopClip\(\)/.test(js));
check("clip records only the covered canvas (+ mic when unmuted), never uploaded", /out\.captureStream\(CLIP_FPS\)/.test(js) && /clipTracks\(cs, S\.raw, S\.muted\)/.test(js));
// record-only
check("Record-only: idle label Record, recording label Stop recording; while live Save clip", /id="proveClipBtn"[\s\S]{0,400}<span class="pv-ic-lbl">Record<\/span>/.test(page) && /S\.clip \? "Stop recording" : "Record"/.test(js));
check("Record-only clear-out: setup controls + Go live hidden while recording and not live", ["#coverPillLive", "\.prove-controls \.plat-pick", "#hiveWallOptRow", "#proveConsentLine", "#proveStopBtn", "#proofLiveBtn"].every((sel) => page.includes(`.prove-wrap.cam-fs.is-rec ${sel}`)) && /classList\.toggle\("is-rec", !!\(S\.clip && !\(S\.caster \|\| S\.whip\)\)\)/.test(js));
{
  const cs = js.slice(js.indexOf("function startClip("), js.indexOf("function stopClip()"));
  check("Record-only never broadcasts: startClip never starts caster, WHIP, signaling or the Hive wall", !/startBuiltin|goRelay|startWhip|wallPublish|wallSync|goLive|signalingFor|S\.caster\s*=|S\.whip\s*=/.test(cs));
}

async function browser() {
  let pw = null; for (const p of ["/workspace/pwtools/node_modules/playwright", "playwright"]) { try { pw = require(p); break; } catch (e) {} }
  if (!pw || !fs.existsSync("/usr/bin/google-chrome")) { console.log("SKIP  browser pass (playwright or chrome missing)"); return; }
  const http = require("http");
  const types = { ".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".css": "text/css", ".webp": "image/webp", ".ico": "image/x-icon" };
  const srv = http.createServer((q, r) => { let f = decodeURIComponent(q.url.split("?")[0]); if (f === "/") f = "/index.html"; fs.readFile(path.join(root, f), (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" }); r.end(d); }); });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const port = srv.address().port;
  const b = await pw.chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"], headless: true });
  try {
    const c = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await c.newPage(); const errs = [];
    p.on("pageerror", (e) => errs.push(String(e)));
    const net = []; let recPhase = false; p.on("request", (rq) => { const u = rq.url(); if (recPhase && /youtube-whip|firestore|proofLive|hiveLive/i.test(u)) net.push(rq.method() + " " + u); });
    await p.goto(`http://127.0.0.1:${port}/prove.html?sig=local`, { waitUntil: "domcontentloaded" }); await p.waitForTimeout(1200);
    await p.evaluate(() => window.ZabProve.setUser({ uid: "t-ux", displayName: "T" }));
    await p.evaluate(() => window.ZabProve.startCamera()); await p.waitForTimeout(2500);
    const vis = (sel) => p.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const cs = getComputedStyle(e); return !e.hidden && cs.display !== "none" && cs.visibility !== "hidden"; }, sel);
    const setup = ["#coverPillLive", "#proveBcastMode", "#hiveWallOptRow", "#proveStopBtn"];
    const before = {}; for (const s of setup) before[s] = await vis(s);
    const pad = await p.evaluate(() => getComputedStyle(document.querySelector("#proveWrap .prove-controls")).paddingBottom);
    check("browser: pre-live setup controls visible before recording", Object.values(before).every(Boolean), JSON.stringify(before));
    check(`browser: phone bottom padding of controls is small (no 72px spacer): ${pad}`, parseFloat(pad) < 40);
    const badges = await p.evaluate(() => [...document.querySelectorAll("#proveBcastMode .plat-badge")].map((b) => b.getAttribute("data-plat") + ":" + b.getAttribute("aria-pressed")));
    check("browser: five platform badges, Built-in pressed", badges.length === 5 && badges[0] === "builtin:true", JSON.stringify(badges));
    await p.click("#proveModeTwitch"); await p.click("#proveModeKick");
    const plats = await p.evaluate(() => window.ZabProve.plats());
    check("browser: tapping Twitch and Kick adds them alongside Built-in", plats.builtin && plats.twitch && plats.kick && !plats.youtube, JSON.stringify(plats));
    // Record-only
    recPhase = true;
    await p.click("#proveClipBtn"); await p.waitForTimeout(1500);
    const rec = {}; for (const s of setup.concat(["#proofLiveBtn"])) rec[s] = await vis(s);
    const rst = await p.evaluate(() => { const s = window.ZabProve._state, w = document.getElementById("proveWrap"); return { rec: !!s.clip, isRec: w.classList.contains("is-rec"), caster: !!s.caster, whip: !!s.whip, code: s.code || "", label: document.querySelector("#proveClipBtn .pv-ic-lbl").textContent, mute: !document.getElementById("proveMuteBtn").hidden, clock: !document.getElementById("proveStrip").hidden, exit: !document.getElementById("proveExitX").hidden }; });
    check("browser: Record-only hides setup controls and Go live", Object.values(rec).every((v) => v === false), JSON.stringify(rec));
    check("browser: Record-only records without any broadcast (no caster, no WHIP, no code) and shows Stop recording + Mute, clock and Exit", rst.rec && rst.isRec && !rst.caster && !rst.whip && !rst.code && rst.label === "Stop recording" && rst.mute && rst.clock && rst.exit && net.length === 0, JSON.stringify({ rst, net }));
    await p.waitForTimeout(1500);
    await p.click("#proveClipBtn"); await p.waitForTimeout(1500);
    recPhase = false;
    const after = {}; for (const s of setup.concat(["#proofLiveBtn"])) after[s] = await vis(s);
    const ast = await p.evaluate(() => ({ box: !document.getElementById("clipBox").hidden, isRec: document.getElementById("proveWrap").classList.contains("is-rec"), label: document.querySelector("#proveClipBtn .pv-ic-lbl").textContent, size: window.ZabProve._state.clipFile && window.ZabProve._state.clipFile.size }));
    check("browser: Stop recording restores setup controls and shows the Share / Save clip box", Object.values(after).every(Boolean) && ast.box && !ast.isRec && ast.label === "Record" && ast.size > 0, JSON.stringify({ after, ast }));
    // live clear-out (Built-in over local signaling)
    await p.evaluate(() => { const d = document.getElementById("clipDoneBtn"); if (d) d.click(); });
    await p.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
    await p.evaluate(() => window.ZabProve.goLive()); await p.waitForTimeout(3000);
    const lv = {}; for (const s of setup.concat(["#proveConsentLine"])) lv[s] = await vis(s);
    const lst = await p.evaluate(() => { const s = window.ZabProve._state; return { live: !!(s.caster || s.whip), isLive: document.getElementById("proveWrap").classList.contains("is-live"), clip: !!s.clip, auto: !!(s.clip && s.clip.auto), end: document.getElementById("proofLiveBtn").textContent, clipLbl: document.querySelector("#proveClipBtn .pv-ic-lbl").textContent, mute: !document.getElementById("proveMuteBtn").hidden }; });
    if (lst.live) {
      check("browser: live hides every setup control; End stream, Mute, Save clip stay", Object.values(lv).every((v) => v === false) && lst.isLive && lst.end === "End stream" && lst.mute && (lst.clipLbl === "Save clip" || lst.clipLbl === "Stop & save clip"), JSON.stringify({ lv, lst }));
      check("browser: Go live auto-starts the full-duration recording", lst.clip && lst.auto, JSON.stringify(lst));
      await p.waitForTimeout(1500);
      await p.evaluate(() => window.ZabProve.goOffline()); await p.waitForTimeout(2000);
      const end = {}; for (const s of setup) end[s] = await vis(s);
      const est = await p.evaluate(() => ({ box: !document.getElementById("clipBox").hidden, size: window.ZabProve._state.clipFile && window.ZabProve._state.clipFile.size, isLive: document.getElementById("proveWrap").classList.contains("is-live") }));
      check("browser: End stream restores setup controls and finishes the full-duration clip into the Share / Save box", Object.values(end).every(Boolean) && !est.isLive && est.box && est.size > 0, JSON.stringify({ end, est }));
    } else {
      check("browser: Built-in Go live started over local signaling (needed for live clear-out check)", false, JSON.stringify(lst));
    }
    check("browser: no page errors on prove", errs.length === 0, errs.join(" | "));
  } finally { await b.close(); srv.close(); }
}
browser().catch((e) => check("browser pass ran", false, String(e && e.stack || e))).then(() => {
  const failed = R.filter((x) => !x).length;
  console.log(`\n${R.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
});
