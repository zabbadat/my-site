// Prove non-AI: Proof of any action (staged Dec 14, 2026). The home "Press prove non-AI" section opens a general any-action proof (prove.html), not push-ups:
// the cover always holds the face, the gate fails closed, the page never shows the raw camera, the entry handler, and the drafted Firestore rules.
const fs = require("fs"), path = require("path");
const PS = require("../prove-stream.js");
const R = []; const check = (n, ok, why) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !why ? "" : " :: " + why}`); R.push(!!ok); };
const K = (name, x, y, score = 0.9) => ({ name, x, y, score });
function body(cx, cy, s = 1, faceScore = 0.9) {
  return [K("nose", cx, cy, faceScore), K("left_eye", cx - 14 * s, cy - 12 * s, faceScore), K("right_eye", cx + 14 * s, cy - 12 * s, faceScore),
    K("left_ear", cx - 30 * s, cy - 5 * s, faceScore), K("right_ear", cx + 30 * s, cy - 5 * s, faceScore),
    K("left_shoulder", cx - 75 * s, cy + 95 * s), K("right_shoulder", cx + 75 * s, cy + 95 * s), K("left_hip", cx - 55 * s, cy + 260 * s), K("right_hip", cx + 55 * s, cy + 260 * s)];
}
const inside = (c, k, m = 0) => Math.hypot(k.x - c.x, k.y - c.y) + m <= c.r;
let allIn = true, n = 0;
for (const s of [0.5, 1, 1.6]) for (let cx = 120; cx <= 1160; cx += 130) for (let cy = 120; cy <= 420; cy += 75) {
  const kps = body(cx, cy, s), c = PS.coverFor(kps, 1280, 720); n++;
  if (!c) { allIn = false; continue; }
  for (const k of kps.slice(0, 5)) if (!inside(c, k, 60 * s * 0.5)) allIn = false;
}
check("cover holds every face point + half a head width (" + n + " poses)", allIn);
check("no keypoints -> no cover (blanket)", PS.coverFor([], 1280, 720) === null && PS.coverFor(null, 1280, 720) === null);
check("all keypoints low confidence -> no cover (blanket)", PS.coverFor(body(640, 300, 1, 0.05).map((k) => Object.assign({}, k, { score: 0.05 })), 1280, 720) === null);
const g = PS.createGate({ lockFrames: 2 }); const c1 = { x: 100, y: 100, r: 80 };
const a = g.step(c1), b = g.step(c1), m = g.step(null), d1 = g.step(c1), d2 = g.step({ x: 120, y: 100, r: 40 });
check("gate: first good frame blankets, second shows the cover, a miss blankets at once and must re-lock", a.mode === "blanket" && b.mode === "cover" && m.mode === "blanket" && d1.mode === "blanket" && d2.mode === "cover");
const code = PS.genCode(); check("codes: 5 chars, no 0/O/1/I; ?watch= parsed", PS.isValidCode(code) && !/[01OI]/.test(code) && PS.watchCodeFromUrl("?watch=" + code.toLowerCase()) === code && PS.watchCodeFromUrl("?watch=OOOOO") === "");
check("watch link points at /prove.html", PS.watchLink("ABCDE") === "https://www.zabbadat.com/prove.html?watch=ABCDE");
check("cover choice: a Brand Profile Picture pick is the cover; no pick, default logo or signed out -> the Zabbadat logo; account photo / unsafe URLs never",
  PS.coverChoice({ uid: "u" }, "/za-honey-tile.png").kind === "bpp" && [PS.coverChoice({ uid: "u" }, ""), PS.coverChoice({ uid: "u" }, PS.P.logo), PS.coverChoice(null, "/za-honey-tile.png")].every((c) => c.kind === "logo")
  && PS.coverChoice({ uid: "u", photoURL: "https://lh3.googleusercontent.com/a/x" }, "https://lh3.googleusercontent.com/a/x").kind === "logo" && PS.coverChoice({ uid: "u" }, "javascript:alert(1)").kind === "logo");
check("clock format: 0 -> 00:00, 65 s -> 01:05, 1 h 2 m 3 s -> 1:02:03", PS.fmtClock(0) === "00:00" && PS.fmtClock(65000) === "01:05" && PS.fmtClock(3723000) === "1:02:03");
check("any-action label, single action", PS.actionLabel() === "Any real action" && PS.ACTIONS.length === 1 && PS.ACTIONS[0].id === "any");
(async () => {
  if (typeof BroadcastChannel === "function") {
    const A = PS.localSig("zab-prove-test"), B = PS.localSig("zab-prove-test"); let seen = null;
    A.watchPeers("ABCDE", 0, "s", (l) => { if (l.length) seen = l; });
    await A.setCaster("ABCDE", "0", { uid: "u", live: true, sid: "s", facing: "user", updatedAt: A.ts() });
    await B.createPeer("ABCDE", "p1", { seat: 0, sid: "s", offer: "v=0 x", vIce: [], cIce: [] });
    await B.updatePeer("ABCDE", "p1", { vIce: B.append("c1") });
    await new Promise((r) => setTimeout(r, 120));
    check("local signaling: viewer's peer + ICE reach the caster tab", seen && seen[0].id === "p1" && seen[0].data.vIce.join() === "c1");
    A.close(); B.close();
  }
  const root = path.join(__dirname, ".."), page = fs.readFileSync(path.join(root, "prove.html"), "utf8"), idx = fs.readFileSync(path.join(root, "index.html"), "utf8"), js = fs.readFileSync(path.join(root, "prove-stream.js"), "utf8"), rules = fs.readFileSync(path.join(root, "firestore.rules"), "utf8");
  // hero + entry
  const hero = idx.slice(idx.indexOf('<div class="zh-title" id="zhTitle">'), idx.indexOf('<div class="zh-proof-row"'));
  check("hero (#zhTitle): eyebrow, the ONE h1 'where real movement resides', tagline, icon band; no button, and the proof statement is not a second h1", /<h1>Zabbadat — health equity, gamified wellness, and where real movement resides<\/h1>/.test(hero) && /<p class="zh-sub">Track &amp; promote your movement — build your brand<\/p>/.test(hero) && /zh-logo-band/.test(hero) && !/<button/.test(hero) && !/proveBtn/.test(hero) && (idx.match(/<h1[\s>]/g) || []).length === 1);
  const row = idx.slice(idx.indexOf('<div class="zh-proof-row"'), idx.indexOf('<section class="zh-prove-section"'));
  check("two-column row sits right after the icon band: LEFT the brand profile picture button, RIGHT 'Proof of humanity, non-AI' (a <p>, not an h1) with 'Proof of any action' under it", idx.indexOf('id="zhLogoSlot"') < idx.indexOf('id="proofRow"') && row.indexOf('id="proofPicBtn"') < row.indexOf('id="proofHead"') && /<p class="zh-proof-head" id="proofHead">Proof of humanity, non-AI<\/p>/.test(row) && /<p class="zh-proof-sub" id="proofSub">Proof of any action<\/p>/.test(row));
  check("full-screen picture view: role=dialog aria-modal, labelled by the statement, Close button, statement overlaid; Esc / tap-outside / Close close it; focus goes to Close and returns", /id="proofFs" role="dialog" aria-modal="true" aria-labelledby="proofFsHead"/.test(row) && /id="proofFsClose" aria-label="Close full-screen picture"/.test(row) && /<figcaption class="proof-fs-text">/.test(row) && /e\.key === "Escape"/.test(idx) && /closest\("\.proof-fs-fig"\)\) close\(\)/.test(idx) && /closeB\.focus\(\)/.test(idx) && /back\.focus/.test(idx));
  check("the row's picture is pfp.js pictureSrc() (Brand Profile Picture pick) with the Zabbadat logo default", /window\.ZabPfp\.pictureSrc\(\)/.test(idx) && /src="\/zd-square\.png"/.test(row));
  const sec = idx.slice(idx.indexOf('<section class="zh-prove-section"'), idx.indexOf('<p class="home-dict" id="homeDict">'));
  check("the prove non-AI section sits directly below the icon band and directly above p#homeDict, with the button 'Press prove non-AI' and a hint line", idx.indexOf('id="zhLogoSlot"') < idx.indexOf('id="proveSection"') && /<\/section>\s*$/.test(sec) && /<button class="btn zh-prove" id="proveBtn" type="button">Press prove non-AI<\/button>/.test(sec) && /id="proveHint">Go live doing any real action/.test(sec));
  const h = idx.slice(idx.indexOf('$("proveBtn").onclick'), idx.indexOf("\nfunction renderTutHistory()"));
  check("handler: not push-up specific (no heroGo, startPush or pushStartBtn); same requireSignIn gate with Practice; goes to /prove.html?start=1", !/heroGo|startPush|pushStartBtn/.test(h) && /requireSignIn\("prove", go, \{ practice: true \}\)/.test(h) && /\/prove\.html\?start=1/.test(h));
  // page
  const host = page.slice(page.indexOf('<section id="proofHost">'), page.indexOf('<section id="proofWatch"'));
  check("page: the streamer section has no live camera <video>; only the covered canvas", /<canvas id="proofOut"/.test(host) && !/<video/.test(host));
  check("page: sends only the output canvas (captureStream); raw video stays detached", /S\.out\.captureStream\(/.test(js) && !/appendChild\(v\)/.test(js) && !/appendChild\(S\.vid\)/.test(js));
  check("page: label 'Show any real action', Go live, one consent line (no checkbox), full screen from the tap with the cover on screen before the camera resolves", /id="proveLabel">Show any real action</.test(page) && /id="proofLiveBtn"[^>]*>Go live</.test(page) && /id="proveConsentLine"/.test(page) && !/type="checkbox"/.test(page)
    && (() => { const i = js.indexOf("async function startCamera"), gu = js.indexOf("getUserMedia", i), f = js.indexOf("setFs(true)", i), c = js.indexOf('compose("blanket"', i); return i > 0 && f > 0 && f < gu && c > 0 && c < gu; })());
  check("start: opens the camera with mic and retries video-only if the mic is denied; a starting guard blocks a double tap (camera and go live)", /getUserMedia\(\{ video: vc, audio: true \}\)/.test(js) && /audio: false/.test(js) && /if \(S\.running \|\| S\.starting\) return; S\.starting = true/.test(js) && /if \(!S\.running \|\| S\.liveBusy \|\| S\.caster \|\| S\.whip\) return;/.test(js));
  // full screen entry + exit (owner iPhone, Dec 14: small band instead of full screen, then stuck on the screen)
  { const sa = js.indexOf("async function stopAll"), se = js.indexOf("// -- going live --"), sbody = js.slice(sa, se), go = js.indexOf("async function goOffline"), gbody = js.slice(go, js.indexOf("function maybeAutoLive")), rl = js.indexOf("async function stopRelay"), rbody = js.slice(rl, js.indexOf("async function goLive"));
    const wrap = page.slice(page.indexOf('<div id="proveWrap"'), page.indexOf('<p class="small">One person per stream'));
    check("exit: an always-visible Exit button (#proveExitX) sits inside the full-screen wrap, shown only while it is full screen, and it calls stopAll (stops camera + stream, restores the page); Escape does too; no 'Exit full screen' toggle that leaves a hidden camera running", /<button[^>]*id=\"proveExitX\"[^>]*hidden/.test(wrap) && /\.prove-wrap\.cam-fs \.prove-exit:not\(\[hidden\]\)\{display:inline-flex;[^}]*position:absolute;top:calc\(10px \+ env\(safe-area-inset-top[^}]*z-index:10;[^}]*min-height:44px/.test(page) && /\.prove-exit\{display:none\}/.test(page) && /\$\("proveExitX"\); if \(xb\) xb\.addEventListener\("click", function \(\) \{ stopAll\(\); \}\)/.test(js) && /e\.key === \"Escape\" && S\.fs\) stopAll\(\)/.test(js) && !/proveFsBtn/.test(page + js) && /x = \$\("proveExitX"\); if \(x\) x\.hidden = !S\.fs/.test(js));
    check("exit is instant: stopAll puts the camera, clock and screen back BEFORE its first await, and only then ends the stream", sa > 0 && sbody.indexOf("setFs(false)") > 0 && sbody.indexOf("setFs(false)") < sbody.indexOf("await ") && sbody.indexOf("getTracks().forEach") < sbody.indexOf("await ") && /S\.gen\+\+; S\.starting = false; S\.liveBusy = false; S\.running = false;/.test(sbody) && (sbody.match(/await /g) || []).length === 1 && /await goOffline\(\)/.test(sbody));
    check("leaving never waits on the network: caster.stop is capped (3 s), the relay session DELETE is not awaited, the WHIP probe and offer have abort timeouts", /function capped\(p, ms\)/.test(js) && /await capped\(\(async function \(\) \{ return c\.stop\(\); \}\)\(\), 3000\)/.test(gbody) && !/await root\.fetch\(y\.session/.test(rbody) && /root\.fetch\(y\.session, \{ method: "DELETE", keepalive: true \}\)/.test(rbody) && /AbortController/.test(js) && /signal: ac \? ac\.signal : undefined/.test(js));
    check("leaving while the camera is opening or a go-live is pending cancels them: generation guard in startCamera, goLive and goRelay (late results are torn down, liveBusy is not left stuck)", /var gen = \+\+S\.gen/.test(js) && (js.match(/gen !== S\.gen/g) || []).length >= 7 && /async function goRelay\(gen\)/.test(js) && /goRelay\(gen\); if \(gen !== S\.gen\) return;/.test(js) && /if \(gen === S\.gen\) S\.liveBusy = false/.test(js));
    const css = page.slice(page.indexOf("<style>"), page.indexOf("</style>"));
    check("layout (iOS Safari): in full screen the output canvas is absolutely positioned over the stage (a percent height in a flex item collapses on Safari) and covers it edge to edge (object-fit cover, no letterbox strips), the stage fills the whole screen (absolute inset:0), the clock strip floats over it, the wrap is fixed inset:0", /\.prove-wrap\.cam-fs \.stage canvas\{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;/.test(css) && /\.prove-wrap\.cam-fs \.stage\{position:absolute;inset:0;/.test(css) && /\.prove-wrap\.cam-fs\{position:fixed!important;inset:0;/.test(css) && /\.prove-wrap\.cam-fs \.arcade-strip\{position:absolute;top:0;/.test(css));
    check("layout: in full screen the consent notice, Go live / Mute / Stop and exit and the live box float over the video as small translucent pills along the bottom (absolute, safe-area aware), not a panel under it; Exit is a 44px floating pill", /\.prove-wrap\.cam-fs \.prove-controls\{position:absolute;left:0;right:0;bottom:0;[^}]*env\(safe-area-inset-bottom,0px\)[^}]*background:none;pointer-events:none/.test(css) && /\.prove-wrap\.cam-fs \.prove-consent\{[^}]*background:rgba\(/.test(css) && /\.prove-wrap\.cam-fs \.live-box\{[^}]*background:rgba\(/.test(css) && !/\.prove-wrap\.cam-fs \.prove-controls\{flex:0 0 auto;background:#080612/.test(css) && /\.prove-wrap\.cam-fs \.prove-exit:not\(\[hidden\]\)\{[^}]*min-height:44px;min-width:44px;[^}]*background:rgba\(8,12,10,\.5\)/.test(css));
    check("upright phone gets an upright picture: portrait asks the camera for 720x1280 and the output frame starts upright, so the stream fills the screen instead of a small landscape band; landscape keeps 1280x720; on-frame text is sized from the narrow side and fitted", /root\.innerHeight > root\.innerWidth/.test(js) && /width: \{ ideal: 720 \}, height: \{ ideal: 1280 \}/.test(js) && /width: \{ ideal: 1280 \}, height: \{ ideal: 720 \}/.test(js) && /S\.out\.width = OW; S\.out\.height = OH;/.test(js) && (js.match(/Math\.min\(h, w \* 0\.5625\)/g) || []).length === 3 && /fitText\(x, why \|\| "Breathe in/.test(js));
  }
  check("signed in + consent remembered: the stream starts on its own as soon as the camera is on; first time one tap on Go live gives the consent", /function maybeAutoLive\(\)[^}]*hasConsent\(\)[^}]*goLive\(\)/.test(js) && /S\.starting = false; S\.autoTried = false; paintButtons\(\); paintConsent\(\); maybeAutoLive\(\)/.test(js) && /api\.setUser = function \(u\) \{[^}]*maybeAutoLive\(\)/.test(js) && /giveConsent\(\)/.test(js));
  check("relay: WHIP only through /.netlify/functions/youtube-whip?lane=prove with the composited output stream (never the raw camera); no stream key, no RTMP, no other lane in the page code", /WHIP_FN = "\/\.netlify\/functions\/youtube-whip\?lane=prove"/.test(js) && /startWhip\(S\.outStream/.test(js) && !/startWhip\(S\.raw/.test(js) && !/stream ?key\s*[:=]|rtmp:|lane=washers|lane=(?!prove)/i.test(js + page));
  check("prHitReset runs on every push-up/TUT set start (pushups and tut always re-armed)", /prHitReset\("pushups"\); prHitReset\("tut"\);/.test(idx));
  { const W = require("../netlify/functions/youtube-whip.js")._test, KEYS = ["LIVE_WHIP_URL", "LIVE_WHIP_USER", "LIVE_WHIP_PASSWORD", "LIVE_WHIP_PUBLISH_USER", "LIVE_WHIP_PUBLISH_PASSWORD", "LIVE_WHIP_URL_PROVE", "LIVE_WHIP_USER_PROVE", "LIVE_WHIP_PASSWORD_PROVE"];
    const saved = {}; KEYS.forEach((k) => { saved[k] = process.env[k]; delete process.env[k]; }); const savedFetch = global.fetch;
    const setEnv = (o) => { KEYS.forEach((k) => delete process.env[k]); Object.assign(process.env, o); };
    const ev = (o) => Object.assign({ httpMethod: "POST", headers: { origin: "https://www.zabbadat.com", "content-type": "application/json", host: "www.zabbadat.com" }, body: "{}", queryStringParameters: { lane: "prove" } }, o);
    let sent = []; global.fetch = async (u, init) => { sent.push({ u, init }); return { status: 201, text: async () => "v=0 answer", headers: { get: (k) => (k.toLowerCase() === "location" ? new URL(u).pathname + "/sess1" : k.toLowerCase() === "content-type" ? "application/sdp" : "") } }; };
    try {
      check("youtube-whip lane=prove: unset env -> { configured: false }; only lanes washers and prove; others refused", JSON.parse((await W.handler(ev())).body).configured === false && W.LANES.join() === "washers,prove" && (await W.handler(ev({ queryStringParameters: { lane: "other" } }))).statusCode === 400 && W.laneOf({}) === "washers");
      setEnv({ LIVE_WHIP_URL: "http://live.zabbadat.com:8889/washers/whip", LIVE_WHIP_USER: "wu", LIVE_WHIP_PASSWORD: "wp" });
      check("lane=prove never falls back to the washers env; washers path in LIVE_WHIP_URL_PROVE is refused", W.relayConfig("prove").configured === false && (setEnv({ LIVE_WHIP_URL_PROVE: "http://live.zabbadat.com:8889/washers/whip", LIVE_WHIP_USER_PROVE: "u", LIVE_WHIP_PASSWORD_PROVE: "p" }), W.relayConfig("prove").configured === false));
      setEnv({ LIVE_WHIP_URL_PROVE: "http://live.zabbadat.com:8889/prove/whip", LIVE_WHIP_USER_PROVE: "pu", LIVE_WHIP_PASSWORD_PROVE: "pp", LIVE_WHIP_URL: "http://live.zabbadat.com:8889/washers/whip", LIVE_WHIP_USER: "wu", LIVE_WHIP_PASSWORD: "wp" });
      const probe = await W.handler(ev());
      check("lane=prove probe: configured, whipUrl keeps lane=prove, never echoes credentials", JSON.parse(probe.body).whipUrl === "/.netlify/functions/youtube-whip?lane=prove" && !/"(pu|pp|wu|wp)"|password|user/i.test(probe.body));
      sent = []; const r1 = await W.handler(ev({ headers: { origin: "https://www.zabbadat.com", "content-type": "application/sdp", host: "www.zabbadat.com" }, body: "v=0 offer" }));
      check("lane=prove: the offer goes to the relay's /prove/whip with the PROVE user/password; Location comes back with lane=prove", sent[0] && sent[0].u === "http://live.zabbadat.com:8889/prove/whip" && sent[0].init.headers.Authorization === "Basic " + Buffer.from("pu:pp").toString("base64") && /lane=prove/.test(String(r1.headers && r1.headers.Location)));
      sent = []; const rx = await W.handler(ev({ httpMethod: "DELETE", queryStringParameters: { lane: "prove", session: "/washers/whip/sess1" } }));
      check("lane=prove: a washers session is refused (no relay call)", sent.length === 0 && rx.statusCode === 405);
      sent = []; await W.handler(ev({ isBase64Encoded: true, headers: { origin: "https://www.zabbadat.com", "content-type": "application/sdp", host: "www.zabbadat.com" }, body: Buffer.from("v=0\r\no=- 1 1 IN IP4 0.0.0.0\r\n").toString("base64") }));
      check("lane=prove: a base64-encoded offer (how Netlify delivers application/sdp) reaches the relay as plain SDP", sent[0] && sent[0].u === "http://live.zabbadat.com:8889/prove/whip" && /^v=0\r\no=- 1 1/.test(String(sent[0].init.body)));
      sent = []; await W.handler(ev({ queryStringParameters: null, headers: { origin: "https://www.zabbadat.com", "content-type": "application/sdp", host: "www.zabbadat.com" }, body: "v=0 offer" }));
      check("washers (no lane) unchanged: LIVE_WHIP_URL + its own user/password", sent[0] && sent[0].u === "http://live.zabbadat.com:8889/washers/whip" && sent[0].init.headers.Authorization === "Basic " + Buffer.from("wu:wp").toString("base64"));
    } finally { global.fetch = savedFetch; KEYS.forEach((k) => { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }); } }
  check("page: Go live needs sign-in (signed-out visitors can preview only)", /Sign in on the home page to go live/.test(js) && /S\.user && S\.user\.uid/.test(js));
  check("page: preview build is noindex; hero text on the page is the same headline and subline", /name="robots" content="noindex/.test(page) && /<h1 id="proofTitle">Proof of humanity, non-AI<\/h1>/.test(page) && /<p class="sub">Proof of any action<\/p>/.test(page));
  check("cover source is pfp.js pictureSrc() (Brand Profile Picture, then logo); the account photo is never read", /L\.pictureSrc\(\)/.test(js) && !/photoUrl|photoURL/.test(js) && /\/bpp\.js/.test(page) && /ZabBpp\.onUser\(u, bppFs\)/.test(page));
  check("Firebase only imports from the same gstatic version as the home page; no stream key or relay anywhere", !/stream ?key\s*[:=]/i.test(js + page) && /firebasejs\/11\.0\.2/.test(page));
  // rules
  const i = rules.indexOf("match /proofLive/{code}");
  check("rules: proofLive drafted before the deny-all catch-all, action must be 'any'", i > 0 && i < rules.indexOf("match /{document=**}") && /pr\(\)\.action in \['any'\]/.test(rules) && !/'exercise'/.test(rules.slice(i)));
  check("brand spelled Zabbadat only", !/Zabadat|ZabbaDat(?!\b)/.test(page));
  console.log("\n" + R.filter(Boolean).length + "/" + R.length + " passed"); process.exit(R.every(Boolean) ? 0 : 1);
})();
