// Live Now in the Hive + Share + Save clip (Dec 21, 2026, local). Static + pure-function checks, plus a headless browser pass when playwright is available.
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
const rd = (f) => fs.readFileSync(path.join(root, f), "utf8");
const idx = rd("index.html"), page = rd("prove.html"), js = rd("prove-stream.js"), rules = rd("firestore.rules"), wall = rd("hive-live-wall.js");
const PS = require("../prove-stream.js"), H = require("../hive-live-wall.js");
const R = []; const check = (n, ok, why) => { console.log((ok ? "PASS" : "FAIL") + "  " + n + (ok || !why ? "" : " :: " + why)); R.push(!!ok); };

// ---- home: Live Now in the Hive ----
check("index: Live Now in the Hive section with heading, list, calm empty state and first-live button", /<section id="hiveLiveWall"/.test(idx) && /Live Now in the Hive<\/h2>/.test(idx) && /id="hlwList"/.test(idx) && /No one is live in the Hive right now\. Be the first to go live\./.test(idx) && /id="hlwFirstBtn"/.test(idx));
check("index: empty wall sits right below the logo lockup and quick tiles", idx.indexOf('class="home-lockup"') < idx.indexOf('class="home-games"') && idx.indexOf('class="home-games"') < idx.indexOf('id="hiveLiveWall"') && idx.indexOf('id="hiveLiveWall"') < idx.indexOf('id="tutsGapGames"'));
check("wall: when anyone is live the section moves above the quick tiles; empty returns below them", /function placeWall\(live\)/.test(wall) && /insertBefore\(wall, games\)/.test(wall) && /insertBefore\(wall, games\.nextSibling\)/.test(wall));
check("index: loads hive-live-wall.js and binds it to Firestore (hiveLive read)", /<script src="\/hive-live-wall\.js"><\/script>/.test(idx) && /window\.ZabHiveWall\.bind\(window\.ZabHiveWallFs\)/.test(idx));
check("index: hive-live-wall.js loads before the Firebase module, and bind queues ZabHiveWallFs if the script is late", idx.indexOf('<script src="/hive-live-wall.js"></script>') < idx.indexOf('<script type="module">') && /window\.ZabHiveWallPending = window\.ZabHiveWallFs/.test(idx) && /ZabHiveWallPending \|\| root\.ZabHiveWallFs/.test(wall));
check("wall: pending serverTimestamp (null updatedAt) still counts as a fresh live entry", H.isFresh({ updatedAt: null }, Date.now()) && H.entryFrom("ABCDE", { code: "ABCDE", pic: "/zd-square.png", viewers: 1, startedAt: null, updatedAt: null }).updatedAt === null);
check("publisher: prove.html passes db, doc, setDoc, updateDoc, deleteDoc, serverTimestamp into ZabProve.setFirestore", /setFirestore\(\{ db, auth, doc: fs\.doc/.test(page) && /updateDoc: fs\.updateDoc/.test(page) && /deleteDoc: fs\.deleteDoc/.test(page) && /serverTimestamp: fs\.serverTimestamp/.test(page));
check("publisher: Hive wall write errors surface in the live note instead of failing silently", /Hive live wall listing failed/.test(js) && /wallUid\(\)/.test(js));
check("publisher: wall pictures always satisfy hiveLive hPicOk", PS.wallPicFrom("/zd-square.png") === "/zd-square.png" && PS.wallPicFrom("https://evil.example/x.png") === "/zd-square.png" && /zd-square\.png/.test(js));
check("viewer: watch video is autoplay, playsinline, muted, with a Turn sound on button; late Firestore still starts the viewer", /id="proofWatchVid" autoplay playsinline muted/.test(page) && /Turn sound on/.test(page) && /if \(S\.watchWait\) startViewer\(S\.watchWait\)/.test(js));
check("home featured player plays the live feed inline, with Unmute, Minimize/Expand, and Fullscreen", /hlw-feed/.test(wall) && /video\.muted = true/.test(wall) && /Unmute/.test(wall) && /Minimize/.test(wall) && /Expand/.test(wall) && /Fullscreen/.test(wall) && /playsinline/.test(wall) && /stopFeed/.test(wall) && /IntersectionObserver/.test(wall) && /id="hlwSpot"/.test(idx));
check("home cards keep a Watch live link to the native feed", /Watch live/.test(wall) && /\/prove\.html\?watch=/.test(wall) && /Live face-covered streams play here automatically/.test(idx));
check("rotation: 45 s default, wrap-around next/prev, and queue label", H.ROTATE_MS === 45000 && H.nextRotateIndex(0, 3, 1) === 1 && H.nextRotateIndex(2, 3, 1) === 0 && H.nextRotateIndex(0, 3, -1) === 2 && H.rotateLabel(0, 3, false) === "1 of 3 · Auto-rotating" && H.rotateLabel(1, 3, true) === "2 of 3 · Paused" && H.rotateLabel(0, 1, false) === "");
check("rotation: Next, Prev, Pause rotation, queue tap, and teardown on switch", /Pause rotation/.test(wall) && /Resume rotation/.test(wall) && /hlwPrev/.test(wall) && /hlwNext/.test(wall) && /pickCode/.test(wall) && /stopAllFeeds/.test(wall) && /already pinned on this streamer/.test(wall));
check("index: squared broadcast-monitor geometry and monospace clock readouts, cream plate", /#hiveLiveWall \.hlw-plate\{[^}]*border:2px solid #17202A;border-radius:4px/.test(idx) && /hlw-clock-num\{[^}]*ui-monospace/.test(idx) && /#hiveLiveWall \.hlw-plate\{[^}]*background:#FFFDF7/.test(idx));
check("index: desktop spotlight uses a side-by-side stage so controls fit a 1280x800 screen", /@media \(min-width:900px\)\{[^}]*#hiveLiveWall \.hlw-spot\{display:grid;grid-template-columns:minmax\(280px,1\.15fr\) minmax\(240px,\.85fr\)/.test(idx) && /#hiveLiveWall \.hlw-spot \.hlw-stage\{aspect-ratio:16\/9;max-height:280px\}/.test(idx));
check("wall: watch links use prove.html's existing ?watch=CODE param", H.watchHref("ABCDE") === "/prove.html?watch=" + "ABCDE" && PS.watchCodeFromUrl("?watch=ABCDE") === "ABCDE");
{
  const now = 1000000;
  const rows = [H.entryFrom("ABCDE", { code: "ABCDE", pic: "/za-honey-tile.png", viewers: 3, startedAt: now - 65000, updatedAt: now - 5000 }),
    H.entryFrom("FGHJK", { code: "FGHJK", pic: "javascript:alert(1)", viewers: -2, startedAt: now - 1000, updatedAt: now - 120000 }),
    H.entryFrom("bad!", { code: "bad!" }), H.entryFrom("MNPQR", { code: "ZZZZZ", pic: "/zd-square.png" })];
  const act = H.activeEntries(rows.filter(Boolean), now);
  check("wall: stale heartbeat (> 90 s) is hidden; bad codes and mismatched code fields are dropped", rows[2] === null && rows[3] === null && act.length === 1 && act[0].code === "ABCDE");
  check("wall: unsafe picture sources fall back to the Zabbadat logo; viewers never negative", rows[1].pic === "/zd-square.png" && rows[1].viewers === 0);
  check("wall: proof clock format mm:ss", H.fmtClock(65000) === "01:05" && H.viewersText(1) === "1 viewer" && H.viewersText(3) === "3 viewers");
  check("wall: heartbeat every 20 s, stale after 90 s", H.HEARTBEAT_MS === 20000 && H.STALE_MS === 90000 && PS.WALL_HEARTBEAT_MS === 20000);
}

// ---- rules ----
{
  const i = rules.indexOf("match /hiveLive/{code}"), end = rules.indexOf("match /{document=**}");
  const blk = i > 0 ? rules.slice(i, end) : "";
  check("rules: hiveLive block exists before the deny-all catch-all", i > 0 && i < end);
  check("rules: anyone can read the public live directory", /allow read: if true;/.test(blk));
  check("rules: only the signed-in caster creates their own entry", /allow create: if request\.auth != null[^;]*hn\(\)\.uid == request\.auth\.uid/.test(blk));
  check("rules: only the owner updates (uid and startedAt fixed) and only the owner deletes", /allow update: if request\.auth != null && resource\.data\.uid == request\.auth\.uid/.test(blk) && /hn\(\)\.uid == resource\.data\.uid && hn\(\)\.startedAt == resource\.data\.startedAt/.test(blk) && /allow delete: if request\.auth != null && resource\.data\.uid == request\.auth\.uid;/.test(blk));
  check("rules: shape-checked fields, server timestamps, picture size cap", /hasOnly\(\['uid','code','pic','viewers','startedAt','updatedAt'\]\)/.test(blk) && /hn\(\)\.startedAt == request\.time && hn\(\)\.updatedAt == request\.time/.test(blk) && /p\.size\(\) <= 60000/.test(blk));
  check("rules: hPicOk uses a Firebase-safe double-backslash before the file extension", /p\.matches\('\^\/\[A-Za-z0-9\._\/-\]\+\\\\.\(png\|webp\|jpe\?g\)\$'\)/.test(blk) && !/p\.matches\('\^\/\[A-Za-z0-9\._\/-\]\+\\\.\(png\|webp\|jpe\?g\)\$'\)/.test(blk));
  check("rules: existing proofLive rules untouched (no delete on proofLive)", /match \/proofLive\/\{code\}[\s\S]*?allow delete: if false;/.test(rules));
}

// ---- prove: opt-in toggle ----
check("prove: Hive live wall switch 'List on the Hive live wall so anyone on zabbadat.com can watch', checked by default, with helper line", /<button type="button" class="hive-opt" id="hiveWallOptRow" role="switch" aria-checked="true" aria-describedby="hiveWallOptHint">/.test(page) && /List on the Hive live wall so anyone on zabbadat\.com can watch/.test(page) && /On by default\. Turn it off to stay link-only/.test(page) && /opt\.setAttribute\("aria-checked", "true"\)/.test(js));
check("prove: listing only when opted in and live; heartbeat; removed on End stream, Stop and exit, and leaving the page", /function wallSync\(\) \{ if \(S\.code && wallOptedIn\(\)\) wallPublish\(\); else wallRemove\(\); \}/.test(js) && /if \(p2p && S\.code\) wallSync\(\);/.test(js) && /async function goOffline\(\) \{ finishLiveClip\(\); wallRemove\(\);/.test(js) && /if \(S\.clip\) stopClip\(\); wallRemove\(\);/.test(js) && /\} wallRemove\(\); \}\);/.test(js) && /F\.deleteDoc\(F\.doc\(F\.db, WALL_COLL, code\)\)/.test(js) && /deleteDoc: fs\.deleteDoc/.test(page));
check("prove: directory entry carries uid, code, pic, viewers, startedAt, updatedAt in hiveLive/{code}", /F\.setDoc\(F\.doc\(F\.db, WALL_COLL, code\), \{ uid: uid, code: code, pic: wallPic\(\), viewers:/.test(js) && /function wallUid\(/.test(js) && PS.WALL_COLL === "hiveLive");
check("prove: directory picture is a site path or a small JPEG thumbnail (never a huge upload)", PS.wallPicFrom("/za-honey-tile.png") === "/za-honey-tile.png" && PS.wallPicFrom("data:image/png;base64,AAAA", "data:image/jpeg;base64,/9j/") === "data:image/jpeg;base64,/9j/" && PS.wallPicFrom("https://evil.example/x.png") === "/zd-square.png");

// ---- Share ----
check("prove: Share button next to Copy in the live box", /id="proofCopy">Copy<\/button> <button type="button" id="proofShare">[\s\S]*?Share<\/span><\/button>/.test(page) && /\$\("proofShare"\)[\s\S]{0,80}shareLink/.test(js));
check("share: native share sheet when navigator.share exists, else copy the link with 'Link copied.'", PS.sharePlan({ share() {} }) === "share" && PS.sharePlan({}) === "copy" && PS.sharePlan(undefined) === "copy" && /note\("liveNote", msg \|\| "Link copied\."\)/.test(js));
check("share: payload text is 'Watch my face-covered live stream on Zabbadat' plus the watch URL", PS.sharePayload("https://www.zabbadat.com/prove.html?watch=ABCDE").text === "Watch my face-covered live stream on Zabbadat" && PS.sharePayload("u").url === "u");
check("share: cancelling the native sheet is not treated as an error", PS.isShareCancel({ name: "AbortError" }) && !PS.isShareCancel({ name: "NotAllowedError", message: "denied" }));
check("share: platform row with inline SVG icons for X, TikTok, Instagram, YouTube; X opens a prefilled intent", ['x', 'tiktok', 'instagram', 'youtube'].every((p) => new RegExp('data-share-platform="' + p + '"[^>]*><svg').test(page)) && /^https:\/\/x\.com\/intent\/tweet\?text=Watch%20my%20face-covered%20live%20stream%20on%20Zabbadat&url=/.test(PS.platformShareUrl("x", "https://www.zabbadat.com/prove.html?watch=ABCDE")));
check("icons: Share and Record/Save clip inline SVGs; no external icon CDN", /id="proofShare"><svg class="pv-ic"/.test(page) && /id="proveClipBtn"[^>]*><svg class="pv-ic"/.test(page) && !/font-?awesome|cdnjs|unpkg\.com\/.*(icon|svg)|simpleicons/i.test(page));

// ---- Save clip ----
{
  const start = js.slice(js.indexOf("function startClip("), js.indexOf("function stopClip()"));
  check("clip: records #proofOut.captureStream(30) (the covered output canvas), never the raw camera stream", /var out = \$\("proofOut"\)/.test(start) && /out\.captureStream\(CLIP_FPS\)/.test(start) && PS.CLIP_FPS === 30 && !/S\.vid\.captureStream|S\.snap\.captureStream/.test(start));
  const cv = { id: "canvas" }, rawV = { id: "rawVideo" }, mic = { id: "mic" };
  const cs = { getVideoTracks: () => [cv] }, raw = { getVideoTracks: () => [rawV], getAudioTracks: () => [mic] };
  const on = PS.clipTracks(cs, raw, false), off = PS.clipTracks(cs, raw, true);
  check("clip: tracks = covered canvas video + mic when unmuted; video only when muted; raw camera video never included", on.length === 2 && on[0] === cv && on[1] === mic && off.length === 1 && off[0] === cv && on.indexOf(rawV) < 0);
  check("clip: mp4 when supported, else webm; file names match", PS.pickClipType({ isTypeSupported: (t) => /mp4/.test(t) }) === "video/mp4;codecs=avc1,mp4a.40.2" && PS.pickClipType({ isTypeSupported: (t) => t === "video/webm" }) === "video/webm" && /\.mp4$/.test(PS.clipFileName("video/mp4")) && /\.webm$/.test(PS.clipFileName("video/webm;codecs=vp8")));
  check("clip: unsupported browser gets a clear status note", !PS.clipSupported({}) && /This browser can't save clips/.test(js));
  check("clip: Record / Stop recording toggle (Record-only mode) and Save clip / Stop & save clip while live, in the full-screen controls", /id="proveClipBtn"/.test(page) && /S\.clip \? "Stop recording" : "Record"/.test(js) && /S\.clip \? "Stop & save clip" : "Save clip"/.test(js) && page.indexOf('id="proveWrap"') < page.indexOf('id="proveClipBtn"'));
  check("clip: finished clip offers one-tap native file share (navigator.canShare({ files }) + navigator.share({ files: [file], title: \"Zabbadat\" })) like rec.js, plus Save (download)", PS.canShareClipFile({ canShare: () => true, share() {} }, {}) && !PS.canShareClipFile({ share() {} }, {}) && /root\.navigator\.share\(\{ files: \[file\], title: "Zabbadat", text: SHARE_TEXT \}\)/.test(js) && /id="clipShareBtn"/.test(page) && /id="clipSaveLink" download/.test(page));
}
check("prove: static OG / Twitter card tags with og-zd-v2.png 1200x630", /property="og:image" content="https:\/\/www\.zabbadat\.com\/og-zd-v2\.png"/.test(page) && /name="twitter:card" content="summary_large_image"/.test(page) && /og:image:width" content="1200"/.test(page));
  check("clip: WebM fallback tells the member some apps need MP4", /Saved as WebM\. Some apps need MP4\./.test(js));
  check("share: platform buttons are honest (Copy link and open TikTok / Instagram / YouTube; never Post to)", /aria-label="Copy link and open TikTok"/.test(page) && /aria-label="Copy link and open Instagram"/.test(page) && /aria-label="Copy link and open YouTube"/.test(page) && !/Post to (TikTok|Instagram|YouTube)/.test(page));
  check("brand spelled Zabbadat only in new code; separate from Washers (no washers path touched)", !/Zabadat/.test(page + wall) && (idx.match(/Zabadat/g) || []).length === (require("child_process").execSync("git show origin/main:index.html", { cwd: root }).toString().match(/Zabadat/g) || []).length && !/washers/i.test(wall) && !/hiveLive/.test(rd("washers-live-controls.js")));

async function browser() {
  let pw = null; for (const p of ["/workspace/pwtools/node_modules/playwright", "playwright"]) { try { pw = require(p); break; } catch (e) {} }
  if (!pw || !fs.existsSync("/usr/bin/google-chrome")) { console.log("SKIP  browser pass (playwright or chrome missing)"); return; }
  const http = require("http");
  const types = { ".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".css": "text/css", ".webp": "image/webp", ".ico": "image/x-icon" };
  const srv = http.createServer((q, r) => { let f = decodeURIComponent(q.url.split("?")[0]); if (f === "/") f = "/index.html"; const fp = path.join(root, f); fs.readFile(fp, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { "content-type": types[path.extname(fp)] || "application/octet-stream" }); r.end(d); }); }).listen(0);
  const port = srv.address().port;
  const b = await pw.chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"], headless: true });
  try {
    const c = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await c.newPage(); const errs = [];
    p.on("pageerror", (e) => errs.push(String(e)));
    await p.goto("http://127.0.0.1:" + port + "/", { waitUntil: "domcontentloaded" }); await p.waitForTimeout(2500);
    const empty = await p.evaluate(() => { const s = document.getElementById("hiveLiveWall"); const e = document.getElementById("hlwEmpty"); const games = document.querySelector(".home-games"); return { has: !!s, emptyShown: e && !e.hidden, count: s && s.getAttribute("data-live-count"), overflow: document.documentElement.scrollWidth > window.innerWidth, belowTiles: !!(games && s && games.nextElementSibling === s) }; });
    check("browser: home shows the Live Now section with the calm empty state and no horizontal overflow (390)", empty.has && empty.emptyShown && empty.count === "0" && !empty.overflow && empty.belowTiles, JSON.stringify(empty));
    const live = await p.evaluate(() => { const now = Date.now(); window.ZabHiveWall.render([{ id: "ABCDE", code: "ABCDE", pic: "/za-honey-tile.png", viewers: 2, startedAt: now - 75000, updatedAt: now }, { id: "FGHJK", code: "FGHJK", pic: "/zd-v2-icon-512.png", viewers: 1, startedAt: now - 5000, updatedAt: now - 200000 }]);
      const spot = document.getElementById("hlwSpot"); const v = spot && spot.querySelector("video.hlw-feed"); const games = document.querySelector(".home-games"); const wall = document.getElementById("hiveLiveWall");
      return { n: document.querySelectorAll("#hlwList .hlw-card").length, href: document.getElementById("hlwSpotWatch") && document.getElementById("hlwSpotWatch").getAttribute("href"), clock: document.getElementById("hlwSpotClock") && document.getElementById("hlwSpotClock").textContent, viewers: document.getElementById("hlwSpotViewers") && document.getElementById("hlwSpotViewers").textContent, emptyHidden: document.getElementById("hlwEmpty").hidden, video: !!(v && v.muted && v.autoplay), fold: spot && spot.querySelector(".hlw-fold") && spot.querySelector(".hlw-fold").textContent, mute: spot && spot.querySelector(".hlw-mute") && spot.querySelector(".hlw-mute").textContent, full: spot && spot.querySelector(".hlw-full") && spot.querySelector(".hlw-full").textContent, featured: window.ZabHiveWall.featuredCode(), starts: window.ZabHiveWall.feedStarts(), aboveTiles: !!(wall && games && wall.nextElementSibling === games), rotHidden: document.getElementById("hlwRot") && document.getElementById("hlwRot").hidden }; });
    check("browser: listed fresh stream pins one featured inline muted autoplay feed (stale hidden) with Minimize, Unmute, Fullscreen, Watch live, clock, viewers, and sits above the tiles", live.n === 0 && live.href === "/prove.html?watch=ABCDE" && /^01:1[5-9]$/.test(live.clock) && live.viewers === "2 viewers" && live.emptyHidden && live.video && live.fold === "Minimize" && live.mute === "Unmute" && live.full === "Fullscreen" && live.featured === "ABCDE" && live.aboveTiles && live.rotHidden, JSON.stringify(live));
    const pinned = await p.evaluate(() => { const starts = window.ZabHiveWall.feedStarts(); const now = Date.now(); window.ZabHiveWall.render([{ id: "ABCDE", code: "ABCDE", pic: "/za-honey-tile.png", viewers: 3, startedAt: now - 76000, updatedAt: now }]); return { featured: window.ZabHiveWall.featuredCode(), startsNow: window.ZabHiveWall.feedStarts(), startsWas: starts, viewers: document.getElementById("hlwSpotViewers").textContent }; });
    check("browser: one live streamer stays pinned with no extra reconnect on heartbeat", pinned.featured === "ABCDE" && pinned.startsNow === pinned.startsWas && pinned.viewers === "3 viewers", JSON.stringify(pinned));
    const folded = await p.evaluate(() => { document.querySelector("#hlwSpot .hlw-fold").click(); const card = document.getElementById("hlwSpot"); return { min: card.classList.contains("is-min"), label: card.querySelector(".hlw-fold").textContent }; });
    check("browser: Minimize collapses the inline feed and the button becomes Expand", folded.min && folded.label === "Expand", JSON.stringify(folded));
    const opened = await p.evaluate(() => { document.querySelector("#hlwSpot .hlw-fold").click(); const card = document.getElementById("hlwSpot"); return { min: card.classList.contains("is-min"), label: card.querySelector(".hlw-fold").textContent }; });
    check("browser: Expand restores the inline live feed", !opened.min && opened.label === "Minimize", JSON.stringify(opened));
    const multi = await p.evaluate(() => { const now = Date.now(); window.ZabHiveWall.setRotateMs(80); window.ZabHiveWall.render([
      { id: "ABCDE", code: "ABCDE", pic: "/za-honey-tile.png", viewers: 2, startedAt: now - 75000, updatedAt: now },
      { id: "HJKMN", code: "HJKMN", pic: "/zd-square.png", viewers: 1, startedAt: now - 20000, updatedAt: now },
      { id: "PQRST", code: "PQRST", pic: "/zd-v2-icon-512.png", viewers: 4, startedAt: now - 9000, updatedAt: now }]);
      return { n: document.querySelectorAll("#hlwList .hlw-card").length, label: document.getElementById("hlwRotLabel").textContent, featured: window.ZabHiveWall.featuredCode(), pause: document.getElementById("hlwPause").textContent, prev: document.getElementById("hlwPrev").textContent, next: document.getElementById("hlwNext").textContent, feeds: window.ZabHiveWall.feedCount() }; });
    check("browser: 3 live streamers show queue, queue position · Auto-rotating, Prev/Next/Pause, and at most one featured feed", multi.n === 3 && /[1-3] of 3 · Auto-rotating/.test(multi.label) && multi.pause === "Pause rotation" && multi.prev === "Prev" && multi.next === "Next" && multi.feeds <= 1, JSON.stringify(multi));
    const stepped = await p.evaluate(() => { const before = window.ZabHiveWall.featuredCode(); const stops = window.ZabHiveWall.feedStops(); document.getElementById("hlwNext").click(); return { before: before, after: window.ZabHiveWall.featuredCode(), label: document.getElementById("hlwRotLabel").textContent, stopsWas: stops, stopsNow: window.ZabHiveWall.feedStops(), feeds: window.ZabHiveWall.feedCount() }; });
    check("browser: Next switches the featured streamer and tears down the previous feed", stepped.after !== stepped.before && /[1-3] of 3 · Auto-rotating/.test(stepped.label) && stepped.stopsNow >= stepped.stopsWas && stepped.feeds <= 1, JSON.stringify(stepped));
    const tapped = await p.evaluate(() => { const want = window.ZabHiveWall.featuredCode() === "PQRST" ? "ABCDE" : "PQRST"; document.querySelector('#hlwList .hlw-card[data-code="' + want + '"] .hlw-pick').click(); return { want: want, featured: window.ZabHiveWall.featuredCode(), on: document.querySelector('#hlwList .hlw-card[data-code="' + want + '"]').classList.contains("is-on"), feeds: window.ZabHiveWall.feedCount() }; });
    check("browser: tapping a queue streamer switches the featured player immediately", tapped.featured === tapped.want && tapped.on && tapped.feeds <= 1, JSON.stringify(tapped));
    const paused = await p.evaluate(async () => { document.getElementById("hlwPause").click(); const code = window.ZabHiveWall.featuredCode(); await new Promise((r) => setTimeout(r, 220)); return { paused: window.ZabHiveWall.rotatePaused(), same: window.ZabHiveWall.featuredCode() === code, label: document.getElementById("hlwRotLabel").textContent, btn: document.getElementById("hlwPause").textContent }; });
    check("browser: Pause rotation holds the featured streamer", paused.paused && paused.same && /Paused/.test(paused.label) && paused.btn === "Resume rotation", JSON.stringify(paused));
    const rotated = await p.evaluate(async () => { document.getElementById("hlwPause").click(); const code = window.ZabHiveWall.featuredCode(); window.ZabHiveWall.setRotateMs(80); await new Promise((r) => setTimeout(r, 220)); return { paused: window.ZabHiveWall.rotatePaused(), changed: window.ZabHiveWall.featuredCode() !== code, feeds: window.ZabHiveWall.feedCount() }; });
    check("browser: auto-rotation advances the featured streamer and keeps a single feed", !rotated.paused && rotated.changed && rotated.feeds <= 1, JSON.stringify(rotated));
    check("browser: no page errors on home", errs.length === 0, errs.join(" | "));

    const p2 = await c.newPage(); const errs2 = []; p2.on("pageerror", (e) => errs2.push(String(e)));
    await p2.addInitScript(() => {
      window.__cap = []; const orig = HTMLCanvasElement.prototype.captureStream;
      HTMLCanvasElement.prototype.captureStream = function (f) { window.__cap.push({ id: this.id, fps: f }); return orig.call(this, f); };
      window.__shared = [];
      Object.defineProperty(navigator, "share", { value: (d) => { window.__shared.push(d); return Promise.resolve(); }, configurable: true });
      Object.defineProperty(navigator, "canShare", { value: (d) => !!(d && d.files), configurable: true });
    });
    await p2.goto("http://127.0.0.1:" + port + "/prove.html", { waitUntil: "domcontentloaded" }); await p2.waitForTimeout(1500);
    await p2.evaluate(() => { window.ZabProve.setUser({ uid: "t-clip", displayName: "T" }); });
    await p2.evaluate(() => window.ZabProve.startCamera()); await p2.waitForTimeout(2500);
    const st = await p2.evaluate(() => ({ running: window.ZabProve._state.running, clipShown: !document.getElementById("proveClipBtn").hidden, optShown: !document.getElementById("hiveWallOptRow").hidden, optChecked: document.getElementById("hiveWallOptRow").getAttribute("aria-checked") === "true" }));
    check("browser: camera on -> Save clip button and Hive wall toggle visible, toggle checked by default", st.running && st.clipShown && st.optShown && st.optChecked, JSON.stringify(st));
    await p2.click("#proveClipBtn"); await p2.waitForTimeout(2500);
    const rec = await p2.evaluate(() => ({ label: document.querySelector("#proveClipBtn .pv-ic-lbl").textContent, cap: window.__cap.slice() }));
    check("browser: recording starts from #proofOut at 30 fps only", rec.label === "Stop recording" && rec.cap.some((x) => x.id === "proofOut" && x.fps === 30) && rec.cap.every((x) => x.id === "proofOut"), JSON.stringify(rec));
    await p2.click("#proveClipBtn"); await p2.waitForTimeout(1500);
    const done = await p2.evaluate(() => { const s = window.ZabProve._state; return { box: !document.getElementById("clipBox").hidden, size: s.clipFile && s.clipFile.size, name: s.clipName, shareShown: !document.getElementById("clipShareBtn").hidden, dl: document.getElementById("clipSaveLink").getAttribute("download") }; });
    check("browser: stopping makes a non-empty covered clip with Share clip + Save clip", done.box && done.size > 0 && done.shareShown && /^zabbadat-clip-.*\.(mp4|webm)$/.test(done.dl || ""), JSON.stringify(done));
    await p2.click("#clipShareBtn"); await p2.waitForTimeout(300);
    const sh = await p2.evaluate(() => window.__shared.map((d) => ({ files: d.files && d.files.length, title: d.title })));
    check("browser: Share clip opens native file share with the clip file and title Zabbadat", sh.length === 1 && sh[0].files === 1 && sh[0].title === "Zabbadat", JSON.stringify(sh));
    check("browser: no page errors on prove", errs2.length === 0, errs2.join(" | "));
  } finally { await b.close(); srv.close(); }
}
browser().then(() => { console.log("\n" + R.filter(Boolean).length + "/" + R.length + " passed"); process.exit(R.every(Boolean) ? 0 : 1); }, (e) => { console.log("FAIL  browser pass :: " + (e && e.stack || e)); process.exit(1); });
